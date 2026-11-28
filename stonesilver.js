/*
 * stonesilver.js: سجل الأحجار (دفعات) ومخزون الفضة، مشترك بين المحاكيين.
 * الأحجار: قيمة 1205 تبقى في الدفاتر من أوامر الشراء. هنا نوزع جزءا منها على دفعات بالقيراط (عدد وتكلفة) ثم نصرف للأمر بمتوسط تكلفة القيراط
 *   في الدفعة، ونرجع، ونجرد: عجز مدين 5107 فروقات جرد الأحجار / دائن 1205 والعكس للزيادة.
 * الفضة: 1208 مخزون فضة بالعيار (999 و 925) بالجرام ومتوسط التكلفة. شراء نقدي: مدين 1208 (+ مدين 1301 ضريبة 15% على 925 والثمن شامل الضريبة،
 *   999 بنسبة 0%) / دائن 1101. بيع نقدي: مدين 1101 / دائن 4103 مبيعات فضة (+ دائن 2201 للـ925) ومدين 5102 تكلفة / دائن 1208. جرد الفضة: 5108.
 * كل العمليات تمر بوضع القيود (أولي أو مباشر) ولها عكس بقيد عكسي.
 */
(function () {
    'use strict';
    var S = window.Sim, acc = S.acc, U = S.ui, r2 = acc.r2, r4 = acc.r4, h = U.h, M = U.M, num = U.num, N = U.N;
    S.ops = S.ops || {};
    function fail(t) { return { error: t }; }
    function pad(n) { var x = String(n); while (x.length < 3) x = '0' + x; return x; }
    function st(s) { var o = s.inv.ops; if (!o) o = s.inv.ops = {}; if (!o.ss) o.ss = { lots: [], lotSeq: 0, ag: { 999: { g: 0, cost: 0 }, 925: { g: 0, cost: 0 } }, recs: [], seq: 0 }; return o.ss; }
    function bal(s, a) { return acc.bal(s.book, a).s; }
    function lot(s, id) { var L = st(s).lots; for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
    function woList(s) { return s.orders || s.wos || []; }
    function woFind(s, id) { var L = woList(s); for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
    function wipAcct(w) { return w.div ? S.m1.DIVS[w.div].wip : '1204'; }
    function lotsCost(s) { var t = 0; st(s).lots.forEach(function (l) { t += l.rCost; }); return r2(t); }
    function unalloc(s) { return r2(bal(s, '1205') - lotsCost(s)); }
    function agCost(s) { var P = st(s), t = 0; [999, 925].forEach(function (k) { t += P.ag[k].cost; }); return r2(t); }
    function rec(s, o) { var P = st(s); P.seq += 1; o.id = 'SS-' + pad(P.seq); o.date = o.date || s.inv.date; o.reversed = false; P.recs.push(o); return o; }
    function apply(s, deltas, sign) {
        deltas.forEach(function (d) {
            if (d.reg === 'lot') { var l = lot(s, d.key); l.rCar = r4(l.rCar + sign * d.dg); l.rCost = r2(l.rCost + sign * d.dc); }
            else { var a = st(s).ag[d.key]; a.g = r4(a.g + sign * d.dg); a.cost = r2(a.cost + sign * d.dc); }
        });
    }
    function negOk(s) { return st(s).lots.every(function (l) { return l.rCar > -0.00005 && l.rCost > -0.005; }) && [999, 925].every(function (k) { var a = st(s).ag[k]; return a.g > -0.00005 && a.cost > -0.005; }); }

    // ---------- الأحجار ----------
    function addLot(s, o) {
        var desc = String(o.desc || '').trim(); if (!desc) return fail('اكتب وصف الدفعة.');
        var car = r4(o.carats || 0), pcs = Math.round(o.pieces || 0), cost = r2(o.cost || 0);
        if (!(car > 0) || !(cost > 0)) return fail('اكتب القيراط والتكلفة.');
        if (cost > unalloc(s) + 0.005) return fail('التكلفة أكبر من قيمة الأحجار غير الموزعة على دفعات (' + unalloc(s).toFixed(2) + ' ريال من 1205).');
        var P = st(s); P.lotSeq += 1; var l = { id: 'ST-' + pad(P.lotSeq), desc: desc, carats: car, pieces: pcs, cost: cost, rCar: car, rCost: cost, date: o.date || s.inv.date };
        P.lots.push(l); var r = rec(s, { type: 'lot', text: 'دفعة أحجار ' + l.id + ': ' + desc, deltas: [], lot: l.id }); return { rec: r, lot: l };
    }
    function stIssue(s, o) {
        var l = lot(s, o.lot), w = woFind(s, o.wo); if (!l) return fail('اختر الدفعة.'); if (!w) return fail('اختر أمر التشغيل.'); if (w.status !== 'open') return fail('الأمر مغلق.');
        if (S.m1 && w.div !== 'MO') return fail('الأحجار تصرف لأمر مجوهرات فقط.');
        var car = r4(o.carats || 0); if (!(car > 0)) return fail('اكتب القيراط المصروف.'); if (car > l.rCar + 0.00005) return fail('المتبقي في الدفعة ' + l.rCar + ' قيراط.');
        var amt = car >= l.rCar - 0.00005 ? l.rCost : r2(l.rCost * car / l.rCar), n0 = s.book.je.length;
        acc.post(s.book, 'صرف أحجار ' + l.id + ' (' + car + ' قيراط) للأمر ' + w.id, w.id, [{ a: wipAcct(w), w: 0, s: amt }, { a: '1205', w: 0, s: -amt }]);
        if (S.m1) w.stones = r2((w.stones || 0) + amt); (w.sarWip != null) ? w.sarWip = r2(w.sarWip + amt) : w.wipSar = r2(w.wipSar + amt);
        var d = [{ reg: 'lot', key: l.id, dg: -car, dc: -amt }]; apply(s, d, 1);
        return { rec: rec(s, { type: 'issue', text: 'صرف ' + car + ' قيراط من ' + l.id + ' للأمر ' + w.id + ' بقيمة ' + amt.toFixed(2), deltas: d, jeFrom: n0, jeTo: s.book.je.length, wo: w.id, amt: amt, car: car }) };
    }
    function stCount(s, o) {
        var rows = [], n0 = s.book.je.length, tot = 0, d = [];
        st(s).lots.forEach(function (l) { var v = o.counts && o.counts[l.id]; if (v === '' || v == null || isNaN(Number(v))) return; var cnt = r4(Number(v)); if (cnt < 0) return; var diff = r4(cnt - l.rCar); if (Math.abs(diff) < 0.00005) return; var val = cnt <= 0 ? -l.rCost : r2(l.rCost / l.rCar * diff); if (l.rCar <= 0) return; rows.push({ lot: l.id, book: l.rCar, counted: cnt, diff: diff, val: val }); d.push({ reg: 'lot', key: l.id, dg: diff, dc: val }); tot = r2(tot + val); });
        if (!rows.length) return fail('لا فروق: اكتب القيراط الفعلي لدفعة بها فرق.');
        apply(s, d, 1); if (!negOk(s)) { apply(s, d, -1); return fail('الفرق يجعل رصيد دفعة سالبا.'); }
        acc.post(s.book, 'فروقات جرد الأحجار', 'STC', [{ a: '5107', w: 0, s: -tot }, { a: '1205', w: 0, s: tot }]);
        return { rec: rec(s, { type: 'stcount', text: 'جرد أحجار: ' + rows.map(function (r) { return r.lot + ' ' + (r.diff > 0 ? '+' : '') + r.diff; }).join('، '), deltas: d, jeFrom: n0, jeTo: s.book.je.length, rows: rows, total: tot }) };
    }
    // ---------- الفضة ----------
    // شراء فضة بالآجل من مورد: ينشئ أمر شراء مرحّلا (نوع فضة) فيظهر في حساب المورد الفرعي 2101 وكشفه وأعمار الديون ويُسدَّد من شاشة سداد الموردين.
    function agBuyCredit(s, o, k, g, price, foreign) {
        var P = S.po; if (!P || !P.create) return fail('وحدة أوامر الشراء غير متاحة.'); var sup = String(o.supplier || '').trim(); if (!sup) return fail('اكتب اسم المورد للشراء بالآجل.');
        var vat = k === 925 && !foreign ? r2(price * s.settings.vat / (100 + s.settings.vat)) : 0, net = r2(price - vat), cur = foreign && P.CUR[o.currency] ? o.currency : 'SAR', rate = cur === 'SAR' ? 1 : (num0(o.rate) > 0 ? num0(o.rate) : P.CUR[cur][1]);
        var c = P.create(s, { supplier: sup, kind: 'stones', lines: [{ desc: 'فضة ' + k, qty: g, price: Math.max(0.0001, r4(net / g)) }], terms: o.terms, noDraft: true }); if (c.error) return c; var po = c.po, ps = P.st(s);
        po.kind = 'silver'; po.origin = foreign ? 'foreign' : 'local'; po.currency = cur; po.rate = rate; po.shipVat = 'zero'; po.silver = k;
        ps.piSeq += 1; var pi = 'PI-' + ('000' + ps.piSeq).slice(-3), n0 = s.book.je.length, pur0 = s.inv.pur.length, gfc = r2(price / rate);
        acc.post(s.book, 'شراء فضة ' + k + ' (' + g + ' جم) بالآجل من ' + sup + ' · ' + po.id + ' / ' + pi, 'AG', [{ a: '1208', w: 0, s: net }, { a: '1301', w: 0, s: vat }, { a: '2101', w: 0, s: -price }]);
        S.inv.logInput(s, 'AG', 'شراء فضة ' + k + ' بالآجل', net, vat, 'silver');
        po.lines[0].recv = po.lines[0].qty; ps.ev = (ps.ev || 0) + 1;
        po.receipts.push({ shipVat: 'zero', id: pi, date: s.inv.date, rows: [{ li: 0, qty: g, karat: 0, desc: 'فضة ' + k, landed: net, shipZ: 0 }], method: 'value', ship: 0, disc: 0, landed: net, base: net, vat: vat, rc: 0, gross: price, gfc: gfc, rate: rate, cur: cur, fcBase: r2(net / rate), shipFc: 0, discFc: 0, due: P.daysFrom(s.inv.date, P.TERMS[po.terms][1]), n: ps.ev, je: [n0 + 1, s.book.je.length], jeFrom: n0, jeTo: s.book.je.length, logs: { p0: pur0, p1: s.inv.pur.length, c0: 0, c1: 0 }, invNo: String(o.invNo || '').trim(), invDate: '' });
        po.invFc = gfc; po.bookLeft = price;
        var d = [{ reg: 'ag', key: k, dg: g, dc: net }]; apply(s, d, 1);
        return { rec: rec(s, { type: 'agbuy', text: 'شراء فضة ' + k + ' بالآجل من ' + sup + ' (' + (foreign ? 'مورد أجنبي' : 'مورد محلي') + '): ' + g + ' جم بمبلغ ' + price.toFixed(2) + (vat ? ' (شامل ضريبة ' + vat.toFixed(2) + ')' : ' (0%)') + ' · ' + po.id, deltas: d, jeFrom: n0, jeTo: s.book.je.length, pur: [pur0, s.inv.pur.length], po: po.id, pi: pi, credit: true }), po: po };
    }
    function num0(x) { x = Number(x); return isFinite(x) ? x : 0; }
    function agBuy(s, o) {
        var k = Number(o.purity); if (k !== 999 && k !== 925) return fail('اختر العيار 999 أو 925.');
        var g = r4(o.grams || 0), price = r2(o.total || 0); if (!(g > 0) || !(price > 0)) return fail('اكتب الوزن والمبلغ المدفوع.');
        var foreign = o.origin === 'foreign', pay = o.pay === 'credit' || o.pay === 'cash' ? o.pay : (foreign ? 'credit' : 'cash');
        if (pay === 'credit') return agBuyCredit(s, o, k, g, price, foreign);
        if (price > bal(s, '1101') + 0.005) return fail('رصيد النقدية لا يكفي.');
        var vat = k === 925 && !foreign ? r2(price * s.settings.vat / (100 + s.settings.vat)) : 0, net = r2(price - vat), n0 = s.book.je.length, pur0 = s.inv.pur.length;
        acc.post(s.book, 'شراء فضة ' + k + ' (' + g + ' جم)', 'AG', [{ a: '1208', w: 0, s: net }, { a: '1301', w: 0, s: vat }, { a: '1101', w: 0, s: -price }]);
        S.inv.logInput(s, 'AG', 'شراء فضة ' + k, net, vat, 'silver');
        var d = [{ reg: 'ag', key: k, dg: g, dc: net }]; apply(s, d, 1);
        return { rec: rec(s, { type: 'agbuy', text: 'شراء فضة ' + k + ': ' + g + ' جم بمبلغ ' + price.toFixed(2) + (vat ? ' (شامل ضريبة ' + vat.toFixed(2) + ')' : ' (0%)'), deltas: d, jeFrom: n0, jeTo: s.book.je.length, pur: [pur0, s.inv.pur.length] }) };
    }
    function agSell(s, o) {
        var k = Number(o.purity); if (k !== 999 && k !== 925) return fail('اختر العيار 999 أو 925.');
        var g = r4(o.grams || 0), price = r2(o.total || 0), a = st(s).ag[k]; if (!(g > 0) || !(price > 0)) return fail('اكتب الوزن وثمن البيع (شامل الضريبة لعيار 925).');
        if (g > a.g + 0.00005) return fail('مخزون فضة ' + k + ' هو ' + a.g + ' جم فقط.');
        var cost = g >= a.g - 0.00005 ? a.cost : r2(a.cost * g / a.g), vat = k === 925 ? r2(price * s.settings.vat / (100 + s.settings.vat)) : 0, net = r2(price - vat), n0 = s.book.je.length;
        acc.post(s.book, 'بيع فضة ' + k + ' (' + g + ' جم) نقدا', 'AGS', [{ a: '1101', w: 0, s: price }, { a: '4103', w: 0, s: -net }, { a: '2201', w: 0, s: -vat }, { a: '5102', w: 0, s: cost }, { a: '1208', w: 0, s: -cost }]);
        s.inv.oth = s.inv.oth || []; s.inv.oth.push({ ref: 'AGS', label: 'بيع فضة ' + k, base: net, vat: vat, zero: k === 999 });
        var d = [{ reg: 'ag', key: k, dg: -g, dc: -cost }]; apply(s, d, 1);
        return { rec: rec(s, { type: 'agsell', text: 'بيع فضة ' + k + ': ' + g + ' جم بمبلغ ' + price.toFixed(2) + ' (تكلفة ' + cost.toFixed(2) + ')', deltas: d, jeFrom: n0, jeTo: s.book.je.length, oth: s.inv.oth.length - 1 }) };
    }
    function agCount(s, o) {
        var d = [], rows = [], tot = 0, n0 = s.book.je.length;
        [999, 925].forEach(function (k) { var v = o.counts && o.counts[k]; if (v === '' || v == null || isNaN(Number(v))) return; var a = st(s).ag[k], cnt = r4(Number(v)); if (cnt < 0) return; var diff = r4(cnt - a.g); if (Math.abs(diff) < 0.00005) return; var unit = a.g > 0 ? a.cost / a.g : 0, val = cnt <= 0 ? -a.cost : r2(unit * diff); rows.push({ k: k, book: a.g, counted: cnt, diff: diff, val: val }); d.push({ reg: 'ag', key: k, dg: diff, dc: val }); tot = r2(tot + val); });
        if (!rows.length) return fail('لا فروق: اكتب الوزن الفعلي لعيار به فرق.');
        apply(s, d, 1); if (!negOk(s)) { apply(s, d, -1); return fail('الفرق يجعل الرصيد سالبا.'); }
        acc.post(s.book, 'فروقات جرد الفضة', 'AGC', [{ a: '5108', w: 0, s: -tot }, { a: '1208', w: 0, s: tot }]);
        return { rec: rec(s, { type: 'agcount', text: 'جرد فضة: ' + rows.map(function (r) { return r.k + ' ' + (r.diff > 0 ? '+' : '') + r.diff + ' جم'; }).join('، '), deltas: d, jeFrom: n0, jeTo: s.book.je.length, rows: rows, total: tot }) };
    }
    function reverse(s, id) {
        var P = st(s), r = null; P.recs.forEach(function (x) { if (x.id === id) r = x; }); if (!r) return fail('المستند غير موجود.'); if (r.reversed) return fail('معكوس بالفعل.');
        if (r.type === 'lot') { var l = lot(s, r.lot); if (Math.abs(l.rCar - l.carats) > 0.00005 || P.recs.some(function (x) { return !x.reversed && x.deltas.some(function (d) { return d.key === l.id; }); })) return fail('على الدفعة حركات. اعكسها أولا.'); P.lots.splice(P.lots.indexOf(l), 1); r.reversed = true; return { rec: r }; }
        var rpo = null; if (r.po) { rpo = S.po.st(s).list.filter(function (x) { return x.id === r.po; })[0]; if (rpo && (rpo.pays.some(function (x) { return !x.reversed; }) || (rpo.apps || []).some(function (x) { return !x.reversed; }) || (rpo.adv || []).some(function (x) { return x.sarLeft !== x.sar && x.sar != null; }))) return fail('على شراء الفضة بالآجل سداد أو تسوية. اعكسها أولا من سداد الموردين.'); }
        apply(s, r.deltas, -1); if (!negOk(s)) { apply(s, r.deltas, 1); return fail('العكس يجعل رصيدا سالبا (توجد حركات لاحقة). اعكسها أولا.'); }
        for (var j = r.jeFrom; j < r.jeTo; j++) { var e = s.book.je[j]; acc.post(s.book, 'عكس قيد J' + e.n + ': ' + e.desc, r.id, e.lines.map(function (q) { return { a: q.a, w: -q.w, s: -q.s }; })); }
        if (r.type === 'issue') { var w = woFind(s, r.wo); if (w) { if (S.m1) w.stones = r2(w.stones - r.amt); (w.sarWip != null) ? w.sarWip = r2(w.sarWip - r.amt) : w.wipSar = r2(w.wipSar - r.amt); } }
        if (r.pur) for (var k = r.pur[0]; k < r.pur[1]; k++) { var y = s.inv.pur[k]; s.inv.pur.push({ ref: y.ref, label: 'عكس: ' + y.label, base: -y.base, vat: -y.vat, kind: y.kind }); }
        if (r.oth != null) { var z = s.inv.oth[r.oth]; s.inv.oth.push({ ref: z.ref, label: 'عكس: ' + z.label, base: -z.base, vat: -z.vat, zero: z.zero }); }
        if (rpo) { rpo.cancelled = true; rpo.invFc = 0; rpo.bookLeft = 0; rpo.receipts.forEach(function (x) { x.reversed = true; }); }
        r.reversed = true; return { rec: r };
    }
    function checks(s) {
        return [{ ok: lotsCost(s) <= bal(s, '1205') + 0.02, label: 'قيمة دفعات الأحجار (' + U.sar(lotsCost(s)) + ') لا تتجاوز 1205 (' + U.sar(bal(s, '1205')) + ')' },
            { ok: Math.abs(agCost(s) - bal(s, '1208')) < 0.02, label: 'مخزون الفضة 1208 (' + U.sar(bal(s, '1208')) + ') = قيمة سجل الفضة (' + U.sar(agCost(s)) + ')' }];
    }
    function tab(ctx, s) {
        var ui = ctx.ui, sec = U.section('الأحجار والفضة'), dr = S.ops.dr, P = st(s);
        if (ui._ss) { sec.appendChild(h('div', { class: 'gs-msg ' + (ui._ss.bad ? 'gs-err' : 'gs-ok'), role: 'status' }, ui._ss.t)); ui._ss = null; }
        function fb() { return h('div', { class: 'gs-msg', role: 'status' }); }
        function go(kind, args, box, what, after) { var r = dr.submit(s, kind, args); if (r.error) { U.setMsg(box, r.error, true); return; } if (after) after(); ui._ss = { t: r.draft ? dr.msgDraft(r, what) : 'تم: ' + what + '.' }; ctx.refresh(); }
        function lbl(on, a) { return dr.on(s) ? a + ' كقيد أولي' : a; }
        sec.appendChild(U.note('الأحجار: قيمة 1205 من أوامر الشراء ' + M(bal(s, '1205')) + ' ريال، موزع منها على دفعات ' + M(lotsCost(s)) + '، وغير الموزع ' + M(unalloc(s)) + '. الفضة: 999 بدون ضريبة، و925 الثمن شامل 15%.'));
        // أحجار: دفعة
        var f = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'دفعة أحجار جديدة (من القيمة غير الموزعة)')); var b1 = fb();
        f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'slD', 'الوصف', { text: true }), U.field(ui, 'slP', 'عدد القطع')));
        f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'slC', 'القيراط الإجمالي'), U.field(ui, 'slV', 'التكلفة (ريال)')));
        f.appendChild(b1); f.appendChild(U.btn('سجّل الدفعة (بلا قيد: توزيع قيمة 1205)', function () { var r = addLot(s, { desc: ui.slD, pieces: num(ui.slP), carats: num(ui.slC), cost: num(ui.slV) }); if (r.error) { U.setMsg(b1, r.error, true); return; } ui.slD = ''; ui.slC = ''; ui.slV = ''; ui.slP = ''; ui._ss = { t: 'سُجلت الدفعة ' + r.lot.id + ' (توزيع داخل 1205 بلا قيد جديد).' }; ctx.refresh(); }));
        sec.appendChild(f);
        // صرف
        var open = woList(s).filter(function (w) { return w.status === 'open' && (!S.m1 || w.div === 'MO'); }), live = P.lots.filter(function (l) { return l.rCar > 0.00005; });
        if (live.length && open.length) {
            var g = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'صرف أحجار لأمر تشغيل')); var b2 = fb();
            if (!lot(s, ui.siL) || lot(s, ui.siL).rCar <= 0) ui.siL = live[0].id; if (!woFind(s, ui.siW)) ui.siW = open[0].id;
            g.appendChild(h('div', { class: 'gs-pair' }, U.select(ui, 'siL', 'الدفعة', live.map(function (l) { return [l.id, l.id + ' ' + l.desc + ' · متبقي ' + l.rCar + ' قيراط']; })), U.select(ui, 'siW', 'أمر التشغيل', open.map(function (w) { return [w.id, w.id + ' ' + (w.desc || w.name)]; }))));
            g.appendChild(U.field(ui, 'siC', 'القيراط المصروف'));
            g.appendChild(U.live(function () { var l = lot(s, ui.siL), c = num(ui.siC); return U.note(l && c > 0 ? 'قيمة الصرف ' + M(c >= l.rCar ? l.rCost : l.rCost * c / l.rCar) + ' ريال (متوسط ' + M(l.rCost / l.rCar) + ' للقيراط): مدين الأمر تحت التشغيل / دائن 1205' : 'اكتب القيراط.'); }));
            g.appendChild(b2); g.appendChild(U.btn(lbl(0, 'اصرف الأحجار'), function () { go('stissue', { lot: ui.siL, wo: ui.siW, carats: num(ui.siC) }, b2, 'صرف الأحجار', function () { ui.siC = ''; }); }));
            sec.appendChild(g);
        }
        // جرد أحجار
        if (live.length) {
            var c = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'جرد الأحجار (القيراط الفعلي لكل دفعة)')); var b3 = fb();
            live.forEach(function (l) { c.appendChild(U.field(ui, 'sc_' + l.id, l.id + ' ' + l.desc + ' · الدفاتر ' + l.rCar + ' قيراط · الفعلي')); });
            c.appendChild(b3); c.appendChild(U.btn(lbl(0, 'سجّل جرد الأحجار'), function () { var cn = {}; live.forEach(function (l) { cn[l.id] = ui['sc_' + l.id]; }); go('stcount', { counts: cn }, b3, 'جرد الأحجار', function () { live.forEach(function (l) { ui['sc_' + l.id] = ''; }); }); }));
            sec.appendChild(c);
        }
        var T = h('table', { class: 'rpt-t' }, h('thead', null, h('tr', null, ['الدفعة', 'الوصف', 'القطع', 'القيراط الأصلي', 'المتبقي', 'التكلفة الأصلية', 'القيمة المتبقية', 'تكلفة القيراط'].map(function (x) { return h('th', null, x); }))), h('tbody', null, P.lots.map(function (l) { return h('tr', null, [l.id, l.desc, l.pieces, l.carats, l.rCar, M(l.cost), M(l.rCost), l.rCar > 0 ? M(l.rCost / l.rCar) : '-'].map(function (x) { return h('td', null, String(x)); })); })));
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'سجل الأحجار')); sec.appendChild(P.lots.length ? T : U.note('لا توجد دفعات.')); if (P.lots.length) sec.appendChild(U.exportBtn(function () { return T; }, 'سجل الأحجار'));
        // فضة
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'مخزون الفضة'));
        var buyf = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'شراء فضة (نقدا أو بالآجل من مورد)')); var b4 = fb(); if (!ui.agK) ui.agK = '999';
        buyf.appendChild(h('div', { class: 'gs-pair' }, U.select(ui, 'agK', 'العيار', [['999', '999 (0%)'], ['925', '925 (15% شامل)']]), U.field(ui, 'agG', 'الوزن (جم)')));
        buyf.appendChild(U.field(ui, 'agT', 'المبلغ الإجمالي (ريال، شامل الضريبة لعيار 925)'));
        buyf.appendChild(U.live(function () { var k = Number(ui.agK), t = num(ui.agT), v = k === 925 ? t * s.settings.vat / (100 + s.settings.vat) : 0; return U.note(t > 0 ? 'الصافي ' + M(t - v) + ' والضريبة ' + M(v) : 'اكتب المبلغ.'); }));
        if (ui.agO == null) ui.agO = 'local'; if (ui.agP == null) ui.agP = 'cash'; if (ui.agS == null) ui.agS = ''; if (ui.agTm == null) ui.agTm = 'cod';
        var selO = U.select(ui, 'agO', 'مصدر الفضة', [['local', 'مورد محلي'], ['foreign', 'مورد أجنبي (الافتراضي: بالآجل على حساب المورد)']]); selO.querySelector('select').addEventListener('change', function () { ui.agP = ui.agO === 'foreign' ? 'credit' : 'cash'; ctx.refresh(); });
        buyf.appendChild(selO);
        buyf.appendChild(U.select(ui, 'agP', 'طريقة الدفع', [['cash', 'نقدا (الافتراضي للمحلي)'], ['credit', 'بالآجل على حساب المورد 2101 (الافتراضي للأجنبي)']]));
        if (ui.agP === 'credit') buyf.appendChild(h('div', { class: 'gs-pair' }, S.ops.pt.supCombo(ctx, s, ui, 'agS', 'المورد (اضغط للقائمة أو ابحث)'), U.select(ui, 'agTm', 'شروط الدفع', Object.keys(S.po.TERMS).map(function (t) { return [t, S.po.TERMS[t][0] || t]; }))));
        if (ui.agP !== 'credit') buyf.appendChild(S.ops.tr.bankSel(ui, 'agBk', s, 'ادفع من (الصندوق أو البنك)'));
        buyf.appendChild(b4);
        buyf.appendChild(U.btn(lbl(0, 'شراء فضة'), function () { go('agbuy', { bank: ui.agP === 'credit' ? '' : ui.agBk, purity: ui.agK, grams: num(ui.agG), total: num(ui.agT), origin: ui.agO, pay: ui.agP, supplier: ui.agS, terms: ui.agTm }, b4, 'شراء الفضة', function () { ui.agG = ''; ui.agT = ''; }); }));
        buyf.appendChild(U.note('بيع الفضة يتم من شاشة الفواتير (فاتورة مبيعات برقم وQR، 999 بدون ضريبة و925 المشغول 15% شامل).'));
        sec.appendChild(buyf);
        var ac = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'جرد الفضة (الوزن الفعلي)')); var b5 = fb();
        ac.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'ac999', '999 · الدفاتر ' + P.ag[999].g + ' جم · الفعلي'), U.field(ui, 'ac925', '925 · الدفاتر ' + P.ag[925].g + ' جم · الفعلي'))); ac.appendChild(b5);
        ac.appendChild(U.btn(lbl(0, 'سجّل جرد الفضة'), function () { go('agcount', { counts: { 999: ui.ac999, 925: ui.ac925 } }, b5, 'جرد الفضة', function () { ui.ac999 = ''; ui.ac925 = ''; }); })); sec.appendChild(ac);
        var AT = h('table', { class: 'rpt-t' }, h('thead', null, h('tr', null, ['العيار', 'الجرامات', 'القيمة (ريال)', 'متوسط الجرام'].map(function (x) { return h('th', null, x); }))), h('tbody', null, [999, 925].map(function (k) { var a = P.ag[k]; return h('tr', null, [k, N(a.g, 3), M(a.cost), a.g > 0 ? M(a.cost / a.g) : '-'].map(function (x) { return h('td', null, String(x)); })); })));
        sec.appendChild(AT); sec.appendChild(U.exportBtn(function () { return AT; }, 'مخزون الفضة'));
        // سجل الحركات
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'سجل الحركات'));
        if (!P.recs.length) sec.appendChild(U.note('لا حركات.'));
        else {
            var RT = h('table', { class: 'rpt-t' }, h('thead', null, h('tr', null, ['المستند', 'التاريخ', 'البيان', 'الحالة'].map(function (x) { return h('th', null, x); }))), h('tbody', null, P.recs.map(function (r) { return h('tr', null, [r.id, r.date, r.text, r.reversed ? 'معكوس' : 'مرحّل'].map(function (x) { return h('td', null, String(x)); })); })));
            sec.appendChild(RT); sec.appendChild(U.exportBtn(function () { return RT; }, 'حركات الأحجار والفضة'));
            P.recs.filter(function (r) { return !r.reversed; }).slice(-8).forEach(function (r) { sec.appendChild(U.btn('اعكس ' + r.id, function () { var x = reverse(s, r.id); ui._ss = x.error ? { t: x.error, bad: true } : { t: 'عُكس ' + r.id + '.' }; ctx.refresh(); }, 'secondary')); });
        }
        return sec;
    }
    // سحب أحجار من دفعة بمتوسط تكلفتها لغرض آخر غير أوامر التشغيل (مثل تعديل قطعة فرع). القيد يرحّله المستدعي. العكس بـ reverse(recId)
    function take(s, lotId, carats, text) {
        var l = lot(s, lotId); if (!l) return fail('اختر دفعة الأحجار.'); var car = r4(carats || 0); if (!(car > 0)) return fail('اكتب القيراط.'); if (car > l.rCar + 0.00005) return fail('المتبقي في الدفعة ' + l.id + ' هو ' + l.rCar + ' قيراط.');
        var amt = car >= l.rCar - 0.00005 ? l.rCost : r2(l.rCost * car / l.rCar), d = [{ reg: 'lot', key: l.id, dg: -car, dc: -amt }]; apply(s, d, 1);
        return { amt: amt, rec: rec(s, { type: 'take', text: text || ('سحب ' + car + ' قيراط من ' + l.id), deltas: d }), lot: l };
    }
    S.ops.ss = { take: take, addLot: addLot, stIssue: stIssue, stCount: stCount, agBuy: agBuy, agSell: agSell, agCount: agCount, reverse: reverse, checks: checks, tab: tab, st: st, unalloc: unalloc, lot: lot };
    if (S.ops.dr) { var R = S.ops.dr.register; R('stissue', 'صرف أحجار لأمر', stIssue); R('stcount', 'جرد أحجار', stCount); R('agbuy', 'شراء فضة', agBuy); R('agsell', 'بيع فضة', agSell); R('agcount', 'جرد فضة', agCount); }
})();
