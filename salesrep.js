/* تقرير المبيعات: ثلاثة مستويات (إجمالي الفترة، تفصيل الفواتير، تفصيل أسطر الأصناف).
 * يقرأ من الفواتير والإشعارات الدائنة فقط ولا يُنشئ قيودا. الهامش = الصافي - التكلفة. */
(function () {
    var S = window.Sim; S.ops = S.ops || {};
    var acc = S.acc, U = S.ui, r2 = acc.r2, h = U.h, M = U.M;
    var LV = [['1', '1) إجمالي الفترة'], ['2', '2) تفصيل الفواتير'], ['3', '3) تفصيل أسطر الأصناف']];
    function branchOf(s, id) {
        if (!id || !S.ops.dm) return '';
        var d = S.ops.dm.st(s), res = '';
        (d.bor || []).forEach(function (b) { if (b.item && b.item.code === id) res = b.branch; });
        return res;
    }
    function missNote(l) {
        if (l.cost > 0 || !(l.net > 0)) return '';
        if (l.kind === 'labor' || l.svc) return 'خدمة أجور بلا تكلفة مادة';
        return 'التكلفة غير مسجلة';
    }
    function collect(s, f) {
        var rows = [], cn = {};
        (s.inv.notes || []).forEach(function (n) { if (n.reversed) return; var c = cn[n.orig] = cn[n.orig] || { net: 0, vat: 0, cost: 0, ids: [] }; c.net += n.net; c.vat += n.vat; c.ids.push(n.id); n.lines.forEach(function (l) { c.cost += l.cost || 0; }); });
        (s.inv.list || []).forEach(function (iv) {
            if (iv.reversed) return;
            if (f.from && iv.date < f.from) return; if (f.to && iv.date > f.to) return;
            if (f.cust && iv.cust !== f.cust) return;
            iv.lines.forEach(function (l, k) {
                var br = branchOf(s, l.id); if (f.branch && br !== f.branch) return;
                var disc = r2((l.ldisc || 0) + (l.ddisc || 0));
                rows.push({ inv: iv.id, date: iv.date, cust: iv.buyer.name, code: iv.buyer.code || '', type: iv.type, k: k, item: l.id || '', desc: l.desc, qty: l.pieces || 0, w: l.weight || 0, gross: l.gross, disc: disc, net: l.net, vat: l.vat, cost: l.cost || 0, branch: br, ret: !!l.returned, miss: missNote(l) });
            });
        });
        return { rows: rows, cn: cn };
    }
    function sum(rs) { var t = { gross: 0, disc: 0, net: 0, vat: 0, cost: 0, n: 0 }; rs.forEach(function (r) { t.gross += r.gross; t.disc += r.disc; t.net += r.net; t.vat += r.vat; t.cost += r.cost; t.n++; }); Object.keys(t).forEach(function (k) { t[k] = r2(t[k]); }); t.m = r2(t.net - t.cost); return t; }
    function th(c) { return h('thead', null, h('tr', null, c.map(function (x) { return h('th', null, x); }))); }
    function td(v, c) { return h('td', { class: c || '' }, String(v)); }
    function tab(ctx, s) {
        var ui = ctx.ui, sec = U.section('تقرير المبيعات');
        ['srF', 'srT', 'srB', 'srC'].forEach(function (k) { if (ui[k] == null) ui[k] = ''; }); if (!ui.srL) ui.srL = '1';
        sec.appendChild(U.note('المبيعات والخصم والصافي والضريبة والتكلفة والهامش (الصافي ناقص التكلفة) من الفواتير الصادرة، بثلاثة مستويات. الخصم يشمل خصم السطر وحصة السطر من خصم الفاتورة. الصافي قبل الضريبة. المرتجعات (الإشعارات الدائنة) تُعرض منفصلة. الفرع يُعرف للقطع الخارجة من طلبيات الفروع فقط، وباقي المبيعات بلا فرع.'));
        var customers = (s.inv.customers || []).map(function (c) { return [c.id, S.ops.pt ? S.ops.pt.cLabel(c) : c.name]; });
        var lv = U.select(ui, 'srL', 'المستوى', LV); lv.querySelector('select').addEventListener('change', function () { ctx.refresh(); });
        var f = h('div', { class: 'gs-form rpt-noprint' }, lv,
            h('div', { class: 'gs-pair' }, U.field(ui, 'srF', 'من تاريخ', { date: true }), U.field(ui, 'srT', 'إلى تاريخ', { date: true })),
            h('div', { class: 'gs-pair' }, U.branchSel(ui, 'srB', 'الفرع', s), U.combo(ui, 'srC', 'العميل (ابحث بالاسم أو الرقم أو الجوال)', [['', 'كل العملاء']].concat(customers))));
        sec.appendChild(f);
        sec.appendChild(U.liveQ(ui, 'sr', ['srL', 'srF', 'srT', 'srB', 'srC'], function () {
            var g = collect(s, { from: ui.srF, to: ui.srT, branch: ui.srB, cust: ui.srC }), rs = g.rows, box = h('div', { class: 'vc-doc rpt-doc' }), t = sum(rs);
            var miss = rs.filter(function (r) { return r.miss; });
            var rtn = { net: 0, vat: 0, cost: 0 }, seen = {};
            rs.forEach(function (r) { if (!seen[r.inv] && g.cn[r.inv]) { seen[r.inv] = 1; var c = g.cn[r.inv]; rtn.net += c.net; rtn.vat += c.vat; rtn.cost += c.cost; } });
            if (ui.srL === '1') {
                var byM = {}; rs.forEach(function (r) { var m = String(r.date).slice(0, 7); (byM[m] = byM[m] || []).push(r); });
                var head = ['البيان', 'المبيعات قبل الخصم', 'الخصم', 'الصافي', 'الضريبة', 'التكلفة', 'الهامش'];
                var body = Object.keys(byM).sort().map(function (m) { var x = sum(byM[m]); return h('tr', null, td('شهر ' + m), td(M(x.gross), 'n'), td(M(x.disc), 'n'), td(M(x.net), 'n'), td(M(x.vat), 'n'), td(M(x.cost), 'n'), td(M(x.m), 'n')); });
                body.push(h('tr', { class: 'rpt-total' }, td('إجمالي الفترة'), td(M(t.gross), 'n'), td(M(t.disc), 'n'), td(M(t.net), 'n'), td(M(t.vat), 'n'), td(M(t.cost), 'n'), td(M(t.m), 'n')));
                body.push(h('tr', null, td('مرتجعات الفواتير المعروضة (إشعارات دائنة)'), td(''), td(''), td('-' + M(rtn.net), 'n'), td('-' + M(rtn.vat), 'n'), td('-' + M(rtn.cost), 'n'), td('-' + M(r2(rtn.net - rtn.cost)), 'n')));
                body.push(h('tr', { class: 'rpt-total' }, td('الصافي بعد المرتجعات'), td(''), td(''), td(M(r2(t.net - rtn.net)), 'n'), td(M(r2(t.vat - rtn.vat)), 'n'), td(M(r2(t.cost - rtn.cost)), 'n'), td(M(r2(t.m - (rtn.net - rtn.cost))), 'n')));
                box.appendChild(h('table', { class: 'rpt-t' }, th(head), h('tbody', null, body)));
            } else if (ui.srL === '2') {
                var inv = {}, order = []; rs.forEach(function (r) { if (!inv[r.inv]) { inv[r.inv] = []; order.push(r.inv); } inv[r.inv].push(r); });
                var tb = order.map(function (id) { var a = inv[id], x = sum(a), c = g.cn[id], r0 = a[0]; return h('tr', null, td(id), td(r0.date), td(r0.code + (r0.code ? ' · ' : '') + r0.cust), td(a.length), td(M(x.gross), 'n'), td(M(x.disc), 'n'), td(M(x.net), 'n'), td(M(x.vat), 'n'), td(M(x.cost), 'n'), td(M(x.m), 'n'), td(c ? c.ids.join(', ') + ' (' + M(c.net) + ')' : '-'), td(a.some(function (z) { return z.miss; }) ? 'تكلفة ناقصة' : '')); });
                tb.push(h('tr', { class: 'rpt-total' }, td('الإجمالي'), td(''), td(''), td(rs.length), td(M(t.gross), 'n'), td(M(t.disc), 'n'), td(M(t.net), 'n'), td(M(t.vat), 'n'), td(M(t.cost), 'n'), td(M(t.m), 'n'), td(''), td('')));
                box.appendChild(h('table', { class: 'rpt-t' }, th(['الفاتورة', 'التاريخ', 'العميل', 'الأسطر', 'المبيعات قبل الخصم', 'الخصم', 'الصافي', 'الضريبة', 'التكلفة', 'الهامش', 'مرتجع (إشعار)', 'ملاحظة']), h('tbody', null, tb)));
            } else {
                var tb3 = rs.map(function (r) { return h('tr', null, td(r.inv), td(r.date), td(r.cust), td(r.item), td(r.desc), td(r.branch || '-'), td(r.qty), td(r.w), td(M(r.gross), 'n'), td(M(r.disc), 'n'), td(M(r.net), 'n'), td(M(r.vat), 'n'), td(M(r.cost), 'n'), td(M(r2(r.net - r.cost)), 'n'), td((r.ret ? 'مرتجع. ' : '') + r.miss)); });
                tb3.push(h('tr', { class: 'rpt-total' }, td('الإجمالي'), td(''), td(''), td(''), td(''), td(''), td(''), td(''), td(M(t.gross), 'n'), td(M(t.disc), 'n'), td(M(t.net), 'n'), td(M(t.vat), 'n'), td(M(t.cost), 'n'), td(M(t.m), 'n'), td('')));
                box.appendChild(h('table', { class: 'rpt-t' }, th(['الفاتورة', 'التاريخ', 'العميل', 'كود الصنف', 'الوصف', 'الفرع', 'القطع', 'الوزن (جم)', 'المبيعات قبل الخصم', 'الخصم', 'الصافي', 'الضريبة', 'التكلفة', 'الهامش', 'ملاحظة']), h('tbody', null, tb3)));
            }
            if (!rs.length) box.appendChild(U.note('لا مبيعات بهذه المرشحات.'));
            box.appendChild(U.note(miss.length ? 'تنبيه: ' + miss.length + ' سطر بلا تكلفة مسجلة (خدمات الأجور وأصناف كتالوج بلا تكلفة)، فهامشها يساوي صافيها كاملا. التفاصيل في المستوى الثالث (عمود الملاحظة).' : 'كل أسطر هذه الفترة لها تكلفة مسجلة.'));
            var wrap = h('div', null, box, U.exportBtn(function () { return box; }, 'تقرير المبيعات'));
            return wrap;
        }));
        return sec;
    }
    S.ops.sr = { tab: tab, collect: collect };
})();
