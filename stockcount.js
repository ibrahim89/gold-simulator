/*
 * stockcount.js: جرد مخزون الذهب (الخزنة) بالعيار وتسجيل فروق الجرد. مشترك بين المحاكيين.
 * الفرق = الجرد الفعلي - رصيد الدفاتر بالجرام الإجمالي لكل عيار. يُقوَّم الخالص بمتوسط تكلفة الغرام الخالص.
 * عجز: مدين 5106 فروقات جرد المخزون / دائن 1201 ، زيادة: مدين 1201 / دائن 5106. ويُعدّل سجل المخزون بالعيار نفسه.
 * المستند SC يمر بوضع القيود (أولي أو مباشر) كبقية المستندات، وعكسه بقيد عكسي وإرجاع المخزون.
 */
(function () {
    'use strict';
    var S = window.Sim, acc = S.acc, U = S.ui, r2 = acc.r2, r4 = acc.r4, h = U.h, M = U.M, num = U.num, N = U.N;
    S.ops = S.ops || {};
    function mod() { return S.m1 || S.m2; }
    function fail(t) { return { error: t }; }
    function pad(n) { var x = String(n); while (x.length < 3) x = '0' + x; return x; }
    function st(s) { var o = s.inv.ops; if (!o) o = s.inv.ops = {}; if (!o.sc) { o.sc = []; o.scSeq = 0; } return o; }
    function karats(s) {
        var ks = [24, 22, 21, 18, 14, 9], m = mod();
        if (s.stock) Object.keys(s.stock).forEach(function (k) { if (ks.indexOf(Number(k)) < 0) ks.push(Number(k)); });
        return ks.sort(function (a, b) { return b - a; });
    }
    function bookG(s, k) { return r4(mod().invAdapter.stock(s, k).grams); }
    function calc(s, o) {
        var m = mod(), ad = m.invAdapter, c24 = ad.stock(s, 24).cost24, rows = [], tot = 0, pw = 0;
        karats(s).forEach(function (k) {
            var raw = o.counts ? o.counts[k] : null; if (raw === '' || raw == null || isNaN(Number(raw))) return;
            var counted = r4(Number(raw)), book = bookG(s, k), diff = r4(counted - book), p = r4(m.pure(Math.abs(diff), k)), val = r2(p * c24);
            var sgn = diff < 0 ? -1 : 1;
            rows.push({ k: k, book: book, counted: counted, diff: diff, pure: r4(p * sgn), val: r2(val * sgn), pct: book > 0 ? r2(diff / book * 100) : 0 });
            tot = r2(tot + val * sgn); pw = r4(pw + p * sgn);
        });
        return { rows: rows, total: tot, pure: pw, c24: c24 };
    }
    function count(s, o) {
        if (s.inv.date == null) return fail('لا يوجد تاريخ.');
        var c = calc(s, o); if (!c.rows.length) return fail('اكتب الوزن الفعلي لعيار واحد على الأقل.');
        if (c.rows.some(function (r) { return r.counted < 0; })) return fail('الوزن الفعلي لا يكون سالبا.');
        var m = mod(), p = st(s); p.scSeq += 1; var id = 'SC-' + pad(p.scSeq), n0 = s.book.je.length, lines = [];
        c.rows.forEach(function (r) {
            if (Math.abs(r.diff) < 0.00005) return;
            m.invAdapter.adjustStock(s, r.k, r.diff, id, 'فرق جرد عيار ' + r.k + ' بالمستند ' + id);
        });
        var sumS = 0, sumW = 0; c.rows.forEach(function (r) { sumS = r2(sumS + r.val); sumW = r4(sumW + r.pure); });
        if (Math.abs(sumS) > 0.004 || Math.abs(sumW) > 0.00005) {
            // الصافي: عجز => مدين 5106 ودائن 1201 ، زيادة => العكس. يُرحَّل مجموع الفروق في قيد واحد.
            acc.post(s.book, 'فروقات جرد المخزون ' + id + (o.note ? ' - ' + o.note : ''), id, [{ a: '5106', w: -sumW, s: -sumS }, { a: '1201', w: sumW, s: sumS }]);
        }
        var rec = { id: id, date: o.date || s.inv.date, note: o.note || '', rows: c.rows, total: c.total, pure: c.pure, jeFrom: n0, jeTo: s.book.je.length };
        p.sc.push(rec); return { sc: rec };
    }
    function reverse(s, id) {
        var p = st(s), r = null; p.sc.forEach(function (x) { if (x.id === id) r = x; });
        if (!r) return fail('المستند غير موجود.'); if (r.reversed) return fail('المستند معكوس بالفعل.');
        var m = mod();
        for (var j = r.jeFrom; j < r.jeTo; j++) { var e = s.book.je[j]; acc.post(s.book, 'عكس قيد J' + e.n + ': ' + e.desc, r.id, e.lines.map(function (l) { return { a: l.a, w: -l.w, s: -l.s }; })); }
        r.rows.forEach(function (x) { if (Math.abs(x.diff) >= 0.00005) m.invAdapter.adjustStock(s, x.k, -x.diff, r.id, 'عكس فرق جرد عيار ' + x.k + ' ' + r.id); });
        r.reversed = true; return { sc: r };
    }
    function checks(s) {
        var m = mod(), out = [];
        var bad = st(s).sc.filter(function (r) { var t = 0; for (var j = r.jeFrom; j < r.jeTo; j++) s.book.je[j].lines.forEach(function (l) { t += l.s; }); return Math.abs(t) > 0.05; });
        out.push({ ok: !bad.length, label: 'قيود الجرد متوازنة' });
        return out;
    }
    function tab(ctx, s) {
        var ui = ctx.ui, sec = U.section('جرد المخزون (الذهب بالعيار)'), ad = mod().invAdapter;
        if (ui._sc) { sec.appendChild(h('div', { class: 'gs-msg ' + (ui._sc.bad ? 'gs-err' : 'gs-ok'), role: 'status' }, ui._sc.t)); ui._sc = null; }
        sec.appendChild(U.note('اكتب الوزن الفعلي بالجرام الإجمالي لكل عيار بعد العد. تُترك خانة العيار فارغة إن لم يُجرد. الفرق يُقوَّم بالخالص بمتوسط التكلفة، ويُرحَّل (أو يُحفظ أوليا حسب وضع القيود): عجز مدين 5106 فروقات جرد المخزون / دائن 1201، وزيادة العكس. يُعدَّل سجل المخزون بنفس الفرق.'));
        var f = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'مستند جرد جديد'));
        if (ui.scD == null) ui.scD = s.inv.date; if (ui.scN == null) ui.scN = '';
        f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'scD', 'تاريخ الجرد', { date: true }), U.field(ui, 'scN', 'ملاحظة', { text: true })));
        karats(s).forEach(function (k) { var key = 'sk_' + k; if (ui[key] == null) ui[key] = ''; f.appendChild(U.field(ui, key, 'عيار ' + k + ' · رصيد الدفاتر ' + N(bookG(s, k), 3) + ' جم · الفعلي (جم)')); });
        var opts = function () { var c = {}; karats(s).forEach(function (k) { var v = ui['sk_' + k]; c[k] = v === '' || v == null ? null : num(v); }); return { counts: c, date: ui.scD, note: ui.scN }; };
        f.appendChild(U.live(function () {
            var c = calc(s, opts()); if (!c.rows.length) return U.note('اكتب الوزن الفعلي لمعاينة الفروق.');
            var t = h('table', { class: 'rpt-t' }, h('thead', null, h('tr', null, ['العيار', 'الدفاتر (جم)', 'الفعلي (جم)', 'الفرق (جم)', '%', 'الفرق بالخالص', 'القيمة (ريال)'].map(function (x) { return h('th', null, x); }))),
                h('tbody', null, c.rows.map(function (r) { return h('tr', null, [r.k, N(r.book, 3), N(r.counted, 3), N(r.diff, 3), r.pct + '%', N(r.pure, 3), M(r.val)].map(function (x) { return h('td', null, String(x)); })); })));
            return h('div', null, t, h('p', { class: 'gs-note' }, c.total < 0 ? 'عجز صافي ' + M(-c.total) + ' ريال: مدين 5106 / دائن 1201.' : c.total > 0 ? 'زيادة صافية ' + M(c.total) + ' ريال: مدين 1201 / دائن 5106.' : 'لا فرق في القيمة.', ' متوسط تكلفة غرام 24: ' + M(c.c24)));
        }));
        var fb = h('div', { class: 'gs-msg', role: 'status' }); f.appendChild(fb);
        f.appendChild(U.btn(S.ops.dr.on(s) ? 'احفظ الجرد كقيد أولي' : 'سجّل الجرد', function () {
            var r = S.ops.dr.submit(s, 'sc', opts()); if (r.error) { U.setMsg(fb, r.error, true); return; }
            karats(s).forEach(function (k) { ui['sk_' + k] = ''; });
            ui._sc = { t: r.draft ? S.ops.dr.msgDraft(r, 'مستند الجرد') : 'سُجّل ' + r.result.sc.id + ' وتم ترحيل فروق الجرد.' }; ctx.refresh();
        }));
        sec.appendChild(f);
        var L = st(s).sc;
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'سجل الجرد'));
        if (!L.length) sec.appendChild(U.note('لا توجد مستندات جرد.'));
        else {
            var tb = h('table', { class: 'rpt-t' }, h('thead', null, h('tr', null, ['المستند', 'التاريخ', 'العيار', 'الدفاتر', 'الفعلي', 'الفرق', 'القيمة', 'الحالة'].map(function (x) { return h('th', null, x); }))),
                h('tbody', null, L.reduce(function (rows, r) { r.rows.forEach(function (x) { rows.push(h('tr', null, [r.id, r.date, x.k, N(x.book, 3), N(x.counted, 3), N(x.diff, 3), M(x.val), r.reversed ? 'معكوس' : 'مرحّل'].map(function (y) { return h('td', null, String(y)); }))); }); return rows; }, [])));
            sec.appendChild(tb); sec.appendChild(U.exportBtn(function () { return tb; }, 'سجل جرد المخزون'));
            L.filter(function (r) { return !r.reversed; }).forEach(function (r) { sec.appendChild(U.btn('اعكس ' + r.id + ' بقيد عكسي', function () { var x = reverse(s, r.id); ui._sc = x.error ? { t: x.error, bad: true } : { t: 'عُكس ' + r.id + '.' }; ctx.refresh(); }, 'secondary')); });
        }
        return sec;
    }
    S.ops.sc = { calc: calc, count: count, reverse: reverse, checks: checks, tab: tab, list: function (s) { return st(s).sc; }, karats: karats };
    if (S.ops.dr) S.ops.dr.register('sc', 'جرد مخزون', function (s, a) { return count(s, a); });
})();
