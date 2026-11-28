/*
 * model.js  (منطق المحاكي الأول: نموذج الحزمة الأولى)
 * ------------------------------------------------------------
 * يحاكي نموذج الإكسل الأول: محاسبة مزدوجة بالوزن والنقد، قسمان (سبك السبائك والجنيهات
 * وطلبيات المجوهرات)، أوامر تشغيل بأربع مراحل، هالك مسموح لكل مرحلة، عهدة الصنايعية،
 * وتكلفة القطعة. لا توجد واجهة هنا: دوال نقية تغيّر الحالة وترحّل القيود عبر accounting.js.
 *
 * كل الأرقام تجريبية. لا يوجد في الكود أي تاريخ انتهاء أو فترة تجربة أو قفل.
 * ترخيص: حر الاستخدام والتعديل بلا أي قيود.
 */
(function () {
    'use strict';
    var S = window.Sim = window.Sim || {};
    var acc = S.acc, r2 = acc.r2, r4 = acc.r4;

    // تعريف القسمين: حسابات كل قسم ومراحله (الاسم، الهالك المسموح %، المصنعية الافتراضية ريال، الصنايعي)
    var DIVS = {
        SB: { name: 'سبك السبائك والجنيهات', prefix: 'SB', wip: '1202', fg: '1203', rev: '4101', loss: '5101',
            stages: [['صهر وتنقية', 0.15, 200, 'أحمد'], ['سبك', 0.1, 200, 'محمود'], ['ختم وترقيم', 0.1, 200, 'خالد'], ['فحص وتغليف', 0.05, 200, 'سعيد']] },
        MO: { name: 'طلبيات المجوهرات', prefix: 'MO', wip: '1206', fg: '1207', rev: '4102', loss: '5103',
            stages: [['صهر وصب', 1.2, 1600, 'أحمد'], ['تركيب', 0.6, 1400, 'محمود'], ['ترصيع', 0.4, 1200, 'خالد'], ['تلميع', 0.3, 800, 'سعيد']] }
    };
    var ARTISANS = ['أحمد', 'محمود', 'خالد', 'سعيد'];

    function pure(g, k) { return g * k / 24; }

    function defaultSettings() {
        var st = { price24: 330, vat: 15, markup: 8, importVat: false, stages: {} };
        Object.keys(DIVS).forEach(function (d) { st.stages[d] = DIVS[d].stages.map(function (s) { return { allow: s[1], labor: s[2] }; }); });
        return st;
    }

    function newState() {
        return { book: acc.newBook(), orders: [], stock: { 18: 0, 21: 0, 22: 0, 24: 0 }, custody: [], settings: defaultSettings(), seq: { SB: 0, MO: 0 }, inv: S.inv.initState() };
    }

    function avg24(s) { // متوسط تكلفة جرام 24 في مخزون 1201 (متوسط متحرك)
        var b = acc.bal(s.book, '1201');
        return b.w > 0.0001 ? b.s / b.w : s.settings.price24;
    }
    function cash(s) { return acc.bal(s.book, '1101').s; }
    function fail(msg) { return { error: msg }; }

    // ---------- العمليات المالية ----------
    function injectCapital(s, amount) {
        if (!(amount > 0)) return fail('اكتب مبلغا أكبر من صفر.');
        acc.post(s.book, 'إيداع رأس المال', 'CAP', [{ a: '1101', w: 0, s: amount }, { a: '3101', w: 0, s: -amount }]);
        return {};
    }
    function slog(s, k, d, desc, ref) { if (!(Math.abs(d) > 1e-9)) return; (s.stkLog || (s.stkLog = [])).push({ date: s.inv && s.inv.date || '', karat: Number(k), d: r4(d), desc: desc || '', ref: ref || '', n: s.book.je.length }); }
    function buyGold(s, karat, grams, price24) {
        if (!(grams > 0) || !(price24 > 0)) return fail('اكتب وزنا وسعرا أكبر من صفر.');
        var p = pure(grams, karat), v = r2(p * price24);
        var iv = S.inv.inputVat(s, v, karat); // ضريبة مدخلات: 15% لغير عيار 24، وعيار 24 صفر
        acc.post(s.book, 'شراء ذهب عيار ' + karat + ' من مورد (' + grams + ' جم)' + (iv ? ' مع ضريبة مدخلات' : ''), 'BUY', [{ a: '1201', w: p, s: v }, { a: '1301', w: 0, s: iv }, { a: '2101', w: 0, s: -(v + iv) }]);
        if (iv) S.inv.logInput(s, 'BUY', 'شراء ذهب عيار ' + karat, v, iv, 'gold');
        s.stock[karat] = r4(s.stock[karat] + grams); slog(s, karat, grams, 'شراء ذهب عيار ' + karat + ' من مورد', 'BUY');
        return {};
    }
    function buyStones(s, amount, desc) {
        if (!(amount > 0)) return fail('اكتب مبلغا أكبر من صفر.');
        acc.post(s.book, 'شراء ' + (desc || 'ألماس وأحجار') + ' للمخزون', 'BUY-ST', [{ a: '1205', w: 0, s: amount }, { a: '2101', w: 0, s: -amount }]);
        // الأحجار والألماس مستوردة: لا ضريبة عند الشراء، والمنشأة تحتسب الضريبة عكسيا (تظهر في إقرار الضريبة)
        S.inv.reverseCharge(s, amount, 'BUY-ST', 'أحجار وألماس مستوردة'); // الافتراضي: لا ضريبة على المشتريات الأجنبية (مفتاح في الإعدادات)
        return {};
    }
    function payAccount(s, acct, amount, label) { // سداد مورد (2101) أو مصنعية (2102) نقدا
        var owed = -acc.bal(s.book, acct).s;
        if (!(amount > 0)) return fail('اكتب مبلغا أكبر من صفر.');
        if (amount > owed + 0.005) return fail('المستحق ' + owed.toFixed(2) + ' ريال فقط.');
        if (amount > cash(s) + 0.005) return fail('رصيد النقدية ' + cash(s).toFixed(2) + ' ريال لا يكفي.');
        acc.post(s.book, label, 'PAY', [{ a: acct, w: 0, s: amount }, { a: '1101', w: 0, s: -amount }]);
        return {};
    }
    // المبلغ المدخل قبل الضريبة والمصروف بالصافي. إن كتب المستخدم ضريبة مدفوعة تُرحَّل إلى 1301 (مستردة) ويُدفع الإجمالي نقدا
    function expense(s, amount, desc, vat) {
        if (!(amount > 0)) return fail('اكتب مبلغا أكبر من صفر.');
        var iv = r2(Math.max(0, Number(vat) || 0)); // ضريبة المدخلات اختيارية يكتبها المستخدم (فارغ = لا ضريبة ولا احتساب تلقائي)
        if (iv > amount + 0.005) return fail('الضريبة أكبر من المبلغ. اكتب الضريبة المدفوعة فعلا.');
        if (amount + iv > cash(s) + 0.005) return fail('رصيد النقدية لا يكفي.');
        acc.post(s.book, 'مصروف عام: ' + (desc || 'مصروف'), 'EXP', [{ a: '5201', w: 0, s: amount }, { a: '1301', w: 0, s: iv }, { a: '1101', w: 0, s: -(amount + iv) }]);
        S.inv.logInput(s, 'EXP', 'مصروف عام: ' + (desc || 'مصروف'), amount, iv, 'exp');
        return {};
    }

    // ---------- أوامر التشغيل ----------
    function logCustody(s, artisan, type, o, gross) {
        s.custody.push({ artisan: artisan, type: type, order: o.id, karat: o.karat, gross: r4(gross), p24: r4(pure(gross, o.karat)) });
    }
    function createOrder(s, div, desc, karat, pieces, grams) {
        var D = DIVS[div];
        if (!desc || !String(desc).trim()) return fail('اكتب وصف الصنف.');
        if (!(grams > 0)) return fail('اكتب وزن الذهب المصروف.');
        if (grams > s.stock[karat] + 1e-9) return fail('مخزون عيار ' + karat + ' هو ' + s.stock[karat].toFixed(2) + ' جم فقط. اشتر ذهبا من قسم العمليات.');
        var a = avg24(s), p = pure(grams, karat), v = r2(p * a);
        s.seq[div] += 1;
        var id = D.prefix + '-' + String(s.seq[div]).padStart(3, '0');
        var o = { id: id, div: div, desc: String(desc).trim(), karat: karat, pieces: pieces || 1, issued: grams, cur: grams, stage: 0, recs: [],
            goldAvg: a, wipSar: v, labor: 0, stones: 0, status: 'open', outW: 0 };
        s.orders.push(o);
        s.stock[karat] = r4(s.stock[karat] - grams); slog(s, karat, -grams, 'صرف للتشغيل: ' + o.desc, id);
        acc.post(s.book, 'صرف ذهب للتشغيل: ' + o.desc, id, [{ a: D.wip, w: p, s: v }, { a: '1201', w: -p, s: -v }]);
        logCustody(s, D.stages[0][3], 'صرف', o, grams);
        return { id: id };
    }
    function issueStones(s, id, amount) {
        var o = find(s, id);
        if (!o || o.div !== 'MO' || o.status !== 'open') return fail('الأحجار تصرف لأمر مجوهرات مفتوح فقط.');
        var have = acc.bal(s.book, '1205').s;
        if (!(amount > 0)) return fail('اكتب قيمة الأحجار.');
        if (amount > have + 0.005) return fail('مخزون الأحجار ' + have.toFixed(2) + ' ريال فقط.');
        acc.post(s.book, 'صرف ألماس وأحجار للأمر', id, [{ a: '1206', w: 0, s: amount }, { a: '1205', w: 0, s: -amount }]);
        o.stones = r2(o.stones + amount); o.wipSar = r2(o.wipSar + amount);
        return {};
    }
    function find(s, id) { for (var i = 0; i < s.orders.length; i++) if (s.orders[i].id === id) return s.orders[i]; return null; }

    // تسجيل مرحلة: وزن الخروج، الكسر المسترجع، المصنعية. الهالك = الدخول - الخروج - الكسر
    function recordStage(s, id, out, rec, labor) {
        var o = find(s, id), D = o && DIVS[o.div];
        if (!o || o.status !== 'open') return fail('أمر التشغيل غير متاح.');
        if (!(out > 0)) return fail('اكتب وزن الخروج.');
        if (rec < 0 || labor < 0) return fail('لا تدخل قيما سالبة.');
        var inW = o.cur, loss = r4(inW - out - rec);
        if (loss < -1e-9) return fail('خطأ في الأوزان: الخروج (' + out + ') والكسر (' + rec + ') أكبر من الدخول (' + inW.toFixed(2) + ').');
        var allow = s.settings.stages[o.div][o.stage].allow, pct = loss / inW * 100;
        var exceeded = pct > allow;
        var lossP = pure(loss, o.karat), recP = pure(rec, o.karat), outP = pure(out, o.karat);
        var recV = r2(recP * o.goldAvg), L = [];
        if (labor > 0) { L.push({ a: D.wip, w: 0, s: labor }); L.push({ a: '2102', w: 0, s: -labor }); }
        // الهالك: بيان وزني فقط. قيمته تبقى في تكلفة الأمر (كما في النموذج الأول)
        L.push({ a: D.loss, w: lossP, s: 0 }); L.push({ a: D.wip, w: -lossP, s: 0 });
        if (rec > 0) { L.push({ a: '1201', w: recP, s: recV }); L.push({ a: D.wip, w: -recP, s: -recV }); }
        acc.post(s.book, 'مرحلة ' + D.stages[o.stage][0] + ' للأمر ' + o.id + (exceeded ? ' (هالك متجاوز)' : ''), id, L);
        o.recs.push({ stage: o.stage, name: D.stages[o.stage][0], artisan: D.stages[o.stage][3], inW: inW, out: out, rec: rec, loss: loss, pct: pct, allow: allow,
            exceeded: exceeded, labor: labor, lossValue: r2(lossP * o.goldAvg) });
        s.stock[o.karat] = r4(s.stock[o.karat] + rec); slog(s, o.karat, rec, 'استلام ناتج مرحلة ' + D.stages[o.stage][0] + ' للأمر ' + o.id, id);
        o.wipSar = r2(o.wipSar + labor - recV); o.labor = r2(o.labor + labor);
        logCustody(s, D.stages[o.stage][3], 'إرجاع', o, out);
        if (rec > 0) logCustody(s, D.stages[o.stage][3], 'إرجاع كسر', o, rec);
        if (loss > 0) logCustody(s, D.stages[o.stage][3], 'هالك', o, loss); // الهالك يُخرج من عهدة الصنايعي
        o.cur = out; o.stage += 1;
        if (o.stage < 4) logCustody(s, D.stages[o.stage][3], 'صرف', o, out);
        else { // آخر مرحلة: تحويل إلى المنتج التام بكامل التكلفة
            o.status = 'finished'; o.outW = out;
            acc.post(s.book, 'تحويل إلى ' + (o.div === 'SB' ? 'سبائك' : 'مجوهرات') + ' تامة: ' + o.desc, id, [{ a: D.fg, w: outP, s: o.wipSar }, { a: D.wip, w: -outP, s: -o.wipSar }]);
        }
        return { exceeded: exceeded };
    }

    // محوّل الفواتير (invoice.js): المنتجات التامة القابلة للبيع، وتعليم المباع
    var invAdapter = {
        serviceAccts: [['4101', 'مبيعات سبائك وجنيهات'], ['4102', 'مبيعات مجوهرات']],
        items: function (s) {
            return s.orders.filter(function (o) { return o.status === 'finished'; }).map(function (o) {
                var D = DIVS[o.div];
                return { id: o.id, desc: o.desc, karat: o.karat, pieces: o.pieces, weight: o.outW, cost: o.wipSar, p24: pure(o.outW, o.karat), rev: D.rev, fg: D.fg, div: o.div };
            });
        },
        // بيع ذهب من كتالوج الأصناف: يُصرف من مخزون الذهب بالعيار بمتوسط التكلفة
        stock: function (s, k) { return { grams: s.stock[k] || 0, cost24: avg24(s) }; },
        adjustStock: function (s, k, d, no, why) { s.stock[k] = r4((s.stock[k] || 0) + d); slog(s, k, d, why || 'تعديل مخزون', no); }, // تعديل مخزون الذهب بالعيار (موجب يزيد وسالب ينقص)
        issueStock: function (s, k, g, no) { s.stock[k] = r4((s.stock[k] || 0) - g); slog(s, k, -g, 'بيع من المخزون' + (no ? ' بالفاتورة ' + no : ''), no); },
        restoreStock: function (s, k, g, no) { s.stock[k] = r4((s.stock[k] || 0) + g); slog(s, k, g, 'مرتجع مبيعات' + (no ? ' بالإشعار ' + no : ''), no); },
        // حركة الصب: تسحب الخامات وتُدخل الناتج بالعيار (rev = عكس)
        castMove: function (s, ins, target, actual, norm, abn, ref, rev) { var sg = rev ? -1 : 1; Object.keys(ins).forEach(function (k) { s.stock[k] = r4((s.stock[k] || 0) - sg * ins[k]); slog(s, k, -sg * ins[k], (rev ? 'عكس ' : '') + 'سحب للصب عيار ' + target, ref); }); s.stock[target] = r4((s.stock[target] || 0) + sg * actual); slog(s, target, sg * actual, (rev ? 'عكس ' : '') + 'ناتج صب عيار ' + target, ref); },
        markSold: function (s, id) { find(s, id).status = 'sold'; },
        restore: function (s, id) { find(s, id).status = 'finished'; } // مرتجع مبيعات: يعود الأمر منتجا تاما
    };
    // بيع سريع (يبقى للتوافق): يصدر فاتورة مبسطة نقدية لعميل نقدي بسعر التكلفة + الهامش
    function sell(s, id, markup) {
        var o = find(s, id);
        if (!o || o.status !== 'finished') return fail('البيع لأمر منتهي فقط.');
        var r = S.inv.create(s, invAdapter, { cust: 'C0', type: 'simp', pay: 'cash', date: s.inv.date, time: s.inv.time,
            lines: [{ id: id, price: o.wipSar * (1 + markup / 100) / o.outW }] });
        return r.error ? r : { invoice: r.invoice.id };
    }

    // ---------- أرصدة العهدة ومطابقات ----------
    function custodyBalances(s) {
        var m = {};
        s.custody.forEach(function (c) { m[c.artisan] = r4((m[c.artisan] || 0) + (c.type === 'صرف' ? c.p24 : -c.p24)); });
        return m;
    }
    function reconcile(s) {
        var B = function (a) { return acc.bal(s.book, a).w; };
        var stockP = 0; Object.keys(s.stock).forEach(function (k) { stockP += pure(s.stock[k], Number(k)); });
        var wipP = 0, fgP = 0, openP = 0;
        s.orders.forEach(function (o) {
            if (o.status === 'open') { wipP += pure(o.cur, o.karat); openP += pure(o.cur, o.karat); }
            if (o.status === 'finished') fgP += pure(o.outW, o.karat);
        });
        var cust = custodyBalances(s), custT = 0; Object.keys(cust).forEach(function (k) { custT += cust[k]; });
        var items = [
            ['مخزون الذهب 1201 مقابل سجل المخزون بالعيارات', B('1201'), stockP],
            ['ذهب تحت التشغيل 1202 و 1206 مقابل أوامر التشغيل المفتوحة', B('1202') + B('1206'), wipP],
            ['المنتجات التامة 1203 و 1207 مقابل الأوامر المنتهية غير المباعة', B('1203') + B('1207'), fgP],
            ['عهدة الصنايعية مقابل أوامر التشغيل المفتوحة', custT, openP]
        ];
        return items.map(function (i) { return { label: i[0], gl: r4(i[1]), sub: r4(i[2]), ok: Math.abs(i[1] - i[2]) < 0.0005 }; });
    }

    // ---------- بيانات تجريبية ----------
    function seed() {
        var s = newState();
        injectCapital(s, 2000000);
        var MM = window.Sim.m1, QP = window.Sim.po.quick; // كل المشتريات الافتتاحية أوامر شراء مرحّلة
        QP(s, MM, 'gold', 21, 2500, 330); QP(s, MM, 'gold', 24, 1500, 330); QP(s, MM, 'gold', 18, 400, 330); QP(s, MM, 'gold', 22, 300, 330);
        QP(s, MM, 'stones', 0, 1, 18000, 'ألماس');
        S.po.supPay(s, { supplier: 'مورد (بيانات افتتاحية)', mode: 'account', alloc: 'oldest', amount: 400000 }); // دفعة على الحساب تُوزَّع على الأقدم أولا
        var a = createOrder(s, 'SB', 'سبائك 100 جم عيار 24', 24, 10, 1010).id;
        recordStage(s, a, 1009, 0, 200); recordStage(s, a, 1003.2, 5.5, 200); recordStage(s, a, 1001, 1.5, 200); recordStage(s, a, 1000.5, 0.3, 200);
        var b = createOrder(s, 'SB', 'جنيه ذهب 8 جم عيار 21', 21, 125, 1008).id;
        recordStage(s, b, 1006.5, 0, 200); recordStage(s, b, 1003, 3, 200); recordStage(s, b, 1001.8, 0, 200); recordStage(s, b, 1001.5, 0, 200);
        var c = createOrder(s, 'MO', 'خاتم ألماس رجالي', 21, 40, 600).id;
        issueStones(s, c, 18000);
        recordStage(s, c, 594, 0, 1600); recordStage(s, c, 591, 0, 1400); recordStage(s, c, 589, 0, 1200); recordStage(s, c, 588, 0, 800);
        var d = createOrder(s, 'MO', 'سلسلة نسائية', 18, 25, 300).id;
        recordStage(s, d, 296.5, 0, 400); recordStage(s, d, 293.5, 1, 800);
        // فاتورة تجريبية: السبائك عيار 24 بنسبة 0%
        S.inv.create(s, invAdapter, { cust: 'C1', type: 'std', pay: 'cash', date: '2026-11-28', time: '10:30:00', lines: [{ id: a, price: 338, labor: 1500 }] });
        payAccount(s, '2102', 3000, 'سداد جزء من المصنعية المستحقة');
        expense(s, 5000, 'إيجار وكهرباء (بيان تجريبي)', 750);
        S.po.create(s, { supplier: 'مورد ذهب (بيان تجريبي)', kind: 'gold', lines: [{ karat: '22', qty: 500, price: 330 }, { karat: '24', qty: 100, price: 330 }] }); // أمر شراء تجريبي مفتوح بلا قيد
        return s;
    }

    S.m1 = { DIVS: DIVS, ARTISANS: ARTISANS, pure: pure, newState: newState, seed: seed, defaultSettings: defaultSettings, avg24: avg24, cash: cash, find: find,
        injectCapital: injectCapital, buyGold: buyGold, buyStones: buyStones, payAccount: payAccount, expense: expense, createOrder: createOrder,
        issueStones: issueStones, recordStage: recordStage, sell: sell, invAdapter: invAdapter, custodyBalances: custodyBalances, reconcile: reconcile };
})();
