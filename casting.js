/* casting.js: قسم الصب (سبك وتحويل العيار بإضافة سبيكة معدن). مشترك بين المحاكيين.
 * أمر الصب: خامات بالعيار والوزن (حتى 3 بنود) + العيار المطلوب + وزن الناتج الفعلي. النظام يحسب:
 *   الخالص الداخل = مجموع (الوزن × العيار / 24)،  الناتج النظري = الخالص × 24 / العيار المطلوب،  السبيكة (النحاس/الفضة) المضافة = الناتج النظري - وزن الخامات.
 * الفاقد = الخالص الداخل - خالص الناتج الفعلي. الفاقد حتى نسبة السماح يُضاف لتكلفة الناتج، وما زاد عنها يُحمّل مصروف هالك سبك.
 * القيد: م 1201 (ذهب الناتج بالعيار الجديد) + م مصروف الهالك (الزائد) / د 1201 (ذهب الخامات) / د 1101 (قيمة السبيكة) / د 2102 (مصنعية الصب).
 * وضع القيود (أولي أو مباشر)، العكس بقيد عكسي، سجل الصب بتصدير Excel، ومخزون الذهب بالعيار مع سجل حركته بالجرام. */
(function () {
    'use strict';
    var S = window.Sim, acc = S.acc, U = S.ui, r2 = acc.r2, r4 = acc.r4, h = U.h, M = U.M, num = U.num, N = U.N;
    S.ops = S.ops || {};
    var KS = ['24', '22', '21', '18', '14', '9'];
    function mod() { return S.m1 || S.m2; }
    function is2() { return !!S.m2 && !S.m1; }
    function fail(t) { return { error: t }; }
    function pad(n) { var x = String(n); while (x.length < 3) x = '0' + x; return x; }
    function st(s) {
        var o = s.inv.ops; if (!o) o = s.inv.ops = {};
        if (!o.ca) o.ca = { recs: [], seq: 0 };
        if (!o.ca.set) o.ca.set = { tol: 0.5, alloyPx: 6, labor: 2 };
        return o.ca;
    }
    function recOf(s, id) { var L = st(s).recs; for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
    function pure(g, k) { return g * k / 24; }
    function lossAcct() { return is2() ? '5103' : '5101'; }
    function branches(s) { try { return S.ops.dm.st(s).branches.filter(function (b) { return b.active !== false; }).map(function (b) { return b.name; }); } catch (e) { return []; } }
    var ALLOY = { cu: 'نحاس', ag: 'فضة', mix: 'خليط (نحاس وفضة)' };

    // حساب أمر الصب دون ترحيل
    function plan(s, a) {
        var set = st(s).set, ad = mod().invAdapter, ins = {}, lines = [], sumW = 0, pureIn = 0;
        for (var i = 0; i < 3; i++) {
            var L = (a.lines || [])[i] || {}, g = r4(num(L.grams)), k = String(L.karat || '');
            if (!g && !k) continue; if (!(g > 0) || KS.indexOf(k) < 0) return fail('راجع بنود الخامات: اختر العيار واكتب الوزن.');
            ins[k] = r4((ins[k] || 0) + g); lines.push({ karat: Number(k), grams: g }); sumW = r4(sumW + g); pureIn = r4(pureIn + pure(g, Number(k)));
        }
        if (!lines.length) return fail('أضف خامات للصب (العيار والوزن).');
        var bad = null; Object.keys(ins).forEach(function (k) { var have = ad.stock(s, Number(k)).grams; if (ins[k] > have + 0.00005) bad = 'مخزون الذهب عيار ' + k + ' هو ' + have.toFixed(2) + ' جم فقط، لا يكفي لـ ' + ins[k].toFixed(2) + ' جم.'; });
        if (bad) return fail(bad);
        var t = Number(a.target); if (KS.indexOf(String(a.target)) < 0) return fail('اختر العيار المطلوب.');
        var theo = r4(pureIn * 24 / t), alloy = r4(theo - sumW);
        if (alloy < -0.005) return fail('العيار المطلوب (' + t + ') أعلى من عيار الخامات، فلا يمكن الوصول إليه بإضافة معدن. اختر عيارا أقل.');
        if (alloy < 0) alloy = 0;
        var actual = a.actual === '' || a.actual == null ? theo : r4(num(a.actual));
        if (!(actual > 0)) return fail('اكتب وزن الناتج الفعلي.');
        var pureOut = r4(pure(actual, t)), lossP = r4(pureIn - pureOut);
        if (lossP < -0.005) return fail('الذهب الخالص في الناتج (' + pureOut.toFixed(3) + ') أكبر من الداخل (' + pureIn.toFixed(3) + '). هذا مستحيل، راجع الوزن.');
        if (lossP < 0) lossP = 0;
        var tol = a.tol !== '' && a.tol != null && num(a.tol) >= 0 ? num(a.tol) : set.tol, norm = r4(Math.min(lossP, pureIn * tol / 100)), abn = r4(lossP - norm);
        var px = a.alloyPx !== '' && a.alloyPx != null && num(a.alloyPx) >= 0 ? num(a.alloyPx) : set.alloyPx, lab = a.labor !== '' && a.labor != null && num(a.labor) >= 0 ? num(a.labor) : set.labor;
        var c24 = ad.stock(s, 24).cost24 || 0, sar = r2(pureIn * c24), sarExp = r2(abn * c24), alloyCost = r2(alloy * px), laborCost = r2(actual * lab);
        var outCost = r2(sar - sarExp + alloyCost + laborCost);
        var kind = ALLOY[a.alloyKind] ? a.alloyKind : 'cu', br = String(a.branch || '').trim();
        var entry = [{ a: '1201', w: pureOut, s: outCost }, { a: lossAcct(), w: lossP, s: sarExp }, { a: '1201', w: -pureIn, s: -sar }, { a: '1101', w: 0, s: -alloyCost }, { a: '2102', w: 0, s: -laborCost }];
        return { lines: lines, ins: ins, sumW: sumW, pureIn: pureIn, target: t, theo: theo, alloy: alloy, actual: actual, pureOut: pureOut, lossP: lossP, lossPct: pureIn > 0 ? r2(lossP / pureIn * 100) : 0, tol: tol, norm: norm, abn: abn,
            over: abn > 0.00005, c24: c24, sar: sar, sarExp: sarExp, alloyKind: kind, alloyPx: px, alloyCost: alloyCost, laborPer: lab, laborCost: laborCost, outCost: outCost, perG: actual > 0 ? r2(outCost / actual) : 0, branch: br, entry: entry };
    }
    function run(s, a) {
        var pl = plan(s, a); if (pl.error) return pl; var d = st(s), ad = mod().invAdapter; d.seq += 1; var id = 'CA-' + pad(d.seq), n0 = s.book.je.length;
        acc.post(s.book, 'صب وتحويل إلى عيار ' + pl.target + ' (ناتج ' + pl.actual + ' جم، سبيكة ' + N(pl.alloy, 3) + ' جم)' + (pl.branch ? ' - ' + pl.branch : ''), id, pl.entry);
        ad.castMove(s, pl.ins, pl.target, pl.actual, pl.norm, pl.abn, id, false);
        var r = { id: id, date: s.inv.date, time: s.inv.time || '', branch: pl.branch, note: String(a.note || '').trim(), lines: pl.lines, target: pl.target, sumW: pl.sumW, pureIn: pl.pureIn, theo: pl.theo, alloy: pl.alloy, alloyKind: pl.alloyKind, actual: pl.actual, pureOut: pl.pureOut,
            lossP: pl.lossP, lossPct: pl.lossPct, norm: pl.norm, abn: pl.abn, over: pl.over, alloyCost: pl.alloyCost, laborCost: pl.laborCost, sarExp: pl.sarExp, outCost: pl.outCost, perG: pl.perG, ins: pl.ins, jeFrom: n0, jeTo: s.book.je.length, reversed: false };
        d.recs.push(r); return { rec: r };
    }
    function reverse(s, id) {
        var r = recOf(s, id); if (!r) return fail('أمر الصب غير موجود.'); if (r.reversed) return fail('معكوس بالفعل.'); var ad = mod().invAdapter;
        if (ad.stock(s, r.target).grams < r.actual - 0.00005) return fail('ذهب عيار ' + r.target + ' الناتج صُرف جزء منه. اعكس الحركات اللاحقة أولا.');
        for (var j = r.jeFrom; j < r.jeTo; j++) { var e = s.book.je[j]; acc.post(s.book, 'عكس قيد J' + e.n + ': ' + e.desc, r.id, e.lines.map(function (q) { return { a: q.a, w: -q.w, s: -q.s }; })); }
        ad.castMove(s, r.ins, r.target, r.actual, r.norm, r.abn, r.id, true); r.reversed = true; return { rec: r };
    }
    // ---------- حركة مخزون الذهب بالعيار (جرام) ----------
    function moves(s) {
        var L = [];
        if (is2()) (s.ledger || []).forEach(function (e) { if (e.to === 'vault') L.push({ date: e.date || '', karat: e.karat, d: e.gross, desc: e.desc, ref: e.ref || '', n: e.n }); if (e.from === 'vault') L.push({ date: e.date || '', karat: e.karat, d: -e.gross, desc: e.desc, ref: e.ref || '', n: e.n }); });
        else (s.stkLog || []).forEach(function (e) { L.push({ date: e.date, karat: e.karat, d: e.d, desc: e.desc, ref: e.ref, n: e.n }); });
        return L;
    }
    // وصف مقروء للمرجع: نوع المستند + الرقم + الطرف، ومسار الشاشة التي تفتحه
    function refInfo(s, ref) {
        ref = String(ref || ''); var pre = ref.replace(/[-0-9].*$/, ''), I = s.inv || {}, t = '', tab = '', path = '', who = '';
        function byId(L, id) { for (var i = 0; i < (L || []).length; i++) if (L[i].id === id) return L[i]; return null; }
        if (pre === 'SB' || pre === 'MO') { var o = byId(s.orders, ref); t = 'أمر تشغيل'; tab = 'orders'; path = 'المصنع > أوامر التشغيل'; who = o ? o.desc : ''; }
        else if (pre === 'WO') { var w = byId(s.wos, ref); t = 'أمر عمل'; tab = 'wo'; path = 'المصنع > أوامر العمل'; who = w ? w.name : ''; }
        else if (pre === 'PO') { var po = byId(I.po && I.po.list, ref); t = 'أمر شراء'; tab = 'po'; path = 'المشتريات > أوامر الشراء'; who = po ? po.supplier : ''; }
        else if (pre === 'INV' || pre === 'CN') { var iv = byId(I.list, ref) || byId(I.notes, ref); t = pre === 'INV' ? 'فاتورة مبيعات' : 'إشعار دائن (مرتجع مبيعات)'; tab = 'inv'; path = 'المبيعات > فاتورة المبيعات'; who = iv ? (iv.custName || iv.buyer && iv.buyer.name || '') : ''; }
        else if (pre === 'SC') { var sc = S.ops.scr && byId(S.ops.scr.st(s).recs, ref); t = 'إيصال شراء كسر'; tab = 'scr'; path = 'المشتريات > شراء كسر من الأفراد'; who = sc ? sc.name : ''; }
        else if (pre === 'CA') { var ca = byId(st(s).recs, ref); t = 'أمر صب'; tab = 'cast'; path = 'المصنع > الصب وتحويل العيار'; who = ca ? ca.branch || '' : ''; }
        else if (pre === 'DM' || pre === 'MD') { t = pre === 'DM' ? 'أمر تفكيك قطعة' : 'أمر تعديل قطعة'; tab = 'dsm'; path = 'الفروع > تفكيك قطع الفروع'; }
        else if (pre === 'ST') { t = 'تحويل كسر من فرع'; tab = 'cus'; path = 'المصنع > الأمانات وتحويل الكسر'; }
        else if (pre === 'MELT') { t = 'عملية صهر'; tab = 'melt'; path = 'المصنع > الصهر والعيار'; }
        else if (pre === 'BUY') { t = 'شراء ذهب من مورد'; tab = 'ops'; path = 'المشتريات > المشتريات والمدفوعات'; }
        else if (pre === 'KH') { t = 'خياس شهري'; tab = 'cg'; path = 'المبيعات > الخياس وذهب العملاء'; }
        return { text: t ? t + ' ' + ref + (who ? ' (' + who + ')' : '') : ref, tab: tab, path: path };
    }
    function karatsOf(s) { var o = {}, ad = mod().invAdapter; [24, 22, 21, 18, 14, 9].forEach(function (k) { o[k] = 1; }); moves(s).forEach(function (m) { o[m.karat] = 1; }); if (!is2()) Object.keys(s.stock || {}).forEach(function (k) { o[k] = 1; }); return Object.keys(o).map(Number).filter(function (k) { return k > 0; }).sort(function (a, b) { return b - a; }); }
    function rate(s, k) { return S.ops.mk && S.ops.mk.rate ? S.ops.mk.rate(s, k) : (s.settings && s.settings.price24 ? s.settings.price24 * k / 24 : 0); }
    function stockRows(s) {
        var ad = mod().invAdapter, c24 = ad.stock(s, 24).cost24 || 0;
        return karatsOf(s).map(function (k) { var g = ad.stock(s, k).grams, p = r4(pure(g, k)); return { karat: k, g: r4(g), pure: p, cost: r2(p * c24), mkt: r2(g * rate(s, k)) }; }).filter(function (r) { return Math.abs(r.g) > 0.00005; });
    }
    function movePeriod(s, from, to) {
        var ad = mod().invAdapter, L = moves(s), out = [];
        karatsOf(s).forEach(function (k) {
            var cur = ad.stock(s, k).grams, all = 0, before = 0, inn = 0, outt = 0, after = 0, n = 0;
            L.forEach(function (m) { if (m.karat !== k) return; all += m.d; if (from && m.date < from) before += m.d; else if (to && m.date > to) after += m.d; else { n++; if (m.d > 0) inn += m.d; else outt -= m.d; } });
            var base = cur - all; // رصيد افتتاحي قبل أول حركة مسجلة (بيانات سابقة للسجل)
            var op = base + before, cl = op + inn - outt;
            out.push({ karat: k, open: r4(op), inn: r4(inn), out: r4(outt), close: r4(cl), n: n, now: r4(cur) });
        });
        return out.filter(function (r) { return Math.abs(r.open) > 0.00005 || r.n || Math.abs(r.close) > 0.00005; });
    }
    // ---------- الشاشات ----------
    function T(v) { if (v && v.nodeType) return h('td', null, v); return h('td', null, String(v == null ? '' : v)); }
    function TH(c) { return h('thead', null, h('tr', null, c.map(function (x) { return h('th', null, x); }))); }
    function wrap(title, content, note) { var box = h('div', { class: 'vc-doc rpt-doc' }, h('h3', { class: 'gs-sub' }, title), content); if (note) box.appendChild(U.note(note)); return h('div', null, box, U.exportBtn(function () { return box; }, title)); }
    function table(head, body, total) { return h('table', { class: 'rpt-t' }, TH(head), h('tbody', null, body.map(function (r) { return h('tr', null, r.map(T)); }), total ? h('tr', { class: 'rpt-total' }, total.map(T)) : null)); }
    function preview(pl) {
        var box = h('div');
        box.appendChild(h('div', { class: 'gs-rows' }, U.row('وزن الخامات', N(pl.sumW, 3) + ' جم'), U.row('الذهب الخالص الداخل', N(pl.pureIn, 4) + ' جم'), U.row('الناتج النظري بعيار ' + pl.target, N(pl.theo, 3) + ' جم'),
            U.row('السبيكة المضافة (' + ALLOY[pl.alloyKind] + ')', N(pl.alloy, 3) + ' جم'), U.row('الناتج الفعلي', N(pl.actual, 3) + ' جم (خالص ' + N(pl.pureOut, 4) + ')'),
            U.row('الفاقد (خالص)', N(pl.lossP, 4) + ' جم = ' + N(pl.lossPct, 3) + '% ' + (pl.over ? '(تجاوز السماح ' + N(pl.tol, 2) + '%: الزائد ' + N(pl.abn, 4) + ' جم مصروف)' : '(ضمن السماح ' + N(pl.tol, 2) + '%)')),
            U.row('تكلفة السبيكة', M(pl.alloyCost)), U.row('مصنعية الصب', M(pl.laborCost)), U.row('تكلفة الناتج', M(pl.outCost) + ' (الجرام ' + M(pl.perG) + ')')));
        var rows = [['م 1201 ذهب ' + pl.target + ' (الناتج)', N(pl.pureOut, 4), M(pl.outCost), ''], ['م ' + lossAcct() + ' هالك الصب (الزائد)', N(pl.lossP, 4), M(pl.sarExp), ''],
            ['د 1201 ذهب الخامات', N(pl.pureIn, 4), '', M(pl.sar)], ['د 1101 النقدية والبنوك (السبيكة)', '', '', M(pl.alloyCost)], ['د 2102 مصنعية مستحقة (الصب)', '', '', M(pl.laborCost)]];
        box.appendChild(table(['الحساب', 'وزن 24 (جم)', 'مدين', 'دائن'], rows)); return box;
    }
    function settingsBox(ctx, s) {
        var ui = ctx.ui, set = st(s).set, f = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'إعدادات الصب'));
        function bind(key, label, get, setf) { if (ui[key] == null) ui[key] = String(get()); var fl = U.field(ui, key, label); fl.querySelector('input').addEventListener('input', function () { var v = num(ui[key]); if (v >= 0) setf(v); }); return fl; }
        f.appendChild(h('div', { class: 'gs-pair' }, bind('caTol', 'نسبة الفاقد المسموح بالمئة (من الخالص)', function () { return set.tol; }, function (v) { set.tol = v; }), bind('caPx', 'سعر جرام السبيكة (ريال)', function () { return set.alloyPx; }, function (v) { set.alloyPx = v; }), bind('caLab', 'مصنعية الصب لكل جرام ناتج (ريال)', function () { return set.labor; }, function (v) { set.labor = v; })));
        return f;
    }
    function tab(ctx, s) {
        var ui = ctx.ui, sec = U.section('أمر صب وتحويل العيار'), d = st(s), dmode = S.ops.dr.on(s);
        if (ui._ca) { sec.appendChild(h('div', { class: 'gs-msg ' + (ui._ca.bad ? 'gs-err' : 'gs-ok'), role: 'status' }, ui._ca.t)); ui._ca = null; }
        sec.appendChild(U.note('الصب: سحب ذهب من المخزون بعيار (مثل 100 جم عيار 24) وإضافة سبيكة معدن (نحاس أو فضة) لتحويله لعيار أقل (مثل 18)، فيزيد الوزن ويبقى الذهب الخالص كما هو. المثال: 100 جم عيار 24 إلى عيار 18 = 133.333 جم، والسبيكة المضافة 33.333 جم (100 × 24 ÷ 18 - 100). التحويل لعيار أعلى (تنقية) غير مدعوم هنا.'));
        sec.appendChild(settingsBox(ctx, s));
        var f = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'أمر صب جديد'));
        if (ui.caT == null) ui.caT = '18'; if (ui.caA == null) ui.caA = ''; if (ui.caK == null) ui.caK = 'cu'; if (ui.caBr == null) ui.caBr = ''; if (ui.caN == null) ui.caN = '';
        for (var i = 0; i < 3; i++) { if (ui['caK' + i] == null) ui['caK' + i] = i === 0 ? '24' : ''; if (ui['caG' + i] == null) ui['caG' + i] = i === 0 ? '100' : ''; }
        for (var j = 0; j < 3; j++) f.appendChild(h('div', { class: 'gs-pair' }, U.select(ui, 'caK' + j, 'خامة ' + (j + 1) + ': العيار', [['', '-']].concat(KS.map(function (k) { return [k, k]; }))), U.field(ui, 'caG' + j, 'الوزن (جم)')));
        f.appendChild(h('div', { class: 'gs-pair' }, U.select(ui, 'caT', 'العيار المطلوب', KS.map(function (k) { return [k, k]; })), U.select(ui, 'caK', 'نوع السبيكة المضافة', Object.keys(ALLOY).map(function (k) { return [k, ALLOY[k]]; }))));
        f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'caA', 'وزن الناتج الفعلي بعد الصب (جم) (اتركه فارغا ليكون النظري)'), U.select(ui, 'caBr', 'الفرع', [['', 'المصنع (بلا فرع)']].concat(branches(s).map(function (b) { return [b, b]; })))));
        f.appendChild(U.field(ui, 'caN', 'ملاحظة (اختياري)', { text: true }));
        var o = function () { var L = []; for (var i = 0; i < 3; i++) L.push({ karat: ui['caK' + i], grams: ui['caG' + i] }); return { lines: L, target: ui.caT, actual: ui.caA, alloyKind: ui.caK, branch: ui.caBr, note: ui.caN }; };
        f.appendChild(U.live(function () { var pl = plan(s, o()); if (pl.error) return U.note(pl.error); return preview(pl); }));
        var fb = U.msgBox(); f.appendChild(fb);
        f.appendChild(U.btn(dmode ? 'احفظ أمر الصب كقيد أولي' : 'نفّذ أمر الصب', function () {
            var r = S.ops.dr.submit(s, 'cast', o()); if (r.error) { U.setMsg(fb, r.error, true); return; }
            ui.caA = ''; ui._ca = { t: r.draft ? S.ops.dr.msgDraft(r, 'أمر الصب') : 'نُفّذ أمر الصب ' + r.result.rec.id + ' وتحدّث مخزون الذهب بالعيار.' }; ctx.refresh(); }));
        sec.appendChild(f);
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'سجل الصب (' + d.recs.length + ')'));
        if (!d.recs.length) sec.appendChild(U.note('لا أوامر صب بعد.')); else {
            d.recs.slice().reverse().forEach(function (r) { var b = h('div', { class: 'gs-row' }, h('strong', null, r.id + ' · ' + r.date + ' · ' + r.sumW + ' جم إلى عيار ' + r.target + ' = ' + r.actual + ' جم' + (r.reversed ? ' · معكوس' : '')));
                if (!r.reversed) b.appendChild(U.btn('اعكس', function () { var x = reverse(s, r.id); ui._ca = x.error ? { t: x.error, bad: true } : { t: 'عُكس ' + r.id + ' بقيد عكسي.' }; ctx.refresh(); }, 'secondary')); sec.appendChild(b); });
        }
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'تقرير الصب'));
        sec.appendChild(h('div', { class: 'gs-form' }, h('div', { class: 'gs-pair' }, U.field(ui, 'caF', 'من تاريخ', { date: true }), U.field(ui, 'caU', 'إلى تاريخ', { date: true })), h('div', { class: 'gs-pair' }, U.select(ui, 'caBf', 'الفرع', [['all', 'الكل']].concat(branches(s).map(function (b) { return [b, b]; }))), U.field(ui, 'caQ', 'بحث (رقم الأمر أو الملاحظة)', { text: true }))));
        sec.appendChild(U.liveQ(ui, 'ca1', ['caF', 'caU', 'caBf', 'caQ'], function () { return report(s, ui); }));
        return sec;
    }
    function report(s, ui) {
        var q = String(ui.caQ || '').trim().toLowerCase(), R = st(s).recs.filter(function (r) { return (!ui.caF || r.date >= ui.caF) && (!ui.caU || r.date <= ui.caU) && (!ui.caBf || ui.caBf === 'all' || r.branch === ui.caBf) && (!q || [r.id, r.note, r.branch].join(' ').toLowerCase().indexOf(q) >= 0); });
        if (!R.length) return U.note('لا أوامر صب بهذه المرشحات.');
        var t = { w: 0, a: 0, o: 0, l: 0, c: 0 };
        var body = R.map(function (r) { if (!r.reversed) { t.w += r.sumW; t.a += r.alloy; t.o += r.actual; t.l += r.lossP; t.c += r.outCost; } return [r.id, r.date, r.branch || 'المصنع', r.lines.map(function (l) { return l.karat + ':' + l.grams; }).join(' + '), r.target, N(r.sumW, 3), N(r.alloy, 3), N(r.actual, 3), N(r.lossP, 4), N(r.lossPct, 2) + '%', M(r.alloyCost), M(r.laborCost), M(r.outCost), r.reversed ? 'معكوس' : (r.over ? 'تجاوز السماح' : 'منفّذ')]; });
        return wrap('سجل الصب', table(['الأمر', 'التاريخ', 'الفرع', 'الخامات (عيار:وزن)', 'العيار الناتج', 'وزن الخامات', 'السبيكة', 'الناتج الفعلي', 'الفاقد الخالص', 'الفاقد %', 'تكلفة السبيكة', 'المصنعية', 'تكلفة الناتج', 'الحالة'], body, ['الإجمالي (المنفّذ)', '', '', '', '', N(t.w, 3), N(t.a, 3), N(t.o, 3), N(t.l, 4), '', '', '', M(r2(t.c)), '']));
    }
    function tabStock(ctx, s) {
        var ui = ctx.ui, sec = U.section('مخزون الذهب حسب العيار');
        sec.appendChild(U.note('رصيد ذهب الخزنة الآن لكل عيار: الوزن بالجرام، الذهب الخالص، التكلفة بمتوسط تكلفة جرام 24، وقيمة السوق من شاشة سعر الذهب اليوم. يتحدث مع كل شراء وصرف وبيع وصب. المخزون في الخزنة كلها (غير موزع على الفروع).'));
        sec.appendChild(h('div', { class: 'gs-btns' }, U.btn('بحث', function () { ctx.refresh(); })));
        var R = stockRows(s); if (!R.length) { sec.appendChild(U.note('لا ذهب في الخزنة.')); return sec; }
        var t = { g: 0, p: 0, c: 0, m: 0 }; R.forEach(function (r) { t.g += r.g; t.p += r.pure; t.c += r.cost; t.m += r.mkt; });
        sec.appendChild(wrap('مخزون الذهب حسب العيار', table(['العيار', 'الوزن (جم)', 'الذهب الخالص (جم)', 'التكلفة', 'قيمة السوق', 'الفرق'], R.map(function (r) { return [r.karat, N(r.g, 3), N(r.pure, 4), M(r.cost), M(r.mkt), M(r2(r.mkt - r.cost))]; }), ['الإجمالي', N(t.g, 3), N(t.p, 4), M(r2(t.c)), M(r2(t.m)), M(r2(t.m - t.c))])));
        return sec;
    }
    function tabMoves(ctx, s) {
        var ui = ctx.ui, sec = U.section('حركة مخزون الذهب بالعيار');
        if (ui.kmF == null) ui.kmF = ''; if (ui.kmU == null) ui.kmU = ''; if (ui.kmK == null) ui.kmK = 'all';
        sec.appendChild(U.note('لكل عيار: الرصيد الافتتاحي والداخل والخارج والرصيد الختامي بالجرام في الفترة، ثم تفاصيل كل حركة (شراء، صرف للتشغيل، استلام ناتج، بيع، كسر، صب). الحركات السابقة لهذا السجل (إن وُجدت في بيانات محفوظة قديمة) تدخل في الرصيد الافتتاحي.'));
        sec.appendChild(h('div', { class: 'gs-form' }, h('div', { class: 'gs-pair' }, U.field(ui, 'kmF', 'من تاريخ', { date: true }), U.field(ui, 'kmU', 'إلى تاريخ', { date: true })), U.select(ui, 'kmK', 'العيار', [['all', 'الكل']].concat(karatsOf(s).map(function (k) { return [String(k), String(k)]; })))));
        sec.appendChild(U.liveQ(ui, 'km1', ['kmF', 'kmU', 'kmK'], function () {
            var P = movePeriod(s, ui.kmF, ui.kmU).filter(function (r) { return ui.kmK === 'all' || String(r.karat) === ui.kmK; }); if (!P.length) return U.note('لا حركات بهذه المرشحات.');
            var t = { o: 0, i: 0, x: 0, c: 0 }; P.forEach(function (r) { t.o += r.open; t.i += r.inn; t.x += r.out; t.c += r.close; });
            var box = h('div'); box.appendChild(wrap('حركة مخزون الذهب بالعيار (ملخص)', table(['العيار', 'افتتاحي (جم)', 'داخل (جم)', 'خارج (جم)', 'ختامي (جم)', 'عدد الحركات'], P.map(function (r) { return [r.karat, N(r.open, 3), N(r.inn, 3), N(r.out, 3), N(r.close, 3), r.n]; }), ['الإجمالي', N(t.o, 3), N(t.i, 3), N(t.x, 3), N(t.c, 3), ''])));
            var D = moves(s).filter(function (m) { return (!ui.kmF || m.date >= ui.kmF) && (!ui.kmU || m.date <= ui.kmU) && (ui.kmK === 'all' || String(m.karat) === ui.kmK); });
            D.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.n - b.n; });
            if (D.length) box.appendChild(wrap('تفاصيل حركة الذهب بالعيار', table(['التاريخ', 'العيار', 'الحركة', 'المستند المصدر', 'مكانه في القائمة', 'داخل (جم)', 'خارج (جم)', 'فتح'], D.map(function (m) { var ri = refInfo(s, m.ref); var bt = ri.tab ? U.btn('فتح', function () { ctx.go(ri.tab); window.scrollTo(0, 0); }, 'secondary') : ''; return [m.date, m.karat, m.desc, ri.text, ri.path, m.d > 0 ? N(m.d, 3) : '', m.d < 0 ? N(-m.d, 3) : '', bt]; }))));
            return box;
        }));
        return sec;
    }
    function checks(s) { var n = 0, ok = true; st(s).recs.forEach(function (r) { if (!r.reversed) n++; }); return [{ ok: ok, label: 'أوامر الصب المنفّذة (' + n + ') قيدها: م 1201 ناتج / د 1201 خامات / د 1101 سبيكة / د 2102 مصنعية، والذهب الخالص محفوظ ما عدا الفاقد' }]; }
    S.ops.ca = { refInfo: refInfo, st: st, plan: plan, run: run, reverse: reverse, report: report, moves: moves, stockRows: stockRows, movePeriod: movePeriod, checks: checks, tab: tab, tabStock: tabStock, tabMoves: tabMoves };
    if (S.ops.dr) S.ops.dr.register('cast', 'أمر صب وتحويل عيار', function (s, a) { return run(s, a); });
})();
