/*
 * app.js  (واجهة المحاكي الأول)
 * ------------------------------------------------------------
 * يبني الشاشات فوق model.js و ui.js. لتعديل شاشة: ابحث عن الدالة المسماة باسمها (tabDash ...).
 * لإضافة قسم جديد: أضف دالة تعيد عنصرا، ثم أضف سطرا في مصفوفة TABS في الأسفل.
 *
 * Sim.app1.mount(عنصر) يشغل المحاكي داخل أي عنصر في الصفحة.
 * لا توجد فترة تجربة ولا تاريخ انتهاء. حر الاستخدام والتعديل بلا أي قيود.
 */
(function () {
    'use strict';
    var S = window.Sim, U = S.ui, m = S.m1, acc = S.acc;
    var h = U.h, N = U.N, M = U.M, num = U.num;
    var state = m.seed(); S.stateOf = function () { return state; };
    S.persist.init('sim1', function () { return state; }, function (x) { state = x; }); var _sv = S.persist.load(); if (_sv) state = _sv; else { try { var _dr = S.demo.run(state, m); if (_dr.bugs && _dr.bugs.length) { state = m.seed(); } } catch (e) { state = m.seed(); } }

    function flash(ctx) {
        var f = ctx.ui._flash; ctx.ui._flash = null;
        return f ? h('div', { class: 'gs-msg ' + (f.bad ? 'gs-err' : 'gs-ok'), role: 'status' }, f.t) : null;
    }
    // ينفذ عملية، فإن نجحت أعاد الرسم مع رسالة، وإلا أظهر الخطأ في صندوق الرسالة
    function run(ctx, box, fn, okText) {
        var r = fn();
        if (r && r.error) { U.setMsg(box, r.error, true); return; }
        ctx.ui._flash = { t: typeof okText === 'function' ? okText(r) : okText };
        ctx.refresh();
    }
    function form(title, children) { return h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, title), children); }

    // ---------- لوحة التحكم ----------
    function tabDash(ctx) {
        var sec = U.section('لوحة التحكم'), b = state.book;
        U.add(sec, flash(ctx));
        var tb = acc.trialBalance(b), bs = acc.balanceSheet(b), is = acc.incomeStatement(b);
        var wip = acc.bal(b, '1202').s + acc.bal(b, '1206').s, fg = acc.bal(b, '1203').s + acc.bal(b, '1207').s;
        var exc = 0; state.orders.forEach(function (o) { o.recs.forEach(function (r) { if (r.exceeded) exc++; }); });
        var kp = [['النقدية', U.sar(m.cash(state)) + ' ريال'], ['مخزون الذهب (تكلفة)', U.sar(acc.bal(b, '1201').s) + ' ريال'], ['ذهب تحت التشغيل', U.sar(wip) + ' ريال'],
            ['منتجات تامة', U.sar(fg) + ' ريال'], ['صافي الربح', U.sar(is.net) + ' ريال'], ['مراحل تجاوزت الهالك', String(exc), exc ? 'red' : '']];
        sec.appendChild(h('div', { class: 'gs-kpis' }, kp.map(function (k) { return h('div', { class: 'gs-kpi ' + (k[2] || '') }, h('span', null, k[0]), h('strong', null, k[1])); })));
        sec.appendChild(U.check(tb.ok && bs.ok, [tb.ok ? 'ميزان المراجعة متوازن' : 'ميزان المراجعة غير متوازن', ' (', M(tb.totD), ' مقابل ', M(tb.totC), '). ', bs.ok ? 'الميزانية متوازنة' : 'الميزانية غير متوازنة', ' (الأصول ', M(bs.totA), ').']));
        sec.appendChild(U.heading('ملخص الأقسام'));
        Object.keys(m.DIVS).forEach(function (d) {
            var os = state.orders.filter(function (o) { return o.div === d; });
            var issued = 0, lossG = 0, lossV = 0, lab = 0, st = 0, cost = 0, done = 0, ex = 0;
            os.forEach(function (o) { issued += o.issued; lab += o.labor; st += o.stones; if (o.status !== 'open') { cost += o.wipSar; done++; } o.recs.forEach(function (r) { lossG += r.loss; lossV += r.lossValue; if (r.exceeded) ex++; }); });
            sec.appendChild(h('div', { class: 'gs-wo' }, h('div', { class: 'gs-wo-head static' }, h('strong', null, m.DIVS[d].name),
                h('span', { class: 'gs-rows' },
                    U.row('عدد الأوامر (منتهية)', h('span', null, N(os.length, 0), ' (', N(done, 0), ')')),
                    U.row('الذهب المصروف', h('span', null, N(issued), ' جم')),
                    U.row('إجمالي الهالك', h('span', null, N(lossG), ' جم (', N(issued ? lossG / issued * 100 : 0), ' بالمئة)')),
                    U.row('قيمة الهالك (للمعلومية)', M(lossV)),
                    U.row('المصنعية والأحجار', h('span', null, M(lab), ' + ', M(st))),
                    U.row('تكلفة الأوامر المنتهية', M(cost)),
                    U.row('مراحل تجاوزت المسموح', N(ex, 0))))));
        });
        sec.appendChild(U.heading('مطابقة الدفاتر مع السجلات الفعلية (وزن 24 بالجرام)'));
        m.reconcile(state).forEach(function (r) { sec.appendChild(U.check(r.ok, [r.ok ? 'متطابق: ' : 'غير متطابق: ', r.label, ' ', N(r.gl, 3), ' مقابل ', N(r.sub, 3)])); });
        return sec;
    }

    // ---------- العمليات المالية ----------
    function tabOps(ctx) {
        var ui = ctx.ui, sec = U.section('المشتريات والمدفوعات'), b = state.book;
        U.add(sec, flash(ctx));
        sec.appendChild(U.note('كل عملية هنا تترحل فورا كقيد يومي. جرّب ثم افتح ميزان المراجعة والميزانية.'));
        ui.buyK = ui.buyK || '21'; ui.buyP = ui.buyP || String(state.settings.price24);
        var m1 = U.msgBox(), m2 = U.msgBox(), m3 = U.msgBox(), m4 = U.msgBox(), m5 = U.msgBox(), m6 = U.msgBox();
        sec.appendChild(h('div', { class: 'gs-form' }, U.note('الشراء من المورد (ذهب أو أحجار) صار مستندا واحدا هو أمر الشراء / فاتورة المشتريات: أنشئ المستند ثم رحّله لإصدار قيد الشراء. لا يوجد إدخال شراء مباشر منفصل.'), U.btn('افتح أوامر الشراء وفواتير المشتريات', function () { ctx.go('po'); })));
        var owedS = -acc.bal(b, '2101').s, owedL = -acc.bal(b, '2102').s;
        sec.appendChild(S.po.payUI(ctx, state, m));
        sec.appendChild(form('سداد مصنعية مستحقة', [U.note(['المصنعية المستحقة ', M(owedL), ' ريال']), U.field(ui, 'payLA', 'المبلغ (ريال)'), m4,
            U.btn('سدّد', function () { run(ctx, m4, function () { return m.payAccount(state, '2102', num(ui.payLA), 'سداد مصنعية للصنايعية'); }, 'تم السداد: من حـ/ 2102 إلى حـ/ 1101.'); })]));
        sec.appendChild(form('مصروف عام نقدي', [U.field(ui, 'exD', 'البيان', { text: true, ph: 'مثال: إيجار' }), U.note('المبلغ قبل الضريبة والمصروف يُسجَّل بالصافي. إن دفعت ضريبة اكتبها في الخانة الاختيارية فتُرحَّل إلى 1301 ضريبة مدخلات قابلة للاسترداد؛ وإن تركتها فارغة فلا ضريبة ولا احتساب تلقائي.'), U.field(ui, 'exA', 'المبلغ قبل الضريبة (ريال)'), U.field(ui, 'exV', 'ضريبة المدخلات المدفوعة (اختياري)'), m5,
            U.btn('سجّل المصروف', function () { run(ctx, m5, function () { return m.expense(state, num(ui.exA), ui.exD, num(ui.exV)); }, 'تم التسجيل في 5201 وسيظهر في قائمة الدخل.'); })]));
        sec.appendChild(form('زيادة رأس المال', [U.field(ui, 'capA', 'المبلغ (ريال)'), m6,
            U.btn('سجّل', function () { run(ctx, m6, function () { return m.injectCapital(state, num(ui.capA)); }, 'تم تسجيل القيد: من حـ/ 1101 إلى حـ/ 3101.'); })]));
        return sec;
    }

    // ---------- أوامر التشغيل ----------
    function orderCard(ctx, o) {
        var ui = ctx.ui, D = m.DIVS[o.div], open = ui.open && ui.open[o.id];
        var head = h('button', { type: 'button', class: 'gs-wo-head', 'aria-expanded': open ? 'true' : 'false', onclick: function () { ui.open = ui.open || {}; ui.open[o.id] = !open; ctx.refresh(); } },
            h('span', { class: 'gs-wo-title' }, h('strong', null, o.id), ' ', o.desc),
            h('span', { class: 'gs-wo-meta' }, D.name, ' · عيار ', h('bdi', null, String(o.karat)), ' · الوزن الحالي ', N(o.cur), ' جم · ', o.status === 'open' ? 'المرحلة: ' + D.stages[o.stage][0] + ' عند ' + D.stages[o.stage][3] : o.status === 'finished' ? 'منتهي، جاهز للبيع' : 'مباع'),
            h('span', { class: 'gs-chips' }, D.stages.map(function (st, i) { var r = o.recs[i]; return h('span', { class: 'gs-chip' + (r ? (r.exceeded ? ' gs-WARN' : ' gs-OK') : (i === o.stage && o.status === 'open' ? ' gs-now' : '')) }, st[0] + (r ? (r.exceeded ? ' · متجاوز' : ' · ضمن المسموح') : '')); })));
        var body = h('div', { class: 'gs-wo-body' });
        if (open) {
            body.appendChild(h('div', { class: 'gs-rows' }, o.recs.map(function (r) {
                return h('div', { class: 'gs-row gs-col' }, h('span', null, h('strong', null, r.name), ' عند ', r.artisan, ' ', U.badge(r.exceeded ? 'WARN' : 'OK', r.exceeded ? 'متجاوز' : 'ضمن المسموح')),
                    h('span', null, 'دخل ', N(r.inW), ' خرج ', N(r.out), ' كسر ', N(r.rec), ' هالك ', N(r.loss), ' جم (', N(r.pct), ' بالمئة، المسموح ', N(r.allow), ') · مصنعية ', M(r.labor)));
            })));
            body.appendChild(U.note(['تكلفة الأمر الحالية: ', M(o.wipSar), ' ريال (ذهب + مصنعية + أحجار ', M(o.stones), ')']));
            var box = U.msgBox();
            if (o.status === 'open') {
                var k = o.id + '_';
                if (ui[k + 'lab'] == null) ui[k + 'lab'] = String(state.settings.stages[o.div][o.stage].labor);
                if (ui[k + 'rec'] == null) ui[k + 'rec'] = '0';
                body.appendChild(form('تسجيل مرحلة ' + D.stages[o.stage][0] + ' (الدخول ' + o.cur.toFixed(2) + ' جم عند ' + D.stages[o.stage][3] + ')', [
                    U.field(ui, k + 'out', 'وزن الخروج (جم)'), U.field(ui, k + 'rec', 'كسر مسترجع (جم)'), U.field(ui, k + 'lab', 'المصنعية (ريال)'),
                    U.live(function () {
                        var out = num(ui[k + 'out']); if (!(out > 0)) return U.note('اكتب وزن الخروج لتظهر النتيجة.');
                        var loss = o.cur - out - num(ui[k + 'rec']);
                        if (loss < -1e-9) return h('span', null, U.badge('BLOCK', 'خطأ في الأوزان'), ' الخروج والكسر أكبر من الدخول');
                        var pct = loss / o.cur * 100, al = state.settings.stages[o.div][o.stage].allow;
                        return h('span', null, 'الهالك ', N(loss), ' جم (', N(pct), ' بالمئة، المسموح ', N(al), ') ', U.badge(pct > al ? 'WARN' : 'OK', pct > al ? 'متجاوز' : 'ضمن المسموح'));
                    }), box,
                    U.btn('سجّل المرحلة', function () { run(ctx, box, function () { return m.recordStage(state, o.id, num(ui[k + 'out']), num(ui[k + 'rec']), num(ui[k + 'lab'])); }, function (r) { ui[k + 'out'] = ''; ui[k + 'lab'] = null; ui[k + 'rec'] = '0'; return 'تم تسجيل المرحلة والقيد' + (r.exceeded ? ' (الهالك تجاوز المسموح، للمتابعة فقط)' : '') + '.'; }); })]));
                if (o.div === 'MO') {
                    var box2 = U.msgBox();
                    body.appendChild(form('صرف ألماس وأحجار للأمر', [U.field(ui, k + 'st', 'القيمة من مخزون الأحجار (ريال)', { hint: 'متاح ' + U.sar(acc.bal(state.book, '1205').s) }), box2,
                        U.btn('اصرف', function () { run(ctx, box2, function () { return m.issueStones(state, o.id, num(ui[k + 'st'])); }, 'تم الصرف: من حـ/ 1206 إلى حـ/ 1205.'); }, 'secondary')]));
                }
            }
            if (o.status === 'finished') {
                var k2 = o.id + '_';
                if (ui[k2 + 'mk'] == null) ui[k2 + 'mk'] = String(state.settings.markup);
                body.appendChild(form('بيع الأمر', [U.note('البيع يتم بإصدار فاتورة مبيعات (عميل، سعر، ضريبة، حقول زاتكا) وتترحل تلقائيا.'),
                    U.btn('إنشاء فاتورة لهذا الأمر', function () { ui.iSel = ui.iSel || {}; ui.iSel[o.id] = true; ctx.go('inv'); })]));
            }
        }
        return h('div', { class: 'gs-wo' }, head, body);
    }
    function tabOrders(ctx) {
        var ui = ctx.ui, sec = U.section('أوامر التشغيل'), box = U.msgBox();
        U.add(sec, flash(ctx));
        ui.nDiv = ui.nDiv || 'MO'; ui.nK = ui.nK || '21'; ui.nP = ui.nP || '1';
        sec.appendChild(form('أمر تشغيل جديد', [
            U.select(ui, 'nDiv', 'القسم', Object.keys(m.DIVS).map(function (d) { return [d, m.DIVS[d].name]; })),
            U.field(ui, 'nDesc', 'وصف الصنف', { text: true, ph: 'مثال: خاتم ألماس' }),
            U.choice(ui, 'nK', 'العيار', ['18', '21', '24']), U.field(ui, 'nP', 'عدد القطع'),
            U.field(ui, 'nW', 'وزن الذهب المصروف (جم)', { hint: 'المخزون: 18=' + state.stock[18].toFixed(1) + ' · 21=' + state.stock[21].toFixed(1) + ' · 24=' + state.stock[24].toFixed(1) + ' جم' }), box,
            U.btn('إنشاء الأمر وصرف الذهب', function () { run(ctx, box, function () { return m.createOrder(state, ui.nDiv, ui.nDesc, Number(ui.nK), num(ui.nP), num(ui.nW)); }, function (r) { ui.nDesc = ''; ui.nW = ''; return 'تم إنشاء ' + r.id + ' وصرف الذهب من 1201 إلى الذهب تحت التشغيل.'; }); })]));
        sec.appendChild(h('div', { class: 'gs-list' }, state.orders.slice().reverse().map(function (o) { return orderCard(ctx, o); })));
        return sec;
    }

    // ---------- العهدة ----------
    function tabCustody(ctx) {
        var sec = U.section('عهدة الصنايعية'), bal = m.custodyBalances(state);
        sec.appendChild(U.note('الصرف يزيد العهدة، والإرجاع وإرجاع الكسر والهالك المسجل تنقصها. الرصيد بوزن 24.'));
        m.ARTISANS.forEach(function (a) {
            var mine = state.orders.filter(function (o) { return o.status === 'open' && m.DIVS[o.div].stages[o.stage][3] === a; });
            sec.appendChild(h('div', { class: 'gs-wo' }, h('div', { class: 'gs-wo-head static' }, h('span', { class: 'gs-wo-title' }, h('strong', null, a), ' ', U.badge(Math.abs(bal[a] || 0) < 0.0005 ? 'OK' : 'WARN', Math.abs(bal[a] || 0) < 0.0005 ? 'لا توجد عهدة' : 'عهدة قائمة')),
                h('span', { class: 'gs-wo-meta' }, 'رصيد العهدة ', N(bal[a] || 0, 3), ' جم 24'),
                h('span', { class: 'gs-rows' }, mine.map(function (o) { return U.row(o.id + ' ' + o.desc + ' (' + m.DIVS[o.div].stages[o.stage][0] + ')', h('span', null, N(o.cur), ' جم')); })))));
        });
        sec.appendChild(U.heading('آخر حركات العهدة'));
        sec.appendChild(h('div', { class: 'gs-rows' }, state.custody.slice().reverse().slice(0, 14).map(function (c) { return h('div', { class: 'gs-row gs-col' }, h('span', null, c.artisan, ' · ', c.type, ' · ', h('bdi', null, c.order)), h('span', null, N(c.gross), ' جم عيار ', h('bdi', null, String(c.karat)), ' = ', N(c.p24, 3), ' جم 24')); })));
        return sec;
    }

    // ---------- تحويل العيارات (حاسبة، كما في ورقة التحويل) ----------
    function tabConv(ctx) {
        var ui = ctx.ui, sec = U.section('تحويل العيارات');
        ui.cW = ui.cW || '1000'; ui.cF = ui.cF || '21'; ui.cT = ui.cT || '18'; ui.mW = ui.mW || '100'; ui.mF = ui.mF || '18'; ui.mT = ui.mT || '21';
        var KS = ['9', '14', '18', '21', '22', '24'];
        sec.appendChild(U.heading('أولا: تحويل وزن من عيار إلى عيار بنفس كمية الذهب الصافي'));
        sec.appendChild(h('div', { class: 'gs-form' }, U.field(ui, 'cW', 'الوزن الحالي (جم)'), U.choice(ui, 'cF', 'العيار الحالي', KS), U.choice(ui, 'cT', 'العيار المطلوب', KS),
            U.live(function () { var w = num(ui.cW), p = m.pure(w, Number(ui.cF)), nw = p * 24 / Number(ui.cT);
                return h('div', { class: 'gs-rows' }, U.row('الذهب الصافي (جم 24)', N(p, 3)), U.row('الوزن بعد التحويل (جم)', N(nw)), U.row('فرق الوزن (جم)', N(nw - w))); })));
        sec.appendChild(U.heading('ثانيا: ذهب عيار 24 المطلوب إضافته لرفع عيار خلطة'));
        sec.appendChild(h('div', { class: 'gs-form' }, U.field(ui, 'mW', 'وزن الخلطة (جم)'), U.choice(ui, 'mF', 'عيار الخلطة', KS), U.choice(ui, 'mT', 'العيار المطلوب بعد الإضافة', KS),
            U.live(function () { var w = num(ui.mW), a = Number(ui.mF), t = Number(ui.mT);
                if (t <= a) return U.note('العيار المطلوب يجب أن يكون أعلى من عيار الخلطة.');
                var x = w * (t / 24 - a / 24) / (1 - t / 24);
                return h('div', { class: 'gs-rows' }, U.row('ذهب 24 المطلوب إضافته (جم)', N(x)), U.row('الوزن الجديد (جم)', N(w + x))); })));
        sec.appendChild(U.note('هذه الحاسبة لا ترحّل قيودا. المعادلة تفترض أن الإضافة ذهب عيار 24 بالكامل، والنقاوة النظرية = العيار على 24.'));
        return sec;
    }

    // ---------- الإعدادات ----------
    function tabSettings(ctx) {
        var ui = ctx.ui, st = state.settings, sec = U.section('الإعدادات'), confirm = ui.confirmReset;
        sec.appendChild(U.note('التعديل يسري على التسجيلات الجديدة فقط. كل الأرقام تجريبية.'));
        function bind(key, label, get, set) { ui[key] = ui[key] == null ? String(get()) : ui[key]; var f = U.field(ui, key, label); f.querySelector('input').addEventListener('input', function () { set(num(ui[key])); }); return f; }
        sec.appendChild(h('div', { class: 'gs-pair' }, bind('sP', 'سعر جرام 24 الافتراضي (ريال)', function () { return st.price24; }, function (v) { st.price24 = v; }),
            bind('sV', 'ضريبة القيمة المضافة بالمئة', function () { return st.vat; }, function (v) { st.vat = v; }),
            bind('sM', 'هامش البيع الافتراضي بالمئة', function () { return st.markup; }, function (v) { st.markup = v; })));
        sec.appendChild(S.po.importVatSwitch(ctx, state));
        sec.appendChild(S.ops.dr.modeSwitch(ctx, state));
        if (S.ops.v && S.ops.v.advVatBox) sec.appendChild(S.ops.v.advVatBox(ctx, state));
        if (S.ops.dm) sec.appendChild(S.ops.dm.settingBox(ctx, state));
        sec.appendChild(h('h4', { class: 'gs-h' }, 'بيانات المنشأة (تظهر في ترويسة كل فاتورة وإشعار)'));
        sec.appendChild(S.inv.sellerFields(ctx, state));
        Object.keys(m.DIVS).forEach(function (d) {
            sec.appendChild(U.heading(m.DIVS[d].name));
            m.DIVS[d].stages.forEach(function (sg, i) {
                sec.appendChild(h('div', { class: 'gs-pair' }, h('div', { class: 'gs-stage-label' }, h('strong', null, sg[0])),
                    bind('al' + d + i, 'الهالك المسموح بالمئة', function () { return st.stages[d][i].allow; }, function (v) { st.stages[d][i].allow = v; }),
                    bind('lb' + d + i, 'المصنعية الافتراضية (ريال)', function () { return st.stages[d][i].labor; }, function (v) { st.stages[d][i].labor = v; })));
            });
        });
        sec.appendChild(S.persist.panel(ctx));
        if (confirm) sec.appendChild(U.note('تنبيه: إعادة الضبط تمسح بياناتك الحالية والمحفوظة في المتصفح وتعيد البيانات الأساسية فقط. صدّر نسخة كاملة قبل ذلك.'));
        sec.appendChild(h('div', { class: 'gs-btns' }, confirm ? [U.btn('تأكيد إعادة الضبط للبيانات الأساسية', function () { state = m.seed(); ctx.ui = {}; ctx.ui._flash = { t: 'أعيدت البيانات التجريبية.' }; ctx.refresh(); }), U.btn('إلغاء', function () { ui.confirmReset = false; ctx.refresh(); }, 'secondary')]
            : U.btn('إعادة الضبط للبيانات الأساسية (بدون السيناريو التجريبي)', function () { ui.confirmReset = true; ctx.refresh(); }, 'secondary')));
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'بيانات تجريبية شاملة'));
        sec.appendChild(U.note('يفتح المحاكي ومعه هذا السيناريو محمّلا من البداية (إن لم تكن لك بيانات محفوظة في المتصفح). إن كان متصفحك يحتفظ ببيانات قديمة فاضغط هنا مرة واحدة. السيناريو يمر على كل أجزاء النظام (مشتريات، خياس، أوامر تصنيع، تفكيك، فروع، مبيعات، سندات، خزينة وبنوك، أصول ثابتة، كسر، موردون وعملاء وقطع) بقيود مرحّلة فعلية، فتظهر في كل التقارير. تمسح بياناتك الحالية.'));
        if (ui.confirmDemo) sec.appendChild(h('div', { class: 'gs-btns' }, [U.btn('تأكيد تحميل البيانات التجريبية الشاملة', function () { state = m.seed(); var r = S.demo.run(state, m); ctx.ui = {}; ctx.ui._demo = r; ctx.ui._flash = { t: 'تم تحميل البيانات التجريبية الشاملة: ' + r.steps.length + ' خطوة، ' + (r.bugs && r.bugs.length ? r.bugs.length + ' أخطاء' : 'بلا أخطاء') + '.' }; ctx.refresh(); }), U.btn('إلغاء', function () { ui.confirmDemo = false; ctx.refresh(); }, 'secondary')]));
        else sec.appendChild(U.btn('إعادة تحميل البيانات التجريبية الشاملة', function () { ui.confirmDemo = true; ctx.refresh(); }, 'secondary'));
        if (ui._demo) { var dr = ui._demo; sec.appendChild(h('table', { class: 'rpt-t' }, h('thead', null, h('tr', null, ['#', 'العملية', 'المستند', 'الحالة'].map(function (x) { return h('th', null, x); }))), h('tbody', null, dr.steps.map(function (x, i) { return h('tr', null, h('td', null, String(i + 1)), h('td', null, String(x.op || x.name || '')), h('td', null, String(x.doc || x.id || '')), h('td', null, (x.err ? 'خطأ: ' + x.err : 'تم (' + x.njes + ' قيد)'))); })))); }
        return sec;
    }

    var TABS = [
        ['dash', 'لوحة التحكم', tabDash], ['ops', 'المشتريات والمدفوعات', tabOps], ['orders', 'أوامر التشغيل', tabOrders], ['custody', 'العهدة', tabCustody],
        ['cat', 'كتالوج الأصناف', function (c) { return S.inv.tabCatalog(c, state); }], ['inv', 'فاتورة المبيعات', function (c) { return S.inv.tab(c, state, m.invAdapter); }], ['cg', 'الخياس وذهب العملاء', function (c) { return S.cg.tab(c, state, m.invAdapter); }], ['po', 'أوامر الشراء', function (c) { return S.po.tab(c, state, m); }], ['lc', 'التكلفة الواصلة', function (c) { return S.lc.tab(c, state); }], ['rpt', 'تقارير المشتريات', function (c) { return S.rpt.tab(c, state); }], ['vat', 'إقرار الضريبة', function (c) { return S.inv.tabVat(c, state); }], ['conv', 'تحويل العيارات', tabConv],
        ['pty', 'العملاء والموردون', function (c) { return S.ops.pt.tab(c, state); }], ['sss', 'الأحجار والفضة', function (c) { return S.ops.ss.tab(c, state); }], ['fas', 'الأصول الثابتة', function (c) { return S.ops.fa.tab(c, state); }], ['mfg', 'أوامر التصنيع', function (c) { return S.ops.mp.tab(c, state); }], ['cus', 'الأمانات وتحويل الكسر', function (c) { return S.ops.cu.tab(c, state); }], ['mkt', 'سعر الذهب اليوم', function (c) { return S.ops.mk.tab(c, state); }], ['scr', 'شراء كسر من الأفراد', function (c) { return S.ops.scr.tab(c, state); }], ['cast', 'الصب وتحويل العيار', function (c) { return S.ops.ca.tab(c, state); }], ['ckstk', 'مخزون الذهب حسب العيار', function (c) { return S.ops.ca.tabStock(c, state); }], ['ckmov', 'حركة الذهب بالعيار', function (c) { return S.ops.ca.tabMoves(c, state); }], ['bro', 'الفروع وطلبياتها', function (c) { return S.ops.dm.broTab(c, state); }], ['dsm', 'تفكيك قطع الفروع', function (c) { return S.ops.dm.tab(c, state); }], ['scn', 'جرد المخزون', function (c) { return S.ops.sc.tab(c, state); }], ['drf', 'القيود الأولية', function (c) { return S.ops.dr.tab(c, state); }], ['vch', 'السندات والعملاء', function (c) { return S.ops.v.tab(c, state, m); }],
        ['stk', 'المخزون المتاح', function (c) { return S.ops.sk.tabAvail(c, state); }], ['sval', 'تقييم المخزون', function (c) { return S.ops.sk.tabVal(c, state); }], ['sloc', 'المخزون حسب الموقع', function (c) { return S.ops.sk.tabLoc(c, state); }], ['smov', 'حركة المخزون', function (c) { return S.ops.sk.tabMovement(c, state); }], ['smin', 'الحد الأدنى والأصناف الراكدة', function (c) { return S.ops.sk.tabMin(c, state); }], ['catr', 'قائمة كتالوج الأصناف', function (c) { return S.ops.sk.tabCatList(c, state); }],
        ['icard', 'كارت الصنف', function (c) { return S.ops.ic.tabCard(c, state); }], ['pmov', 'حركة القطعة', function (c) { return S.ops.ic.tabMove(c, state); }], ['srep', 'تقرير المبيعات', function (c) { return S.ops.sr.tab(c, state); }], ['ocost', 'تكاليف الطلبيات', function (c) { return S.ops.ic.tabCosts(c, state); }], ['journal', 'القيود', function (c) { return U.viewJournal(state.book, c, S.po.drafts(state).concat(S.ops.dr.list(state))); }], ['ledger', 'كشف حساب', function (c) { return U.viewLedger(state.book, c, S.po.drafts(state).concat(S.ops.dr.list(state))); }], ['coa', 'شجرة الحسابات', function () { return U.viewCOA(state.book); }], ['tb', 'ميزان المراجعة', function (c) { return U.viewTB(state.book, c, S.po.drafts(state).concat(S.ops.dr.list(state))); }],
        ['tra', 'حسابات الخزينة والبنوك', function (c) { return S.ops.tr.tabAccts(c, state); }], ['trr', 'سندات قبض الخزينة', function (c) { return S.ops.tr.tabRcv(c, state); }], ['trp', 'سندات صرف الخزينة', function (c) { return S.ops.tr.tabPay(c, state); }], ['trx', 'التحويل بين الحسابات', function (c) { return S.ops.tr.tabXfer(c, state); }], ['trs', 'كشف حساب الخزينة أو البنك', function (c) { return S.ops.tr.tabStmt(c, state); }], ['trc', 'التسوية البنكية', function (c) { return S.ops.tr.tabRecon(c, state); }],
        ['is', 'قائمة الدخل', function () { return U.viewIS(state.book); }], ['bs', 'الميزانية', function () { return U.viewBS(state.book); }], ['set', 'الإعدادات', tabSettings]
    ];

    var MENU = [
        { k: 'home', t: 'الرئيسية', items: ['dash'] },
        { k: 'pur', t: 'المشتريات', items: [{ h: 'المستندات' }, 'po', 'lc', 'scr', 'ops', { h: 'السندات' }, 'vch', { h: 'التقارير والبحث' }, 'rpt'] },
        { k: 'sal', t: 'المبيعات', items: [{ h: 'المستندات' }, 'inv', 'cg', 'mkt', { h: 'السندات' }, 'vch', { h: 'التقارير والبحث' }, 'srep', 'ocost'] },
        { k: 'fac', t: 'المصنع', items: ['orders', 'wo', 'mfg', 'cast', 'cus', 'custody', 'cust', 'conv', 'melt', 'ledger_m', 'sss'] },
        { k: 'brn', t: 'الفروع', items: ['bro', 'dsm'] },
        { k: 'inv', t: 'المخزون', items: [{ h: 'تقارير المخزون' }, 'ckstk', 'ckmov', 'stk', 'sval', 'sloc', 'smov', 'smin', 'catr', 'icard', 'pmov', { h: 'العمليات' }, 'cat', 'scn'] },
        { k: 'fas', t: 'الأصول الثابتة', items: ['fas'] },
        { k: 'tre', t: 'الخزينة والبنوك', items: [{ h: 'الحسابات' }, 'tra', { h: 'المستندات' }, 'trr', 'trp', 'trx', { h: 'التقارير والمتابعة' }, 'trs', 'trc'] },
        { k: 'acc', t: 'الحسابات', items: [{ h: 'القيود' }, 'drf', 'journal', { h: 'الدفاتر والقوائم' }, 'ledger', 'coa', 'tb', 'is', 'bs', { h: 'الضريبة' }, 'vat'] },
        { k: 'rep', t: 'التقارير والبحث', items: ['rpt', 'srep', 'ckstk', 'ckmov', 'stk', 'sval', 'sloc', 'smov', 'smin', 'catr', 'icard', 'pmov', 'ocost', 'trs', 'trc', 'ledger', 'tb', 'is', 'bs', 'vat'] },
        { k: 'par', t: 'العملاء والموردون', items: ['pty'] },
        { k: 'set', t: 'الإعدادات', items: ['set'] }
    ];

    function mount(el) {
        el.classList.add('gs-root');
        var page = h('div', { class: 'gs-page' });
        el.appendChild(page);
        page.appendChild(h('header', { class: 'gs-hero' }, h('h1', null, 'محاكي نظام محاسبة مصنع الذهب والمجوهرات'),
            h('p', null, 'محاكاة تفاعلية للنموذج الأول: محاسبة الوزن والنقد، قسمان، أوامر تشغيل بأربع مراحل، الهالك المسموح، العهدة، وقوائم مالية كاملة تتحدث مع كل حركة.'),
            h('div', { class: 'gs-callout' }, 'كل الأرقام تجريبية ومختلقة. الصفحة بلا فترة تجربة وبلا تاريخ انتهاء. بياناتك تُحفظ تلقائيا في هذا المتصفح فقط، فصدّر نسخة احتياطية كاملة بانتظام من الإعدادات.')));
        if (S.i18n) page.insertBefore(S.i18n.bar(h), page.firstChild);
        var host = h('div'); page.appendChild(host);
        U.mountApp(host, { afterRender: S.persist.schedule, tabs: TABS, menu: MENU, footer: 'محاكي منطق تجريبي، ليس برنامجا إنتاجيا. الكود مفتوح المصدر وحر الاستخدام والتعديل.' });
        if (S.i18n) S.i18n.attach(el);
    }
    S.app1 = { mount: mount };
})();
