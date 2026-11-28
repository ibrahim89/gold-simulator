/* كارت الصنف + حركة القطعة + قائمة تكاليف الطلبيات.
 * يقرأ من سجلات النظام فقط (القطع المستلمة، طلبيات الفروع، أوامر التصنيع، الفواتير، القيود) ولا يُنشئ قيودا. */
(function () {
    var S = window.Sim; S.ops = S.ops || {};
    var acc = S.acc, U = S.ui, r2 = acc.r2, r4 = acc.r4, h = U.h, M = U.M, N = U.N;
    function mod() { return S.m1 || S.m2; }
    function dm(s) { return S.ops.dm.st(s); }
    var PST = { done: 'مفككة', rec: 'مستلمة في المصنع', dis: 'مفككة', mod: 'معدلة في المصنع', ret: 'أُرجعت للفرع', rev: 'ملغاة' };
    function jesOf(s, refs, ranges) { var out = [], seen = {}; s.book.je.forEach(function (e, i) { var ok = refs.indexOf(e.ref) >= 0; (ranges || []).forEach(function (r) { if (r && i >= r[0] && i < r[1]) ok = true; }); if (ok && !seen[e.n]) { seen[e.n] = 1; out.push(e); } }); return out; }
    function jeVal(e) { var d = 0; e.lines.forEach(function (l) { if (l.s > 0) d += l.s; }); return r2(d); }
    function jeTxt(e) { return 'J' + e.n + ': ' + e.lines.map(function (l) { return (l.s >= 0 ? 'م ' : 'د ') + l.a + ' ' + M(Math.abs(l.s)); }).join(' / '); }
    function sellPrice(s, karat, goldW, stonesV, labor) { var rate = S.ops.mk ? S.ops.mk.rate(s, karat) : (s.settings.price24 * karat / 24), lab = s.settings.stages ? 0 : 0; var g = r2(goldW * rate); return { rate: rate, gold: g, stones: r2(stonesV || 0), labor: r2(labor || 0), total: r2(g + (stonesV || 0) + (labor || 0)) }; }
    function soldInfo(s, itemId) { var res = null; (s.inv.list || []).forEach(function (iv) { (iv.lines || []).forEach(function (l) { if (l.id === itemId && l.kind === 'gold') res = { inv: iv.id, date: iv.date, buyer: iv.buyer && iv.buyer.name, net: l.net0 }; }); }); return res; }
    // بناء بطاقات: قطع مستلمة + أصناف طلبيات الفروع
    function cards(s) {
        var out = [], d = dm(s);
        d.pcs.forEach(function (p) {
            if (p.status === 'rev') return;
            var ords = d.ords.filter(function (o) { return o.piece === p.id && !o.reversed; }), refs = [p.id].concat(ords.map(function (o) { return o.id; })), ev = [];
            ev.push({ date: p.date, kind: 'استلام', doc: p.id, from: (p.via ? p.via : p.branch) + ' (فرع ' + p.branch + ')', to: 'المصنع', val: p.cost0 });
            ords.forEach(function (o) { ev.push({ date: o.date, kind: o.kind === 'mod' ? 'تعديل' : 'تفكيك', doc: o.id, from: 'المصنع', to: 'المصنع', val: o.labor || 0, note: o.work || '' }); });
            if (p.status === 'ret' && p.ret) ev.push({ date: p.ret.date || p.date, kind: 'إرجاع', doc: p.id, from: 'المصنع', to: (p.via ? p.via + ' ثم ' : '') + p.branch, val: p.ret.cost });
            var jes = jesOf(s, refs, [[p.jeFrom, p.jeTo]]);
            var loc = p.status === 'ret' ? p.branch : 'المصنع';
            var stonesV = p.stonesValue || 0, labor = 0; ords.forEach(function (o) { if (o.mode === 'capitalize') labor = r2(labor + (o.labor || 0)); }); var gold = Math.max(0, r2((p.cost || 0) - stonesV - labor)), sp = sellPrice(s, p.karat, p.goldW, stonesV, labor);
            out.push({ key: p.barcode, id: p.id, src: 'قطعة مستلمة من فرع', type: p.type === 'mod' ? 'قطعة للتعديل' : 'قطعة للتفكيك', desc: p.desc, karat: p.karat, weight: p.weight, goldW: p.goldW, carats: p.carats, stones: (p.stones || []).map(function (x) { return (x.type || 'حجر') + ' ' + x.carats + ' ct'; }).join('، '), gold: gold, stonesV: stonesV, labor: labor, cost: p.cost, status: PST[p.status] || p.status, loc: loc, incomplete: !!p.incomplete, ev: ev, jes: jes, sp: sp, sold: null, branch: p.branch });
        });
        d.bor.forEach(function (b) {
            if (!b.item) return;
            var mp = b.mp ? S.ops.mp.list(s).filter(function (m) { return m.id === b.mp; })[0] : null, wo = mp ? mp.wo : null, it = wo ? mod().invAdapter.items(s).filter(function (z) { return z.id === wo; })[0] : null;
            var jes = jesOf(s, [b.id, wo, b.mp].filter(Boolean), [b.del ? [b.del.jeFrom, b.del.jeTo] : null]), gold = 0, stones = 0, labor = 0;
            jes.forEach(function (e) { if (/^صرف ذهب/.test(e.desc)) gold += jeVal(e); else if (/^صرف أحجار/.test(e.desc)) stones += jeVal(e); else if (/^مرحلة/.test(e.desc)) e.lines.forEach(function (l) { if (l.a === '2102' && l.s < 0) labor += -l.s; }); });
            var cost = r2(it ? it.cost : (b.item.cost || 0)), sold = wo ? soldInfo(s, wo) : null, delivered = b.del && !b.del.reversed, sp = sellPrice(s, b.item.karat, b.item.goldW, stones, labor);
            var ev = [{ date: b.date, kind: 'طلبية فرع', doc: b.id, from: '-', to: 'المصنع (' + b.desc + ')', val: 0 }];
            if (mp) ev.push({ date: b.date, kind: 'تصنيع', doc: wo || b.mp, from: 'المصنع', to: 'المصنع (تحت التشغيل)', val: r2(gold + stones + labor) });
            ev.push({ date: b.item.date, kind: 'تعيين كود', doc: b.item.code, from: 'المصنع', to: 'المصنع (تام الصنع)', val: cost });
            if (delivered) ev.push({ date: b.del.date, kind: 'تسليم', doc: b.id, from: 'المصنع', to: (b.via ? b.via + ' ثم ' : '') + b.branch, val: b.del.tv });
            if (sold) ev.push({ date: sold.date, kind: 'بيع', doc: sold.inv, from: 'المصنع', to: sold.buyer || 'عميل', val: sold.net });
            out.push({ key: b.item.code, id: b.id, src: 'صنف من طلبية فرع ' + b.id, type: b.desc, desc: b.desc, karat: b.item.karat, weight: b.item.weight, goldW: b.item.goldW, carats: b.item.carats, stones: (b.item.stones || []).map(function (x) { return (x.type || 'حجر') + ' ' + x.carats + ' ct'; }).join('، '), gold: r2(gold), stonesV: r2(stones), labor: r2(labor), cost: cost, status: sold ? 'مباع' : delivered ? 'سُلّم للفرع' : 'في المصنع', loc: sold ? (sold.buyer || 'عميل') : delivered ? ((b.via ? b.via + ' ثم ' : '') + b.branch) : 'المصنع', incomplete: false, ev: ev, jes: jes, sp: sp, sold: sold, branch: b.branch });
        });
        return out;
    }
    function find(s, q) { q = String(q || '').trim().toLowerCase(); var ex = cards(s).filter(function (c) { return String(c.key).toLowerCase() === q; }); if (q && ex.length) return ex; return cards(s).filter(function (c) { return !q || [c.key, c.id, c.desc, c.type, c.branch, c.src].join(' ').toLowerCase().indexOf(q) >= 0; }); }
    function cardView(s, c) {
        var box = h('div', { class: 'vc-doc rpt-doc' }); box.appendChild(h('h3', { class: 'gs-sub' }, 'كارت الصنف: ' + c.key + ' · ' + c.desc));
        var rows = [['المصدر', c.src], ['النوع', c.type], ['الكود / الباركود', c.key], ['العيار', c.karat || '-'], ['الوزن الإجمالي (جم)', c.weight ? N(c.weight, 3) : '-'], ['وزن الذهب (جم)', c.goldW ? N(c.goldW, 3) : '-'], ['الأحجار', (c.carats ? c.carats + ' قيراط' : '-') + (c.stones ? ' · ' + c.stones : '')], ['الحالة', c.status + (c.incomplete ? ' (بيانات ناقصة)' : '')], ['الموقع الحالي', c.loc],
            ['التكلفة: ذهب', M(c.gold)], ['التكلفة: أحجار', M(c.stonesV)], ['التكلفة: مصنعية', M(c.labor)], ['إجمالي التكلفة', M(c.cost)],
            ['سعر البيع المقدّر (ذهب بسعر السوق + أحجار + مصنعية)', c.karat ? M(c.sp.total) + ' (ذهب ' + M(c.sp.gold) + ' بسعر جرام عيار ' + c.karat + ' = ' + M(c.sp.rate) + '، أحجار ' + M(c.sp.stones) + '، مصنعية ' + M(c.sp.labor) + ')' : '-'],
            ['سعر البيع الفعلي', c.sold ? M(c.sold.net) + ' · فاتورة ' + c.sold.inv + ' · ' + c.sold.date : 'لم تُبع بعد']];
        box.appendChild(h('table', { class: 'rpt-t' }, h('tbody', null, rows.map(function (r) { return h('tr', null, h('th', null, r[0]), h('td', null, String(r[1]))); }))));
        box.appendChild(h('h4', { class: 'gs-h' }, 'حركة القطعة'));
        box.appendChild(h('table', { class: 'rpt-t' }, h('thead', null, h('tr', null, ['التاريخ', 'الحركة', 'المستند', 'من', 'إلى (الموقع بعد الحركة)', 'القيمة'].map(function (x) { return h('th', null, x); }))), h('tbody', null, c.ev.map(function (e) { return h('tr', null, [e.date, e.kind + (e.note ? ' (' + e.note + ')' : ''), e.doc, e.from, e.to, M(e.val || 0)].map(function (x) { return h('td', null, String(x)); })); }))));
        box.appendChild(h('h4', { class: 'gs-h' }, 'القيود المرتبطة'));
        box.appendChild(h('table', { class: 'rpt-t' }, h('thead', null, h('tr', null, ['القيد', 'البيان', 'السطور (م مدين / د دائن)'].map(function (x) { return h('th', null, x); }))), h('tbody', null, c.jes.map(function (e) { return h('tr', null, [e.n, e.desc, e.lines.map(function (l) { return (l.s >= 0 ? 'م ' : 'د ') + l.a + ' ' + M(Math.abs(l.s)); }).join(' / ')].map(function (x) { return h('td', null, String(x)); })); }))));
        return box;
    }
    function tabCard(ctx, s) {
        var ui = ctx.ui, sec = U.section('كارت الصنف'); if (ui.icQ == null) ui.icQ = ''; if (ui.icSel == null) ui.icSel = ''; sec.appendChild(emptyBox(ctx, s));
        sec.appendChild(U.note('ابحث بالكود أو الوصف أو الفرع أو رقم القطعة أو الطلبية. يعرض الكارت المواصفات والتكلفة (ذهب وأحجار ومصنعية) وسعر البيع المقدّر والفعلي وحركة القطعة والقيود المرتبطة بها.'));
        sec.appendChild(cardCombo(ctx, s, ui, 'icQ', 'الصنف (اضغط للقائمة أو ابحث بالكود أو الوصف أو الفرع)'));
        sec.appendChild(U.liveQ(ui, 'ic1', ['icQ'], function () {
            var L = find(s, ui.icQ), box = h('div'); if (!L.length) return U.note('لا توجد أصناف مطابقة.');
            if (L.length > 1 && !L.some(function (c) { return c.key === ui.icSel; })) { box.appendChild(h('table', { class: 'rpt-t' }, h('thead', null, h('tr', null, ['الكود', 'الوصف', 'الحالة', 'الموقع', 'التكلفة'].map(function (x) { return h('th', null, x); }))), h('tbody', null, L.map(function (c) { var tr = h('tr', null, [c.key, c.desc, c.status, c.loc, M(c.cost)].map(function (x) { return h('td', null, String(x)); })); tr.style.cursor = 'pointer'; tr.addEventListener('click', function () { ui.icSel = c.key; ctx.refresh(); }); return tr; })))); box.appendChild(U.note('اضغط على صف لفتح كارته.')); box.appendChild(U.exportBtn(function () { return box; }, 'قائمة أصناف الكارت')); return box; }
            var c = L.filter(function (x) { return x.key === ui.icSel; })[0] || L[0]; box.appendChild(cardView(s, c)); box.appendChild(U.exportBtn(function () { return box; }, 'كارت الصنف ' + c.key)); return box;
        }));
        return sec;
    }
    function emptyBox(ctx, s) {
        if (cards(s).length) return document.createTextNode('');
        return h('div', { class: 'gs-msg gs-err', role: 'status' }, h('p', null, 'لا توجد قطع أو أصناف بعد في هذا المحاكي، فلا يوجد ما يُعرض في القائمة. حمّل البيانات التجريبية من الإعدادات أو سجّل قطعة من شاشة الفروع.'), U.btn('تحميل البيانات التجريبية الشاملة (من الإعدادات)', function () { ctx.ui.confirmDemo = true; ctx.go('set'); }));
    }
    function cardCombo(ctx, s, ui, key, label) { return U.combo(ui, key, label, [['', 'كل الأصناف']].concat(cards(s).map(function (c) { return [c.key, c.key + ' · ' + c.desc + (c.branch ? ' · ' + c.branch : '')]; })), null, { free: true, ph: 'اكتب جزءا من رقم القطعة أو الكود أو الباركود أو الوصف، أو اختر من القائمة' }); }
    function tabMove(ctx, s) {
        var ui = ctx.ui, sec = U.section('حركة القطعة'); ['pmQ', 'pmK', 'pmB'].forEach(function (k) { if (ui[k] == null) ui[k] = ''; }); sec.appendChild(emptyBox(ctx, s));
        sec.appendChild(U.note('كل حركات القطعة من دخولها إلى خروجها: استلام، تحويل، تفكيك أو تعديل، تصنيع، تسليم، بيع، بالتاريخ والمستند والموقع بعد الحركة والقيمة والقيد.'));
        sec.appendChild(h('div', { class: 'gs-pair' }, cardCombo(ctx, s, ui, 'pmQ', 'الصنف (اضغط للقائمة أو ابحث بالكود أو الوصف)'), U.branchSel(ui, 'pmB', 'الفرع أو الموقع', s)));
        sec.appendChild(U.select(ui, 'pmK', 'نوع الحركة', [['', 'كل الحركات'], ['استلام', 'استلام'], ['تفكيك', 'تفكيك'], ['تعديل', 'تعديل'], ['إرجاع', 'إرجاع'], ['طلبية فرع', 'طلبية فرع'], ['تصنيع', 'تصنيع'], ['تعيين كود', 'تعيين كود'], ['تسليم', 'تسليم'], ['بيع', 'بيع']]));
        sec.appendChild(U.liveQ(ui, 'ic2', ['pmQ', 'pmB', 'pmK'], function () {
            var rows = []; find(s, ui.pmQ).forEach(function (c) { c.ev.forEach(function (e) { if (ui.pmK && e.kind !== ui.pmK) return; if (ui.pmB && (e.from + ' ' + e.to + ' ' + c.branch).indexOf(ui.pmB) < 0) return; var je = c.jes.filter(function (x) { return x.ref === e.doc || x.desc.indexOf(e.doc) >= 0; })[0]; rows.push({ date: e.date, code: c.key, desc: c.desc, kind: e.kind, doc: e.doc, from: e.from, to: e.to, val: e.val || 0, je: je ? jeTxt(je) : '-' }); }); });
            rows.sort(function (a, b) { return String(a.date) < String(b.date) ? -1 : String(a.date) > String(b.date) ? 1 : 0; });
            if (!rows.length) return U.note('لا حركات مطابقة.');
            var box = h('div', { class: 'vc-doc rpt-doc' }); box.appendChild(h('table', { class: 'rpt-t' }, h('thead', null, h('tr', null, ['التاريخ', 'الكود', 'الوصف', 'الحركة', 'المستند', 'من', 'إلى (بعد الحركة)', 'القيمة', 'القيد'].map(function (x) { return h('th', null, x); }))), h('tbody', null, rows.map(function (r) { return h('tr', null, [r.date, r.code, r.desc, r.kind, r.doc, r.from, r.to, M(r.val), r.je].map(function (x) { return h('td', null, String(x)); })); })))); box.appendChild(U.exportBtn(function () { return box; }, 'حركة القطعة')); return box;
        }));
        return sec;
    }
    // قائمة تكاليف الطلبيات
    function orderCosts(s) {
        var out = [];
        dm(s).bor.forEach(function (b) {
            var mp = b.mp ? S.ops.mp.list(s).filter(function (m) { return m.id === b.mp; })[0] : null, wo = mp && mp.wo; if (!wo) return;
            var jes = jesOf(s, [wo, b.mp, b.id]), gold = 0, stones = 0, lab = {}, labT = 0, fin = 0;
            jes.forEach(function (e) { if (/^صرف ذهب/.test(e.desc)) gold += jeVal(e); else if (/^صرف أحجار/.test(e.desc)) stones += jeVal(e); else if (/^مرحلة/.test(e.desc)) { var nm = e.desc.replace(/^مرحلة | للأمر.*$/g, ''); e.lines.forEach(function (l) { if (l.a === '2102' && l.s < 0) { lab[nm] = r2((lab[nm] || 0) - l.s); labT = r2(labT - l.s); } }); } else if (/^تحويل إلى مجوهرات تامة/.test(e.desc)) fin = jeVal(e); });
            var total = fin || r2(gold + stones + labT), pcs = b.pieces || 1;
            out.push({ id: b.id, date: b.date, wo: wo, branch: b.branch, code: b.item ? b.item.code : '', desc: b.desc, gold: r2(gold), stones: r2(stones), lab: lab, labT: labT, total: total, pcs: pcs, per: r2(total / pcs), status: b.del && !b.del.reversed ? 'سُلّمت' : (fin ? 'جاهزة' : 'قيد التصنيع') });
        });
        return out;
    }
    function tabCosts(ctx, s) {
        var ui = ctx.ui, sec = U.section('قائمة تكاليف الطلبيات'); ['ocF', 'ocT', 'ocB'].forEach(function (k) { if (ui[k] == null) ui[k] = ''; });
        sec.appendChild(U.note('قائمة لكل طلبية فرع: الذهب المصروف والأحجار والمصنعية لكل مرحلة، وإجمالي التكلفة وتكلفة القطعة. وتحتها قائمة مجمّلة بالفرع وبالعنصر. تُقرأ من القيود المرتبطة بأمر التصنيع. الفلاتر بالتاريخ (yyyy-mm-dd) والفرع.'));
        sec.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'ocF', 'من تاريخ', { date: true }), U.field(ui, 'ocT', 'إلى تاريخ', { date: true })));
        sec.appendChild(U.branchSel(ui, 'ocB', 'الفرع', s));
        sec.appendChild(U.liveQ(ui, 'ic3', ['ocF', 'ocT', 'ocB'], function () {
            var rows = orderCosts(s).filter(function (r) { return (!ui.ocF || r.date >= ui.ocF) && (!ui.ocT || r.date <= ui.ocT) && (!ui.ocB || r.branch.indexOf(ui.ocB) >= 0); });
            if (!rows.length) return U.note('لا طلبيات مطابقة.');
            var stg = []; rows.forEach(function (r) { Object.keys(r.lab).forEach(function (k) { if (stg.indexOf(k) < 0) stg.push(k); }); });
            var box = h('div', { class: 'vc-doc rpt-doc' }), T = { gold: 0, stones: 0, labT: 0, total: 0, pcs: 0 }, byB = {};
            rows.forEach(function (r) { T.gold = r2(T.gold + r.gold); T.stones = r2(T.stones + r.stones); T.labT = r2(T.labT + r.labT); T.total = r2(T.total + r.total); T.pcs += r.pcs; var x = byB[r.branch] = byB[r.branch] || { n: 0, gold: 0, stones: 0, labT: 0, total: 0, pcs: 0 }; x.n++; x.gold = r2(x.gold + r.gold); x.stones = r2(x.stones + r.stones); x.labT = r2(x.labT + r.labT); x.total = r2(x.total + r.total); x.pcs += r.pcs; });
            box.appendChild(h('h3', { class: 'gs-sub' }, 'تكلفة كل طلبية'));
            box.appendChild(h('table', { class: 'rpt-t' }, h('thead', null, h('tr', null, ['الطلبية', 'التاريخ', 'أمر التصنيع', 'الفرع', 'الكود', 'الوصف', 'ذهب مصروف', 'أحجار'].concat(stg.map(function (x) { return 'مصنعية: ' + x; }), ['إجمالي المصنعية', 'إجمالي التكلفة', 'عدد القطع', 'تكلفة القطعة', 'الحالة']).map(function (x) { return h('th', null, x); }))),
                h('tbody', null, rows.map(function (r) { return h('tr', null, [r.id, r.date, r.wo, r.branch, r.code, r.desc, M(r.gold), M(r.stones)].concat(stg.map(function (k) { return M(r.lab[k] || 0); }), [M(r.labT), M(r.total), r.pcs, M(r.per), r.status]).map(function (x) { return h('td', null, String(x)); })); }))));
            box.appendChild(h('h3', { class: 'gs-sub' }, 'القائمة المجمّلة حسب الفرع'));
            var br = Object.keys(byB).sort(); box.appendChild(h('table', { class: 'rpt-t' }, h('thead', null, h('tr', null, ['الفرع', 'عدد الطلبيات', 'عدد القطع', 'ذهب', 'أحجار', 'مصنعية', 'إجمالي التكلفة'].map(function (x) { return h('th', null, x); }))), h('tbody', null, br.map(function (k) { var x = byB[k]; return h('tr', null, [k, x.n, x.pcs, M(x.gold), M(x.stones), M(x.labT), M(x.total)].map(function (v) { return h('td', null, String(v)); })); }).concat([h('tr', null, ['الإجمالي', rows.length, T.pcs, M(T.gold), M(T.stones), M(T.labT), M(T.total)].map(function (v) { return h('th', null, String(v)); }))]))));
            box.appendChild(h('h3', { class: 'gs-sub' }, 'الإجمالي حسب العنصر'));
            box.appendChild(h('table', { class: 'rpt-t' }, h('thead', null, h('tr', null, ['العنصر', 'القيمة', 'النسبة'].map(function (x) { return h('th', null, x); }))), h('tbody', null, [['ذهب', T.gold], ['أحجار', T.stones], ['مصنعية', T.labT], ['الإجمالي', T.total]].map(function (e) { return h('tr', null, [e[0], M(e[1]), T.total ? N(e[1] / T.total * 100, 1) + '%' : '-'].map(function (v) { return h('td', null, String(v)); })); }))));
            box.appendChild(U.exportBtn(function () { return box; }, 'تكاليف الطلبيات')); return box;
        }));
        return sec;
    }
    S.ops.ic = { emptyBox: emptyBox, cards: cards, find: find, orderCosts: orderCosts, tabCard: tabCard, tabMove: tabMove, tabCosts: tabCosts };
})();
