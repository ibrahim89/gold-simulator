/* شاشة "سعر الذهب اليوم": لوحة أسعار السوق الوحيدة. سعر جرام لكل عيار ذهب (عيار 24 هو الأساس والباقي يُشتق بالعيار ÷ 24 وقابل للتعديل)،
 * سعر جرام الفضة، وسعر القيراط للأحجار والألماس حسب النوع. كل تغيير يُسجَّل بالتاريخ والوقت ومن غيّره ويظهر في السجل بتصدير Excel.
 * تقرأ منها كل الشاشات: الفواتير (s.inv.rates)، شراء الكسر، قيمة الأحجار الافتراضية عند استلام قطع الفروع. الأسعار الثابتة تبقى للأجور والقطع التامة ذات السعر الثابت فقط. */
(function () {
    'use strict';
    var S = window.Sim, acc = S.acc, U = S.ui, r2 = acc.r2, h = U.h, M = U.M, num = U.num, N = U.N;
    S.ops = S.ops || {};
    var KS = ['24', '22', '21', '18', '14', '9'];
    function fail(t) { return { error: t }; }
    function st(s) { var o = s.inv.ops; if (!o) o = s.inv.ops = {}; if (!o.mk) o.mk = { log: [], stones: {}, ovr: {} }; return o.mk; }
    function derive(p24, k) { return r2(p24 * Number(k) / 24); }
    function stonePrice(s, type) { var t = String(type || '').trim().toLowerCase(), m = st(s).stones; for (var k in m) if (k.toLowerCase() === t && m[k] > 0) return m[k]; return 0; }
    function rate(s, k) { var r = s.inv.rates[String(k)]; return r > 0 ? r : (s.inv.rates['24'] > 0 ? derive(s.inv.rates['24'], k) : 0); }
    function set(s, a) {
        var p24 = num(a.p24); if (!(p24 > 0)) return fail('اكتب سعر جرام عيار 24 (الأساس).'); var by = String(a.by || '').trim(); if (!by) return fail('اكتب اسم من يضبط السعر.');
        var ag = num(a.ag); if (!(ag > 0)) return fail('اكتب سعر جرام الفضة 999.');
        var d = st(s), snap = { '24': r2(p24) }, ovr = {}, i;
        for (i = 1; i < KS.length; i++) { var k = KS[i], v = a.rates && a.rates[k] !== '' && a.rates[k] != null ? num(a.rates[k]) : 0, dv = derive(p24, k); if (v > 0) { snap[k] = r2(v); ovr[k] = Math.abs(v - dv) > 0.005; } else { snap[k] = dv; ovr[k] = false; } }
        var stones = {}; (a.stones || []).forEach(function (x) { var t = String(x.type || '').trim(), p = num(x.price); if (t && p > 0) stones[t] = r2(p); }); if (!(a.keepStones === false)) Object.keys(d.stones).forEach(function (t) { if (!(t in stones) && !(a.dropStones && a.dropStones.indexOf(t) >= 0)) stones[t] = d.stones[t]; });
        KS.forEach(function (k) { s.inv.rates[k] = snap[k]; }); s.inv.rates.ag = r2(ag); d.stones = stones; d.ovr = ovr;
        var e = { date: s.inv.date, time: s.inv.time || '', by: by, note: String(a.note || '').trim(), rates: JSON.parse(JSON.stringify(snap)), ag: r2(ag), ovr: JSON.parse(JSON.stringify(ovr)), stones: JSON.parse(JSON.stringify(stones)) };
        d.log.push(e); return { entry: e };
    }
    function T(v) { return h('td', null, String(v == null ? '' : v)); }
    function TH(c) { return h('thead', null, h('tr', null, c.map(function (x) { return h('th', null, x); }))); }
    function tab(ctx, s) {
        var ui = ctx.ui, d = st(s), sec = U.section('سعر الذهب اليوم'), r = s.inv.rates;
        if (ui._mk) { sec.appendChild(h('div', { class: 'gs-msg ' + (ui._mk.bad ? 'gs-err' : 'gs-ok'), role: 'status' }, ui._mk.t)); ui._mk = null; }
        sec.appendChild(U.note('لوحة أسعار السوق الوحيدة: سعر جرام كل عيار ذهب (عيار 24 هو الأساس، والباقي يُشتق بالعيار ÷ 24 ويمكن تعديله يدويا)، وسعر جرام الفضة، وسعر القيراط للأحجار والألماس حسب النوع. تقرأ منها الفواتير وشراء الكسر وقيم الأحجار الافتراضية. تبقى الأسعار الثابتة للأجور والقطع التامة ذات السعر الثابت فقط. كل تغيير يُسجَّل بتاريخه ووقته ومن ضبطه.'));
        var last = d.log[d.log.length - 1]; sec.appendChild(U.note(last ? 'آخر ضبط: ' + last.date + ' ' + last.time + ' بواسطة ' + last.by + '.' : 'لم يُسجَّل ضبط بعد. الأسعار الحالية افتراضية من الملف.'));
        var f = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'ضبط أسعار اليوم'));
        if (ui.mkP == null) ui.mkP = String(r['24']); KS.slice(1).forEach(function (k) { if (ui['mk' + k] == null) ui['mk' + k] = String(rate(s, k)); }); if (ui.mkA == null) ui.mkA = String(r.ag); if (ui.mkBy == null) ui.mkBy = ''; if (ui.mkN == null) ui.mkN = '';
        f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'mkP', 'سعر جرام عيار 24 (الأساس، ريال)'), U.field(ui, 'mkA', 'سعر جرام الفضة 999 (ريال)')));
        f.appendChild(U.btn('اشتق باقي العيارات من عيار 24', function () { var p = num(ui.mkP); if (p > 0) KS.slice(1).forEach(function (k) { ui['mk' + k] = String(derive(p, k)); }); ctx.refresh(); }, 'secondary'));
        var pr = h('div', { class: 'gs-pair' }); KS.slice(1).forEach(function (k) { pr.appendChild(U.field(ui, 'mk' + k, 'سعر جرام عيار ' + k + (d.ovr[k] ? ' (يدوي)' : ''))); }); f.appendChild(pr);
        var cnt = Object.keys(d.stones).length; for (var i = 0; i < 3; i++) { if (ui['mkT' + i] == null) ui['mkT' + i] = ''; if (ui['mkQ' + i] == null) ui['mkQ' + i] = ''; f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'mkT' + i, 'حجر/ألماس ' + (i + 1) + ': النوع والجودة', { text: true, ph: 'ألماس VS' }), U.field(ui, 'mkQ' + i, 'سعر القيراط (ريال)'))); }
        f.appendChild(U.note(cnt ? 'أسعار القيراط الحالية: ' + Object.keys(d.stones).map(function (t) { return t + ' ' + M(d.stones[t]); }).join('، ') : 'لا أسعار أحجار بعد. أضف نوعا لتُحسب به قيمة الأحجار الافتراضية عند استلام القطع.'));
        f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'mkBy', 'ضُبط بواسطة', { text: true }), U.field(ui, 'mkN', 'ملاحظة', { text: true })));
        var mb = U.msgBox(); f.appendChild(mb);
        f.appendChild(U.btn('احفظ أسعار اليوم', function () { var rr = {}; KS.slice(1).forEach(function (k) { rr[k] = ui['mk' + k]; }); var x = set(s, { p24: ui.mkP, ag: ui.mkA, rates: rr, stones: [0, 1, 2].map(function (i) { return { type: ui['mkT' + i], price: ui['mkQ' + i] }; }), by: ui.mkBy, note: ui.mkN }); if (x.error) { U.setMsg(mb, x.error, true); return; } for (var i = 0; i < 3; i++) { ui['mkT' + i] = ''; ui['mkQ' + i] = ''; } KS.slice(1).forEach(function (k) { ui['mk' + k] = null; }); ui.mkP = null; ui.mkA = null; ui._mk = { t: 'حُفظت أسعار اليوم وتسري على كل الشاشات.' }; ctx.refresh(); }));
        sec.appendChild(f);
        var cur = h('div', { class: 'vc-doc rpt-doc' }); cur.appendChild(h('h3', { class: 'gs-sub' }, 'الأسعار الحالية'));
        cur.appendChild(h('table', { class: 'rpt-t' }, TH(['البند', 'السعر (ريال)', 'الأساس']), h('tbody', null, KS.map(function (k) { return h('tr', null, T('ذهب عيار ' + k + ' (جرام)'), T(M(rate(s, k))), T(k === '24' ? 'أساس' : d.ovr[k] ? 'يدوي' : 'مشتق من 24')); }).concat([h('tr', null, T('فضة 999 (جرام)'), T(M(r.ag)), T('سوق'))]).concat(Object.keys(d.stones).map(function (t) { return h('tr', null, T(t + ' (قيراط)'), T(M(d.stones[t])), T('سوق')); })))));
        sec.appendChild(cur); sec.appendChild(U.exportBtn(function () { return cur; }, 'الأسعار الحالية'));
        var hs = h('div', { class: 'vc-doc rpt-doc' }); hs.appendChild(h('h3', { class: 'gs-sub' }, 'سجل تغييرات الأسعار'));
        hs.appendChild(d.log.length ? h('table', { class: 'rpt-t' }, TH(['التاريخ', 'الوقت', 'بواسطة', '24', '22', '21', '18', '14', '9', 'الفضة 999', 'أحجار (للقيراط)', 'ملاحظة']), h('tbody', null, d.log.slice().reverse().map(function (e) { return h('tr', null, T(e.date), T(e.time), T(e.by), T(e.rates['24']), T(e.rates['22'] + (e.ovr['22'] ? '*' : '')), T(e.rates['21'] + (e.ovr['21'] ? '*' : '')), T(e.rates['18'] + (e.ovr['18'] ? '*' : '')), T(e.rates['14'] + (e.ovr['14'] ? '*' : '')), T(e.rates['9'] + (e.ovr['9'] ? '*' : '')), T(e.ag), T(Object.keys(e.stones).map(function (t) { return t + ' ' + e.stones[t]; }).join('، ')), T(e.note)); }))) : U.note('لا تغييرات مسجلة.'));
        sec.appendChild(hs); sec.appendChild(U.exportBtn(function () { return hs; }, 'سجل تغييرات الأسعار')); sec.appendChild(U.note('* = سعر يدوي لا يساوي المشتق من عيار 24.'));
        return sec;
    }
    S.ops.mk = { st: st, set: set, rate: rate, stonePrice: stonePrice, derive: derive, tab: tab };
})();
