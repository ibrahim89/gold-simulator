/* stockrep.js: تقارير المخزون (المخزون المتاح، تقييم المخزون، حسب الموقع، حركة القطع، الحد الأدنى والراكد، قائمة الكتالوج).
 * تقرأ فقط من سجلات النظام ولا تنشئ قيودا. كل تقرير: مرشحات + زر بحث + تصدير Excel + طباعة. مشترك بين المحاكيين. */
(function () {
    'use strict';
    var S = window.Sim; S.ops = S.ops || {};
    var acc = S.acc, U = S.ui, r2 = acc.r2, r4 = acc.r4, h = U.h, M = U.M, N = U.N;
    function mod() { return S.m1 || S.m2; }
    var NOT_AVAIL = { 'مباع': 1, 'مفككة': 1, 'ملغاة': 1 };
    function rate(s, k) { return S.ops.mk && S.ops.mk.rate ? S.ops.mk.rate(s, k) : (s.settings && s.settings.price24 ? s.settings.price24 * k / 24 : 0); }
    function maxDate(a) { var m = ''; a.forEach(function (x) { if (x && x > m) m = x; }); return m; }
    // صفوف المخزون الموحدة من كل المصادر
    function rows(s) {
        var m = mod(), ad = m.invAdapter, out = [], c24 = 0;
        try { c24 = ad.stock(s, 24).cost24; } catch (e) { c24 = 0; }
        Object.keys(s.stock || {}).forEach(function (k) {
            var g = s.stock[k] || 0; if (Math.abs(g) < 0.00005) return; k = Number(k);
            var pure = r4(m.pure(g, k)), cost = r2(pure * c24);
            out.push({ kind: 'ذهب خام / مكسور (مخزون بالعيار)', code: 'عيار ' + k, desc: 'رصيد الخزنة بالعيار ' + k, karat: k, loc: 'الخزنة', status: 'متاح', qty: '', weight: r4(g), goldW: r4(g), pure: pure, cost: cost, mkt: r2(g * rate(s, k)), date: '' });
        });
        ad.items(s).forEach(function (i) {
            out.push({ kind: 'منتج تام الصنع (أمر تشغيل)', code: i.id, desc: i.desc, karat: i.karat, loc: 'المصنع', status: 'متاح', qty: i.pieces, weight: i.weight, goldW: i.weight, pure: r4(i.p24 || 0), cost: r2(i.cost || 0), mkt: r2((i.weight || 0) * rate(s, i.karat)), date: '' });
        });
        (S.ops.ic ? S.ops.ic.cards(s) : []).forEach(function (c) {
            var avail = !NOT_AVAIL[c.status];
            out.push({ kind: c.src && c.src.indexOf('طلبية') >= 0 ? 'صنف من طلبية فرع' : 'قطعة مستلمة من فرع', code: c.key, desc: c.desc, karat: c.karat || 0, loc: avail ? c.loc : (c.status === 'مباع' ? 'مباع' : '-'), status: c.status, qty: 1, weight: c.weight || 0, goldW: c.goldW || c.weight || 0, pure: c.karat ? r4((c.goldW || c.weight || 0) * c.karat / 24) : 0, cost: r2(c.cost || 0), mkt: c.karat ? r2((c.goldW || c.weight || 0) * rate(s, c.karat)) : r2(c.cost || 0), date: maxDate((c.ev || []).map(function (e) { return e.date; })), avail: avail });
        });
        var P = S.ops.ss ? S.ops.ss.st(s) : null;
        if (P) {
            [999, 925].forEach(function (k) { var a = P.ag[k]; if (!a || Math.abs(a.g) < 0.00005) return; out.push({ kind: 'فضة', code: 'فضة ' + k, desc: 'رصيد الفضة عيار ' + k, karat: 0, loc: 'الخزنة', status: 'متاح', qty: '', weight: r4(a.g), goldW: 0, pure: 0, cost: r2(a.cost), mkt: r2(a.cost), date: '' }); });
            P.lots.forEach(function (l) { if (l.rCar <= 0.00005) return; out.push({ kind: 'أحجار (دفعة)', code: l.id, desc: l.desc, karat: 0, loc: 'الخزنة', status: 'متاح', qty: l.pieces, weight: '', carats: l.rCar, goldW: 0, pure: 0, cost: r2(l.rCost), mkt: r2(l.rCost), date: '' }); });
        }
        out.forEach(function (r) { if (r.avail === undefined) r.avail = !NOT_AVAIL[r.status]; });
        return out;
    }
    function uniq(a) { var o = {}, r = []; a.forEach(function (x) { if (x !== '' && x != null && !o[x]) { o[x] = 1; r.push(x); } }); return r; }
    function opts(first, list) { return [first].concat(uniq(list).map(function (x) { return [String(x), String(x)]; })); }
    function sel(ui, key, label, o) { if (ui[key] == null) ui[key] = o[0][0]; return U.select(ui, key, label, o); }
    function apply(all, ui) {
        var q = String(ui.skQ || '').trim().toLowerCase();
        return all.filter(function (r) {
            if (ui.skLoc && ui.skLoc !== 'all' && r.loc !== ui.skLoc) return false;
            if (ui.skKind && ui.skKind !== 'all' && r.kind !== ui.skKind) return false;
            if (ui.skKar && ui.skKar !== 'all' && String(r.karat || '') !== ui.skKar) return false;
            var st = ui.skSt || 'avail'; if (st === 'avail' && !r.avail) return false; if (st !== 'avail' && st !== 'all' && r.status !== st) return false;
            if (q && [r.code, r.desc, r.kind, r.loc].join(' ').toLowerCase().indexOf(q) < 0) return false;
            return true;
        });
    }
    function filters(s, ui, all, withStatus) {
        var f = h('div', { class: 'gs-form' }), a = h('div', { class: 'gs-pair' }), b = h('div', { class: 'gs-pair' });
        a.appendChild(sel(ui, 'skLoc', 'الفرع / الموقع', opts(['all', 'الكل'], all.map(function (r) { return r.loc; }))));
        a.appendChild(sel(ui, 'skKind', 'نوع الصنف', opts(['all', 'الكل'], all.map(function (r) { return r.kind; }))));
        b.appendChild(sel(ui, 'skKar', 'العيار', opts(['all', 'الكل'], all.map(function (r) { return r.karat ? String(r.karat) : ''; }))));
        if (withStatus) b.appendChild(sel(ui, 'skSt', 'الحالة', [['avail', 'المتاح فقط'], ['all', 'الكل (يشمل المباع والمفكك)']].concat(uniq(all.map(function (r) { return r.status; })).map(function (x) { return [x, x]; }))));
        f.appendChild(a); f.appendChild(b); f.appendChild(U.field(ui, 'skQ', 'بحث بالكود أو الوصف', { text: true })); return f;
    }
    function table(head, body, total) {
        var t = h('table', { class: 'rpt-t' }, h('thead', null, h('tr', null, head.map(function (x) { return h('th', null, x); }))), h('tbody', null, body.map(function (r) { return h('tr', null, r.map(function (x) { return h('td', null, x == null ? '' : String(x)); })); }), total ? h('tr', { class: 'rpt-total' }, total.map(function (x) { return h('td', null, x == null ? '' : String(x)); })) : null));
        return t;
    }
    function wrap(title, content, note) { var box = h('div', { class: 'vc-doc rpt-doc' }, h('h3', { class: 'gs-sub' }, title), content); if (note) box.appendChild(U.note(note)); return h('div', null, box, U.exportBtn(function () { return box; }, title)); }
    function sum(a, f) { var t = 0; a.forEach(function (r) { t += Number(f(r)) || 0; }); return t; }
    var KEYS = ['skLoc', 'skKind', 'skKar', 'skSt', 'skQ'];

    function tabAvail(ctx, s) {
        var ui = ctx.ui, sec = U.section('المخزون المتاح'), all = rows(s); sec.appendChild(S.ops.ic.emptyBox(ctx, s));
        sec.appendChild(U.note('كل ما في المخزون الآن: ذهب الخزنة بالعيار، المنتجات التامة، القطع والأصناف في المصنع وعند الفروع، الفضة ودفعات الأحجار. اختر المرشحات ثم "بحث".'));
        sec.appendChild(filters(s, ui, all, true));
        sec.appendChild(U.liveQ(ui, 'sk1', KEYS, function () {
            var R = apply(rows(s), ui);
            if (!R.length) return U.note('لا توجد أصناف بهذه المرشحات.');
            var body = R.map(function (r) { return [r.kind, r.code, r.desc, r.karat || '-', r.loc, r.status, r.qty === '' ? '' : r.qty, r.weight === '' ? (r.carats != null ? N(r.carats, 3) + ' قيراط' : '') : N(r.weight, 3), r.pure ? N(r.pure, 3) : '', M(r.cost)]; });
            return wrap('المخزون المتاح', table(['النوع', 'الكود', 'الوصف', 'العيار', 'الفرع / الموقع', 'الحالة', 'العدد', 'الوزن (جم)', 'الذهب الخالص (جم)', 'قيمة التكلفة'], body, ['الإجمالي (' + R.length + ' بندا)', '', '', '', '', '', sum(R, function (r) { return r.qty; }), N(sum(R, function (r) { return r.weight; }), 3), N(sum(R, function (r) { return r.pure; }), 3), M(r2(sum(R, function (r) { return r.cost; })))]), 'الوزن الإجمالي يجمع الذهب والفضة بالجرام. الأحجار بالقيراط ولا تدخل في مجموع الوزن.');
        }));
        return sec;
    }
    function tabVal(ctx, s) {
        var ui = ctx.ui, sec = U.section('تقييم المخزون'), all = rows(s); sec.appendChild(S.ops.ic.emptyBox(ctx, s));
        sec.appendChild(U.note('تقييم المخزون المتاح بالتكلفة الدفترية، وبسعر السوق الحالي للذهب (وزن الذهب × سعر جرام العيار من شاشة سعر الذهب اليوم). الفضة والأحجار بالتكلفة فقط.'));
        sec.appendChild(filters(s, ui, all, false));
        sec.appendChild(U.liveQ(ui, 'sk2', KEYS, function () {
            var R = apply(rows(s).filter(function (r) { return r.avail; }), { skLoc: ui.skLoc, skKind: ui.skKind, skKar: ui.skKar, skSt: 'avail', skQ: ui.skQ });
            if (!R.length) return U.note('لا توجد أصناف بهذه المرشحات.');
            var g = {}, order = []; R.forEach(function (r) { var k = r.kind + '|' + (r.karat || 0); if (!g[k]) { g[k] = { kind: r.kind, karat: r.karat, n: 0, w: 0, pure: 0, cost: 0, mkt: 0 }; order.push(k); } var x = g[k]; x.n += Number(r.qty) || 0; x.w += Number(r.weight) || 0; x.pure += r.pure || 0; x.cost += r.cost; x.mkt += r.mkt || 0; });
            var T = { n: 0, w: 0, pure: 0, cost: 0, mkt: 0 }; order.forEach(function (k) { ['n', 'w', 'pure', 'cost', 'mkt'].forEach(function (f) { T[f] += g[k][f]; }); });
            return wrap('تقييم المخزون', table(['النوع', 'العيار', 'العدد', 'الوزن (جم)', 'الذهب الخالص (جم)', 'التكلفة الدفترية', 'قيمة السوق', 'الفرق (سوق - تكلفة)'], order.map(function (k) { var x = g[k]; return [x.kind, x.karat || '-', x.n || '', N(x.w, 3), x.pure ? N(x.pure, 3) : '', M(r2(x.cost)), M(r2(x.mkt)), M(r2(x.mkt - x.cost))]; }), ['الإجمالي', '', T.n, N(T.w, 3), N(T.pure, 3), M(r2(T.cost)), M(r2(T.mkt)), M(r2(T.mkt - T.cost))]), 'قيمة السوق للذهب تقديرية بأسعار اليوم ولا تُقيَّد في الدفاتر. الدفاتر تُقيَّم بالتكلفة.');
        }));
        return sec;
    }
    function tabLoc(ctx, s) {
        var ui = ctx.ui, sec = U.section('المخزون حسب الموقع'), all = rows(s); sec.appendChild(S.ops.ic.emptyBox(ctx, s));
        sec.appendChild(U.note('أين يوجد المخزون: الخزنة، المصنع، وكل فرع، مع عدد القطع والوزن والتكلفة لكل نوع.'));
        sec.appendChild(filters(s, ui, all, false));
        sec.appendChild(U.liveQ(ui, 'sk3', KEYS, function () {
            var R = apply(rows(s).filter(function (r) { return r.avail; }), { skLoc: ui.skLoc, skKind: ui.skKind, skKar: ui.skKar, skSt: 'avail', skQ: ui.skQ });
            if (!R.length) return U.note('لا توجد أصناف بهذه المرشحات.');
            var g = {}, order = []; R.forEach(function (r) { var k = r.loc + '|' + r.kind; if (!g[k]) { g[k] = { loc: r.loc, kind: r.kind, n: 0, c: 0, w: 0, cost: 0 }; order.push(k); } var x = g[k]; x.n++; x.c += Number(r.qty) || 0; x.w += Number(r.weight) || 0; x.cost += r.cost; });
            order.sort(function (a, b) { return g[a].loc < g[b].loc ? -1 : g[a].loc > g[b].loc ? 1 : 0; });
            return wrap('المخزون حسب الموقع', table(['الفرع / الموقع', 'النوع', 'عدد البنود', 'عدد القطع', 'الوزن (جم)', 'التكلفة'], order.map(function (k) { var x = g[k]; return [x.loc, x.kind, x.n, x.c || '', N(x.w, 3), M(r2(x.cost))]; }), ['الإجمالي', '', sum(R, function () { return 1; }), sum(R, function (r) { return r.qty; }), N(sum(R, function (r) { return r.weight; }), 3), M(r2(sum(R, function (r) { return r.cost; })))]));
        }));
        return sec;
    }
    // حركة القطع والأصناف في فترة (من سجل حركة كل قطعة)
    function tabMovement(ctx, s) {
        var ui = ctx.ui, sec = U.section('حركة المخزون'), cards = S.ops.ic ? S.ops.ic.cards(s) : []; sec.appendChild(S.ops.ic.emptyBox(ctx, s));
        if (ui.smFrom == null) ui.smFrom = ''; if (ui.smTo == null) ui.smTo = ''; if (ui.smK == null) ui.smK = 'all';
        var kinds = []; cards.forEach(function (c) { (c.ev || []).forEach(function (e) { kinds.push(e.kind); }); });
        sec.appendChild(U.note('كل حركات القطع والأصناف (استلام، تصنيع، تعيين كود، تفكيك، تسليم للفرع، إرجاع، بيع) في الفترة. أرصدة ذهب الخزنة بالعيار هي رصيد فقط ولا يُحفظ لها سجل حركة بالجرام، فتجدها في تقرير المخزون المتاح وتقييم المخزون.'));
        sec.appendChild(h('div', { class: 'gs-form' }, h('div', { class: 'gs-pair' }, U.field(ui, 'smFrom', 'من تاريخ', { date: true }), U.field(ui, 'smTo', 'إلى تاريخ', { date: true })), h('div', { class: 'gs-pair' }, sel(ui, 'smK', 'نوع الحركة', opts(['all', 'الكل'], kinds)), U.field(ui, 'skQ', 'بحث بالكود أو الوصف', { text: true }))));
        sec.appendChild(U.liveQ(ui, 'sk4', ['smFrom', 'smTo', 'smK', 'skQ'], function () {
            var q = String(ui.skQ || '').trim().toLowerCase(), R = [];
            (S.ops.ic ? S.ops.ic.cards(s) : []).forEach(function (c) { (c.ev || []).forEach(function (e) {
                if (ui.smFrom && e.date < ui.smFrom) return; if (ui.smTo && e.date > ui.smTo) return; if (ui.smK !== 'all' && e.kind !== ui.smK) return;
                if (q && [c.key, c.desc, e.doc].join(' ').toLowerCase().indexOf(q) < 0) return;
                R.push([e.date, e.kind, e.doc, c.key, c.desc, c.karat || '-', e.from, e.to, M(e.val || 0)]);
            }); });
            R.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
            if (!R.length) return U.note('لا حركات بهذه المرشحات.');
            var cnt = {}; R.forEach(function (r) { cnt[r[1]] = (cnt[r[1]] || 0) + 1; });
            return wrap('حركة المخزون', table(['التاريخ', 'الحركة', 'المستند', 'كود الصنف', 'الوصف', 'العيار', 'من', 'إلى', 'القيمة'], R, ['عدد الحركات: ' + R.length + ' (' + Object.keys(cnt).map(function (k) { return k + ' ' + cnt[k]; }).join('، ') + ')', '', '', '', '', '', '', '', '']));
        }));
        return sec;
    }
    // الحد الأدنى (يحدده المستخدم لكل عيار ذهب خام) + الأصناف الراكدة (أيام منذ آخر حركة)
    function minSt(s) { var o = s.inv.ops; if (!o) o = s.inv.ops = {}; if (!o.minStock) o.minStock = {}; return o.minStock; }
    function daysBetween(a, b) { var d1 = Date.parse(a), d2 = Date.parse(b); return isNaN(d1) || isNaN(d2) ? null : Math.round((d2 - d1) / 864e5); }
    function tabMin(ctx, s) {
        var ui = ctx.ui, sec = U.section('الحد الأدنى والأصناف الراكدة'), MS = minSt(s);
        sec.appendChild(U.note('الحد الأدنى يكتبه المستخدم لكل عيار من ذهب الخزنة بالجرام (غير موجود في النظام قبل ذلك). الراكد: أي قطعة أو صنف متاح لم تتحرك منذ عدد الأيام المحدد.'));
        var f = h('div', { class: 'gs-form' }); f.appendChild(h('h4', { class: 'gs-h' }, 'الحد الأدنى لذهب الخزنة (جم إجمالي لكل عيار)'));
        [24, 22, 21, 18].forEach(function (k) { var key = 'mn' + k; if (ui[key] == null) ui[key] = MS[k] ? String(MS[k]) : ''; var fl = U.field(ui, key, 'عيار ' + k); fl.querySelector('input').addEventListener('input', function () { var v = Number(ui[key]); if (v > 0) MS[k] = v; else delete MS[k]; }); f.appendChild(fl); });
        sec.appendChild(f);
        if (ui.smDays == null) ui.smDays = '90';
        sec.appendChild(h('div', { class: 'gs-form' }, U.field(ui, 'smDays', 'الراكد: عدد الأيام منذ آخر حركة (أو أكثر)')));
        sec.appendChild(U.liveQ(ui, 'sk5', ['smDays', 'mn24', 'mn22', 'mn21', 'mn18'], function () {
            var box = h('div'), today = s.inv.date, days = Number(ui.smDays) || 0, lo = [], sl = [];
            [24, 22, 21, 18].forEach(function (k) { var min = MS[k]; if (!min) return; var g = s.stock[k] || 0; lo.push([k, N(g, 3), N(min, 3), N(g - min, 3), g < min ? 'تحت الحد الأدنى' : 'سليم']); });
            rows(s).forEach(function (r) { if (!r.avail || !r.date) return; var d = daysBetween(r.date, today); if (d != null && d >= days) sl.push([r.kind, r.code, r.desc, r.karat || '-', r.loc, r.date, d, M(r.cost)]); });
            sl.sort(function (a, b) { return b[6] - a[6]; });
            box.appendChild(h('h4', { class: 'gs-h' }, 'ذهب الخزنة مقابل الحد الأدنى')); box.appendChild(lo.length ? table(['العيار', 'الرصيد (جم)', 'الحد الأدنى (جم)', 'الفرق', 'الحالة'], lo) : U.note('لم يُحدد حد أدنى لأي عيار.'));
            box.appendChild(h('h4', { class: 'gs-h' }, 'الأصناف الراكدة (' + days + ' يوما فأكثر حتى ' + today + ')')); box.appendChild(sl.length ? table(['النوع', 'الكود', 'الوصف', 'العيار', 'الموقع', 'آخر حركة', 'أيام الركود', 'التكلفة'], sl, ['الإجمالي (' + sl.length + ')', '', '', '', '', '', '', M(r2(sl.reduce(function (t, r) { return t + (Number(String(r[7]).replace(/,/g, '')) || 0); }, 0)))]) : U.note('لا أصناف راكدة بهذا الشرط.'));
            box.appendChild(U.note('الركود محسوب للقطع وأصناف الفروع (لها تاريخ حركة). المنتجات التامة وأرصدة الذهب والفضة والأحجار لا تحمل تاريخ آخر حركة في النظام فلا تدخل في الراكد.'));
            return wrap('الحد الأدنى والأصناف الراكدة', box);
        }));
        return sec;
    }
    // قائمة الكتالوج كتقرير قابل للبحث والتصدير
    function tabCatList(ctx, s) {
        var ui = ctx.ui, sec = U.section('قائمة كتالوج الأصناف'), C = s.inv.catalog || [];
        if (ui.ctT == null) ui.ctT = 'all'; if (ui.ctK == null) ui.ctK = 'all';
        sec.appendChild(U.note('قائمة الأصناف بالوصف والنوع والعيار والوزن والسعر الحالي. تعديل الأسعار من شاشة "كتالوج الأصناف".'));
        sec.appendChild(h('div', { class: 'gs-form' }, h('div', { class: 'gs-pair' }, sel(ui, 'ctT', 'النوع', [['all', 'الكل'], ['labor', 'أجور التصنيع'], ['gold', 'الذهب'], ['silver', 'الفضة']]), sel(ui, 'ctK', 'العيار', opts(['all', 'الكل'], C.map(function (c) { return c.karat ? String(c.karat) : ''; })))), U.field(ui, 'skQ', 'بحث بالرقم أو الوصف', { text: true })));
        sec.appendChild(U.liveQ(ui, 'sk6', ['ctT', 'ctK', 'skQ'], function () {
            var q = String(ui.skQ || '').trim().toLowerCase(), TN = { labor: 'أجور تصنيع', gold: 'ذهب', silver: 'فضة' };
            var R = C.filter(function (c) { return (ui.ctT === 'all' || c.type === ui.ctT) && (ui.ctK === 'all' || String(c.karat || '') === ui.ctK) && (!q || [c.no, c.ar, c.en].join(' ').toLowerCase().indexOf(q) >= 0); });
            if (!R.length) return U.note('لا أصناف بهذه المرشحات.');
            return wrap('قائمة كتالوج الأصناف', table(['الرقم', 'الوصف', 'الوصف (إنجليزي)', 'النوع', 'العيار', 'الأساس', 'وزن القطعة (جم)', 'السعر الحالي'], R.map(function (c) { var p = c.priced === 'rate' ? (c.ovr > 0 ? c.ovr : r2((c.basis === 'piece' ? c.w : 1) * (s.inv.rates[c.rateKey] || 0))) : c.price; return [c.no, c.ar, c.en, TN[c.type] || c.type, c.karat || '-', c.basis === 'gram' ? 'بالجرام' : 'بالقطعة', c.w || '', M(p)]; }), ['الإجمالي: ' + R.length + ' صنفا', '', '', '', '', '', '', '']));
        }));
        return sec;
    }
    S.ops.sk = { rows: rows, tabAvail: tabAvail, tabVal: tabVal, tabLoc: tabLoc, tabMovement: tabMovement, tabMin: tabMin, tabCatList: tabCatList };
})();
