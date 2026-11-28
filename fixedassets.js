/*
 * fixedassets.js: الأصول الثابتة والإهلاك. مشترك بين المحاكيين.
 * شراء أصل: مدين 1401 الأصول الثابتة بالتكلفة + مدين 1301 ضريبة مدخلات 15% / دائن 1101 النقدية.
 * إهلاك شهري بالقسط الثابت: (التكلفة - الخردة) / العمر بالأشهر، يبدأ من شهر الشراء: مدين 5202 مصروف الإهلاك / دائن 1402 مجمع الإهلاك.
 * استبعاد (بيع أو خردة): مدين النقدية بالثمن + الضريبة، مدين 1402 المجمع، دائن 1401 التكلفة، دائن 2201 ضريبة مخرجات 15% على الثمن،
 *   والفرق عن القيمة الدفترية في 5203 أرباح وخسائر بيع أصول (مدين خسارة، دائن ربح). ضريبة البيع تظهر في إقرار الضريبة.
 * كل العمليات تمر بوضع القيود (أولي أو مباشر)، ولها عكس بقيد عكسي.
 */
(function () {
    'use strict';
    var S = window.Sim, acc = S.acc, U = S.ui, r2 = acc.r2, h = U.h, M = U.M, num = U.num, N = U.N;
    S.ops = S.ops || {};
    function fail(t) { return { error: t }; }
    function pad(n) { var x = String(n); while (x.length < 3) x = '0' + x; return x; }
    function st(s) { var o = s.inv.ops; if (!o) o = s.inv.ops = {}; if (!o.fa) o.fa = { assets: [], seq: 0, runs: [] }; return o.fa; }
    function find(s, id) { var L = st(s).assets; for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
    function month(d) { return String(d).slice(0, 7); }
    function mIdx(ym) { var p = /^(\d{4})-(\d{2})/.exec(ym); return p ? (+p[1]) * 12 + (+p[2]) - 1 : NaN; }
    function cash(s) { return acc.bal(s.book, '1101').s; }
    function vatRate(s) { return s.settings.vat; }
    function jeRange(s, a, b, tag, desc) { for (var j = a; j < b; j++) { var e = s.book.je[j]; acc.post(s.book, 'عكس قيد J' + e.n + ': ' + e.desc, tag, e.lines.map(function (l) { return { a: l.a, w: -l.w, s: -l.s }; })); } }
    function monthly(a) { return r2((a.cost - a.salvage) / a.life); }

    function buy(s, o) {
        var name = String(o.name || '').trim(); if (!name) return fail('اكتب اسم الأصل.');
        var cost = r2(o.cost || 0), salvage = r2(o.salvage || 0), life = Math.round(o.life || 0);
        if (!(cost > 0)) return fail('اكتب تكلفة الأصل قبل الضريبة.'); if (salvage < 0 || salvage >= cost) return fail('قيمة الخردة لازم تكون أقل من التكلفة.');
        if (!(life >= 1 && life <= 600)) return fail('اكتب العمر الإنتاجي بالأشهر (1 إلى 600).');
        var date = o.date || s.inv.date; if (isNaN(mIdx(date))) return fail('تاريخ الشراء غير صحيح.');
        var vat = o.vat === false ? 0 : r2(cost * vatRate(s) / 100);
        if (cost + vat > cash(s) + 0.005) return fail('رصيد النقدية لا يكفي.');
        var p = st(s); p.seq += 1; var id = 'FA-' + pad(p.seq), n0 = s.book.je.length, pur0 = s.inv.pur.length;
        acc.post(s.book, 'شراء أصل ثابت ' + id + ': ' + name, id, [{ a: '1401', w: 0, s: cost }, { a: '1301', w: 0, s: vat }, { a: '1101', w: 0, s: -(cost + vat) }]);
        if (vat) S.inv.logInput(s, id, 'شراء أصل ثابت ' + name, cost, vat, 'asset'); else S.inv.logInput(s, id, 'شراء أصل ثابت ' + name, cost, 0, 'asset');
        var a = { id: id, name: name, cat: o.cat || '', date: date, cost: cost, vat: vat, salvage: salvage, life: life, accum: 0, status: 'active', jeFrom: n0, jeTo: s.book.je.length, logs: [pur0, s.inv.pur.length] };
        p.assets.push(a); return { asset: a };
    }
    function reverseBuy(s, id) {
        var a = find(s, id); if (!a) return fail('الأصل غير موجود.'); if (a.status !== 'active') return fail('الأصل ' + (a.status === 'disposed' ? 'مستبعد' : 'معكوس') + ' بالفعل.');
        if (a.accum > 0.004) return fail('على الأصل إهلاك مرحَّل. اعكس قيود الإهلاك أولا.');
        jeRange(s, a.jeFrom, a.jeTo, a.id);
        for (var k = a.logs[0]; k < a.logs[1]; k++) { var y = s.inv.pur[k]; s.inv.pur.push({ ref: y.ref, label: 'عكس: ' + y.label, base: -y.base, vat: -y.vat, kind: y.kind }); }
        a.status = 'reversed'; return { asset: a };
    }
    function dueFor(a, period) {
        if (a.status !== 'active') return 0; var d = mIdx(period) - mIdx(month(a.date)); if (d < 0 || d >= a.life) return 0;
        if (a.deps && a.deps[period]) return 0;
        var left = r2(a.cost - a.salvage - a.accum); if (left <= 0.004) return 0;
        return Math.min(monthly(a), left);
    }
    function planRun(s, period) {
        if (isNaN(mIdx(period)) || !/^\d{4}-\d{2}$/.test(period)) return fail('اكتب الشهر بصيغة 2026-11.');
        var rows = [], tot = 0; st(s).assets.forEach(function (a) { var v = dueFor(a, period); if (v > 0) { rows.push({ id: a.id, name: a.name, amt: v }); tot = r2(tot + v); } });
        return { period: period, rows: rows, total: tot };
    }
    function run(s, o) {
        var pl = planRun(s, o.period); if (pl.error) return pl; if (!pl.rows.length) return fail('لا يوجد إهلاك مستحق لشهر ' + o.period + ' (إما أُهلك بالفعل أو لا أصول عاملة).');
        var p = st(s), n0 = s.book.je.length, id = 'DEP-' + o.period;
        if (p.runs.some(function (r) { return r.id === id && !r.reversed; })) { id = id + '-' + (p.runs.length + 1); }
        acc.post(s.book, 'إهلاك أصول ثابتة عن شهر ' + o.period, id, [{ a: '5202', w: 0, s: pl.total }, { a: '1402', w: 0, s: -pl.total }]);
        pl.rows.forEach(function (x) { var a = find(s, x.id); a.accum = r2(a.accum + x.amt); a.deps = a.deps || {}; a.deps[o.period] = x.amt; });
        var rec = { id: id, period: o.period, date: s.inv.date, rows: pl.rows, total: pl.total, jeFrom: n0, jeTo: s.book.je.length, reversed: false };
        p.runs.push(rec); return { run: rec };
    }
    function reverseRun(s, id) {
        var p = st(s), r = null; p.runs.forEach(function (x) { if (x.id === id) r = x; }); if (!r) return fail('قيد الإهلاك غير موجود.'); if (r.reversed) return fail('معكوس بالفعل.');
        for (var i = 0; i < r.rows.length; i++) { var a = find(s, r.rows[i].id); if (a.status === 'disposed') return fail('الأصل ' + a.id + ' استُبعد بعد هذا الإهلاك. اعكس الاستبعاد أولا.'); }
        jeRange(s, r.jeFrom, r.jeTo, r.id);
        r.rows.forEach(function (x) { var a = find(s, x.id); a.accum = r2(a.accum - x.amt); delete a.deps[r.period]; });
        r.reversed = true; return { run: r };
    }
    function dispose(s, o) {
        var a = find(s, o.id); if (!a) return fail('الأصل غير موجود.'); if (a.status !== 'active') return fail('الأصل ليس عاملا.');
        var price = r2(o.price || 0); if (price < 0) return fail('الثمن لا يكون سالبا.');
        var vat = price > 0 && o.vat !== false ? r2(price * vatRate(s) / 100) : 0, nbv = r2(a.cost - a.accum), gl = r2(nbv - price);
        var n0 = s.book.je.length, oth0 = (s.inv.oth || []).length;
        acc.post(s.book, (price > 0 ? 'بيع' : 'استبعاد (خردة)') + ' أصل ثابت ' + a.id + ': ' + a.name, a.id, [{ a: '1101', w: 0, s: price + vat }, { a: '1402', w: 0, s: a.accum }, { a: '1401', w: 0, s: -a.cost }, { a: '2201', w: 0, s: -vat }, { a: '5203', w: 0, s: gl }]);
        if (price > 0) { s.inv.oth = s.inv.oth || []; s.inv.oth.push({ ref: a.id, label: 'بيع أصل ثابت ' + a.name, base: price, vat: vat }); }
        a.status = 'disposed'; a.disp = { date: o.date || s.inv.date, price: price, vat: vat, nbv: nbv, gl: gl, jeFrom: n0, jeTo: s.book.je.length, othIdx: price > 0 ? s.inv.oth.length - 1 : -1 };
        return { asset: a };
    }
    function reverseDispose(s, id) {
        var a = find(s, id); if (!a || a.status !== 'disposed') return fail('لا يوجد استبعاد لعكسه.');
        jeRange(s, a.disp.jeFrom, a.disp.jeTo, a.id);
        if (a.disp.othIdx >= 0) { var y = s.inv.oth[a.disp.othIdx]; s.inv.oth.push({ ref: y.ref, label: 'عكس: ' + y.label, base: -y.base, vat: -y.vat }); }
        a.status = 'active'; a.disp = null; return { asset: a };
    }
    function checks(s) {
        var P = st(s), cost = 0, acm = 0; P.assets.forEach(function (a) { if (a.status === 'active') { cost += a.cost; acm += a.accum; } });
        var b1 = acc.bal(s.book, '1401').s, b2 = -acc.bal(s.book, '1402').s;
        return [{ ok: Math.abs(b1 - cost) < 0.02, label: 'الأصول 1401 (' + U.sar(b1) + ') = تكلفة الأصول العاملة في السجل (' + U.sar(cost) + ')' }, { ok: Math.abs(b2 - acm) < 0.02, label: 'مجمع الإهلاك 1402 (' + U.sar(b2) + ') = مجموع المجمع في السجل (' + U.sar(acm) + ')' }];
    }
    function tab(ctx, s) {
        var ui = ctx.ui, sec = U.section('الأصول الثابتة والإهلاك'), P = st(s), dr = S.ops.dr;
        if (ui._fa) { sec.appendChild(h('div', { class: 'gs-msg ' + (ui._fa.bad ? 'gs-err' : 'gs-ok'), role: 'status' }, ui._fa.t)); ui._fa = null; }
        sec.appendChild(U.note('شراء الأصل: مدين 1401 + ضريبة مدخلات 15% / دائن النقدية. الإهلاك شهري بالقسط الثابت (التكلفة ناقص الخردة على العمر بالأشهر) ويبدأ من شهر الشراء. كل عملية تمر بوضع القيود (أولي أو مباشر). بيع الأصل يحمّل ضريبة مخرجات 15% على الثمن ويظهر في إقرار الضريبة.'));
        function fb() { return h('div', { class: 'gs-msg', role: 'status' }); }
        function submit(kind, args, box, what, after) { var r = dr.submit(s, kind, args); if (r.error) { U.setMsg(box, r.error, true); return; } if (after) after(); ui._fa = { t: r.draft ? dr.msgDraft(r, what) : 'تم: ' + what + ' وتم الترحيل.' }; ctx.refresh(); }
        // شراء
        var f = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'شراء أصل ثابت')); if (ui.faD == null) { ui.faD = s.inv.date; ui.faL = '60'; ui.faS = '0'; ui.faN = ''; ui.faC = ''; ui.faT = ''; }
        f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'faN', 'اسم الأصل', { text: true }), U.field(ui, 'faT', 'الفئة (آلات، أثاث، سيارات...)', { text: true })));
        f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'faC', 'التكلفة قبل الضريبة (ريال)'), U.field(ui, 'faS', 'قيمة الخردة (ريال)')));
        f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'faL', 'العمر الإنتاجي (أشهر)'), U.field(ui, 'faD', 'تاريخ الشراء', { date: true })));
        var b1 = fb(); f.appendChild(U.live(function () { var c = num(ui.faC), l = num(ui.faL); return U.note(c > 0 && l > 0 ? 'ضريبة المدخلات ' + M(c * vatRate(s) / 100) + ' · إهلاك شهري ' + M((c - num(ui.faS)) / l) : 'اكتب التكلفة والعمر لمعاينة الإهلاك الشهري.'); })); f.appendChild(b1);
        f.appendChild(S.ops.tr.bankSel(ui, 'faBk', s, 'ادفع من (الصندوق أو البنك)'));
        f.appendChild(U.btn(dr.on(s) ? 'احفظ الشراء كقيد أولي' : 'سجّل الشراء', function () { submit('fabuy', { bank: ui.faBk, name: ui.faN, cat: ui.faT, cost: num(ui.faC), salvage: num(ui.faS), life: num(ui.faL), date: ui.faD }, b1, 'شراء الأصل', function () { ui.faN = ''; ui.faC = ''; }); }));
        sec.appendChild(f);
        // إهلاك
        var g = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'قيد الإهلاك الشهري')); if (ui.fdP == null) ui.fdP = month(s.inv.date);
        g.appendChild(U.field(ui, 'fdP', 'الشهر', { date: 'month' }));
        g.appendChild(U.live(function () { var pl = planRun(s, ui.fdP); if (pl.error) return U.note(pl.error); if (!pl.rows.length) return U.note('لا إهلاك مستحق لهذا الشهر.'); return h('div', null, h('p', { class: 'gs-note' }, 'مدين 5202 مصروف الإهلاك ' + M(pl.total) + ' / دائن 1402 مجمع الإهلاك'), h('div', { class: 'gs-rows' }, pl.rows.map(function (x) { return h('div', { class: 'gs-row gs-col' }, h('span', null, x.id + ' ' + x.name), h('span', null, M(x.amt))); }))); }));
        var b2 = fb(); g.appendChild(b2); g.appendChild(U.btn(dr.on(s) ? 'احفظ الإهلاك كقيد أولي' : 'رحّل الإهلاك', function () { submit('fadep', { period: ui.fdP }, b2, 'إهلاك ' + ui.fdP); }));
        sec.appendChild(g);
        // السجل
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'سجل الأصول'));
        if (!P.assets.length) sec.appendChild(U.note('لا توجد أصول.'));
        else {
            var tb = h('table', { class: 'rpt-t' }, h('thead', null, h('tr', null, ['الأصل', 'الاسم', 'الفئة', 'تاريخ الشراء', 'التكلفة', 'الخردة', 'العمر (شهر)', 'إهلاك شهري', 'المجمع', 'القيمة الدفترية', 'الحالة'].map(function (x) { return h('th', null, x); }))),
                h('tbody', null, P.assets.map(function (a) { return h('tr', null, [a.id, a.name, a.cat, a.date, M(a.cost), M(a.salvage), a.life, M(monthly(a)), M(a.accum), M(r2(a.cost - a.accum)), a.status === 'active' ? 'عامل' : a.status === 'disposed' ? 'مستبعد' : 'معكوس'].map(function (x) { return h('td', null, String(x)); })); })));
            sec.appendChild(tb); sec.appendChild(U.exportBtn(function () { return tb; }, 'سجل الأصول الثابتة'));
            P.assets.forEach(function (a) {
                var bx = fb(), row = h('div', { class: 'gs-form' }, h('strong', null, a.id + ' ' + a.name));
                if (a.status === 'active') {
                    var kp = 'fp_' + a.id; if (ui[kp] == null) ui[kp] = '0';
                    row.appendChild(U.field(ui, kp, 'ثمن البيع قبل الضريبة (0 = خردة)')); row.appendChild(S.ops.tr.bankSel(ui, 'faBk2', s, 'استلم الثمن في (الصندوق أو البنك)')); row.appendChild(bx);
                    row.appendChild(U.btn(dr.on(s) ? 'استبعاد/بيع كقيد أولي' : 'استبعاد/بيع', function () { submit('fadisp', { bank: ui.faBk2, id: a.id, price: num(ui[kp]) }, bx, 'استبعاد ' + a.id); }, 'secondary'));
                    if (a.accum < 0.005) row.appendChild(U.btn('اعكس الشراء', function () { var x = reverseBuy(s, a.id); ui._fa = x.error ? { t: x.error, bad: true } : { t: 'عُكس شراء ' + a.id + '.' }; ctx.refresh(); }, 'secondary'));
                    sec.appendChild(row);
                } else if (a.status === 'disposed') {
                    row.appendChild(h('span', { class: 'gs-note' }, ' · ثمن ' + M(a.disp.price) + ' · قيمة دفترية ' + M(a.disp.nbv) + (a.disp.gl > 0 ? ' · خسارة ' + M(a.disp.gl) : a.disp.gl < 0 ? ' · ربح ' + M(-a.disp.gl) : '')));
                    row.appendChild(U.btn('اعكس الاستبعاد', function () { var x = reverseDispose(s, a.id); ui._fa = x.error ? { t: x.error, bad: true } : { t: 'عُكس استبعاد ' + a.id + '.' }; ctx.refresh(); }, 'secondary')); sec.appendChild(row);
                }
            });
        }
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'قيود الإهلاك'));
        var rr = P.runs; if (!rr.length) sec.appendChild(U.note('لا توجد قيود إهلاك.'));
        else {
            var t2 = h('table', { class: 'rpt-t' }, h('thead', null, h('tr', null, ['القيد', 'الشهر', 'الأصل', 'المبلغ', 'الحالة'].map(function (x) { return h('th', null, x); }))), h('tbody', null, rr.reduce(function (rows, r) { r.rows.forEach(function (x) { rows.push(h('tr', null, [r.id, r.period, x.id + ' ' + x.name, M(x.amt), r.reversed ? 'معكوس' : 'مرحّل'].map(function (y) { return h('td', null, String(y)); }))); }); return rows; }, [])));
            sec.appendChild(t2); sec.appendChild(U.exportBtn(function () { return t2; }, 'قيود الإهلاك'));
            rr.filter(function (r) { return !r.reversed; }).forEach(function (r) { sec.appendChild(U.btn('اعكس ' + r.id, function () { var x = reverseRun(s, r.id); ui._fa = x.error ? { t: x.error, bad: true } : { t: 'عُكس ' + r.id + '.' }; ctx.refresh(); }, 'secondary')); });
        }
        return sec;
    }
    S.ops.fa = { buy: buy, reverseBuy: reverseBuy, planRun: planRun, run: run, reverseRun: reverseRun, dispose: dispose, reverseDispose: reverseDispose, checks: checks, tab: tab, st: st, find: find };
    if (S.ops.dr) { S.ops.dr.register('fabuy', 'شراء أصل ثابت', buy); S.ops.dr.register('fadep', 'إهلاك أصول ثابتة', run); S.ops.dr.register('fadisp', 'استبعاد أصل ثابت', dispose); }
})();
