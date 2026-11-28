/*
 * khiyas.js: الخياس (فاقد سبك السبائك والجنيهات) وذهب العملاء (أمانات 2301).
 * يعتمد على accounting.js و ui.js و invoice.js، ويتعامل مع مخزون الذهب عبر محوّل النموذج (ad.stock / ad.adjustStock).
 *
 * 1) قيد الخياس الشهري اليدوي: مدين 5105 (مصروف فترة) / دائن 1201 (مخزون الذهب) بالوزن والقيمة بمتوسط التكلفة.
 *    لا يُحمَّل على أمر تشغيل، لأن الخياس لا يمكن نسبته لطلب بعينه. نسبة الفاقد المسموح قابلة للتعديل ويُحذَّر عند تجاوزها.
 * 2) تصنيع على ذهب العميل: استلام الذهب أمانة في 2301 بالوزن فقط بلا قيد مالي، ثم نموذج تسليم يحسب الوزن المسلّم والمفقود والمتبقي.
 *    المتبقي: يُرد للعميل (وزن فقط) أو يُشترى منه بسعر الجرام بلا ضريبة (مدين 1201 / دائن النقدية 1101).
 *    المفقود: على العميل (وزن فقط) أو على المصنع (مدين 5105 / دائن 1201 بمتوسط التكلفة).
 *    أوزان 2301 و1201 و5105 بوزن عيار 24 الصافي (الوزن × العيار / 24) كبقية النظام.
 * كود مفتوح المصدر وحر الاستخدام والتعديل.
 */
(function () {
    'use strict';
    var S = window.Sim, acc = S.acc, U = S.ui, r2 = acc.r2, r4 = acc.r4, h = U.h, N = U.N, M = U.M, num = U.num;
    function pure(g, k) { return r4(g * k / 24); }
    function pad(n) { var s = String(n); while (s.length < 3) s = '0' + s; return s; }
    function st(s) { if (!s.inv.cg) s.inv.cg = { jobs: [], seq: 0, monthly: [], pct: 0.5 }; return s.inv.cg; }
    function find(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
    var KARATS = ['24', '22', '21', '18'];

    // ---------- 1) قيد الخياس الشهري ----------
    function monthlyPreview(s, ad, o) {
        var k = Number(o.karat), g = o.grams, p = pure(g, k), c = ad.stock(s, k), v = r2(p * c.cost24), cg = st(s);
        var pct = o.handled > 0 ? r4(g / o.handled * 100) : null;
        return { k: k, g: g, p: p, v: v, avail: c.grams, pct: pct, allowed: cg.pct, over: pct != null && pct > cg.pct };
    }
    function postMonthly(s, ad, o) {
        if (!String(o.month || '').trim()) return { error: 'اكتب الشهر، مثال 2026-11.' };
        if (!(o.grams > 0)) return { error: 'اكتب وزن الخياس بالجرام.' };
        var p = monthlyPreview(s, ad, o);
        if (p.g > p.avail + 1e-9) return { error: 'مخزون الذهب عيار ' + p.k + ' هو ' + p.avail.toFixed(2) + ' جم فقط.' };
        acc.post(s.book, 'خياس سبائك وجنيهات عن شهر ' + o.month + ' (' + p.g + ' جم عيار ' + p.k + ')', 'KH-' + o.month, [{ a: '5105', w: p.p, s: p.v }, { a: '1201', w: -p.p, s: -p.v }]);
        ad.adjustStock(s, p.k, -p.g, 'KH-' + o.month, 'خياس شهري ' + o.month);
        st(s).monthly.push({ month: o.month, karat: p.k, grams: p.g, pure: p.p, value: p.v, handled: o.handled > 0 ? o.handled : 0, pct: p.pct, allowed: p.allowed, over: p.over });
        return { entry: p };
    }

    // ---------- 2) ذهب العملاء ----------
    function receive(s, ad, o) {
        var cg = st(s), cust = find(s.inv.customers, o.cust), k = Number(o.karat);
        if (!cust) return { error: 'اختر العميل.' };
        if (!(o.grams > 0)) return { error: 'اكتب وزن الذهب المستلم بالجرام.' };
        if (KARATS.indexOf(String(k)) < 0) return { error: 'اختر العيار.' };
        cg.seq += 1;
        var job = { id: 'CG-' + pad(cg.seq), cust: cust.id, name: cust.name, karat: k, recv: r4(o.grams), note: String(o.note || '').trim(), status: 'open' };
        // أمانة بالوزن فقط: دائن 2301 بلا قيمة مالية
        acc.post(s.book, 'استلام ذهب عميل أمانة ' + job.id + ' من ' + cust.name + ' (' + job.recv + ' جم عيار ' + k + ')', job.id, [{ a: '2301', w: -pure(job.recv, k), s: 0 }]);
        cg.jobs.push(job);
        return { job: job };
    }
    function deliverCalc(s, ad, job, o) {
        var D = 0, pieces = 0, rows = [];
        (o.rows || []).forEach(function (r) { if (r.n > 0 && r.u > 0) { D += r.n * r.u; pieces += r.n; rows.push({ n: r.n, u: r.u }); } });
        D = r4(D);
        var own = o.mode === 'own', L = own ? 0 : r4(o.lost > 0 ? o.lost : 0), R = r4(job.recv - D - L);
        return { D: D, L: L, R: R, rows: rows, pieces: pieces, own: own };
    }
    function deliver(s, ad, o) {
        var cg = st(s), job = find(cg.jobs, o.job);
        if (!job || job.status !== 'open') return { error: 'اختر أمر ذهب عميل مفتوحا.' };
        var c = deliverCalc(s, ad, job, o), k = job.karat;
        if (!(c.D > 0)) return { error: 'اكتب عدد القطع المسلمة ووزن القطعة.' };
        if (c.R < -1e-6) return { error: 'المسلّم والفاقد أثناء الصب (' + r4(c.D + c.L) + ' جم) أكبر من المستلم (' + job.recv + ' جم).' };
        if (c.R < 0) c.R = 0;
        var L = [], cost24 = ad.stock(s, k).cost24, pD = pure(c.D, k), pL = pure(c.L, k), pR = pure(c.R, k), desc = [];
        if (c.own) {
            // التسليم من مخزون المصنع: يخرج ذهب المصنع بالوزن ويدخل مقابله ذهب العميل بنفس الوزن والتكلفة، فلا أثر مالي صافٍ
            if (c.D > ad.stock(s, k).grams + 1e-9) return { error: 'مخزون الذهب عيار ' + k + ' هو ' + ad.stock(s, k).grams.toFixed(2) + ' جم، ولا يكفي لتسليم ' + c.D + ' جم.' };
            var vD = r2(pD * cost24);
            L.push({ a: '1201', w: -pD, s: -vD }, { a: '1201', w: pD, s: vD }, { a: '2301', w: pD, s: 0 });
            desc.push('تسليم ' + c.D + ' جم من مخزون المصنع مقابل ذهب العميل');
        } else {
            L.push({ a: '2301', w: pD, s: 0 });
            desc.push('تسليم ' + c.D + ' جم مسبوكة من ذهب العميل');
        }
        var lossVal = 0, buyVal = 0;
        if (c.L > 0) {
            if (o.bearer === 'factory') {
                if (c.L > ad.stock(s, k).grams + 1e-9) return { error: 'مخزون الذهب عيار ' + k + ' لا يكفي لتحمّل الفاقد أثناء الصب ' + c.L + ' جم.' };
                lossVal = r2(pL * cost24);
                L.push({ a: '2301', w: pL, s: 0 }, { a: '5105', w: pL, s: lossVal }, { a: '1201', w: -pL, s: -lossVal });
                desc.push('فاقد أثناء الصب ' + c.L + ' جم على المصنع (خياس)');
            } else { L.push({ a: '2301', w: pL, s: 0 }); desc.push('فاقد أثناء الصب ' + c.L + ' جم على العميل'); }
        }
        if (c.R > 0) {
            if (o.rest === 'buy') {
                var rate = num(o.price) > 0 ? num(o.price) : s.inv.rates[String(k)];
                if (!(rate > 0)) return { error: 'اكتب سعر الجرام لشراء المتبقي.' };
                buyVal = r2(c.R * rate);
                if (o.bank && S.ops.tr && S.ops.tr.bal(s, o.bank) + 0.005 < buyVal) return { error: 'رصيد الحساب المختار لا يكفي لدفع ' + buyVal.toFixed(2) + ' ريال. اختر حسابا آخر.' };
                if (buyVal > acc.bal(s.book, '1101').s + 0.005) return { error: 'رصيد النقدية لا يكفي لدفع ' + buyVal.toFixed(2) + ' ريال.' };
                L.push({ a: '2301', w: pR, s: 0 }, { a: '1201', w: pR, s: buyVal }, { a: '1101', w: 0, s: -buyVal }); // بلا ضريبة: كسر من عميل
                desc.push('شراء المتبقي ' + c.R + ' جم بسعر ' + rate + ' بلا ضريبة');
            } else { L.push({ a: '2301', w: pR, s: 0 }); desc.push('رد المتبقي ' + c.R + ' جم للعميل'); }
        }
        var n0k = s.book.je.length;
        acc.post(s.book, 'تسليم ' + job.id + ' للعميل ' + job.name + ': ' + desc.join('، '), job.id, L);
        if (buyVal > 0 && o.bank && S.ops.tr) S.ops.tr.tagFrom(s, n0k, o.bank);
        // أثر المخزون: شراء المتبقي يزيد، وتحمّل المصنع للمفقود ينقص. التسليم من المخزون صافيه صفر.
        if (buyVal > 0) ad.adjustStock(s, k, c.R, job.id, 'شراء متبقي ذهب عميل');
        if (lossVal > 0) ad.adjustStock(s, k, -c.L, job.id, 'خياس على المصنع');
        job.status = 'closed';
        job.res = { mode: c.own ? 'own' : 'cast', rows: c.rows, pieces: c.pieces, D: c.D, L: c.L, R: c.R, bearer: c.L > 0 ? o.bearer : null, rest: c.R > 0 ? (o.rest === 'buy' ? 'buy' : 'return') : null, buyVal: buyVal, lossVal: lossVal };
        return { job: job };
    }
    function checks(s) {
        var cg = st(s), open = 0; cg.jobs.forEach(function (j) { if (j.status === 'open') open += pure(j.recv, j.karat); });
        var b = -acc.bal(s.book, '2301').w;
        return [{ label: 'أمانات العملاء 2301 (وزن) مقابل أوامر ذهب العملاء المفتوحة', a: r4(b), b: r4(open), ok: Math.abs(b - open) < 0.0005 }];
    }

    // ---------- الشاشة ----------
    function tab(ctx, s, ad) {
        var ui = ctx.ui, cg = st(s), sec = U.section('الخياس وذهب العملاء');
        if (ui._cg) { sec.appendChild(h('div', { class: 'gs-msg ' + (ui._cg.bad ? 'gs-err' : 'gs-ok'), role: 'status' }, ui._cg.t)); ui._cg = null; }
        sec.appendChild(U.note('الخياس هو فاقد السبك في السبائك والجنيهات. لا يمكن نسبته لطلب بعينه (قد تُسلَّم السبائك من مخزون المصنع)، لذلك يُسجَّل قيدا شهريا يدويا على مصروف الفترة 5105 وليس تكلفة إنتاج.'));

        // نسبة الفاقد المسموح
        sec.appendChild(h('h4', { class: 'gs-h' }, 'نسبة الفاقد المسموح (للمقارنة الشهرية)'));
        if (ui.kPct == null) ui.kPct = String(cg.pct);
        var fp = U.field(ui, 'kPct', 'نسبة الفاقد المسموح % (من وزن السبائك والجنيهات المصنّعة في الشهر) - الافتراضي 0.5%', { hint: 'نسبة افتراضية قابلة للتعديل، حدد نسبة مصنعك الفعلية' });
        fp.querySelector('input').addEventListener('input', function () { var v = num(ui.kPct); if (v >= 0) cg.pct = v; U.runLive(); });
        sec.appendChild(fp);

        // قيد الخياس الشهري
        sec.appendChild(h('h4', { class: 'gs-h' }, 'قيد الخياس الشهري (يدوي)'));
        ui.kK = ui.kK || '24'; if (ui.kM == null) ui.kM = I_month(s);
        var mf = h('div', { class: 'gs-form' }), mbox = U.msgBox();
        mf.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'kM', 'الشهر', { date: 'month' }), U.select(ui, 'kK', 'عيار الذهب الفاقد', KARATS)));
        mf.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'kG', 'وزن الخياس (جم)'), U.field(ui, 'kH', 'وزن السبائك والجنيهات المصنّعة في الشهر (جم، لمقارنة النسبة)', { hint: 'اختياري. بدونه لا تُجرى المقارنة.' })));
        mf.appendChild(U.live(function () {
            if (!(num(ui.kG) > 0)) return U.note('اكتب وزن الخياس لترى القيد قبل ترحيله.');
            var p = monthlyPreview(s, ad, { karat: ui.kK, grams: num(ui.kG), handled: num(ui.kH) });
            var rows = h('div', { class: 'gs-rows' }, U.row('الوزن الصافي عيار 24', h('span', null, N(p.p, 3), ' جم')), U.row('القيمة بمتوسط التكلفة', M(p.v)), U.row('القيد', 'مدين 5105 خياس السبائك والجنيهات / دائن 1201 مخزون الذهب'));
            var out = [rows];
            if (p.pct != null) out.push(U.check(!p.over, [p.over ? 'تحذير: الفاقد ' : 'ضمن الحد: الفاقد ', N(p.pct, 3), '% ', p.over ? 'أعلى من' : 'ضمن', ' الحد المسموح ', N(p.allowed, 3), '%']));
            return h('div', null, out);
        }));
        mf.appendChild(mbox);
        mf.appendChild(U.btn('رحّل قيد الخياس', function () {
            var r = postMonthly(s, ad, { month: ui.kM, karat: ui.kK, grams: num(ui.kG), handled: num(ui.kH) });
            if (r.error) { U.setMsg(mbox, r.error, true); return; }
            ui.kG = ''; ui.kH = ''; ui._cg = { t: 'رُحِّل قيد الخياس: مدين 5105 ' + r.entry.v.toFixed(2) + ' ريال / دائن 1201' + (r.entry.over ? '. تنبيه: تجاوز الحد المسموح.' : '.'), bad: false }; ctx.refresh();
        }));
        sec.appendChild(mf);
        cg.monthly.slice().reverse().forEach(function (e) {
            sec.appendChild(h('div', { class: 'gs-row gs-col' }, h('span', null, 'شهر ', h('bdi', null, e.month), ' · عيار ', String(e.karat), ' · ', N(e.grams, 3), ' جم'),
                h('span', null, 'قيمة ', M(e.value), ' ريال', e.pct != null ? [' · النسبة ', N(e.pct, 3), '%', e.over ? ' (تجاوز الحد)' : ''] : null)));
        });

        // ذهب العملاء
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'تصنيع على ذهب العميل (أمانات 2301)'));
        sec.appendChild(U.note('1) استلم ذهب العميل بالوزن فقط (بلا قيد مالي). 2) عند التسليم سجّل القطع المسلّمة والفاقد أثناء الصب، واختر مصير المتبقي ومن يتحمل الفاقد. فاتورة الأجور تُصدر منفصلة من تبويب فاتورة المبيعات (أجور فقط).'));
        var rf = h('div', { class: 'gs-form' }), rbox = U.msgBox();
        ui.gC = ui.gC || 'C1'; ui.gK = ui.gK || '22';
        rf.appendChild(h('h4', { class: 'gs-h' }, 'استلام ذهب من عميل'));
        rf.appendChild(h('div', { class: 'gs-pair' }, S.ops.pt.custCombo(ctx, s, ui, 'gC', null), U.select(ui, 'gK', 'العيار', KARATS), U.field(ui, 'gW', 'الوزن المستلم (جم)'), U.field(ui, 'gN', 'ملاحظة (اختياري)', { text: true })));
        rf.appendChild(rbox);
        rf.appendChild(U.btn('سجّل الاستلام', function () {
            var r = receive(s, ad, { cust: ui.gC, karat: ui.gK, grams: num(ui.gW), note: ui.gN });
            if (r.error) { U.setMsg(rbox, r.error, true); return; }
            ui.gW = ''; ui.gN = ''; ui.dJ = r.job.id; ui._cg = { t: 'سُجّل الاستلام ' + r.job.id + ': أمانة بالوزن فقط في 2301 بلا قيد مالي.' }; ctx.refresh();
        }));
        sec.appendChild(rf);

        var open = cg.jobs.filter(function (j) { return j.status === 'open'; });
        var df = h('div', { class: 'gs-form' }), dbox = U.msgBox();
        df.appendChild(h('h4', { class: 'gs-h' }, 'نموذج التسليم'));
        if (!open.length) df.appendChild(U.note('لا توجد أوامر ذهب عملاء مفتوحة. سجّل استلاما أولا.'));
        else {
            if (!find(open, ui.dJ)) ui.dJ = open[0].id;
            ui.dMode = ui.dMode || 'cast'; ui.dBear = ui.dBear || 'customer'; ui.dRest = ui.dRest || 'return';
            for (var i = 1; i <= 3; i++) { if (ui['dN' + i] == null) ui['dN' + i] = ''; if (ui['dU' + i] == null) ui['dU' + i] = ''; }
            df.appendChild(U.select(ui, 'dJ', 'أمر ذهب العميل', open.map(function (j) { return [j.id, j.id + ' · ' + j.name + ' · ' + j.recv + ' جم عيار ' + j.karat]; })));
            df.appendChild(U.select(ui, 'dMode', 'مصدر القطع المسلّمة', [['cast', 'سُبكت من ذهب العميل'], ['own', 'سُلّمت من مخزون المصنع (الخياس لا يُحسب لهذا الأمر)']]));
            for (var q = 1; q <= 3; q++) df.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'dN' + q, 'عدد القطع ' + q), U.field(ui, 'dU' + q, 'وزن القطعة ' + q + ' (جم)')));
            df.appendChild(U.live(function () { return ui.dMode === 'cast' ? U.field(ui, 'dL', 'الوزن الفاقد أثناء الصب - الخياس (جم)') : U.note('التسليم من المخزون: لا يُسجَّل فاقد أثناء الصب على هذا الأمر.'); }));
            df.appendChild(U.live(function () {
                var job = find(open, ui.dJ); if (!job) return '';
                var rows = [1, 2, 3].map(function (n) { return { n: num(ui['dN' + n]), u: num(ui['dU' + n]) }; });
                var c = deliverCalc(s, ad, job, { rows: rows, mode: ui.dMode, lost: num(ui.dL) });
                var out = [h('div', { class: 'gs-rows' }, U.row('المستلم', h('span', null, N(job.recv, 3), ' جم')), U.row('المسلّم (' + c.pieces + ' قطعة)', h('span', null, N(c.D, 3), ' جم')),
                    U.row('فاقد أثناء الصب (الخياس)', h('span', null, N(c.L, 3), ' جم')), U.row('المتبقي', h('span', null, N(c.R, 3), ' جم')))];
                if (c.R < -1e-6) out.push(U.note('المسلّم والفاقد أثناء الصب أكبر من المستلم.'));
                if (c.L > 0) out.push(U.select(ui, 'dBear', 'من يتحمل الفاقد أثناء الصب', [['customer', 'العميل (إقفال من 2301 بالوزن بلا قيد مالي)'], ['factory', 'المصنع (مدين 5105 / دائن 1201 بمتوسط التكلفة)']]));
                if (c.R > 0) {
                    out.push(U.select(ui, 'dRest', 'المتبقي', [['return', 'يُرد للعميل (وزن فقط بلا قيد مالي)'], ['buy', 'يُشترى من العميل بسعر الجرام بلا ضريبة (مدين 1201 / دائن النقدية)']]));
                    if (ui.dRest === 'buy') { if (S.ops.tr) out.push(S.ops.tr.bankSel(ui, 'dBk', s, 'يُدفع من حساب')); out.push(U.field(ui, 'dP', 'سعر الجرام (اتركه فارغا لسعر الجرام الحالي ' + s.inv.rates[String(job.karat)] + ')')); out.push(U.note(['قيمة الشراء ', M(r2(c.R * (num(ui.dP) > 0 ? num(ui.dP) : s.inv.rates[String(job.karat)] || 0))), ' ريال، بلا ضريبة لأنه كسر من عميل.'])); }
                }
                return h('div', null, out);
            }));
            df.appendChild(dbox);
            df.appendChild(U.btn('اعتمد التسليم وارحّل القيد', function () {
                var rows = [1, 2, 3].map(function (n) { return { n: num(ui['dN' + n]), u: num(ui['dU' + n]) }; });
                var r = deliver(s, ad, { job: ui.dJ, mode: ui.dMode, rows: rows, lost: num(ui.dL), bearer: ui.dBear, rest: ui.dRest, price: ui.dP, bank: ui.dRest === 'buy' ? ui.dBk : null });
                if (r.error) { U.setMsg(dbox, r.error, true); return; }
                for (var z = 1; z <= 3; z++) { ui['dN' + z] = ''; ui['dU' + z] = ''; } ui.dL = ''; ui.dP = ''; ui.dMode = 'cast'; ui.dBear = 'customer'; ui.dRest = 'return';
                ui._cg = { t: 'اعتُمد التسليم ' + r.job.id + ' ورُحّل القيد. راجع القيود وميزان المراجعة.' }; ctx.refresh();
            }));
        }
        sec.appendChild(df);
        checks(s).forEach(function (r) { sec.appendChild(U.check(r.ok, [r.ok ? 'متطابق: ' : 'غير متطابق: ', r.label, ' ', N(r.a, 3), ' مقابل ', N(r.b, 3)])); });
        cg.jobs.slice().reverse().forEach(function (j) {
            var r = j.res;
            sec.appendChild(h('div', { class: 'gs-wo' }, h('div', { class: 'gs-wo-head static' }, h('span', { class: 'gs-wo-title' }, h('strong', null, j.id), ' ', j.name),
                h('span', { class: 'gs-wo-meta' }, 'عيار ', String(j.karat), ' · مستلم ', N(j.recv, 3), ' جم · ', j.status === 'open' ? 'مفتوح' : ['مغلق: مسلّم ', N(r.D, 3), ' (', String(r.pieces), ' قطعة) · فاقد أثناء الصب ', N(r.L, 3), r.bearer ? (r.bearer === 'factory' ? ' على المصنع' : ' على العميل') : '', ' · متبقي ', N(r.R, 3), r.rest ? (r.rest === 'buy' ? ' (اشتُري ' + r.buyVal.toFixed(2) + ' ريال)' : ' (رُد للعميل)') : '', r.mode === 'own' ? ' · من مخزون المصنع' : '']))));
        });
        return sec;
    }
    function I_month(s) { return (s.inv.date || '').slice(0, 7); }

    S.cg = { monthlyPreview: monthlyPreview, postMonthly: postMonthly, receive: receive, deliver: deliver, deliverCalc: deliverCalc, checks: checks, tab: tab, st: st };
})();
