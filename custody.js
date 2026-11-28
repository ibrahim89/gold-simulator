/* الأمانات حسب المالك وتحويل الكسر عبر السليمانية.
 * 1) سجل أمانات لكل مالك (عميل أو فرع أو السليمانية): ذهب بالعيار والوزن، وأحجار وقطع بالوصف والكمية. بالكمية فقط بلا قيمة مالية ولا قيد.
 * 2) مستند تحويل كسر ذهب (عيار، وزن قائم، وزن خالص): الوضع (أ) نهائي للمصنع بالتكلفة التاريخية عند السليمانية (تُدخل في المستند ولا تُشتق من سعر السوق):
 *    م 1201 (بالوزن الخالص والتكلفة) / د 2303 حساب الفروع (حساب الطرف)، ويدخل مخزون الذهب بالعيار. (ب) أمانة عند المصنع: تُضاف لسجل أمانات المالك بلا قيد.
 * 3) تحويل الأمانة إلى نهائي لاحقا بتكلفتها التاريخية، وتحويل نهائي إلى أمانة (بعكسه)، وإرجاع الأمانة للمالك. الكل بوضع القيود (أولي/مباشر) والعكس بقيد عكسي. */
(function () {
    'use strict';
    var S = window.Sim, acc = S.acc, U = S.ui, r2 = acc.r2, r4 = acc.r4, h = U.h, M = U.M, num = U.num, N = U.N;
    S.ops = S.ops || {};
    var KS = ['24', '22', '21', '18', '14', '9'];
    function mod() { return S.m1 || S.m2; }
    function fail(t) { return { error: t }; }
    function pad(n) { var x = String(n); while (x.length < 4) x = '0' + x; return x; }
    function st(s) { var o = s.inv.ops; if (!o) o = s.inv.ops = {}; if (!o.cu) o.cu = { mv: [], seq: 0, tr: [], tseq: 0, mseq: 0 }; return o.cu; }
    function trOf(s, id) { var L = st(s).tr; for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
    function owners(s) { var o = S.ops.dm ? S.ops.dm.st(s).branches.filter(function (b) { return b.active; }).map(function (b) { return b.name; }) : []; st(s).mv.forEach(function (m) { if (o.indexOf(m.owner) < 0) o.push(m.owner); }); return o; }
    function treasury(s) { var b = S.ops.dm ? S.ops.dm.st(s).branches.filter(function (x) { return x.type === 'treasury' && x.active; })[0] : null; return b ? b.name : ''; }
    function isParty(s, o) { return S.ops.dm && S.ops.dm.st(s).branches.some(function (b) { return b.name === o && b.active; }); }
    function key(m) { return m.kind === 'gold' ? 'ذهب عيار ' + m.karat : (m.kind === 'stone' ? 'حجر: ' : 'قطعة: ') + m.desc + (m.karat ? ' عيار ' + m.karat : ''); }
    function bal(s, owner) {
        var o = {}; st(s).mv.forEach(function (m) { if (m.reversed || (owner && m.owner !== owner)) return; var k = m.owner + '|' + key(m), x = o[k] || (o[k] = { owner: m.owner, kind: m.kind, label: key(m), karat: m.karat, gross: 0, pure: 0, qty: 0, carats: 0 }), sg = m.dir === 'in' ? 1 : -1;
            x.gross = r4(x.gross + sg * m.gross); x.pure = r4(x.pure + sg * m.pure); x.qty = x.qty + sg * m.qty; x.carats = r4(x.carats + sg * m.carats); });
        return Object.keys(o).sort().map(function (k) { return o[k]; }).filter(function (x) { return Math.abs(x.gross) > 0.00005 || Math.abs(x.qty) > 0 || Math.abs(x.carats) > 0.00005; });
    }
    function cleanItems(a) {
        var out = [], i, x; var L = a.lines || [];
        for (i = 0; i < L.length; i++) {
            x = L[i]; var kind = x.kind || 'gold', g = r4(num(x.gross)), k = Number(x.karat) || 0, q = Math.round(num(x.qty)), c = r4(num(x.carats)), d = String(x.desc || '').trim();
            if (!g && !k && !q && !c && !d) continue;
            if (kind === 'gold') { if (KS.indexOf(String(k)) < 0) return fail('العيار غير صالح في البند ' + (i + 1) + '.'); if (!(g > 0)) return fail('اكتب الوزن القائم في البند ' + (i + 1) + '.'); var pw = x.pure !== '' && x.pure != null && num(x.pure) > 0 ? r4(num(x.pure)) : r4(g * k / 24); if (pw > g + 0.00005) return fail('الوزن الخالص أكبر من القائم في البند ' + (i + 1) + '.'); out.push({ kind: 'gold', karat: k, gross: g, pure: pw, qty: 0, carats: 0, desc: d }); }
            else { if (!d) return fail('اكتب وصف الحجر أو القطعة في البند ' + (i + 1) + '.'); if (kind === 'stone' && !(c > 0)) return fail('اكتب القيراط في البند ' + (i + 1) + '.'); if (!(q > 0)) q = 1; out.push({ kind: kind, karat: k, gross: kind === 'piece' ? g : 0, pure: 0, qty: q, carats: c, desc: d }); }
        }
        if (!out.length) return fail('اكتب بندا واحدا على الأقل.'); return { items: out };
    }
    function addMv(s, owner, it, dir, ref) { var d = st(s); d.mseq += 1; var m = { id: 'AM-' + pad(d.mseq), date: s.inv.date, owner: owner, kind: it.kind, karat: it.karat, gross: it.gross, pure: it.pure, qty: it.qty, carats: it.carats, desc: it.desc, dir: dir, ref: ref, reversed: false }; d.mv.push(m); return m; }
    function enough(s, owner, items) { var b = bal(s, owner), need = {}; items.forEach(function (it) { var k = owner + '|' + key(it); var x = need[k] || (need[k] = { g: 0, q: 0, c: 0, it: it }); x.g = r4(x.g + it.gross); x.q += it.qty; x.c = r4(x.c + it.carats); });
        for (var k in need) { var cur = b.filter(function (z) { return z.owner + '|' + z.label === k; })[0], x = need[k]; if (!cur || cur.gross + 0.00005 < x.g || cur.qty < x.q || cur.carats + 0.00005 < x.c) return 'رصيد أمانة ' + owner + ' من ' + key(x.it) + ' لا يكفي (المتاح ' + (cur ? N(cur.gross, 3) + ' جم' : '0') + ').'; } return ''; }
    function ownerOk(s, a) { var o = String(a.owner || '').trim(); if (!o) return fail('اختر مالك الأمانة.'); return { owner: o }; }
    // ---- مستند تحويل كسر ----
    function planTransfer(s, a) {
        var ow = ownerOk(s, a); if (ow.error) return ow; var owner = ow.owner, mode = a.mode === 'custody' ? 'custody' : 'final', src = a.src === 'custody' ? 'custody' : 'new';
        if (mode === 'final' && !isParty(s, owner)) return fail('التحويل النهائي بالتكلفة يكون من فرع أو من السليمانية فقط.');
        var c = cleanItems(Object.assign({}, a, { lines: (a.lines || []).map(function (x) { return Object.assign({}, x, { kind: 'gold' }); }) })); if (c.error) return c;
        var items = c.items, cost = r2(num(a.cost)), g = 0, pw = 0; items.forEach(function (x) { g = r4(g + x.gross); pw = r4(pw + x.pure); });
        if (mode === 'final') { if (a.cost !== '' && a.cost != null && !(cost >= 0)) return fail('التكلفة غير صالحة.'); if (!(cost > 0) && !a.force) return { error: 'التكلفة التاريخية عند ' + owner + ' غير مدخلة. اكتبها (مجموع أو سعر الجرام الخالص × الوزن) أو اختر الاستلام رغم النقص لتسجَّل صفرا.', warn: true }; }
        if (src === 'custody') { var msg = enough(s, owner, items); if (msg) return fail(msg); }
        var lines = mode === 'final' ? [{ a: '1201', w: pw, s: cost }, { a: '2303', w: 0, s: -cost }] : [];
        return { owner: owner, mode: mode, src: src, items: items, gross: g, pure: pw, cost: cost, perGram: pw > 0 ? r2(cost / pw) : 0, lines: lines };
    }
    function transfer(s, a) {
        var pl = planTransfer(s, a); if (pl.error) return pl; var d = st(s), ad = mod().invAdapter; d.tseq += 1; var id = 'ST-' + pad(d.tseq), n0 = s.book.je.length, mv = [];
        if (pl.mode === 'final') {
            if (pl.lines[0].w > 0 || pl.cost > 0) acc.post(s.book, 'تحويل كسر نهائي من ' + pl.owner + ' ' + id + (pl.src === 'custody' ? ' (من الأمانة)' : '') + ' بتكلفة تاريخية', id, pl.lines);
            pl.items.forEach(function (it) { ad.adjustStock(s, it.karat, it.gross, id, 'تحويل كسر من ' + pl.owner); });
            if (pl.src === 'custody') pl.items.forEach(function (it) { mv.push(addMv(s, pl.owner, it, 'out', id).id); });
        } else pl.items.forEach(function (it) { mv.push(addMv(s, pl.owner, it, 'in', id).id); });
        var r = { id: id, date: s.inv.date, owner: pl.owner, mode: pl.mode, src: pl.src, items: pl.items, gross: pl.gross, pure: pl.pure, cost: pl.cost, forced: !!a.force && pl.mode === 'final' && !(pl.cost > 0), jeFrom: n0, jeTo: s.book.je.length, mv: mv, reversed: false, note: String(a.note || '').trim() };
        d.tr.push(r); return { doc: r, plan: pl };
    }
    function reverseTransfer(s, id) {
        var r = trOf(s, id); if (!r) return fail('المستند غير موجود.'); if (r.reversed) return fail('المستند معكوس بالفعل.'); var ad = mod().invAdapter;
        if (r.mode === 'final') { var need = {}; r.items.forEach(function (it) { need[it.karat] = r4((need[it.karat] || 0) + it.gross); }); for (var k in need) if (need[k] > ad.stock(s, Number(k)).grams + 0.00005) return fail('ذهب عيار ' + k + ' المحوّل استُخدم. اعكس الحركات اللاحقة أولا.'); }
        else { var msg = enough(s, r.owner, r.items); if (msg) return fail('لا يمكن عكس الأمانة: ' + msg); }
        for (var j = r.jeFrom; j < r.jeTo; j++) { var e = s.book.je[j]; acc.post(s.book, 'عكس قيد J' + e.n + ': ' + e.desc, r.id, e.lines.map(function (q) { return { a: q.a, w: -q.w, s: -q.s }; })); }
        if (r.mode === 'final') r.items.forEach(function (it) { ad.adjustStock(s, it.karat, -it.gross, r.id, 'عكس تحويل كسر ' + r.id); });
        st(s).mv.forEach(function (m) { if (m.ref === r.id) m.reversed = true; }); r.reversed = true; return { doc: r };
    }
    // ---- أمانات عامة (ذهب، أحجار، قطع) ----
    function custIn(s, a) { var ow = ownerOk(s, a); if (ow.error) return ow; var c = cleanItems(a); if (c.error) return c; var d = st(s); d.tseq += 1; var id = 'CU-' + pad(d.tseq), mv = [];
        c.items.forEach(function (it) { mv.push(addMv(s, ow.owner, it, 'in', id).id); }); var r = { id: id, date: s.inv.date, owner: ow.owner, mode: 'in', src: 'new', items: c.items, gross: 0, pure: 0, cost: 0, jeFrom: s.book.je.length, jeTo: s.book.je.length, mv: mv, reversed: false, note: String(a.note || '').trim() }; d.tr.push(r); return { doc: r }; }
    function custOut(s, a) { var ow = ownerOk(s, a); if (ow.error) return ow; var c = cleanItems(a); if (c.error) return c; var msg = enough(s, ow.owner, c.items); if (msg) return fail(msg); var d = st(s); d.tseq += 1; var id = 'CU-' + pad(d.tseq), mv = [];
        c.items.forEach(function (it) { mv.push(addMv(s, ow.owner, it, 'out', id).id); }); var r = { id: id, date: s.inv.date, owner: ow.owner, mode: 'out', src: 'custody', items: c.items, gross: 0, pure: 0, cost: 0, jeFrom: s.book.je.length, jeTo: s.book.je.length, mv: mv, reversed: false, note: String(a.note || '').trim() }; d.tr.push(r); return { doc: r }; }
    function reverseCu(s, id) { var r = trOf(s, id); if (!r) return fail('المستند غير موجود.'); if (r.reversed) return fail('معكوس بالفعل.'); if (r.mode === 'in') { var m = enough(s, r.owner, r.items); if (m) return fail('لا يمكن عكس الإدخال: ' + m); } st(s).mv.forEach(function (x) { if (x.ref === r.id) x.reversed = true; }); r.reversed = true; return { doc: r }; }
    function reverseAny(s, id) { var r = trOf(s, id); if (!r) return fail('المستند غير موجود.'); return /^ST-/.test(id) ? reverseTransfer(s, id) : reverseCu(s, id); }
    // سطور حساب الطرف (2303) لتظهر في كشف الفروع
    function partyLines(s, name) { var L = []; st(s).tr.forEach(function (r) { if (r.reversed || r.mode !== 'final' || r.owner !== name || !(r.cost > 0)) return; L.push({ date: r.date, ref: r.id, text: 'تحويل كسر نهائي ' + r.id + ' ' + N(r.gross, 3) + ' جم (' + N(r.pure, 4) + ' خالص) بالتكلفة التاريخية' + (r.src === 'custody' ? ' من الأمانة' : ''), cr: r.cost, dr: 0 }); }); return L; }
    function T(v) { return h('td', null, String(v == null ? '' : v)); }
    function TH(c) { return h('thead', null, h('tr', null, c.map(function (x) { return h('th', null, x); }))); }
    function tab(ctx, s) {
        var ui = ctx.ui, sec = U.section('الأمانات وتحويل الكسر'), d = st(s), dmode = S.ops.dr.on(s), OW = owners(s);
        if (ui._cu) { sec.appendChild(h('div', { class: 'gs-msg ' + (ui._cu.bad ? 'gs-err' : 'gs-ok'), role: 'status' }, ui._cu.t)); ui._cu = null; }
        sec.appendChild(U.note('سجل أمانات لكل مالك (عميل، فرع، السليمانية) بالعيار والوزن بالكمية فقط بلا قيمة مالية ولا قيد. مستند تحويل الكسر: (أ) نهائي للمصنع بالتكلفة التاريخية عند الطرف (تُكتب في المستند ولا تُحسب من سعر السوق): م 1201 / د 2303. (ب) أمانة عند المصنع: تُضاف لسجل الأمانات بلا قيد. يمكن تحويل الأمانة إلى نهائي لاحقا أو إرجاعها للمالك.'));
        ['cuO', 'cuK', 'cuG', 'cuP', 'cuC', 'cuN', 'cuD', 'cuQ', 'cuCt'].forEach(function (k) { if (ui[k] == null) ui[k] = ''; }); if (ui.cuO === '' || OW.indexOf(ui.cuO) < 0 && !ui.cuOt) ui.cuO = treasury(s) || OW[0] || ''; if (ui.cuM == null) ui.cuM = 'custody'; if (ui.cuF == null) ui.cuF = ''; if (ui.cuKd == null) ui.cuKd = 'gold'; if (ui.cuS == null) ui.cuS = 'new';
        var f = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'مستند تحويل كسر ذهب'));
        f.appendChild(h('div', { class: 'gs-pair' }, U.select(ui, 'cuO', 'المالك / الطرف المحوِّل', OW), U.select(ui, 'cuM', 'الوضع', [['final', 'نهائي للمصنع بالتكلفة التاريخية'], ['custody', 'أمانة عند المصنع بلا قيد']])));
        f.appendChild(U.select(ui, 'cuS', 'مصدر الذهب', [['new', 'ذهب وارد جديد'], ['custody', 'من رصيد الأمانة الموجود (تحويل أمانة إلى نهائي)']]));
        f.appendChild(h('div', { class: 'gs-pair' }, U.select(ui, 'cuK', 'العيار', ['', '24', '22', '21', '18', '14', '9']), U.field(ui, 'cuG', 'الوزن القائم (جم)')));
        f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'cuP', 'الوزن الخالص (جم، اختياري)', { hint: 'يُحسب: القائم × العيار ÷ 24' }), U.field(ui, 'cuC', 'التكلفة التاريخية الإجمالية (ريال) للنهائي')));
        f.appendChild(U.select(ui, 'cuF', 'عند غياب التكلفة', [['', 'أظهر التحذير ولا تسجّل'], ['1', 'سجّل رغم النقص (تكلفة صفر)']]));
        f.appendChild(U.field(ui, 'cuN', 'ملاحظة', { text: true }));
        var o = function () { return { owner: ui.cuO, mode: ui.cuM, src: ui.cuS, cost: ui.cuC, force: ui.cuF === '1', note: ui.cuN, lines: [{ karat: ui.cuK, gross: ui.cuG, pure: ui.cuP }] }; };
        f.appendChild(U.live(function () { var pl = planTransfer(s, o()); if (pl.error) return h('div', { class: 'gs-msg ' + (pl.warn ? 'gs-warn' : 'gs-err'), role: 'status' }, pl.error); return h('div', { class: 'gs-rows' }, U.row('الوزن', N(pl.gross, 3) + ' جم قائم = ' + N(pl.pure, 4) + ' جم خالص'), pl.mode === 'final' ? U.note('القيد: مدين 1201 ' + M(pl.cost) + ' / دائن 2303 (' + pl.owner + ') ' + M(pl.cost) + ' · تكلفة الجرام الخالص ' + M(pl.perGram)) : U.note('أمانة بلا قيد مالي.')); }));
        var mb = U.msgBox(); f.appendChild(mb);
        f.appendChild(U.btn(dmode ? 'احفظ كقيد أولي' : 'سجّل المستند', function () { var r = S.ops.dr.submit(s, 'scxfer', o()); if (r.error) { U.setMsg(mb, r.error, true); return; } ui.cuG = ''; ui.cuP = ''; ui.cuC = ''; ui._cu = { t: r.draft ? S.ops.dr.msgDraft(r, 'مستند التحويل') : 'سُجّل المستند ' + r.result.doc.id + '.' }; ctx.refresh(); }));
        sec.appendChild(f);
        var g = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'أمانة عامة: ذهب أو أحجار أو قطع (إدخال أو إرجاع للمالك)'));
        g.appendChild(h('div', { class: 'gs-pair' }, U.select(ui, 'cuKd', 'النوع', [['gold', 'ذهب'], ['stone', 'أحجار / ألماس'], ['piece', 'قطعة']]), U.field(ui, 'cuD', 'الوصف (للأحجار والقطع)', { text: true })));
        g.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'cuQ', 'العدد'), U.field(ui, 'cuCt', 'القيراط (للأحجار)')));
        var o2 = function () { return { owner: ui.cuO, note: ui.cuN, lines: [{ kind: ui.cuKd, karat: ui.cuK, gross: ui.cuG, pure: ui.cuP, desc: ui.cuD, qty: ui.cuQ, carats: ui.cuCt }] }; };
        var mb2 = U.msgBox(); g.appendChild(mb2);
        g.appendChild(U.btn('أدخل أمانة للمالك', function () { var r = S.ops.dr.submit(s, 'cuin', o2()); if (r.error) { U.setMsg(mb2, r.error, true); return; } ui._cu = { t: r.draft ? S.ops.dr.msgDraft(r, 'الأمانة') : 'سُجلت الأمانة ' + r.result.doc.id + '.' }; ctx.refresh(); }));
        g.appendChild(U.btn('أرجع أمانة للمالك', function () { var r = S.ops.dr.submit(s, 'cuout', o2()); if (r.error) { U.setMsg(mb2, r.error, true); return; } ui._cu = { t: r.draft ? S.ops.dr.msgDraft(r, 'الإرجاع') : 'أُرجعت الأمانة ' + r.result.doc.id + '.' }; ctx.refresh(); }, 'secondary'));
        sec.appendChild(g);
        var B = bal(s), rb = h('div', { class: 'vc-doc rpt-doc' }); rb.appendChild(h('h3', { class: 'gs-sub' }, 'أرصدة الأمانات حسب المالك (بالكمية فقط)'));
        rb.appendChild(B.length ? h('table', { class: 'rpt-t' }, TH(['المالك', 'البند', 'الوزن القائم (جم)', 'الوزن الخالص (جم)', 'العدد', 'القيراط']), h('tbody', null, B.map(function (x) { return h('tr', null, T(x.owner), T(x.label), T(N(x.gross, 3)), T(N(x.pure, 4)), T(x.qty), T(x.carats)); }))) : U.note('لا أمانات.'));
        sec.appendChild(rb); sec.appendChild(U.exportBtn(function () { return rb; }, 'أرصدة الأمانات'));
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'كشف أمانات مالك'));
        sec.appendChild(U.select(ui, 'cuSt', 'المالك', OW)); if (ui.cuSt == null || ui.cuSt === '') ui.cuSt = OW[0] || '';
        sec.appendChild(U.liveQ(ui, 'cust', ['cuSt'], function () {
        var mvs = d.mv.filter(function (m) { return m.owner === ui.cuSt; }), rs = h('div', { class: 'vc-doc rpt-doc' }); rs.appendChild(h('h3', { class: 'gs-sub' }, 'كشف أمانات ' + ui.cuSt));
        rs.appendChild(mvs.length ? h('table', { class: 'rpt-t' }, TH(['التاريخ', 'المستند', 'البند', 'وارد (جم / عدد)', 'صادر (جم / عدد)', 'خالص وارد', 'خالص صادر', 'الحالة']), h('tbody', null, mvs.map(function (m) { var q = m.kind === 'gold' ? N(m.gross, 3) : (m.qty + (m.carats ? ' · ' + m.carats + ' ct' : '')); return h('tr', null, T(m.date), T(m.ref), T(key(m)), T(m.dir === 'in' ? q : ''), T(m.dir === 'out' ? q : ''), T(m.dir === 'in' ? N(m.pure, 4) : ''), T(m.dir === 'out' ? N(m.pure, 4) : ''), T(m.reversed ? 'معكوسة' : '')); }))) : U.note('لا حركات.'));
        return h('div', null, rs, U.exportBtn(function () { return rs; }, 'كشف أمانات ' + ui.cuSt)); }));
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'المستندات'));
        var dl = h('div', { class: 'vc-doc rpt-doc' }); dl.appendChild(h('h3', { class: 'gs-sub' }, 'مستندات التحويل والأمانات'));
        dl.appendChild(d.tr.length ? h('table', { class: 'rpt-t' }, TH(['المستند', 'التاريخ', 'المالك', 'النوع', 'البنود', 'الخالص', 'التكلفة', 'الحالة', 'إجراء']), h('tbody', null, d.tr.map(function (r) {
            var act = h('td', null); if (!r.reversed) { act.appendChild(U.btn('عكس', function () { var x = S.ops.dr.submit(s, 'cuRev', { id: r.id }); ui._cu = x.error ? { t: x.error, bad: true } : { t: 'عُكس ' + r.id + '.' }; ctx.refresh(); }, 'secondary')); if (r.mode === 'custody' && /^ST-/.test(r.id)) act.appendChild(U.btn('حوّل إلى نهائي', function () { ui.cuM = 'final'; ui.cuS = 'custody'; ui.cuO = r.owner; ui.cuK = String(r.items[0].karat); ui.cuG = String(r.items[0].gross); ui.cuP = String(r.items[0].pure); ui._cu = { t: 'عُبّئ النموذج للتحويل إلى نهائي: اكتب التكلفة التاريخية ثم سجّل.' }; ctx.refresh(); }, 'secondary')); }
            return h('tr', null, T(r.id), T(r.date), T(r.owner), T(r.mode === 'final' ? 'تحويل نهائي' + (r.src === 'custody' ? ' من أمانة' : '') : r.mode === 'custody' ? 'تحويل أمانة' : r.mode === 'in' ? 'إدخال أمانة' : 'إرجاع أمانة'), T(r.items.map(function (it) { return key(it) + ' ' + (it.kind === 'gold' ? N(it.gross, 3) + ' جم' : it.qty); }).join('، ')), T(r.mode === 'final' || r.mode === 'custody' ? N(r.pure, 4) : ''), T(r.mode === 'final' ? M(r.cost) + (r.forced ? ' (بلا تكلفة)' : '') : ''), T(r.reversed ? 'معكوس' : 'سارٍ'), act); }))) : U.note('لا مستندات.'));
        sec.appendChild(dl); sec.appendChild(U.exportBtn(function () { return dl; }, 'مستندات التحويل والأمانات'));
        return sec;
    }
    S.ops.cu = { st: st, bal: bal, planTransfer: planTransfer, transfer: transfer, reverseTransfer: reverseTransfer, custIn: custIn, custOut: custOut, reverseAny: reverseAny, partyLines: partyLines, tab: tab };
    if (S.ops.dr) { S.ops.dr.register('scxfer', 'تحويل كسر عبر السليمانية', function (s, a) { return transfer(s, a); }); S.ops.dr.register('cuin', 'إدخال أمانة', function (s, a) { return custIn(s, a); }); S.ops.dr.register('cuout', 'إرجاع أمانة', function (s, a) { return custOut(s, a); }); S.ops.dr.register('cuRev', 'عكس مستند أمانة', function (s, a) { return reverseAny(s, a.id); }); }
})();
