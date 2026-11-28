/*
 * mfg.js: أوامر التصنيع (خطة مقابل فعلي). مشترك بين المحاكيين.
 * أمر التصنيع MP مستند تخطيط: الصنف، العيار، وزن الذهب المخطط صرفه، عدد القطع، الفاقد المتوقع %، المصنعية المخططة، والوزن المتوقع للناتج.
 * لا قيد على الخطة نفسها. "ابدأ التنفيذ" يصرف الذهب وينشئ أمر التشغيل الحقيقي (قسم/عهدة) ويربطه، وهذا الصرف يمر بوضع القيود
 * (أولي أو مباشر). بعد التشغيل يقارن التقرير الفعلي بالمخطط: وزن الناتج، الفاقد %، المصنعية، تكلفة الجرام.
 */
(function () {
    'use strict';
    var S = window.Sim, acc = S.acc, U = S.ui, r2 = acc.r2, r4 = acc.r4, h = U.h, M = U.M, num = U.num, N = U.N;
    
    S.ops = S.ops || {};
    function is1() { return !!S.m1; }
    function mod() { return S.m1 || S.m2; }
    function fail(t) { return { error: t }; }
    function pad(n) { var x = String(n); while (x.length < 3) x = '0' + x; return x; }
    function st(s) { var o = s.inv.ops; if (!o) o = s.inv.ops = {}; if (!o.mp) { o.mp = []; o.mpSeq = 0; } return o; }
    function find(s, id) { var L = st(s).mp; for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
    function divs() { return is1() ? Object.keys(S.m1.DIVS).map(function (k) { return [k, S.m1.DIVS[k].name]; }) : []; }
    // افتراضيات الخطة من إعدادات المراحل
    function defaults(s, div) {
        var stg = is1() ? s.settings.stages[div] : s.settings.stages, loss = 0, lab = 0;
        stg.forEach(function (x) { loss += is1() ? x.allow : x.warn; lab += x.labor; });
        return { loss: r2(loss), labor: r2(lab) };
    }
    function plan(s, o) {
        if (!o.name || !String(o.name).trim()) return fail('اكتب وصف الصنف.');
        if (!(o.gross > 0)) return fail('اكتب وزن الذهب المخطط صرفه.');
        if (!(o.karat > 0)) return fail('اختر العيار.');
        if (is1() && !S.m1.DIVS[o.div]) return fail('اختر القسم.');
        var lossPct = o.lossPct >= 0 ? o.lossPct : 0, labor = o.labor >= 0 ? o.labor : 0;
        if (lossPct >= 100) return fail('الفاقد المتوقع غير منطقي.');
        var p = st(s); p.mpSeq += 1;
        var rec = { id: 'MP-' + pad(p.mpSeq), date: o.date || s.inv.date, name: String(o.name).trim(), div: o.div || '', karat: Number(o.karat), pieces: o.pieces > 0 ? o.pieces : 1, gross: r4(o.gross), lossPct: r2(lossPct), labor: r2(labor), expOut: r4(o.gross * (1 - lossPct / 100)), note: o.note || '', status: 'planned', wo: null, artisans: o.artisans || null };
        p.mp.push(rec); return { mp: rec };
    }
    function cancel(s, id) { var r = find(s, id); if (!r) return fail('الأمر غير موجود.'); if (r.status !== 'planned') return fail('لا يلغى إلا أمر لم يبدأ تنفيذه. الأمر المبدوء له أمر تشغيل ' + r.wo + ' يُدار من تبويبه.'); r.status = 'cancelled'; return { mp: r }; }
    function start(s, o) {
        var r = find(s, o.id); if (!r) return fail('الأمر غير موجود.'); if (r.status !== 'planned') return fail('الأمر ليس في حالة مخطط.');
        var m = mod(), x;
        if (is1()) x = m.createOrder(s, r.div, r.name, r.karat, r.pieces, r.gross);
        else x = m.createWO(s, r.name, r.karat, r.gross, (o.artisans || r.artisans || ['خالد', 'ياسر', 'سامي', 'ماهر']).slice(), r.pieces);
        if (x.error) return x;
        r.status = 'started'; r.wo = x.id; r.startDate = s.inv.date; return { mp: r };
    }
    function woOf(s, id) { var L = is1() ? s.orders : s.wos; for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
    function actual(s, r) {
        var w = r.wo ? woOf(s, r.wo) : null; if (!w) return null;
        var m = mod(), fin = w.status !== 'open', out = is1() ? (fin ? w.outW : w.cur) : w.cur, labor = 0;
        if (is1()) labor = w.labor || 0; else (w.recs || []).forEach(function (x) { if (x && x.posted) labor += x.labor || 0; });
        var cost = is1() ? w.wipSar : w.sarWip, loss = r4(w.issued - out), pOut = m.pure(out, r.karat);
        return { done: fin, status: fin ? (w.status === 'sold' ? 'مباع' : 'منتهي') : 'قيد التشغيل', issued: w.issued, out: r4(out), loss: loss, lossPct: w.issued > 0 ? r2(loss / w.issued * 100) : 0, labor: r2(labor), cost: r2(cost), perG: pOut > 0 ? r2(cost / pOut) : 0 };
    }
    function compare(s) {
        return st(s).mp.filter(function (r) { return r.status === 'started'; }).map(function (r) {
            var a = actual(s, r); if (!a) return { r: r, a: null };
            return { r: r, a: a, dOut: r4(a.out - r.expOut), dLoss: r2(a.lossPct - r.lossPct), dLabor: r2(a.labor - r.labor) };
        });
    }
    function checks(s) {
        var bad = st(s).mp.filter(function (r) { return r.status === 'started' && !woOf(s, r.wo); });
        return [{ ok: !bad.length, label: 'كل أمر تصنيع مبدوء مرتبط بأمر تشغيل موجود' }];
    }
    function tab(ctx, s) {
        var ui = ctx.ui, sec = U.section('أوامر التصنيع (الخطة مقابل الفعلي)'), m = mod();
        if (ui._mp) { sec.appendChild(h('div', { class: 'gs-msg ' + (ui._mp.bad ? 'gs-err' : 'gs-ok'), role: 'status' }, ui._mp.t)); ui._mp = null; }
        sec.appendChild(U.note('أمر التصنيع خطة بلا قيد: تحدد فيها الذهب المخطط صرفه والفاقد المتوقع والمصنعية. عند "ابدأ التنفيذ" يُصرف الذهب وينشأ أمر التشغيل الحقيقي ويُربط بالأمر، ويمر الصرف بوضع القيود (أولي أو مباشر). بعد ذلك يقارن التقرير الفعلي بالمخطط.'));
        var f = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'خطة تصنيع جديدة'));
        ui.mpK = ui.mpK || '21'; if (is1()) ui.mpV = ui.mpV || Object.keys(S.m1.DIVS)[0];
        var d = defaults(s, ui.mpV);
        if (ui.mpN == null) { ui.mpN = ''; ui.mpG = ''; ui.mpP = '1'; ui.mpL = null; ui.mpW = null; ui.mpT = ''; }
        if (ui.mpL == null) ui.mpL = String(d.loss); if (ui.mpW == null) ui.mpW = String(d.labor);
        if (is1()) { var ds = U.select(ui, 'mpV', 'القسم', divs()); ds.querySelector('select').addEventListener('change', function () { ui.mpL = null; ui.mpW = null; ctx.refresh(); }); f.appendChild(ds); }
        f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'mpN', 'وصف الصنف', { text: true }), U.select(ui, 'mpK', 'العيار', [['24', '24'], ['22', '22'], ['21', '21'], ['18', '18']])));
        f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'mpG', 'وزن الذهب المخطط صرفه (جم إجمالي)'), U.field(ui, 'mpP', 'عدد القطع')));
        f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'mpL', 'الفاقد المتوقع % (من الإعدادات، قابل للتعديل)'), U.field(ui, 'mpW', 'المصنعية المخططة الإجمالية (ريال، من الإعدادات، قابل للتعديل)')));
        f.appendChild(U.field(ui, 'mpT', 'ملاحظة', { text: true }));
        var opts = function () { return { name: ui.mpN, div: ui.mpV, karat: Number(ui.mpK), gross: num(ui.mpG), pieces: num(ui.mpP) || 1, lossPct: num(ui.mpL), labor: num(ui.mpW), note: ui.mpT }; };
        f.appendChild(U.live(function () { var o = opts(); if (!(o.gross > 0)) return U.note('اكتب وزن الذهب لعرض الناتج المتوقع.'); var ad = m.invAdapter.stock(s, o.karat); return U.note('الناتج المتوقع ' + N(o.gross * (1 - o.lossPct / 100), 3) + ' جم · الفاقد المتوقع ' + N(o.gross * o.lossPct / 100, 3) + ' جم · رصيد المخزون عيار ' + o.karat + ': ' + N(ad.grams, 3) + ' جم' + (ad.grams < o.gross ? ' (لا يكفي للتنفيذ الآن)' : '')); }));
        var fb = h('div', { class: 'gs-msg', role: 'status' }); f.appendChild(fb);
        f.appendChild(U.btn('احفظ الخطة', function () { var r = plan(s, opts()); if (r.error) { U.setMsg(fb, r.error, true); return; } ui.mpN = ''; ui.mpG = ''; ui._mp = { t: 'حُفظت الخطة ' + r.mp.id + '. لا قيد عليها حتى تبدأ التنفيذ.' }; ctx.refresh(); }));
        sec.appendChild(f);
        var L = st(s).mp;
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'الأوامر'));
        if (!L.length) sec.appendChild(U.note('لا توجد أوامر تصنيع.'));
        L.slice().reverse().forEach(function (r) {
            var box = h('div', { class: 'gs-form' }, h('strong', null, r.id + ' · ' + r.name), ' · ', r.status === 'planned' ? 'مخطط' : r.status === 'started' ? 'مبدوء ← ' + r.wo : 'ملغى',
                h('div', { class: 'gs-note' }, 'عيار ' + r.karat + ' · صرف مخطط ' + N(r.gross, 3) + ' جم · ناتج متوقع ' + N(r.expOut, 3) + ' جم · فاقد متوقع ' + r.lossPct + '% · مصنعية مخططة ' + M(r.labor)));
            if (r.status === 'planned') {
                var b2 = h('div', { class: 'gs-msg', role: 'status' }); box.appendChild(b2);
                box.appendChild(U.btn(S.ops.dr.on(s) ? 'ابدأ التنفيذ (قيد أولي لصرف الذهب)' : 'ابدأ التنفيذ وصرف الذهب', function () { var x = S.ops.dr.submit(s, 'mostart', { id: r.id }); if (x.error) { U.setMsg(b2, x.error, true); return; } ui._mp = { t: x.draft ? S.ops.dr.msgDraft(x, 'صرف الذهب للأمر ' + r.id) : 'بدأ التنفيذ: أمر التشغيل ' + x.result.mp.wo + ' وصُرف الذهب.' }; ctx.refresh(); }));
                box.appendChild(U.btn('إلغاء الخطة', function () { var x = cancel(s, r.id); ui._mp = x.error ? { t: x.error, bad: true } : { t: 'أُلغيت ' + r.id + '.' }; ctx.refresh(); }, 'secondary'));
            }
            sec.appendChild(box);
        });
        var C = compare(s);
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'تقرير الخطة مقابل الفعلي'));
        if (!C.length) sec.appendChild(U.note('يظهر بعد بدء تنفيذ أمر.'));
        else {
            var head = ['الأمر', 'أمر التشغيل', 'الحالة', 'المصروف (جم)', 'ناتج متوقع', 'ناتج فعلي', 'فرق الناتج', 'فاقد متوقع %', 'فاقد فعلي %', 'فرق الفاقد', 'مصنعية مخططة', 'مصنعية فعلية', 'فرق المصنعية', 'تكلفة الجرام الخالص'];
            var tb = h('table', { class: 'rpt-t' }, h('thead', null, h('tr', null, head.map(function (x) { return h('th', null, x); }))), h('tbody', null, C.map(function (c) {
                var a = c.a; if (!a) return h('tr', null, [c.r.id, c.r.wo, 'غير موجود'].map(function (x) { return h('td', null, String(x)); }));
                return h('tr', null, [c.r.id, c.r.wo, a.status, N(a.issued, 3), N(c.r.expOut, 3), N(a.out, 3), N(c.dOut, 3), c.r.lossPct + '%', a.lossPct + '%', c.dLoss + '%', M(c.r.labor), M(a.labor), M(c.dLabor), M(a.perG)].map(function (x) { return h('td', null, String(x)); }));
            })));
            sec.appendChild(tb); sec.appendChild(U.note('للأمر الجاري يمثل الناتج الفعلي الوزن الحالي بعد المراحل المنجزة فقط، فيظهر فرق الناتج والفاقد نهائيا عند انتهاء الأمر.')); sec.appendChild(U.exportBtn(function () { return tb; }, 'تصنيع: الخطة مقابل الفعلي'));
        }
        return sec;
    }
    S.ops.mp = { plan: plan, cancel: cancel, start: start, actual: actual, compare: compare, checks: checks, tab: tab, list: function (s) { return st(s).mp; }, defaults: defaults };
    if (S.ops.dr) S.ops.dr.register('mostart', 'صرف ذهب لأمر تصنيع', function (s, a) { return start(s, a); });
})();
