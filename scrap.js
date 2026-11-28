/* شراء كسر الذهب من الأفراد (شاشة مستقلة في المصنع). بلا ضريبة لأنه شراء من أفراد بلا فاتورة ضريبية.
 * كل عملية: بيانات البائع (الاسم ورقم الهوية)، بنود بالعيار والوزن القائم والوزن الخالص وسعر الجرام، الدفع نقدا أو بنكا.
 * القيد: م 1201 مخزون ذهب خام وكسر (بالوزن الخالص والقيمة) / د 1101 النقدية والبنوك. ويدخل مخزون الذهب بالعيار.
 * وضع القيود (أولي أو مباشر) كبقية المستندات، والعكس بقيد عكسي. تقرير حسب اليوم أو العميل أو العيار بتصدير Excel. إيصال للطباعة. */
(function () {
    'use strict';
    var S = window.Sim, acc = S.acc, U = S.ui, r2 = acc.r2, r4 = acc.r4, h = U.h, M = U.M, num = U.num, N = U.N;
    S.ops = S.ops || {};
    var KS = ['24', '22', '21', '18', '14', '9'];
    function mod() { return S.m1 || S.m2; }
    function fail(t) { return { error: t }; }
    function pad(n) { var x = String(n); while (x.length < 4) x = '0' + x; return x; }
    function st(s) { var o = s.inv.ops; if (!o) o = s.inv.ops = {}; if (!o.scr) o.scr = { recs: [], seq: 0 }; return o.scr; }
    function recOf(s, id) { var L = st(s).recs; for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
    function plan(s, a) {
        var name = String(a.name || '').trim(), idNo = String(a.idNo || '').trim(); if (!name) return fail('اكتب اسم البائع.'); if (!idNo) return fail('اكتب رقم هوية البائع.');
        var pay = a.pay === 'bank' ? 'bank' : 'cash', lines = [], tot = 0, pw = 0;
        (a.lines || []).forEach(function (x) {
            var g = r4(num(x.gross)); if (!g && !x.karat && !x.price) return; if (!(g > 0)) { lines = null; return; } if (!lines) return;
            var k = Number(x.karat); if (KS.indexOf(String(k)) < 0) { lines = null; return; }
            var rate = x.price !== '' && x.price != null && num(x.price) > 0 ? num(x.price) : (S.ops.mk ? S.ops.mk.rate(s, k) : (s.inv.rates && s.inv.rates[String(k)] ? s.inv.rates[String(k)] : 0));
            if (!(rate > 0)) { lines = { err: 'اكتب سعر الجرام للعيار ' + k + ' (لا يوجد سعر افتراضي).' }; return; }
            var pure = x.pure !== '' && x.pure != null && num(x.pure) > 0 ? r4(num(x.pure)) : r4(g * k / 24); if (pure > g + 0.00005) { lines = { err: 'الوزن الخالص أكبر من الوزن القائم.' }; return; }
            var amt = r2(g * rate); lines.push({ karat: k, gross: g, pure: pure, price: r2(rate), amt: amt }); tot = r2(tot + amt); pw = r4(pw + pure);
        });
        if (lines && lines.err) return fail(lines.err); if (!lines) return fail('راجع البنود: اختر العيار واكتب الوزن القائم.'); if (!lines.length) return fail('أضف بندا واحدا على الأقل.');
        if (tot > acc.bal(s.book, '1101').s + 0.005) return fail('رصيد النقدية والبنوك (' + acc.bal(s.book, '1101').s.toFixed(2) + ') لا يكفي لدفع ' + tot.toFixed(2) + '.');
        return { name: name, idNo: idNo, phone: String(a.phone || '').trim(), pay: pay, lines: lines, total: tot, pure: pw, entry: [{ a: '1201', w: pw, s: tot }, { a: '1101', w: 0, s: -tot }] };
    }
    function buy(s, a) {
        var pl = plan(s, a); if (pl.error) return pl; var d = st(s), ad = mod().invAdapter; d.seq += 1; var id = 'SC-' + pad(d.seq), n0 = s.book.je.length;
        acc.post(s.book, 'شراء كسر ذهب من ' + pl.name + ' (هوية ' + pl.idNo + ') ' + (pl.pay === 'bank' ? 'تحويل بنكي' : 'نقدا'), id, pl.entry);
        pl.lines.forEach(function (l) { ad.adjustStock(s, l.karat, l.gross, id, 'شراء كسر من ' + pl.name); });
        var r = { id: id, date: s.inv.date, time: s.inv.time || '', name: pl.name, idNo: pl.idNo, phone: pl.phone, pay: pl.pay, lines: pl.lines, total: pl.total, pure: pl.pure, jeFrom: n0, jeTo: s.book.je.length, reversed: false };
        d.recs.push(r); return { rec: r };
    }
    function reverse(s, id) {
        var r = recOf(s, id); if (!r) return fail('الإيصال غير موجود.'); if (r.reversed) return fail('معكوس بالفعل.'); var ad = mod().invAdapter, need = {}, bad = null;
        r.lines.forEach(function (l) { need[l.karat] = r4((need[l.karat] || 0) + l.gross); }); Object.keys(need).forEach(function (k) { if (need[k] > ad.stock(s, Number(k)).grams + 0.00005) bad = 'ذهب عيار ' + k + ' المشترى صُرف. اعكس الحركات اللاحقة أولا.'; }); if (bad) return fail(bad);
        for (var j = r.jeFrom; j < r.jeTo; j++) { var e = s.book.je[j]; acc.post(s.book, 'عكس قيد J' + e.n + ': ' + e.desc, r.id, e.lines.map(function (q) { return { a: q.a, w: -q.w, s: -q.s }; })); }
        r.lines.forEach(function (l) { ad.adjustStock(s, l.karat, -l.gross, r.id, 'عكس شراء كسر ' + r.id); }); r.reversed = true; return { rec: r };
    }
    function report(s, by) {
        var m = {}; st(s).recs.forEach(function (r) { if (r.reversed) return; r.lines.forEach(function (l) { var k = by === 'day' ? r.date : by === 'cust' ? r.name + ' (' + r.idNo + ')' : 'عيار ' + l.karat; var o = m[k] || (m[k] = { key: k, n: 0, gross: 0, pure: 0, amt: 0 }); o.n += 1; o.gross = r4(o.gross + l.gross); o.pure = r4(o.pure + l.pure); o.amt = r2(o.amt + l.amt); }); });
        return Object.keys(m).sort().map(function (k) { return m[k]; });
    }
    function checks(s) { var t = 0; st(s).recs.forEach(function (r) { if (!r.reversed) t = r2(t + r.total); }); return [{ ok: true, label: 'إجمالي المدفوع لشراء الكسر (' + U.sar(t) + ') مقيد في 1201 مقابل 1101 بلا ضريبة' }]; }
    function T(v) { return h('td', null, String(v == null ? '' : v)); }
    function TH(c) { return h('thead', null, h('tr', null, c.map(function (x) { return h('th', null, x); }))); }
    function tab(ctx, s) {
        var ui = ctx.ui, sec = U.section('شراء كسر الذهب من الأفراد'), d = st(s), dmode = S.ops.dr.on(s);
        if (ui._sc) { sec.appendChild(h('div', { class: 'gs-msg ' + (ui._sc.bad ? 'gs-err' : 'gs-ok'), role: 'status' }, ui._sc.t)); ui._sc = null; }
        sec.appendChild(U.note('شراء كسر ذهب من الأفراد بأي عيار، بدون ضريبة قيمة مضافة (الشراء من فرد بلا فاتورة ضريبية). القيد: م 1201 مخزون ذهب خام وكسر (بالوزن الخالص) / د 1101 النقدية والبنوك. السعر لكل جرام قائم حسب العيار، ويُملأ بسعر الجرام الحالي إن تركته فارغا.'));
        var f = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'عملية شراء كسر جديدة'));
        ['scN', 'scI', 'scT'].forEach(function (k) { if (ui[k] == null) ui[k] = ''; }); if (ui.scP == null) ui.scP = 'cash';
        f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'scN', 'اسم البائع', { text: true }), U.field(ui, 'scI', 'رقم الهوية', { text: true }), U.field(ui, 'scT', 'الجوال (اختياري)', { text: true })));
        for (var i = 0; i < 3; i++) { ['k', 'g', 'u', 'p'].forEach(function (q) { var key = 'scL' + i + q; if (ui[key] == null) ui[key] = q === 'k' ? (i === 0 ? '21' : '') : ''; });
            f.appendChild(h('div', { class: 'gs-pair' }, U.select(ui, 'scL' + i + 'k', 'بند ' + (i + 1) + ': العيار', [['', '-']].concat(KS.map(function (k) { return [k, k]; }))), U.field(ui, 'scL' + i + 'g', 'الوزن القائم (جم)'), U.field(ui, 'scL' + i + 'u', 'الوزن الخالص بعد الفحص (اختياري)'), U.field(ui, 'scL' + i + 'p', 'سعر الجرام (ريال)'))); }
        f.appendChild(U.select(ui, 'scP', 'طريقة الدفع', [['cash', 'نقدا'], ['bank', 'تحويل بنكي']]));
        var o = function () { var L = []; for (var i = 0; i < 3; i++) L.push({ karat: ui['scL' + i + 'k'], gross: ui['scL' + i + 'g'], pure: ui['scL' + i + 'u'], price: ui['scL' + i + 'p'] }); return { bank: ui.scBk, name: ui.scN, idNo: ui.scI, phone: ui.scT, pay: ui.scP, lines: L }; };
        f.appendChild(U.live(function () { var pl = plan(s, o()); if (pl.error) return U.note(pl.error); return h('div', { class: 'gs-rows' }, U.row('وزن الذهب الخالص', N(pl.pure, 4) + ' جم'), U.row('الإجمالي المدفوع', M(pl.total)), U.note('القيد: مدين 1201 ' + M(pl.total) + ' (وزن خالص ' + N(pl.pure, 4) + ') / دائن 1101 ' + M(pl.total) + '. بلا ضريبة.')); }));
        f.appendChild(S.ops.tr.bankSel(ui, 'scBk', s, 'ادفع من (الصندوق أو البنك)'));
        var fb = U.msgBox(); f.appendChild(fb);
        f.appendChild(U.btn(dmode ? 'احفظ الشراء كقيد أولي' : 'سجّل الشراء وأصدر الإيصال', function () { var r = S.ops.dr.submit(s, 'scbuy', o()); if (r.error) { U.setMsg(fb, r.error, true); return; }
            ui.scN = ''; ui.scI = ''; ui.scT = ''; for (var q = 0; q < 3; q++) { ui['scL' + q + 'g'] = ''; ui['scL' + q + 'u'] = ''; ui['scL' + q + 'p'] = ''; }
            if (!r.draft) ui.scOpen = r.result.rec.id; ui._sc = { t: r.draft ? S.ops.dr.msgDraft(r, 'شراء الكسر') : 'سُجّل الشراء ' + r.result.rec.id + ' وأُضيف الذهب لمخزون المصنع.' }; ctx.refresh(); }));
        sec.appendChild(f);
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'عمليات شراء الكسر (' + d.recs.length + ')'));
        if (!d.recs.length) sec.appendChild(U.note('لا عمليات بعد.')); else {
            var reg = h('div', { class: 'vc-doc rpt-doc' }); reg.appendChild(h('h3', { class: 'gs-sub' }, 'سجل شراء الكسر'));
            var rows = []; d.recs.forEach(function (r) { r.lines.forEach(function (l, j) { rows.push(h('tr', null, T(r.id), T(r.date), T(r.name), T(r.idNo), T(l.karat), T(N(l.gross, 3)), T(N(l.pure, 4)), T(M(l.price)), T(M(l.amt)), T(r.pay === 'bank' ? 'بنك' : 'نقدا'), T(r.reversed ? 'معكوس' : 'منفّذ'))); }); });
            reg.appendChild(h('table', { class: 'rpt-t' }, TH(['الإيصال', 'التاريخ', 'البائع', 'الهوية', 'العيار', 'الوزن القائم', 'الوزن الخالص', 'سعر الجرام', 'المبلغ', 'الدفع', 'الحالة']), h('tbody', null, rows)));
            sec.appendChild(reg); sec.appendChild(U.exportBtn(function () { return reg; }, 'سجل شراء الكسر'));
            d.recs.slice().reverse().forEach(function (r) { var b = h('div', { class: 'gs-row' }, h('strong', null, r.id + ' · ' + r.name + ' · ' + M(r.total) + (r.reversed ? ' · معكوس' : ' ')));
                b.appendChild(U.btn(ui.scOpen === r.id ? 'أخف الإيصال' : 'الإيصال', function () { ui.scOpen = ui.scOpen === r.id ? null : r.id; ctx.refresh(); }, 'secondary'));
                if (!r.reversed) b.appendChild(U.btn('اعكس', function () { var x = reverse(s, r.id); ui._sc = x.error ? { t: x.error, bad: true } : { t: 'عُكس ' + r.id + ' بقيد عكسي.' }; ctx.refresh(); }, 'secondary')); sec.appendChild(b);
                if (ui.scOpen === r.id) { var rc = h('div', { class: 'vc-doc rpt-doc' }); var I = S.inv && S.inv.seller || {}; var sl = (s.inv.seller && s.inv.seller.name) || 'مصنع شركة محمد عثمان المعلم للذهب والمجوهرات';
                    rc.appendChild(h('h3', { class: 'gs-sub' }, sl)); rc.appendChild(h('h4', null, 'إيصال شراء كسر ذهب رقم ' + r.id + (r.reversed ? ' (معكوس)' : '')));
                    rc.appendChild(h('div', { class: 'gs-rows' }, U.row('التاريخ', r.date + ' ' + r.time), U.row('البائع', r.name), U.row('رقم الهوية', r.idNo), U.row('الجوال', r.phone || '-'), U.row('طريقة الدفع', r.pay === 'bank' ? 'تحويل بنكي' : 'نقدا')));
                    rc.appendChild(h('table', { class: 'rpt-t' }, TH(['العيار', 'الوزن القائم (جم)', 'الوزن الخالص (جم)', 'سعر الجرام', 'المبلغ']), h('tbody', null, r.lines.map(function (l) { return h('tr', null, T(l.karat), T(N(l.gross, 3)), T(N(l.pure, 4)), T(M(l.price)), T(M(l.amt))); }).concat([h('tr', null, T('الإجمالي'), T(''), T(N(r.pure, 4)), T(''), T(M(r.total)))]))));
                    rc.appendChild(U.note('شراء من فرد بلا ضريبة قيمة مضافة. توقيع البائع: ______________    توقيع المستلم: ______________'));
                    rc.appendChild(U.btn('طباعة الإيصال', function () { document.body.classList.add('pr-one'); rc.classList.add('printing'); try { window.print(); } finally { setTimeout(function () { document.body.classList.remove('pr-one'); rc.classList.remove('printing'); }, 500); } }, 'secondary')); sec.appendChild(rc); } });
            sec.appendChild(h('h3', { class: 'gs-sub' }, 'تقرير شراء الكسر'));
            if (!ui.scR) ui.scR = 'day'; sec.appendChild(U.select(ui, 'scR', 'التجميع حسب', [['day', 'اليوم'], ['cust', 'العميل'], ['karat', 'العيار']]));
            sec.appendChild(U.liveQ(ui, 'scr', ['scR'], function () { var R = report(s, ui.scR), t = h('div', { class: 'vc-doc rpt-doc' }); t.appendChild(h('h3', { class: 'gs-sub' }, 'تقرير شراء الكسر حسب ' + (ui.scR === 'day' ? 'اليوم' : ui.scR === 'cust' ? 'العميل' : 'العيار')));
                t.appendChild(R.length ? h('table', { class: 'rpt-t' }, TH(['المفتاح', 'عدد البنود', 'الوزن القائم (جم)', 'الوزن الخالص (جم)', 'المبلغ']), h('tbody', null, R.map(function (x) { return h('tr', null, T(x.key), T(x.n), T(N(x.gross, 3)), T(N(x.pure, 4)), T(M(x.amt))); }))) : U.note('لا بيانات.')); return h('div', null, t, U.exportBtn(function () { return t; }, 'تقرير شراء الكسر')); })); }
        checks(s).forEach(function (c) { sec.appendChild(U.check(c.ok, [c.ok ? 'متطابق: ' : 'غير متطابق: ', c.label])); });
        return sec;
    }
    S.ops.scr = { st: st, plan: plan, buy: buy, reverse: reverse, report: report, checks: checks, tab: tab };
    if (S.ops.dr) S.ops.dr.register('scbuy', 'شراء كسر ذهب من فرد', function (s, a) { return buy(s, a); });
})();
