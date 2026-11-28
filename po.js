/*
 * po.js: أوامر الشراء (Purchase Orders) من الموردين: ذهب أو أحجار وألماس.
 * يعتمد على accounting.js و ui.js و invoice.js، ويستدعي دوال الشراء الموجودة في النموذج (m.buyGold / m.buyStones)
 * فتبقى قواعد ضريبة المدخلات كما هي:
 *   - ذهب من مورد محلي: ضريبة مدخلات 15% لغير عيار 24، وعيار 24 بنسبة 0%.
 *   - أحجار وألماس مستوردة: لا ضريبة عند الشراء، واحتساب عكسي (ضريبة مخرجات ومدخلات) يظهر في إقرار الضريبة.
 * مرحلة أمر الشراء: لا قيد محاسبي إطلاقا (لا أثر على الأستاذ أو الميزان أو المخزون).
 * عند الاستلام يُصدر النظام فاتورة شراء (PI-xxx) بالكمية المستلمة وسعرها الفعلي وتُرحَّل قيودها. الاستلام الجزئي مدعوم.
 * الشحن والخصم: يُدخلان في آخر فاتورة المورد (بعد الأصناف) ويوزَّعان على الأسطر بالقيمة (الافتراضي) أو بالوزن/الكمية.
 *    التوزيع يطابق المبلغ المدخل تماما (فرق التقريب في آخر سطر). التكلفة الواصلة للسطر = السطر + الشحن الموزَّع - الخصم الموزَّع،
 *    وهي التي تدخل المخزون (متوسط التكلفة) وتُحتسب عليها ضريبة المدخلات للذهب المحلي أو الاحتساب العكسي للأحجار المستوردة.
 * العملة وسعر الصرف: الأمر الأجنبي بعملة (دولار مثلا) ويُحوَّل إلى الريال بسعر الصرف عند الاستلام (قابل للتعديل). المورد يُسجَّل بالريال بسعر الاستلام،
 *    وعند السداد بسعر مختلف يُرحَّل فرق العملة وحده في حساب 5301 (أرباح وخسائر فروق العملة).
 * الدفعة المقدمة للمورد: مدين 1104 دفعات مقدمة للموردين / دائن النقدية، مرتبطة بالأمر، وتُسوَّى على فاتورة الشراء عند الاستلام.
 * المطابقة: عند اختلاف سعر الفاتورة أو كميتها عن الأمر يظهر تحذير وتقرير مطابقة. شروط الدفع وتاريخ التسليم المتوقع على الأمر مع علامة التأخر.
 * حالات الأمر: مفتوح (open)، مستلم جزئيا (partial)، مغلق (closed)، ملغى (cancelled).
 * أوزان الذهب بالجرام، وسعر الذهب لكل جرام عيار 24 صافي (كما في شاشة المشتريات). سعر الأحجار للوحدة.
 * كود مفتوح المصدر وحر الاستخدام والتعديل.
 */
(function () {
    'use strict';
    var S = window.Sim, acc = S.acc, U = S.ui, r2 = acc.r2, r4 = acc.r4, h = U.h, N = U.N, FM = function (x, d) { return Number(x).toLocaleString('en-US', { minimumFractionDigits: d == null ? 0 : d, maximumFractionDigits: d == null ? 3 : d }); }, M = U.M, num = U.num;
    var EPS = 1e-6;
    var PURE = function (g, k) { return r4(g * k / 24); }; // يُستبدل بدالة النموذج (m.pure) حتى تتطابق القيمة مع قيد الشراء تماما
    var KARATS = ['24', '22', '21', '18'];
    var METHODS = [['value', 'بالقيمة (الافتراضي)'], ['qty', 'بالوزن / الكمية']];
    var CUR = { SAR: ['ريال سعودي', 1], USD: ['دولار أمريكي', 3.75], EUR: ['يورو', 4.1], GBP: ['جنيه إسترليني', 4.8], AED: ['درهم إماراتي', 1.0211], CNY: ['يوان صيني', 0.52] }; // أسعار صرف افتراضية للمحاكاة وقابلة للتعديل
    var TERMS = { cod: ['نقدا عند الاستلام', 0], credit: ['آجل (بدون مدة محددة)', null], n30: ['آجل 30 يوما', 30], n60: ['آجل 60 يوما', 60], n90: ['آجل 90 يوما', 90] };
    var STATUS = { open: 'مسودة (غير مرحّل)', partial: 'مرحّل جزئيا', closed: 'مرحّل', cancelled: 'ملغى' };
    function pad(n) { var s = String(n); while (s.length < 3) s = '0' + s; return s; }
    function st(s) { if (!s.inv.po) s.inv.po = { list: [], seq: 0, piSeq: 0, ev: 0 }; if (s.inv.po.ev == null) s.inv.po.ev = 0; return s.inv.po; }
    function find(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
    function fail(t) { return { error: t }; }

    // حالة الأمر تُحسب من الكميات المستلمة
    function status(po) {
        if (po.cancelled) return 'cancelled';
        var any = false, all = true;
        po.lines.forEach(function (l) { if (l.recv > EPS) any = true; if (l.qty - l.recv > EPS) all = false; });
        if (all || po.closedShort) return 'closed';
        return any ? 'partial' : 'open';
    }
    function value(po) { return r2(po.lines.reduce(function (t, l) { return t + lineAmount(po, l, l.qty, l.price); }, 0)); } // بعملة الأمر
    function daysFrom(d, n) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || '')); if (!m) return ''; var t = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n)); return t.toISOString().slice(0, 10); }
    function late(s, po) { var x = status(po); return (x === 'open' || x === 'partial') && !!po.expected && po.expected < String(s.inv.date || ''); }
    function outFc(po) { return r2(po.invFc - po.paidFc); }
    // قيمة السطر قبل الضريبة: ذهب = الوزن الصافي × سعر الجرام، أحجار = الكمية × سعر الوحدة
    function lineAmount(po, l, qty, price) { return po.kind === 'gold' ? r2(PURE(qty, l.karat) * price) : r2(qty * price); }
    // توزيع مبلغ على الأسطر بنسب الأوزان مع تقريب إلى هللتين، وآخر سطر يأخذ الباقي فيطابق المجموع المبلغ المدخل تماما
    function allocate(total, weights) {
        var sum = 0, out = [], used = 0; weights.forEach(function (w) { sum += w; });
        weights.forEach(function (w, i) {
            var a = i === weights.length - 1 ? r2(total - used) : (sum > 0 ? r2(total * w / sum) : 0);
            out.push(a); used = r2(used + a);
        });
        return out;
    }

    // ---------- القيد الأولي (مسودة): يظهر في دفتر القيود بحالة "أولي" ولا يؤثر على أي حساب أو تقرير حتى الترحيل ----------
    // لا يدخل s.book.je إطلاقا، فلا يظهر في ميزان المراجعة ولا كشف الحساب ولا قائمة الدخل ولا الميزانية ولا إقرار الضريبة ولا المخزون.
    // عند الترحيل يُحذف القيد الأولي ويصدر القيد النهائي برقم J جديد (ويُذكر رقم القيد الأولي في بيانه). حذف المسودة يحذف قيدها الأولي.
    function drafts(s) { var d = st(s).drafts || {}; return Object.keys(d).map(function (k) { return d[k]; }); }
    function draftLines(s, po) {
        var rows = po.lines.map(function (l, i) { return { li: i, qty: r4(l.qty - l.recv), price: l.price }; });
        var c = receiveCalc(s, po, rows, {}); if (c.error) return null;
        var L = [];
        if (po.kind === 'gold') { var w = 0; c.rows.forEach(function (x) { w += PURE(x.qty, x.karat); }); L.push({ a: '1201', w: r4(w), s: c.landed }); if (c.vat) L.push({ a: '1301', w: 0, s: c.vat }); }
        else { L.push({ a: '1205', w: 0, s: c.landed }); if (c.rc) { L.push({ a: '1301', w: 0, s: c.rc }); L.push({ a: '2201', w: 0, s: -c.rc }); } }
        L.push({ a: '2101', w: 0, s: -c.gross }); return L;
    }
    function makeDraft(s, po) {
        var p = st(s); if (!p.drafts) p.drafts = {}; if (p.dSeq == null) p.dSeq = 0;
        var L = draftLines(s, po); if (!L) return null; p.dSeq += 1;
        p.drafts[po.id] = { id: 'D-' + pad(p.dSeq), po: po.id, date: s.inv.date, ref: po.id, desc: 'قيد أولي: شراء من المورد ' + po.supplier + ' (' + po.id + ') بالأسعار المتوقعة، لا يؤثر على أي حساب حتى الترحيل', lines: L };
        po.draftId = p.drafts[po.id].id; return p.drafts[po.id];
    }
    function dropDraft(s, poId) { var p = st(s); if (p.drafts) delete p.drafts[poId]; }

    // ---------- إنشاء أمر شراء (بلا قيد) ----------
    // معالجة ضريبة الشحن: 'zero' = شحن دولي بلا ضريبة (0%)، 'std' = شحن محلي بنفس ضريبة الأصناف. الافتراضي: دولي للمورد الأجنبي والأحجار، محلي للذهب المحلي.
    function shipVatOf(v, origin) { return v === 'zero' || v === 'std' ? v : (origin === 'foreign' ? 'zero' : 'std'); }
    function create(s, o) {
        var p = st(s), kind = o.kind === 'stones' ? 'stones' : 'gold';
        if (!String(o.supplier || '').trim()) return fail('اكتب اسم المورد.');
        var lines = [];
        for (var i = 0; i < (o.lines || []).length; i++) {
            var x = o.lines[i];
            if (!(x.qty > 0) && !(x.price > 0) && !String(x.desc || '').trim()) continue; // سطر فارغ
            if (!(x.qty > 0)) return fail('اكتب كمية أكبر من صفر في كل سطر.');
            if (!(x.price > 0)) return fail('اكتب سعرا متوقعا أكبر من صفر في كل سطر.');
            if (kind === 'gold') lines.push({ karat: Number(x.karat), desc: 'ذهب عيار ' + x.karat, qty: r4(x.qty), price: x.price, recv: 0 });
            else { if (!String(x.desc || '').trim()) return fail('اكتب وصف الأحجار في كل سطر.'); lines.push({ karat: 0, desc: String(x.desc).trim(), qty: r4(x.qty), price: x.price, recv: 0 }); }
        }
        if (!lines.length) return fail('أضف سطرا واحدا على الأقل.');
        if (o.ship < 0 || o.disc < 0) return fail('الشحن والخصم لا يكونان بالسالب.');
        var origin = kind === 'stones' || o.origin === 'foreign' ? 'foreign' : 'local', cur = origin === 'foreign' && CUR[o.currency] ? o.currency : 'SAR', rate = cur === 'SAR' ? 1 : (o.rate > 0 ? o.rate : CUR[cur][1]);
        if (o.expected && !/^\d{4}-\d{2}-\d{2}$/.test(String(o.expected).trim())) return fail('اكتب تاريخ التسليم المتوقع بصيغة 2026-12-15 أو اتركه فارغا.');
        p.seq += 1;
        var po = { id: 'PO-' + pad(p.seq), date: s.inv.date, supplier: String(o.supplier).trim(), kind: kind, origin: origin, currency: cur, rate: rate, terms: TERMS[o.terms] ? o.terms : 'cod', bank: o.bank || '', expected: String(o.expected || '').trim(), invFc: 0, paidFc: 0, bookLeft: 0, adv: [], pays: [], apps: [], note: o.note || '', shipVat: shipVatOf(o.shipVat, origin), ship: r2(o.ship || 0), disc: r2(o.disc || 0), method: o.method === 'qty' ? 'qty' : 'value', shipBilled: 0, discBilled: 0, lines: lines, receipts: [], cancelled: false, closedShort: false };
        p.list.push(po);
        if (!o.noDraft && S.ops.dr.on(s)) makeDraft(s, po); // قيد أولي ظاهر في دفتر القيود بلا أثر على الحسابات
        return { po: po };
    }

    // ---------- الاستلام وتحويله إلى فاتورة شراء ----------
    // rows: [{ li: رقم السطر, qty: الكمية المستلمة الآن, price: السعر الفعلي (اختياري، الافتراضي السعر المتوقع) }]
    function receiveCalc(s, po, rows, opt) {
        opt = opt || {};
        var rate = opt.rate > 0 ? opt.rate : po.rate, totalFc = 0;
        var out = [], total = 0, method = opt.method === 'qty' ? 'qty' : (opt.method === 'value' ? 'value' : po.method);
        rows.forEach(function (r) {
            var l = po.lines[r.li]; if (!l || !(r.qty > 0)) return;
            var price = r.price > 0 ? r.price : l.price, fcb = lineAmount(po, l, r.qty, price), base = r2(fcb * rate);
            out.push({ li: r.li, qty: r4(r.qty), price: price, poPrice: l.price, fcBase: fcb, base: base, karat: l.karat, desc: l.desc });
            total += base; totalFc += fcb;
        });
        total = r2(total);
        // الشحن والخصم: إن تُركا فارغين يُؤخذ نصيب هذا الاستلام من قيمة الأمر، وإن كان الاستلام يُكمل الأمر يُؤخذ المتبقي كله
        var completes = po.lines.every(function (l, i) { var q = 0; out.forEach(function (x) { if (x.li === i) q += x.qty; }); return l.qty - l.recv - q <= EPS; });
        var share = value(po) > 0 ? Math.min(1, totalFc / value(po)) : 0;
        function dflt(planned, billed) { var rem = r2(planned - billed); return completes ? rem : Math.min(rem, r2(planned * share)); }
        var shipFc = opt.ship != null && opt.ship !== '' ? r2(opt.ship) : dflt(po.ship, po.shipBilled);
        var discFc = opt.disc != null && opt.disc !== '' ? r2(opt.disc) : dflt(po.disc, po.discBilled);
        var ship = r2(shipFc * rate), disc = r2(discFc * rate); // الشحن والخصم بالريال بسعر الصرف
        var w = out.map(function (x) { return method === 'qty' ? x.qty : x.base; });
        var sv = shipVatOf(opt.shipVat, null) === opt.shipVat ? opt.shipVat : (po.shipVat || shipVatOf(null, po.origin));
        var sa = allocate(ship, w), da = allocate(disc, w), vat = 0, rc = 0, landed = 0, err = null;
        out.forEach(function (x, i) {
            x.ship = sa[i]; x.disc = da[i]; x.landed = r2(x.base + x.ship - x.disc);
            x.shipZ = sv === 'zero' ? x.ship : 0; // حصة الشحن الدولي (بلا ضريبة)
            if (x.landed <= 0) err = 'الخصم أكبر من قيمة السطر ' + (x.li + 1) + ' مع الشحن. راجع المبلغ.';
            x.vat = po.kind === 'gold' && po.origin !== 'foreign' ? S.inv.inputVat(s, r2(x.landed - x.shipZ), x.karat) : 0;
            x.rc = po.kind === 'stones' && s.settings.importVat ? r2((x.landed - x.shipZ) * s.settings.vat / 100) : 0;
            if (x.landed - x.shipZ <= 0 && !err) err = 'الخصم أكبر من قيمة السطر ' + (x.li + 1) + ' (بعد استبعاد الشحن الدولي). راجع المبلغ.';
            vat += x.vat; rc += x.rc; landed += x.landed;
        });
        var gross = r2(landed + vat), gfc = po.currency === 'SAR' ? gross : r2(totalFc + shipFc - discFc);
        return { rows: out, base: total, ship: ship, disc: disc, shipFc: shipFc, discFc: discFc, fcBase: r2(totalFc), rate: rate, cur: po.currency, method: method, shipVat: sv, landed: r2(landed), vat: r2(vat), rc: r2(rc), gross: gross, gfc: gfc, completes: completes, error: err };
    }
    function receive(s, m, o) {
        if (m && m.pure) PURE = m.pure;
        var po = find(st(s).list, o.po);
        if (!po) return fail('أمر الشراء غير موجود.');
        var stt = status(po);
        if (stt === 'cancelled') return fail('الأمر ملغى.');
        if (stt === 'closed') return fail('الأمر مغلق، لا يوجد ما يُستلم.');
        var c = receiveCalc(s, po, o.rows || [], { ship: o.ship, disc: o.disc, method: o.method, rate: o.rate, shipVat: o.shipVat });
        if (!c.rows.length) return fail('اكتب كمية مستلمة في سطر واحد على الأقل.');
        if (c.error) return fail(c.error);
        for (var i = 0; i < c.rows.length; i++) {
            var r = c.rows[i], l = po.lines[r.li];
            if (r.qty > l.qty - l.recv + EPS) return fail('الكمية المستلمة ' + r.qty + ' أكبر من المتبقي ' + r4(l.qty - l.recv) + ' في السطر "' + l.desc + '". عدّل الأمر أو أنشئ أمرا جديدا للزيادة.');
        }
        var p = st(s); p.piSeq += 1;
        var pi = 'PI-' + pad(p.piSeq), n0 = s.book.je.length, pur0 = s.inv.pur.length, rc0 = s.inv.rc.length;
        // الترحيل عبر دوال الشراء الموجودة (ضريبة المدخلات والاحتساب العكسي كما هي)
        c.rows.forEach(function (r) {
            // التكلفة الواصلة هي ما يدخل المخزون: للذهب سعر الجرام الفعلي بعد الشحن والخصم، وللأحجار المبلغ الواصل
            var res;
            if (po.kind === 'gold' && po.origin === 'foreign') { // ذهب مستورد: لا ضريبة في فاتورة المورد، وضريبة الاستيراد تُسجَّل من شاشة التكلفة الواصلة عند الجمارك
                var pw = PURE(r.qty, r.karat);
                acc.post(s.book, 'شراء ذهب مستورد عيار ' + r.karat + ' (' + r.qty + ' جم) بلا ضريبة مدخلات (تُدفع في الجمارك)', 'BUY', [{ a: '1201', w: pw, s: r.landed }, { a: '2101', w: 0, s: -r.landed }]);
                m.invAdapter.adjustStock(s, r.karat, r.qty, po.id, 'شراء ذهب مستورد ' + po.id);
                res = {};
            } else res = po.kind === 'gold' ? m.buyGold(s, r.karat, r.qty, (r.landed - r.shipZ) / PURE(r.qty, r.karat)) : m.buyStones(s, r.landed - r.shipZ, r.desc + ' (أمر ' + po.id + ')');
            if (res && res.error) throw new Error(res.error);
            // الشحن الدولي بلا ضريبة: يُضاف لتكلفة المخزون ولمستحق المورد دون ضريبة مدخلات أو احتساب عكسي عليه
            if (r.shipZ > 0 && !(po.kind === 'gold' && po.origin === 'foreign')) acc.post(s.book, 'شحن دولي بلا ضريبة (0%) على ' + r.desc + ' (' + po.id + ')', 'BUY', [{ a: po.kind === 'gold' ? '1201' : '1205', w: 0, s: r.shipZ }, { a: '2101', w: 0, s: -r.shipZ }]);
            po.lines[r.li].recv = r4(po.lines[r.li].recv + r.qty);
        });
        if (po.kind === 'gold' && po.origin === 'foreign' && !s.settings.importVat) s.inv.rc.push({ ref: pi, label: 'مشتريات ذهب مستورد (بلا ضريبة)', base: r2(c.landed), vat: 0 }); // قيمة المشتريات الأجنبية تظهر في بند الاحتساب العكسي بضريبة صفر
        po.shipBilled = r2(po.shipBilled + c.shipFc); po.discBilled = r2(po.discBilled + c.discFc);
        // ربط القيود بأمر الشراء وفاتورة الشراء في البيان
        for (var j = n0; j < s.book.je.length; j++) s.book.je[j].desc += ' · ' + po.id + ' / ' + pi;
        po.receipts.push({ shipVat: c.shipVat, id: pi, date: s.inv.date, rows: c.rows, method: c.method, ship: c.ship, disc: c.disc, landed: c.landed, base: c.base, vat: c.vat, rc: c.rc, gross: c.gross, gfc: c.gfc, rate: c.rate, cur: c.cur, fcBase: c.fcBase, shipFc: c.shipFc, discFc: c.discFc, due: TERMS[po.terms][1] == null ? '' : daysFrom(s.inv.date, TERMS[po.terms][1]), n: ++p.ev, je: [n0 + 1, s.book.je.length] });
        po.invFc = r2(po.invFc + c.gfc); po.bookLeft = r2(po.bookLeft + c.gross);
        var applied = 0; if (o.applyAdv !== false) applied = applyAdvances(s, po, pi);
        // بيانات العكس: مدى القيود وسجلات ضريبة المدخلات التي نتجت عن الترحيل، ورقم فاتورة المورد
        var rcp = po.receipts[po.receipts.length - 1]; rcp.jeFrom = n0; rcp.jeTo = s.book.je.length; rcp.logs = { p0: pur0, p1: s.inv.pur.length, c0: rc0, c1: s.inv.rc.length };
        rcp.invNo = String(o.invNo || '').trim(); rcp.invDate = String(o.invDate || '').trim();
        return { po: po, pi: pi, calc: c, applied: applied };
    }

    // ---------- تسوية المورد: دفعات مقدمة، سداد، فرق العملة ----------
    // يخرج من رصيد المورد (بعملة الأمر) مبلغا ويعيد ما يقابله بالريال من الدفاتر. التسوية الكاملة تُقفل الرصيد بالريال تماما.
    function settle(po, fc) {
        var o = outFc(po), rel = fc >= o - 0.005 ? po.bookLeft : r2(po.bookLeft * fc / o);
        po.paidFc = r2(po.paidFc + fc); po.bookLeft = r2(po.bookLeft - rel);
        return rel;
    }
    function applyAdvances(s, po, pi) {
        var total = 0;
        po.adv.forEach(function (a) {
            var left = r2(a.fc - a.usedFc), need = outFc(po); if (!(left > 0.004) || !(need > 0.004)) return;
            var fc = Math.min(left, need), aRel = fc >= left - 0.005 ? a.sarLeft : r2(a.sarLeft * fc / left);
            var rel = settle(po, fc), diff = r2(aRel - rel); // موجب: خسارة فرق عملة (الأصل المقدم أكبر من الالتزام المسوّى)
            acc.post(s.book, 'تسوية دفعة مقدمة ' + a.id + ' على فاتورة الشراء ' + pi + ' (' + po.id + ')', po.id, [{ a: '2101', w: 0, s: rel }, { a: '1104', w: 0, s: -aRel }, { a: '5301', w: 0, s: diff }]);
            a.usedFc = r2(a.usedFc + fc); a.sarLeft = r2(a.sarLeft - aRel);
            po.apps.push({ date: s.inv.date, pi: pi, adv: a.id, fc: fc, rel: rel, aRel: aRel, n: ++st(s).ev }); total += fc;
        });
        return r2(total);
    }
    function advance(s, o) {
        var po = find(st(s).list, o.po); if (!po) return fail('أمر الشراء غير موجود.');
        if (status(po) === 'cancelled') return fail('الأمر ملغى.');
        if (!(o.fc > 0)) return fail('اكتب مبلغ الدفعة المقدمة.');
        var rate = po.currency === 'SAR' ? 1 : (o.rate > 0 ? o.rate : po.rate), sar = r2(o.fc * rate), have = 0; po.adv.forEach(function (a) { have += a.fc; });
        if (have + o.fc > r2(value(po) + po.ship - po.disc) * 1.0001 + 0.005) return fail('الدفعات المقدمة تتجاوز قيمة الأمر (' + r2(value(po) + po.ship - po.disc).toFixed(2) + ' ' + po.currency + ').');
        if (sar > acc.bal(s.book, '1101').s + 0.005) return fail('رصيد النقدية والبنوك لا يكفي.');
        var id = 'ADV-' + pad(po.adv.length + 1) + '/' + po.id;
        acc.post(s.book, 'دفعة مقدمة للمورد ' + po.supplier + ' على ' + po.id + ' (' + o.fc + ' ' + po.currency + ' بسعر ' + rate + ')', po.id, [{ a: '1104', w: 0, s: sar }, { a: '1101', w: 0, s: -sar }]);
        po.adv.push({ id: id, date: s.inv.date, fc: r2(o.fc), rate: rate, sar: sar, usedFc: 0, sarLeft: sar, n: ++st(s).ev });
        // دفعة مقدمة بعد وجود فاتورة غير مسددة: تُسوَّى فورا
        if (outFc(po) > 0.004) applyAdvances(s, po, 'قائم');
        return { po: po };
    }
    function refundAdvance(s, poId) {
        var po = find(st(s).list, poId); if (!po) return fail('أمر الشراء غير موجود.');
        var t = 0, tfc = 0; po.adv.forEach(function (a) { t += a.sarLeft; tfc += a.fc - a.usedFc; }); t = r2(t); tfc = r2(tfc);
        if (!(t > 0)) return fail('لا توجد دفعة مقدمة غير مسوّاة.');
        acc.post(s.book, 'استرداد دفعة مقدمة من المورد ' + po.supplier + ' (' + po.id + ')', po.id, [{ a: '1101', w: 0, s: t }, { a: '1104', w: 0, s: -t }]);
        po.adv.forEach(function (a) { a.refund = (a.refund || 0) + a.sarLeft; a.usedFc = a.fc; a.sarLeft = 0; });
        po.advRefunded = r2((po.advRefunded || 0) + t); po.refunds = (po.refunds || []).concat([{ date: s.inv.date, sar: t, fc: tfc, n: ++st(s).ev }]);
        return { po: po, sar: t };
    }
    // سداد فاتورة محددة (مستند سداد SP-xxx). يُقفل الالتزام بسعر الاستلام، وإن اختلف سعر الصرف يُرحَّل الفرق في 5301
    function pay(s, o) {
        var po = find(st(s).list, o.po); if (!po) return fail('أمر الشراء غير موجود.');
        if (!(outFc(po) > 0.004)) return fail('لا يوجد رصيد مستحق على هذا الأمر.');
        if (!(o.fc > 0)) return fail('اكتب مبلغ السداد.');
        var r = supPay(s, { supplier: po.supplier, mode: 'invoice', po: o.po, amount: o.fc, rate: o.rate });
        return r.error ? r : { po: po, rel: r.plan.sumRel, fx: r.fx, cash: r.cash, sp: r.sp };
    }
    // ---------- سداد الموردين: سداد فاتورة محددة، أو دفعة على الحساب (توزيع يدوي، الأقدم أولا، أو رصيد للمورد) ----------
    // كل عملية سداد مستند SP-xxx بقيد واحد. الدفعة غير الموزعة تبقى رصيدا للمورد في 1104 ويمكن تسويتها لاحقا على فاتورة أو استردادها.
    // العكس بقيد عكسي لكل قيود المستند، ويُعيد رصيد الفاتورة أو رصيد المورد كما كان.
    function spst(s) { var p = st(s); if (!p.sp) p.sp = { list: [], seq: 0 }; return p.sp; }
    function liveRc(po) { return po.receipts.filter(function (r) { return !r.reversed; }); }
    function suppliers(s) { var o = {}; st(s).list.forEach(function (po) { if (!po.cancelled && liveRc(po).length) o[po.supplier] = 1; }); return Object.keys(o); }
    // فواتير المورد المرحّلة غير المسددة بالكامل، الأقدم أولا (بترتيب الترحيل)
    function openInv(s, sup, cur) {
        return st(s).list.filter(function (po) { return po.supplier === sup && !po.cancelled && liveRc(po).length && outFc(po) > 0.004 && (!cur || po.currency === cur); })
            .sort(function (a, b) { return liveRc(a)[0].n - liveRc(b)[0].n; });
    }
    function credits(s, sup) { return spst(s).list.filter(function (x) { return x.supplier === sup && x.type === 'pay' && !x.reversed && x.credit && x.credit.fcLeft > 0.004; }); }
    function supCredit(s, sup) { var t = 0; credits(s, sup).forEach(function (x) { t += x.credit.sarLeft; }); return r2(t); }
    function supOwed(s, sup) { var t = 0; st(s).list.forEach(function (po) { if (po.supplier === sup && !po.cancelled) t += po.bookLeft; }); return r2(t); }
    function relOf(po, fc) { var o = outFc(po); return fc >= o - 0.005 ? po.bookLeft : r2(po.bookLeft * fc / o); }
    function plan(s, o) {
        var p = st(s), sup = String(o.supplier || '').trim();
        if (!sup || suppliers(s).indexOf(sup) < 0) return fail('اختر موردا له فواتير شراء مرحّلة.');
        var cur = CUR[o.cur] ? o.cur : 'SAR', rate, allocs = [], amount = r2(o.amount || 0), mode = o.mode === 'invoice' ? 'invoice' : 'account', method = o.alloc === 'manual' || o.alloc === 'keep' ? o.alloc : 'oldest';
        if (mode === 'invoice') {
            var po = find(p.list, o.po); if (!po || po.supplier !== sup || po.cancelled || !liveRc(po).length) return fail('اختر فاتورة شراء مرحّلة للمورد.');
            var out = outFc(po); if (!(out > 0.004)) return fail('لا يوجد رصيد مستحق على هذه الفاتورة.');
            cur = po.currency; rate = cur === 'SAR' ? 1 : (o.rate > 0 ? o.rate : po.rate);
            var fc = amount > 0 ? amount : out; if (fc > out + 0.005) return fail('المستحق على الفاتورة ' + po.id + ' هو ' + out.toFixed(2) + ' ' + cur + ' فقط. للمبلغ الأكبر استخدم "دفعة على الحساب".');
            fc = r2(Math.min(fc, out)); allocs = [{ po: po, fc: fc }]; amount = fc; method = 'invoice';
        } else {
            var open = openInv(s, sup, cur); rate = cur === 'SAR' ? 1 : (o.rate > 0 ? o.rate : (open.length ? open[0].rate : CUR[cur][1]));
            if (!(amount > 0)) return fail('اكتب مبلغ الدفعة.');
            if (method === 'oldest') { var rem = amount; open.forEach(function (q) { var t = r2(Math.min(rem, outFc(q))); if (t > 0.004) { allocs.push({ po: q, fc: t }); rem = r2(rem - t); } }); }
            else if (method === 'manual') {
                var seen = {}, sum = 0;
                for (var i = 0; i < (o.allocs || []).length; i++) {
                    var a = o.allocs[i]; if (!(a.fc > 0)) continue; var q = find(open, a.po); if (!q) return fail('الفاتورة ' + a.po + ' غير متاحة للسداد بعملة الدفعة.');
                    if (seen[q.id]) return fail('الفاتورة ' + q.id + ' مكررة في التوزيع.'); seen[q.id] = 1;
                    if (a.fc > outFc(q) + 0.005) return fail('المخصص للفاتورة ' + q.id + ' أكبر من مستحقها ' + outFc(q).toFixed(2) + '.');
                    allocs.push({ po: q, fc: r2(Math.min(a.fc, outFc(q))) }); sum += a.fc;
                }
                if (sum > amount + 0.005) return fail('مجموع التوزيع ' + r2(sum).toFixed(2) + ' أكبر من مبلغ الدفعة ' + amount.toFixed(2) + '.');
            }
        }
        var sumFc = 0, sumCash = 0, sumRel = 0, sumFx = 0;
        allocs.forEach(function (a) { a.cash = r2(a.fc * rate); a.rel = relOf(a.po, a.fc); a.fx = r2(a.cash - a.rel); sumFc = r2(sumFc + a.fc); sumCash = r2(sumCash + a.cash); sumRel = r2(sumRel + a.rel); sumFx = r2(sumFx + a.fx); });
        var creditFc = r2(amount - sumFc); if (creditFc < 0.005) creditFc = 0;
        var total = creditFc > 0 ? r2(amount * rate) : sumCash, creditSar = creditFc > 0 ? r2(total - sumCash) : 0;
        if (creditSar < 0) return fail('خطأ في توزيع المبلغ.');
        if (total > acc.bal(s.book, '1101').s + 0.005) return fail('رصيد النقدية والبنوك ' + acc.bal(s.book, '1101').s.toFixed(2) + ' ريال لا يكفي.');
        return { sup: sup, mode: mode, method: method, cur: cur, rate: rate, amount: amount, allocs: allocs, creditFc: creditFc, creditSar: creditSar, total: total, sumRel: sumRel, sumFx: sumFx,
            lines: [{ a: '2101', w: 0, s: sumRel }, { a: '5301', w: 0, s: sumFx }, { a: '1104', w: 0, s: creditSar }, { a: '1101', w: 0, s: -total }] };
    }
    function supPay(s, o) {
        var pl = plan(s, o); if (pl.error) return pl;
        var sp = spst(s); sp.seq += 1; var id = 'SP-' + pad(sp.seq), n0 = s.book.je.length, n = ++st(s).ev;
        var rec = { id: id, type: 'pay', supplier: pl.sup, date: s.inv.date, cur: pl.cur, rate: pl.rate, amount: pl.amount, cash: pl.total, mode: pl.mode, method: pl.method, allocs: [], credit: null, n: n, reversed: false };
        pl.allocs.forEach(function (a) {
            settle(a.po, a.fc); a.po.pays.push({ date: s.inv.date, fc: a.fc, rate: pl.rate, cash: a.cash, rel: a.rel, fx: a.fx, n: n, sp: id, reversed: false });
            rec.allocs.push({ po: a.po.id, fc: a.fc, rel: a.rel, cash: a.cash, fx: a.fx });
        });
        if (pl.creditFc > 0) rec.credit = { fc: pl.creditFc, sar: pl.creditSar, fcLeft: pl.creditFc, sarLeft: pl.creditSar, cur: pl.cur };
        acc.post(s.book, 'سداد المورد ' + pl.sup + ' ' + id + (pl.mode === 'invoice' ? ' على فاتورة ' + pl.allocs[0].po.id : ' دفعة على الحساب') + ' (' + pl.amount + ' ' + pl.cur + (pl.cur !== 'SAR' ? ' بسعر ' + pl.rate : '') + ')' + (pl.sumFx ? (pl.sumFx > 0 ? ' مع خسارة فرق عملة' : ' مع ربح فرق عملة') : '') + (pl.creditSar ? ' وبقي رصيدا للمورد' : ''), id, pl.lines);
        rec.jeFrom = n0; rec.jeTo = s.book.je.length; sp.list.push(rec);
        return { sp: rec, plan: pl, fx: pl.sumFx, cash: pl.total };
    }
    // تسوية رصيد المورد (دفعة على الحساب غير موزعة) على فاتورة: مدين 2101 / دائن 1104، وفرق العملة في 5301
    function applyCredit(s, o) {
        var sp = spst(s), src = find(sp.list, o.sp), po = find(st(s).list, o.po);
        if (!src || !src.credit || src.reversed || !(src.credit.fcLeft > 0.004)) return fail('لا يوجد رصيد متاح في هذه الدفعة.');
        if (!po || po.supplier !== src.supplier || po.cancelled || !liveRc(po).length) return fail('اختر فاتورة مرحّلة لنفس المورد.');
        if (po.currency !== src.credit.cur) return fail('عملة الفاتورة (' + po.currency + ') تختلف عن عملة الرصيد (' + src.credit.cur + ').');
        var out = outFc(po); if (!(out > 0.004)) return fail('لا يوجد رصيد مستحق على الفاتورة.');
        var c = src.credit, fc = o.fc > 0 ? o.fc : Math.min(c.fcLeft, out); if (fc > c.fcLeft + 0.005 || fc > out + 0.005) return fail('المبلغ أكبر من الرصيد المتاح (' + c.fcLeft.toFixed(2) + ') أو من مستحق الفاتورة (' + out.toFixed(2) + ').');
        fc = r2(Math.min(fc, c.fcLeft, out)); var aRel = fc >= c.fcLeft - 0.005 ? c.sarLeft : r2(c.sarLeft * fc / c.fcLeft), rel = settle(po, fc), diff = r2(aRel - rel);
        sp.seq += 1; var id = 'SP-' + pad(sp.seq), n0 = s.book.je.length, n = ++st(s).ev;
        acc.post(s.book, 'تسوية رصيد المورد ' + src.id + ' على فاتورة ' + po.id + ' ' + id, id, [{ a: '2101', w: 0, s: rel }, { a: '1104', w: 0, s: -aRel }, { a: '5301', w: 0, s: diff }]);
        c.fcLeft = r2(c.fcLeft - fc); c.sarLeft = r2(c.sarLeft - aRel);
        po.pays.push({ date: s.inv.date, fc: fc, rate: 0, cash: 0, rel: rel, fx: diff, n: n, sp: id, reversed: false });
        var rec = { id: id, type: 'apply', supplier: src.supplier, date: s.inv.date, from: src.id, po: po.id, fc: fc, rel: rel, aRel: aRel, diff: diff, n: n, reversed: false, jeFrom: n0, jeTo: s.book.je.length };
        sp.list.push(rec); return { sp: rec, diff: diff };
    }
    function refundCredit(s, o) {
        var sp = spst(s), src = find(sp.list, o.sp);
        if (!src || !src.credit || src.reversed || !(src.credit.fcLeft > 0.004)) return fail('لا يوجد رصيد متاح في هذه الدفعة.');
        var c = src.credit, sar = c.sarLeft; sp.seq += 1; var id = 'SP-' + pad(sp.seq), n0 = s.book.je.length, n = ++st(s).ev;
        acc.post(s.book, 'استرداد رصيد المورد ' + src.supplier + ' من الدفعة ' + src.id + ' ' + id, id, [{ a: '1101', w: 0, s: sar }, { a: '1104', w: 0, s: -sar }]);
        var rec = { id: id, type: 'refund', supplier: src.supplier, date: s.inv.date, from: src.id, fc: c.fcLeft, sar: sar, n: n, reversed: false, jeFrom: n0, jeTo: s.book.je.length };
        c.fcLeft = 0; c.sarLeft = 0; sp.list.push(rec); return { sp: rec, sar: sar };
    }
    // عكس مستند سداد بقيد عكسي. لا يُحذف شيء: يبقى المستند والقيد الأصلي ويظهر قيد العكس في الأستاذ وكشف الحساب.
    function reverseSP(s, id) {
        var sp = spst(s), r = find(sp.list, id), po;
        if (!r) return fail('مستند السداد غير موجود.'); if (r.reversed) return fail('المستند معكوس بالفعل.');
        if (r.type === 'pay' && r.credit && Math.abs(r.credit.fcLeft - r.credit.fc) > 0.004) return fail('رصيد هذه الدفعة استُخدم أو استُرد. اعكس التسوية أو الاسترداد أولا.');
        if (r.type === 'apply' || r.type === 'refund') { var src = find(sp.list, r.from); if (!src || src.reversed) return fail('الدفعة الأصلية معكوسة.'); }
        function unpay(poId, spId) { var q = find(st(s).list, poId); (q.pays || []).forEach(function (x) { if (x.sp === spId) x.reversed = true; }); return q; }
        if (r.type === 'pay') r.allocs.forEach(function (a) { po = unpay(a.po, r.id); po.paidFc = r2(po.paidFc - a.fc); po.bookLeft = r2(po.bookLeft + a.rel); });
        else if (r.type === 'apply') { po = unpay(r.po, r.id); po.paidFc = r2(po.paidFc - r.fc); po.bookLeft = r2(po.bookLeft + r.rel); var c = find(sp.list, r.from).credit; c.fcLeft = r2(c.fcLeft + r.fc); c.sarLeft = r2(c.sarLeft + r.aRel); }
        else if (r.type === 'refund') { var c2 = find(sp.list, r.from).credit; c2.fcLeft = r2(c2.fcLeft + r.fc); c2.sarLeft = r2(c2.sarLeft + r.sar); }
        for (var j = r.jeFrom; j < r.jeTo; j++) { var e = s.book.je[j]; acc.post(s.book, 'عكس قيد J' + e.n + ': ' + e.desc, r.id, e.lines.map(function (l) { return { a: l.a, w: -l.w, s: -l.s }; })); }
        r.reversed = true; r.rn = ++st(s).ev; r.rdate = s.inv.date; return { sp: r };
    }
    function spEvents(s, supplier) {
        var ev = [];
        spst(s).list.forEach(function (r) {
            if (r.supplier !== supplier) return;
            var base = [];
            if (r.type === 'pay') {
                r.allocs.forEach(function (a) { base.push({ doc: r.id, text: 'سداد ' + r.id + ' على فاتورة ' + a.po + (r.mode === 'account' ? ' (من دفعة على الحساب)' : '') + (a.fx ? ' (فرق عملة ' + a.fx.toFixed(2) + ' على المنشأة)' : ''), dr: a.rel, cr: 0, fc: r.cur !== 'SAR' ? a.fc + ' ' + r.cur + ' بسعر ' + r.rate : '' }); });
                if (r.credit) base.push({ doc: r.id, text: 'دفعة على الحساب غير موزعة ' + r.id + ' (رصيد للمورد)', dr: r.credit.sar, cr: 0, fc: r.cur !== 'SAR' ? r.credit.fc + ' ' + r.cur : '' });
            } else if (r.type === 'apply') base.push({ doc: r.id, text: 'تسوية رصيد المورد ' + r.from + ' على فاتورة ' + r.po + (Math.abs(r.diff) > 0.004 ? ' (فرق عملة ' + r.diff.toFixed(2) + ')' : ''), dr: r.diff < 0 ? -r.diff : 0, cr: r.diff > 0 ? r.diff : 0, fc: '' });
            else base.push({ doc: r.id, text: 'استرداد رصيد المورد من ' + r.from, dr: 0, cr: r.sar, fc: '' });
            base.forEach(function (e) { ev.push({ n: r.n, date: r.date, doc: e.doc, text: e.text, dr: e.dr, cr: e.cr, fc: e.fc }); if (r.reversed) ev.push({ n: r.rn, date: r.rdate, doc: 'عكس/' + r.id, text: 'عكس بقيد عكسي: ' + e.text, dr: e.cr, cr: e.dr, fc: e.fc }); });
        });
        return ev;
    }
    // مطابقة أمر الشراء مع فاتورة المورد: فروق السعر والكمية لكل سطر في كل فاتورة
    function matching(s, po) {
        var out = [];
        po.receipts.forEach(function (r) {
            var cum = {};
            po.receipts.forEach(function (q) { if (q.n <= r.n) q.rows.forEach(function (x) { cum[x.li] = r4((cum[x.li] || 0) + x.qty); }); });
            r.rows.forEach(function (x) {
                var l = po.lines[x.li], pv = r4(x.price - x.poPrice), pvAmt = r2((x.fcBase) - lineAmount(po, l, x.qty, x.poPrice));
                out.push({ po: po.id, pi: r.id, desc: x.desc, ordered: l.qty, qty: x.qty, cum: cum[x.li], short: r4(l.qty - cum[x.li]), poPrice: x.poPrice, price: x.price, pct: x.poPrice ? r4(pv / x.poPrice * 100) : 0, varFc: pvAmt, varSar: r2(pvAmt * r.rate), rate: r.rate, poRate: po.rate, cur: po.currency, priceDiff: Math.abs(pv) > 1e-9, rateDiff: Math.abs(r.rate - po.rate) > 1e-9, closedShort: po.closedShort && cum[x.li] < l.qty - EPS });
            });
        });
        return out;
    }
    // كشف حساب المورد: كل المستندات بالترتيب مع الرصيد الجاري بالريال (الرصيد الموجب = مستحق للمورد بعد خصم الدفعات المقدمة)
    function statement(s, supplier, from, to) {
        var ev = [];
        st(s).list.filter(function (po) { return po.supplier === supplier; }).forEach(function (po) {
            ev.push({ n: 0, date: po.date, doc: po.id, text: 'أمر شراء (بلا قيد): ' + po.lines.map(function (l) { return l.desc + ' ' + FM(l.qty, 3); }).join('، '), cr: 0, dr: 0, memo: true, fc: value(po) + ' ' + po.currency });
            po.receipts.forEach(function (r) { ev.push({ n: r.n, date: r.date, doc: r.id, text: 'فاتورة شراء على ' + po.id + (r.cur !== 'SAR' ? ' بسعر صرف ' + r.rate : ''), cr: r.gross, dr: 0, fc: r.cur !== 'SAR' ? r.gfc + ' ' + r.cur : '', due: r.due }); });
            (po.revs || []).forEach(function (v) { ev.push({ n: v.n, date: v.date, doc: 'عكس/' + po.id, text: 'عكس فاتورة الشراء بقيد عكسي (إلغاء الأمر)', cr: 0, dr: v.gross }); if (Math.abs(v.diff) > 0.004) ev.push({ n: v.n, date: v.date, doc: 'عكس/' + po.id, text: 'عكس فرق عملة تسوية الدفعة المقدمة', cr: v.diff < 0 ? -v.diff : 0, dr: v.diff > 0 ? v.diff : 0 }); });
            po.adv.forEach(function (a) { ev.push({ n: a.n, date: a.date, doc: a.id, text: 'دفعة مقدمة', cr: 0, dr: a.sar, fc: po.currency !== 'SAR' ? a.fc + ' ' + po.currency : '' }); });
            po.apps.forEach(function (a) { var d = r2(a.aRel - a.rel); ev.push({ n: a.n, date: a.date, doc: a.adv, text: 'تسوية الدفعة المقدمة على ' + a.pi + ' (فرق عملة ' + d.toFixed(2) + ')', cr: d > 0 ? d : 0, dr: d < 0 ? -d : 0 }); });
            (po.refunds || []).forEach(function (a) { ev.push({ n: a.n, date: a.date, doc: 'استرداد/' + po.id, text: 'استرداد دفعة مقدمة', cr: a.sar, dr: 0 }); });
        });
        spEvents(s, supplier).forEach(function (e) { ev.push(e); });
        ev.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.n - b.n; });
        var bal = 0, open = 0, rows = [];
        ev.forEach(function (e) { var before = from && e.date < from; bal = r2(bal + e.cr - e.dr); if (before) open = bal; else if (!to || e.date <= to) { e.bal = bal; rows.push(e); } });
        return { rows: rows, opening: open, closing: rows.length ? rows[rows.length - 1].bal : open };
    }

    // كشف حساب المورد بالريال وبعملة المورد: رصيد افتتاحي، كل مستند، سعر الصرف المستخدم، فرق العملة، رصيد جارٍ بالعملتين.
    // الرصيد الموجب = مستحق للمورد. فرق العملة الموجب = خسارة على المنشأة (مسجل في 5301 ولا يغيّر رصيد المورد بالعملة الأجنبية).
    function supCurrencies(s, supplier) { var o = {}; st(s).list.forEach(function (po) { if (po.supplier === supplier) o[po.currency] = 1; }); spst(s).list.forEach(function (r) { if (r.supplier === supplier && r.cur) o[r.cur] = 1; }); return Object.keys(o); }
    function statementFx(s, supplier, cur, from, to) {
        var ev = [], all = !cur || cur === 'ALL', poOf = function (id) { return find(st(s).list, id); };
        function add(e) { if (all || e.cur === cur) ev.push(e); }
        st(s).list.filter(function (po) { return po.supplier === supplier; }).forEach(function (po) {
            po.receipts.forEach(function (r) { add({ n: r.n, date: r.date, doc: r.id, cur: po.currency, text: 'فاتورة شراء على ' + po.id, rate: r.rate, sd: 0, sc: r.gross, fd: 0, fc: po.currency === 'SAR' ? r.gross : r.gfc, fx: 0, due: r.due }); });
            (po.revs || []).forEach(function (v) { add({ n: v.n, date: v.date, doc: 'عكس/' + po.id, cur: po.currency, text: 'عكس فاتورة الشراء بقيد عكسي (إلغاء الأمر)', rate: v.gfc ? r2(v.gross / v.gfc * 10000) / 10000 : 1, sd: v.gross, sc: 0, fd: po.currency === 'SAR' ? v.gross : (v.gfc || 0), fc: 0, fx: 0 }); if (Math.abs(v.diff) > 0.004) add({ n: v.n, date: v.date, doc: 'عكس/' + po.id, cur: po.currency, text: 'عكس فرق عملة تسوية الدفعة المقدمة', rate: '', sd: v.diff > 0 ? v.diff : 0, sc: v.diff < 0 ? -v.diff : 0, fd: 0, fc: 0, fx: v.diff > 0 ? -v.diff : -v.diff }); });
            po.adv.forEach(function (a) { add({ n: a.n, date: a.date, doc: a.id, cur: po.currency, text: 'دفعة مقدمة', rate: a.rate, sd: a.sar, sc: 0, fd: a.fc, fc: 0, fx: 0 }); });
            po.apps.forEach(function (a) { var d = r2(a.aRel - a.rel); add({ n: a.n, date: a.date, doc: a.adv, cur: po.currency, text: 'تسوية الدفعة المقدمة على ' + a.pi + ' (فرق بين سعر الدفعة وسعر الفاتورة)', rate: '', sd: d < 0 ? -d : 0, sc: d > 0 ? d : 0, fd: 0, fc: 0, fx: d }); });
            (po.refunds || []).forEach(function (a) { add({ n: a.n, date: a.date, doc: 'استرداد/' + po.id, cur: po.currency, text: 'استرداد دفعة مقدمة', rate: a.fc ? r2(a.sar / a.fc * 10000) / 10000 : '', sd: 0, sc: a.sar, fd: 0, fc: a.fc || 0, fx: 0 }); });
        });
        spst(s).list.forEach(function (r) {
            if (r.supplier !== supplier) return; var rows = [];
            if (r.type === 'pay') {
                r.allocs.forEach(function (a) { rows.push({ cur: r.cur, text: 'سداد ' + r.id + ' على فاتورة ' + a.po + (r.mode === 'account' ? ' (من دفعة على الحساب)' : ''), rate: r.rate, sd: a.rel, sc: 0, fd: a.fc, fc: 0, fx: a.fx || 0 }); });
                if (r.credit) rows.push({ cur: r.cur, text: 'دفعة على الحساب غير موزعة (رصيد للمورد)', rate: r.rate, sd: r.credit.sar, sc: 0, fd: r.credit.fc, fc: 0, fx: 0 });
            } else if (r.type === 'apply') { var po = poOf(r.po), c = po ? po.currency : r.cur; rows.push({ cur: c, text: 'تسوية رصيد المورد ' + r.from + ' على فاتورة ' + r.po, rate: '', sd: r.diff < 0 ? -r.diff : 0, sc: r.diff > 0 ? r.diff : 0, fd: 0, fc: 0, fx: r.diff }); }
            else { var src = find(spst(s).list, r.from); rows.push({ cur: src ? src.cur : 'SAR', text: 'استرداد رصيد المورد من ' + r.from, rate: r.fc ? r2(r.sar / r.fc * 10000) / 10000 : '', sd: 0, sc: r.sar, fd: 0, fc: r.fc || 0, fx: 0 }); }
            rows.forEach(function (e) { add({ n: r.n, date: r.date, doc: r.id, cur: e.cur, text: e.text, rate: e.rate, sd: e.sd, sc: e.sc, fd: e.fd, fc: e.fc, fx: e.fx }); if (r.reversed) add({ n: r.rn, date: r.rdate, doc: 'عكس/' + r.id, cur: e.cur, text: 'عكس بقيد عكسي: ' + e.text, rate: e.rate, sd: e.sc, sc: e.sd, fd: e.fc, fc: e.fd, fx: -e.fx }); });
        });
        ev.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.n - b.n; });
        var bs = 0, bf = 0, os = 0, of = 0, rows = [], tot = { sd: 0, sc: 0, fd: 0, fc: 0, fx: 0 };
        ev.forEach(function (e) {
            bs = r2(bs + e.sc - e.sd); bf = r2(bf + e.fc - e.fd);
            if (from && e.date < from) { os = bs; of = bf; return; }
            if (to && e.date > to) return;
            e.bs = bs; e.bf = bf; rows.push(e); ['sd', 'sc', 'fd', 'fc', 'fx'].forEach(function (k) { tot[k] = r2(tot[k] + (e[k] || 0)); });
        });
        return { rows: rows, cur: all ? 'ALL' : cur, openS: os, openF: of, closeS: rows.length ? rows[rows.length - 1].bs : os, closeF: rows.length ? rows[rows.length - 1].bf : of, tot: tot };
    }
    // إغلاق المتبقي (يُقبل بما استُلم) أو الإلغاء (قبل أي استلام فقط). لا قيد في الحالتين.
    // ترحيل أمر الشراء: الأمر هو مستند الشراء بعد استلام البضاعة وفاتورة المورد. الترحيل يصدر قيد الشراء النهائي مباشرة
    // (مخزون بالتكلفة الواصلة + ضريبة مدخلات أو احتساب عكسي، دائن المورد 2101 بالريال بسعر الصرف) ويسوّي الدفعات المقدمة.
    function post(s, m, o) {
        var po = find(st(s).list, o.po); if (!po) return fail('أمر الشراء غير موجود.');
        if (status(po) !== 'open') return fail(po.cancelled ? 'الأمر ملغى.' : 'الأمر مرحّل بالفعل.');
        if (o.invDate && !/^\d{4}-\d{2}-\d{2}$/.test(String(o.invDate).trim())) return fail('اكتب تاريخ فاتورة المورد بصيغة 2026-11-28 أو اتركه فارغا.');
        var rows = po.lines.map(function (l, i) { return { li: i, qty: r4(l.qty - l.recv), price: l.price }; });
        var r; try { r = receive(s, m, { po: o.po, rows: rows, ship: o.ship, disc: o.disc, method: o.method, shipVat: o.shipVat, rate: o.rate, applyAdv: o.applyAdv, invNo: o.invNo, invDate: o.invDate }); } catch (e) { r = fail(String(e.message || e)); }
        if (!r.error) {
            po.posted = true; po.invNo = String(o.invNo || '').trim();
            var dId = po.draftId, rc2 = po.receipts[po.receipts.length - 1]; // القيد الأولي يصير نهائيا: يُحذف الأولي ويصدر القيد برقم J ويُذكر رقم الأولي في بيانه
            if (dId && rc2) { for (var q = rc2.jeFrom; q < rc2.jeTo; q++) s.book.je[q].desc += ' · من القيد الأولي ' + dId; po.finalJE = [rc2.jeFrom + 1, rc2.jeTo]; }
            dropDraft(s, po.id);
        }
        return r;
    }
    // عكس أمر مرحّل بقيود عكسية: يعكس كل قيود الترحيل (والدفعات المقدمة المسوّاة) ويُرجع المخزون وسجلات الضريبة والدفعات المقدمة
    function reverse(s, m, id) {
        var po = find(st(s).list, id); if (!po) return fail('أمر الشراء غير موجود.');
        if (po.cancelled) return fail('الأمر ملغى بالفعل.');
        if (po.kind === 'silver') return fail('هذا شراء فضة بالآجل. اعكسه من شاشة الأحجار والفضة (سجل الحركات).');
        var rs = po.receipts.filter(function (r) { return !r.reversed; });
        if (!rs.length) return fail('الأمر غير مرحّل. استخدم حذف المسودة.');
        if (po.pays.some(function (x) { return !x.reversed; })) return fail('على الأمر سداد للمورد. اعكس مستند السداد أولا (من قسم سداد الموردين) ثم اعكس الأمر.');
        if (S.lc && S.lc.st(s).list.some(function (d) { return rs.some(function (r) { return r.id === d.pi; }); })) return fail('على الأمر تكلفة واصلة محمّلة. لا يمكن عكسه.');
        var needW = 0; if (po.kind === 'gold') rs.forEach(function (r) { r.rows.forEach(function (x) { needW += PURE(x.qty, x.karat); if (s.stock && s.stock[x.karat] != null && s.stock[x.karat] < x.qty - 0.0005) needW = 1e12; }); });
        if (po.kind === 'gold' && acc.bal(s.book, '1201').w < needW - 0.0005) return fail('المخزون الحالي لا يكفي لعكس الأمر (جزء من الذهب استُخدم أو بيع).');
        var p = st(s), diffs = 0, gross = 0, gfcRev = 0;
        rs.forEach(function (r) {
            var orig = []; for (var j = r.jeFrom; j < r.jeTo; j++) orig.push(s.book.je[j]);
            orig.forEach(function (e) { acc.post(s.book, 'عكس قيد J' + e.n + ': ' + e.desc, po.id, e.lines.map(function (l) { return { a: l.a, w: -l.w, s: -l.s }; })); });
            for (var k = r.logs.p0; k < r.logs.p1; k++) { var x = s.inv.pur[k]; s.inv.pur.push({ ref: x.ref, label: 'عكس: ' + x.label, base: -x.base, vat: -x.vat, kind: x.kind }); }
            for (var k2 = r.logs.c0; k2 < r.logs.c1; k2++) { var y = s.inv.rc[k2]; s.inv.rc.push({ ref: y.ref, label: 'عكس: ' + y.label, base: -y.base, vat: -y.vat }); }
            if (po.kind === 'gold') r.rows.forEach(function (x) { m.invAdapter.adjustStock(s, x.karat, -x.qty, po.id, 'عكس ' + po.id); });
            r.rows.forEach(function (x) { var l = po.lines[x.li]; l.recv = r4(l.recv - x.qty); });
            po.apps.forEach(function (a) { if (a.pi !== r.id || a.reversed) return; var ad = po.adv.filter(function (z) { return z.id === a.adv; })[0]; ad.usedFc = r2(ad.usedFc - a.fc); ad.sarLeft = r2(ad.sarLeft + a.aRel); po.paidFc = r2(po.paidFc - a.fc); po.bookLeft = r2(po.bookLeft + a.rel); diffs = r2(diffs + (a.aRel - a.rel)); a.reversed = true; });
            po.invFc = r2(po.invFc - r.gfc); po.bookLeft = r2(po.bookLeft - r.gross); po.shipBilled = r2(po.shipBilled - r.shipFc); po.discBilled = r2(po.discBilled - r.discFc);
            r.reversed = true; gross = r2(gross + r.gross); gfcRev = r2(gfcRev + r.gfc);
        });
        po.revs = po.revs || []; po.revs.push({ n: ++p.ev, date: s.inv.date, gross: gross, gfc: gfcRev, diff: diffs });
        po.cancelled = true; po.reversed = true;
        return { po: po };
    }
    function closeShort(s, id) {
        var po = find(st(s).list, id); if (!po) return fail('أمر الشراء غير موجود.');
        if (status(po) !== 'partial') return fail('الإغلاق بالمستلم متاح للأمر المستلم جزئيا فقط.');
        po.closedShort = true; return { po: po };
    }
    function cancel(s, id) {
        var po = find(st(s).list, id); if (!po) return fail('أمر الشراء غير موجود.');
        if (po.receipts.length) return fail('لا يُلغى أمر استُلم منه شيء. استخدم "إغلاق المتبقي".');
        var advLeft = 0; po.adv.forEach(function (a) { advLeft += a.sarLeft; }); if (advLeft > 0) return fail('على الأمر دفعة مقدمة غير مسوّاة. استردها أولا ثم ألغِ الأمر.');
        if (po.cancelled) return fail('الأمر ملغى بالفعل.');
        po.cancelled = true; dropDraft(s, po.id); return { po: po };
    }
    function checks(s) {
        var p = st(s), bad = 0, jeBad = 0;
        p.list.forEach(function (po) {
            po.lines.forEach(function (l, i) {
                var sum = 0; po.receipts.forEach(function (r) { if (r.reversed) return; r.rows.forEach(function (x) { if (x.li === i) sum += x.qty; }); });
                if (Math.abs(sum - l.recv) > 0.0005 || l.recv > l.qty + 0.0005) bad++;
            });
            if (po.cancelled && po.receipts.some(function (r) { return !r.reversed; })) bad++;
        });
        var allocBad = 0; p.list.forEach(function (po) { po.receipts.forEach(function (r) { if (r.reversed) return; var sh = 0, di = 0; r.rows.forEach(function (x) { sh += x.ship; di += x.disc; }); if (Math.abs(sh - r.ship) > 0.005 || Math.abs(di - r.disc) > 0.005) allocBad++; }); });
        var advT = 0; p.list.forEach(function (po) { po.adv.forEach(function (a) { advT += a.sarLeft; }); }); p.sp && p.sp.list.forEach(function (x) { if (x.credit && !x.reversed) advT += x.credit.sarLeft; });
        var g1104 = acc.bal(s.book, '1104').s, bad1104 = Math.abs(g1104 - advT) > 0.01 ? 1 : 0;
        return [{ label: 'دفعات الموردين المقدمة وأرصدة الدفعات على الحساب مقابل حساب 1104 (' + r2(g1104).toFixed(2) + ' مقابل ' + r2(advT).toFixed(2) + ')', a: bad1104, b: 0, ok: bad1104 === 0 }, { label: 'مجموع الشحن والخصم الموزَّع على الأسطر مقابل المبلغ المدخل في الفواتير (عدد الفواتير المختلفة)', a: allocBad, b: 0, ok: allocBad === 0 }, { label: 'الكميات المستلمة في أوامر الشراء مقابل فواتير الشراء المصدرة (عدد الأسطر المختلفة)', a: bad, b: 0, ok: bad === 0 }];
    }

    // ---------- الشاشة ----------
    function tab(ctx, s, m) {
        if (m && m.pure) PURE = m.pure;
        var ui = ctx.ui, p = st(s), sec = U.section('أوامر الشراء');
        if (ui._po) { sec.appendChild(h('div', { class: 'gs-msg ' + (ui._po.bad ? 'gs-err' : 'gs-ok'), role: 'status' }, ui._po.t)); ui._po = null; }
        sec.appendChild(U.note('أمر الشراء طلب للمورد بلا أي قيد محاسبي. عند وصول البضاعة سجّل الاستلام (كليا أو جزئيا) فيُصدر النظام فاتورة شراء ويُرحَّل قيدها بقواعد الضريبة: ذهب محلي 15% لغير عيار 24 و0% لعيار 24، وأحجار وألماس مستوردة باحتساب عكسي.'));

        // إنشاء أمر
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'أمر شراء جديد'));
        var f = h('div', { class: 'gs-form' }), fbox = U.msgBox();
        ui.pKind = ui.pKind || 'gold'; if (ui.pSup == null) ui.pSup = '';
        var kindSel = U.select(ui, 'pKind', 'نوع الأمر', [['gold', 'ذهب (مورد محلي)'], ['stones', 'أحجار وألماس (مستوردة)']]);
        kindSel.querySelector('select').addEventListener('change', function () { ctx.refresh(); }); // تتغير حقول الأسطر حسب النوع
        f.appendChild(S.ops.pt.supCombo(ctx, s, ui, 'pSup', 'المورد (اضغط للقائمة أو ابحث بالاسم أو الرقم أو الجوال)')); f.appendChild(kindSel);
        for (var i = 1; i <= 3; i++) { ['pK', 'pD', 'pQ', 'pP'].forEach(function (k) { if (ui[k + i] == null) ui[k + i] = ''; }); if (!ui['pK' + i]) ui['pK' + i] = '22'; }
        var gk = ui.pKind === 'gold';
        if (gk) { if (!ui.pO) ui.pO = 'local'; f.appendChild(U.select(ui, 'pO', 'مصدر الذهب', [['local', 'مورد محلي (ضريبة مدخلات في فاتورة المورد)'], ['foreign', 'مورد أجنبي (بلا ضريبة في الفاتورة، وضريبة الاستيراد تُدفع في الجمارك)']])); }
        for (var n = 1; n <= 3; n++) f.appendChild(h('div', { class: 'gs-pair' }, gk ? U.select(ui, 'pK' + n, 'العيار ' + n, KARATS) : U.field(ui, 'pD' + n, 'وصف الأحجار ' + n, { text: true }),
            U.field(ui, 'pQ' + n, gk ? 'الوزن (جم) ' + n : 'الكمية ' + n), U.field(ui, 'pP' + n, gk ? 'السعر المتوقع لجرام عيار 24 ' + n : 'السعر المتوقع للوحدة ' + n)));
        if (ui.pM == null) ui.pM = 'value'; if (ui.pS == null) ui.pS = ''; if (ui.pX == null) ui.pX = '';
        f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'pS', 'الشحن (يُضاف للتكلفة)'), U.field(ui, 'pX', 'الخصم (يُخصم من التكلفة)'), U.select(ui, 'pM', 'طريقة توزيع الشحن والخصم على الأسطر', METHODS)));
        if (!ui.pV) ui.pV = 'auto';
        f.appendChild(U.select(ui, 'pV', 'ضريبة الشحن', [['auto', 'تلقائي (دولي 0% للمورد الأجنبي والأحجار، ومحلي 15% للذهب المحلي)'], ['zero', 'شحن دولي: بلا ضريبة (0%)'], ['std', 'شحن محلي: بنفس ضريبة الأصناف (15% لغير عيار 24)']]));
        var foreign = !gk || ui.pO === 'foreign';
        if (foreign) {
            if (!ui.pC) ui.pC = 'USD'; if (ui.pR == null || ui.pR === '') ui.pR = String(CUR[ui.pC][1]);
            var curSel = U.select(ui, 'pC', 'عملة الأمر (الأسعار والشحن والخصم بها)', Object.keys(CUR).filter(function (k) { return k !== 'SAR'; }).map(function (k) { return [k, k + ' · ' + CUR[k][0]]; }));
            curSel.querySelector('select').addEventListener('change', function () { ui.pR = String(CUR[ui.pC][1]); ctx.refresh(); });
            f.appendChild(h('div', { class: 'gs-pair' }, curSel, U.field(ui, 'pR', 'سعر الصرف المتوقع (ريال لكل وحدة، يُعدَّل عند الاستلام)')));
        }
        if (!ui.pT) ui.pT = 'cod'; if (ui.pE == null) ui.pE = '';
        f.appendChild(h('div', { class: 'gs-pair' }, U.select(ui, 'pT', 'شروط الدفع', Object.keys(TERMS).map(function (k) { return [k, TERMS[k][0]]; })), U.field(ui, 'pE', 'تاريخ التسليم المتوقع', { date: true })));
        f.appendChild(S.ops.tr.bankSel(ui, 'pB', s, 'حساب الدفع (الصندوق أو البنك) لدفعات هذا الأمر'));
        f.appendChild(U.field(ui, 'pN', 'ملاحظة (اختياري)', { text: true }));
        f.appendChild(U.live(function () {
            var g = ui.pKind === 'gold', t = 0;
            for (var n = 1; n <= 3; n++) if (num(ui['pQ' + n]) > 0 && num(ui['pP' + n]) > 0) t += g ? num(ui['pQ' + n]) * Number(ui['pK' + n]) / 24 * num(ui['pP' + n]) : num(ui['pQ' + n]) * num(ui['pP' + n]);
            return U.note(['القيمة المتوقعة للأصناف ', M(r2(t)), ' ريال، والتكلفة الواصلة المتوقعة ', M(r2(t + num(ui.pS) - num(ui.pX))), ' ريال بعد الشحن والخصم. لا قيد في هذه المرحلة.']);
        }));
        f.appendChild(fbox);
        f.appendChild(U.btn('أنشئ أمر الشراء', function () {
            var lines = [1, 2, 3].map(function (n) { return { karat: ui['pK' + n], desc: ui['pD' + n], qty: num(ui['pQ' + n]), price: num(ui['pP' + n]) }; });
            var r = create(s, { supplier: ui.pSup, kind: ui.pKind, lines: lines, note: ui.pN, origin: ui.pO, currency: foreign ? ui.pC : 'SAR', rate: num(ui.pR), terms: ui.pT, bank: ui.pB, expected: ui.pE, ship: num(ui.pS), disc: num(ui.pX), method: ui.pM, shipVat: ui.pV === 'auto' ? null : ui.pV });
            if (r.error) { U.setMsg(fbox, r.error, true); return; }
            [1, 2, 3].forEach(function (n) { ui['pD' + n] = ''; ui['pQ' + n] = ''; ui['pP' + n] = ''; }); ui.pN = ''; ui.pS = ''; ui.pX = ''; ui.pE = ''; ui.rPO = r.po.id;
            ui._po = { t: 'أُنشئ ' + r.po.id + ' للمورد ' + r.po.supplier + ' كمسودة، وظهر قيدها الأولي ' + (r.po.draftId || '') + ' في دفتر القيود بحالة "أولي" بلا أي أثر على الحسابات أو التقارير. رحّلها لإصدار القيد النهائي.' }; ctx.refresh();
        }));
        sec.appendChild(f);

        // ترحيل أمر الشراء (قيد الشراء النهائي)
        var recvable = p.list.filter(function (po) { return status(po) === 'open'; });
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'ترحيل أمر الشراء (قيد الشراء النهائي)'));
        var rf = h('div', { class: 'gs-form' }), rbox = U.msgBox();
        if (!recvable.length) rf.appendChild(U.note('لا توجد مسودات أوامر شراء للترحيل.'));
        else {
            if (!find(recvable, ui.rPO)) ui.rPO = recvable[recvable.length - 1].id;
            var rsel = U.select(ui, 'rPO', 'أمر الشراء (مسودة)', recvable.map(function (po) { return [po.id, po.id + ' · ' + po.supplier + ' · ' + FM(value(po), 2) + ' ' + po.currency]; }));
            rsel.querySelector('select').addEventListener('change', function () { ctx.refresh(); });
            rf.appendChild(rsel);
            var cur = find(recvable, ui.rPO);
            ['rIN', 'rID', 'rR'].forEach(function (k) { if (ui[k] == null) ui[k] = ''; }); if (!ui.rV) ui.rV = 'auto'; if (!ui.rA) ui.rA = 'yes';
            rf.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'rIN', 'رقم فاتورة المورد', { text: true }), U.field(ui, 'rID', 'تاريخ فاتورة المورد', { date: true })));
            rf.appendChild(U.select(ui, 'rV', 'ضريبة الشحن', [['auto', 'تلقائي (حسب الأمر: ' + (cur.shipVat === 'zero' ? 'دولي 0%' : 'محلي') + ')'], ['zero', 'شحن دولي: بلا ضريبة (0%)'], ['std', 'شحن محلي: بنفس ضريبة الأصناف']]));
            if (cur.currency !== 'SAR') rf.appendChild(U.field(ui, 'rR', 'سعر الصرف في الفاتورة (فارغ = سعر الأمر ' + cur.rate + ')'));
            if (cur.adv.some(function (a) { return a.fc - a.usedFc > 0.004; })) rf.appendChild(U.select(ui, 'rA', 'تسوية الدفعات المقدمة عند الترحيل', [['yes', 'نعم (تُخصم من مستحق المورد)'], ['no', 'لا']]));
            rf.appendChild(U.live(function () {
                var po = find(recvable, ui.rPO); if (!po) return '';
                var rows = po.lines.map(function (l, i) { return { li: i, qty: r4(l.qty - l.recv), price: l.price }; });
                var c = receiveCalc(s, po, rows, { rate: num(ui.rR), shipVat: ui.rV === 'auto' ? null : ui.rV }), out = [];
                if (c.error) return U.note(c.error);
                c.rows.forEach(function (x) { out.push(h('div', { class: 'gs-row gs-col' }, h('span', null, 'سطر ', String(x.li + 1), ' · ', x.desc, ' · ', FM(x.qty, 3)), h('span', null, FM(x.base, 2), ' + شحن ', FM(x.ship, 2), ' − خصم ', FM(x.disc, 2), ' = واصل ', FM(x.landed, 2)))); });
                out.push(h('div', { class: 'gs-rows' }, U.row('القيد: مدين المخزون (التكلفة الواصلة)', M(c.landed)),
                    po.kind === 'gold' ? (po.origin === 'foreign' ? U.row('ضريبة المدخلات: لا شيء (مشتريات أجنبية بلا ضريبة)', M(0)) : U.row('مدين ضريبة المدخلات 1301', M(c.vat))) : (s.settings.importVat ? U.row('احتساب عكسي 15% (مفعّل من الإعدادات): مخرجات ومدخلات بلا أثر نقدي', M(c.rc)) : U.row('لا ضريبة ولا احتساب عكسي (مشتريات أجنبية)', M(0))),
                    U.row('دائن المورد 2101 (بالريال)', M(c.gross))));
                return h('div', null, out);
            }));
            rf.appendChild(rbox);
            rf.appendChild(U.btn('رحّل أمر الشراء وأصدر قيد الشراء', function () {
                var r = post(s, m, { po: ui.rPO, invNo: ui.rIN, invDate: ui.rID, rate: num(ui.rR), shipVat: ui.rV === 'auto' ? null : ui.rV, applyAdv: ui.rA !== 'no' });
                if (r.error) { U.setMsg(rbox, r.error, true); return; }
                ui.rIN = ''; ui.rID = ''; ui.rR = ''; ui._po = { t: 'رُحِّل ' + r.po.id + ' بفاتورة شراء ' + r.pi + ': مخزون ' + r.calc.landed.toFixed(2) + ' ريال، المستحق للمورد ' + r.calc.gross.toFixed(2) + ' ريال' + (r.applied ? '، وسُوّيت دفعة مقدمة' : '') + '.' }; ctx.refresh();
            }));
        }
        sec.appendChild(rf);
        checks(s).forEach(function (r) { sec.appendChild(U.check(r.ok, [r.ok ? 'متطابق: ' : 'غير متطابق: ', r.label])); });

        // دفعات المورد: مقدمة وسداد واسترداد
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'دفعات مقدمة على أمر الشراء (قبل الترحيل)'));
        var pf = h('div', { class: 'gs-form' }), pbox = U.msgBox(), payable = p.list.filter(function (po) { return status(po) !== 'cancelled' && (status(po) !== 'closed' || outFc(po) > 0.004 || po.adv.some(function (a) { return a.sarLeft > 0; })); });
        if (!payable.length) pf.appendChild(U.note('لا توجد أوامر للدفع عليها.'));
        else {
            if (!find(payable, ui.yPO)) ui.yPO = payable[0].id; if (!ui.yK || ui.yK === 'pay') ui.yK = 'adv'; if (ui.yA == null) ui.yA = ''; if (ui.yR == null) ui.yR = '';
            var ysel = U.select(ui, 'yPO', 'أمر الشراء', payable.map(function (po) { return [po.id, po.id + ' · ' + po.supplier + ' · ' + po.currency]; })); ysel.querySelector('select').addEventListener('change', function () { ui.yR = ''; ui.yB = (find(payable, ui.yPO) || {}).bank || 'T1'; ctx.refresh(); });
            var ycur = find(payable, ui.yPO); if (!ui.yB) ui.yB = ycur.bank || 'T1';
            pf.appendChild(h('div', { class: 'gs-pair' }, ysel, U.select(ui, 'yK', 'نوع الدفعة', [['adv', 'دفعة مقدمة على أمر (قبل الترحيل)'], ['ref', 'استرداد دفعة مقدمة غير مسوّاة']])));
            pf.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'yA', 'المبلغ (' + ycur.currency + ')'), ycur.currency !== 'SAR' ? U.field(ui, 'yR', 'سعر الصرف يوم الدفع (فارغ = ' + ycur.rate + ')') : ''));
            var advLeft = 0; ycur.adv.forEach(function (a) { advLeft += a.fc - a.usedFc; });
            pf.appendChild(U.note('المستحق على الفواتير: ' + FM(outFc(ycur), 2) + ' ' + ycur.currency + ' · دفعات مقدمة غير مسوّاة: ' + FM(advLeft, 2) + ' ' + ycur.currency + (ycur.terms !== 'cod' ? ' · ' + TERMS[ycur.terms][0] : '')));
            pf.appendChild(S.ops.tr.bankSel(ui, 'yB', s, ui.yK === 'adv' ? 'ادفع من (الصندوق أو البنك)' : 'أعد المبلغ إلى (الصندوق أو البنك)'));
            pf.appendChild(pbox);
            pf.appendChild(U.btn(S.ops.dr.on(s) ? 'احفظ الدفعة كقيد أولي' : 'سجّل الدفعة', function () {
                var r = ui.yK === 'adv' ? S.ops.dr.submit(s, 'poadv', { po: ui.yPO, fc: num(ui.yA), rate: num(ui.yR), bank: ui.yB }) : S.ops.dr.submit(s, 'porf', { po: ui.yPO, bank: ui.yB });
                if (r.error) { U.setMsg(pbox, r.error, true); return; }
                if (r.draft) { ui.yA = ''; ui.yR = ''; ui._po = { t: S.ops.dr.msgDraft(r, 'الدفعة') }; ctx.refresh(); return; }
                r = r.result;
                ui.yA = ''; ui.yR = ''; ui._po = { t: ui.yK === 'adv' ? 'سُجّلت الدفعة المقدمة.' : ui.yK === 'pay' ? 'سُجّل السداد' + (r.fx ? (r.fx > 0 ? ' وخسارة فرق عملة ' : ' وربح فرق عملة ') + Math.abs(r.fx).toFixed(2) + ' ريال في 5301' : '') + '.' : 'استُرد ' + r.sar.toFixed(2) + ' ريال.' }; ctx.refresh();
            }));
        }
        sec.appendChild(pf);
        var lateN = p.list.filter(function (po) { return late(s, po); }).length;
        if (lateN) sec.appendChild(U.check(false, ['تنبيه: ' + lateN + ' أمر شراء متأخر عن تاريخ التسليم المتوقع.']));

        // قائمة الأوامر
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'أوامر الشراء (' + p.list.length + ')'));
        p.list.slice().reverse().forEach(function (po) {
            var x = status(po), box = h('div', { class: 'gs-wo' });
            box.appendChild(h('div', { class: 'gs-wo-head static' }, h('span', { class: 'gs-wo-title' }, h('strong', null, po.id), ' ', po.supplier, ' · ', po.kind === 'gold' ? (po.origin === 'foreign' ? 'ذهب مستورد' : 'ذهب محلي') : 'أحجار وألماس مستوردة'),
                h('span', { class: 'gs-wo-meta' }, STATUS[x], ' · ', h('bdi', null, po.date), ' · قيمة متوقعة ', M(value(po)), ' ريال', po.ship || po.disc ? [' · شحن ', M(po.ship), ' خصم ', M(po.disc)] : null, po.currency !== 'SAR' ? ' · ' + po.currency + ' بسعر ' + po.rate : '', ' · ', TERMS[po.terms][0], po.bank && S.ops.tr ? ' · ' + (S.ops.tr.accOpts(s).filter(function (o) { return o[0] === po.bank; })[0] || ['', po.bank])[1] : '', po.expected ? [' · تسليم متوقع ', h('bdi', null, po.expected)] : '', late(s, po) ? ' · متأخر' : '', po.closedShort ? ' · أُغلق بالمستلم' : '')));
            po.lines.forEach(function (l) { box.appendChild(h('div', { class: 'gs-row gs-col' }, h('span', null, l.desc, ' · مطلوب ', FM(l.qty, 3), ' · مستلم ', FM(l.recv, 3)), h('span', null, 'سعر متوقع ', FM(l.price, 2)))); });
            po.receipts.forEach(function (r) { r.rows.forEach(function (x) { box.appendChild(h('div', { class: 'gs-row gs-col' }, h('span', null, r.id, ' · ', x.desc, ' · ', FM(x.qty, 3)), h('span', null, M(x.base != null ? x.base : x.landed), ' + ', M(x.ship || 0), ' − ', M(x.disc || 0), ' = ', M(x.landed)))); }); box.appendChild(h('div', { class: 'gs-row gs-col' }, h('span', null, 'فاتورة شراء ', h('strong', null, r.id), ' · ', h('bdi', null, r.date)), h('span', null, 'أصناف ', M(r.base != null ? r.base : r.landed), ' + شحن ', M(r.ship || 0), ' − خصم ', M(r.disc || 0), ' = واصل ', M(r.landed), r.rc ? [' · احتساب عكسي ', M(r.rc)] : [' · ضريبة مدخلات ', M(r.vat || 0)], ' · إجمالي ', M(r.gross != null ? r.gross : r.landed)))); });
            if (x === 'open' && po.draftId) box.appendChild(h('div', { class: 'gs-row gs-col' }, h('span', null, 'القيد الأولي ', h('strong', null, po.draftId)), h('span', null, 'حالة: أولي (لا يؤثر على أي حساب)')));
            if (x === 'closed' && po.finalJE) box.appendChild(h('div', { class: 'gs-row gs-col' }, h('span', null, 'قيد الترحيل النهائي'), h('span', null, 'J' + po.finalJE[0] + (po.finalJE[1] > po.finalJE[0] ? ' إلى J' + po.finalJE[1] : ''))));
            if (x === 'open') box.appendChild(U.btn('حذف المسودة وقيدها الأولي', function () { var r = cancel(s, po.id); ui._po = r.error ? { t: r.error, bad: true } : { t: 'أُلغي ' + po.id + '. لا قيد محاسبي.' }; ctx.refresh(); }));
            if (x === 'closed') box.appendChild(U.btn('إلغاء الأمر بقيد عكسي', function () { var r = reverse(s, m, po.id); ui._po = r.error ? { t: r.error, bad: true } : { t: 'أُلغي ' + po.id + ' بقيود عكسية: المخزون والمورد والضريبة رجعت كما قبل الترحيل.' }; ctx.refresh(); }, 'secondary'));
            if (x === 'partial') box.appendChild(U.btn('إغلاق المتبقي (القبول بما استُلم)', function () { var r = closeShort(s, po.id); ui._po = r.error ? { t: r.error, bad: true } : { t: 'أُغلق ' + po.id + ' بما استُلم. لا قيد محاسبي.' }; ctx.refresh(); }));
            sec.appendChild(box);
        });
        return sec;
    }

    // ---------- شاشة سداد الموردين ----------
    function payUI(ctx, s, m) {
        var ui = ctx.ui, sec = U.section('سداد الموردين'), sups = suppliers(s), T = function (v, c) { return h('td', { class: c || '' }, v); }, TH = function (cols) { return h('thead', null, h('tr', null, cols.map(function (c) { return h('th', null, c); }))); };
        if (ui._sp) { sec.appendChild(h('div', { class: 'gs-msg ' + (ui._sp.bad ? 'gs-err' : 'gs-ok'), role: 'status' }, ui._sp.t)); ui._sp = null; }
        sec.appendChild(U.note('طريقتان للسداد: (1) سداد فاتورة شراء محددة وحدها. (2) دفعة مبلغ مقطوع للمورد على الحساب: توزّعها يدويا على فواتير محددة، أو تلقائيا على الأقدم أولا، أو تبقيها رصيدا للمورد (حـ/ 1104) تسوّيه لاحقا على فاتورة أو تستردّه. كل سداد مستند SP برقم وقيد، ويظهر في كشف حساب المورد والتقارير، ويُعكس بقيد عكسي.'));
        if (!sups.length) { sec.appendChild(U.note('لا توجد فواتير شراء مرحّلة للسداد عليها.')); return sec; }
        if (!ui.spS) ui.spS = sups[0];
        var ssel = S.ops.pt.supCombo(ctx, s, ui, 'spS', null, function () { ui.spP = ''; ui.spA = ''; ui.spCur = ''; ctx.refresh(); });
        sec.appendChild(ssel);
        var sup = ui.spS, open = openInv(s, sup), cr = credits(s, sup), invT = U.section('فواتير المورد المفتوحة'); invT.className = '';
        var rows = open.map(function (po) { var r = liveRc(po)[0]; return h('tr', null, T(po.id), T(r.invNo || '-'), T(r.date), T(r.due || ''), T(po.currency), T(FM(outFc(po), 2), 'n'), T(FM(po.bookLeft, 2), 'n')); });
        var box = h('div', { class: 'sp-doc' });
        box.appendChild(h('p', { class: 'gs-note' }, 'المستحق للمورد بالريال: ', M(supOwed(s, sup)), ' · رصيد الدفعات على الحساب للمورد: ', M(supCredit(s, sup)), ' · الصافي المستحق: ', M(r2(supOwed(s, sup) - supCredit(s, sup)))));
        box.appendChild(h('h4', { class: 'gs-h' }, 'الفواتير المفتوحة للمورد ' + sup));
        box.appendChild(open.length ? h('table', { class: 'rpt-t' }, TH(['الفاتورة', 'رقم فاتورة المورد', 'تاريخ الترحيل', 'الاستحقاق', 'العملة', 'المتبقي بعملة الفاتورة', 'المتبقي بالريال']), h('tbody', null, rows)) : U.note('لا توجد فواتير مفتوحة لهذا المورد.'));
        sec.appendChild(box);

        // نموذج السداد
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'سداد جديد'));
        var f = h('div', { class: 'gs-form' }), fbox = U.msgBox();
        if (!ui.spM) ui.spM = 'invoice'; ['spA', 'spR'].forEach(function (k) { if (ui[k] == null) ui[k] = ''; }); if (!ui.spL) ui.spL = 'oldest';
        var msel = U.select(ui, 'spM', 'طريقة السداد', [['invoice', '1) سداد فاتورة محددة'], ['account', '2) دفعة مبلغ مقطوع للمورد (على الحساب)']]); msel.querySelector('select').addEventListener('change', function () { ctx.refresh(); }); f.appendChild(msel);
        var cur = 'SAR';
        if (ui.spM === 'invoice') {
            if (!open.length) f.appendChild(U.note('لا توجد فاتورة مفتوحة. استخدم "دفعة على الحساب" لتسجيل رصيد للمورد.'));
            else {
                if (!find(open, ui.spP)) ui.spP = open[0].id;
                var psel = U.select(ui, 'spP', 'الفاتورة', open.map(function (po) { return [po.id, po.id + ' · متبقي ' + FM(outFc(po), 2) + ' ' + po.currency]; })); psel.querySelector('select').addEventListener('change', function () { ui.spR = ''; ctx.refresh(); }); f.appendChild(psel);
                cur = find(open, ui.spP).currency;
            }
        } else {
            var curs = ['SAR']; open.forEach(function (po) { if (curs.indexOf(po.currency) < 0) curs.push(po.currency); });
            if (curs.indexOf(ui.spCur) < 0) ui.spCur = curs[0]; cur = ui.spCur;
            if (curs.length > 1) { var cs = U.select(ui, 'spCur', 'عملة الدفعة', curs); cs.querySelector('select').addEventListener('change', function () { ui.spR = ''; ctx.refresh(); }); f.appendChild(cs); }
            var ls = U.select(ui, 'spL', 'توزيع الدفعة', [['oldest', 'الأقدم أولا (تلقائي)'], ['manual', 'يدوي على فواتير أختارها'], ['keep', 'بلا توزيع: تبقى رصيدا للمورد']]); ls.querySelector('select').addEventListener('change', function () { ctx.refresh(); }); f.appendChild(ls);
        }
        var curPO = ui.spM === 'invoice' ? find(open, ui.spP) : null, defRate = curPO ? curPO.rate : (open.filter(function (q) { return q.currency === cur; })[0] || { rate: cur !== 'SAR' ? CUR[cur][1] : 1 }).rate;
        f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'spA', ui.spM === 'invoice' ? 'المبلغ (' + cur + ') فارغ = كامل المتبقي' : 'مبلغ الدفعة (' + cur + ')'), cur !== 'SAR' ? U.field(ui, 'spR', 'سعر الصرف يوم الدفع (فارغ = ' + defRate + ')') : ''));
        var manual = ui.spM === 'account' && ui.spL === 'manual', mo = open.filter(function (q) { return q.currency === cur; });
        if (manual) { f.appendChild(U.note('اكتب المبلغ الذي تسدده من كل فاتورة. ما يزيد عن مجموع التوزيع يبقى رصيدا للمورد.')); mo.forEach(function (po) { var k = 'sa_' + po.id; if (ui[k] == null) ui[k] = ''; f.appendChild(U.field(ui, k, po.id + ' · متبقي ' + FM(outFc(po), 2) + ' ' + po.currency)); }); }
        function spOpts() { return { bank: ui.spB, supplier: sup, mode: ui.spM, po: ui.spP, cur: cur, rate: num(ui.spR), amount: num(ui.spA), alloc: ui.spL, allocs: manual ? mo.map(function (po) { return { po: po.id, fc: num(ui['sa_' + po.id]) }; }) : [] }; }
        f.appendChild(U.live(function () {
            var pl = plan(s, spOpts()); if (pl.error) return U.note(pl.error);
            var out = [h('div', { class: 'gs-row gs-col' }, h('span', null, 'مدين 2101 الموردون'), h('span', null, M(pl.sumRel)))];
            if (Math.abs(pl.sumFx) > 0.004) out.push(h('div', { class: 'gs-row gs-col' }, h('span', null, (pl.sumFx > 0 ? 'مدين' : 'دائن') + ' 5301 فروق العملة'), h('span', null, M(Math.abs(pl.sumFx)))));
            if (pl.creditSar > 0) out.push(h('div', { class: 'gs-row gs-col' }, h('span', null, 'مدين 1104 رصيد للمورد (دفعة على الحساب)'), h('span', null, M(pl.creditSar))));
            out.push(h('div', { class: 'gs-row gs-col' }, h('span', null, 'دائن 1101 النقدية والبنوك'), h('span', null, M(pl.total))));
            return h('div', null, h('p', { class: 'gs-note' }, 'معاينة القيد. التوزيع: ', pl.allocs.length ? pl.allocs.map(function (a) { return a.po.id + ' ← ' + FM(a.fc, 2); }).join('، ') : 'لا شيء على الفواتير', pl.creditFc > 0 ? ' · رصيد للمورد ' + FM(pl.creditFc, 2) + ' ' + pl.cur : ''), out);
        }));
        if (!ui.spB) ui.spB = (curPO && curPO.bank) || (open[0] && open[0].bank) || 'T1';
        f.appendChild(S.ops.tr.bankSel(ui, 'spB', s, 'ادفع من / استلم في (الصندوق أو البنك)'));
        f.appendChild(fbox);
        f.appendChild(U.btn(S.ops.dr.on(s) ? 'احفظ السداد كقيد أولي' : 'سجّل السداد', function () {
            var r = S.ops.dr.submit(s, 'sp', spOpts()); if (r.error) { U.setMsg(fbox, r.error, true); return; }
            if (r.draft) { ui.spA = ''; ui.spR = ''; mo.forEach(function (po) { ui['sa_' + po.id] = ''; }); ui._sp = { t: S.ops.dr.msgDraft(r, 'سداد المورد') }; ctx.refresh(); return; }
            r = r.result;
            ui.spA = ''; ui.spR = ''; mo.forEach(function (po) { ui['sa_' + po.id] = ''; });
            ui._sp = { t: 'سُجّل ' + r.sp.id + ': نقدية ' + r.cash.toFixed(2) + ' ريال' + (r.plan.creditSar ? '، منها رصيد للمورد ' + r.plan.creditSar.toFixed(2) : '') + (r.fx ? (r.fx > 0 ? '، خسارة فرق عملة ' : '، ربح فرق عملة ') + Math.abs(r.fx).toFixed(2) + ' في 5301' : '') + '.' }; ctx.refresh();
        }));
        sec.appendChild(f);

        // أرصدة الدفعات على الحساب
        if (cr.length) {
            sec.appendChild(h('h3', { class: 'gs-sub' }, 'رصيد المورد من دفعات على الحساب'));
            cr.forEach(function (x) {
                var b = h('div', { class: 'gs-wo' }), tgt = open.filter(function (q) { return q.currency === x.credit.cur; });
                b.appendChild(h('div', { class: 'gs-row gs-col' }, h('span', null, x.id, ' · ', h('bdi', null, x.date), ' · رصيد متاح ', FM(x.credit.fcLeft, 2), ' ', x.credit.cur), h('span', null, M(x.credit.sarLeft), ' ريال')));
                if (tgt.length) { var k = 'spT_' + x.id; if (!find(tgt, ui[k])) ui[k] = tgt[0].id; var tsel = U.select(ui, k, 'سوِّ على الفاتورة', tgt.map(function (q) { return [q.id, q.id + ' · متبقي ' + FM(outFc(q), 2)]; })); b.appendChild(tsel);
                    b.appendChild(U.btn('سوِّ الرصيد على الفاتورة (مدين 2101 / دائن 1104)', function () { var r = applyCredit(s, { sp: x.id, po: ui[k] }); ui._sp = r.error ? { t: r.error, bad: true } : { t: 'سُوّي الرصيد بمستند ' + r.sp.id + '.' }; ctx.refresh(); })); }
                b.appendChild(U.btn('استرداد الرصيد نقدا (مدين 1101 / دائن 1104)', function () { var n0 = s.book.je.length, r = refundCredit(s, { sp: x.id }); if (!r.error) S.ops.tr.tagFrom(s, n0, ui.spB || 'T1'); ui._sp = r.error ? { t: r.error, bad: true } : { t: 'استُرد ' + r.sar.toFixed(2) + ' ريال بمستند ' + r.sp.id + '.' }; ctx.refresh(); }, 'secondary'));
                sec.appendChild(b);
            });
        }

        // سجل مستندات السداد وكشف الحساب (قابلان للتصدير)
        var hist = spst(s).list.filter(function (r) { return r.supplier === sup; }), doc = h('div', { class: 'sp-doc' });
        doc.appendChild(h('h3', { class: 'gs-sub' }, 'مستندات سداد المورد ' + sup));
        var T2 = { pay: 'سداد', apply: 'تسوية رصيد', refund: 'استرداد' };
        doc.appendChild(h('table', { class: 'rpt-t' }, TH(['المستند', 'التاريخ', 'النوع', 'التفاصيل', 'النقدية بالريال', 'الحالة']), h('tbody', null, hist.map(function (r) {
            var det = r.type === 'pay' ? (r.mode === 'invoice' ? 'فاتورة ' : 'على الحساب (' + (r.method === 'oldest' ? 'الأقدم أولا' : r.method === 'manual' ? 'يدوي' : 'بلا توزيع') + '): ') + r.allocs.map(function (a) { return a.po + ' ' + FM(a.fc, 2); }).join('، ') + (r.credit ? ' · رصيد للمورد ' + FM(r.credit.fc, 2) : '') + ' ' + r.cur : r.type === 'apply' ? r.from + ' ← ' + r.po + ' ' + FM(r.fc, 2) : 'من ' + r.from;
            return h('tr', null, T(r.id), T(r.date), T(T2[r.type]), T(det), T(FM(r.type === 'pay' ? r.cash : r.type === 'refund' ? r.sar : 0, 2), 'n'), T(r.reversed ? 'معكوس بتاريخ ' + r.rdate : 'نافذ'));
        }))));
        if (!hist.length) doc.appendChild(U.note('لا توجد مستندات سداد لهذا المورد.'));
        sec.appendChild(doc); sec.appendChild(U.exportBtn(function () { return doc; }, 'مستندات سداد ' + sup));
        hist.filter(function (r) { return !r.reversed; }).forEach(function (r) { sec.appendChild(U.btn('اعكس ' + r.id + ' بقيد عكسي', function () { var x = reverseSP(s, r.id); ui._sp = x.error ? { t: x.error, bad: true } : { t: 'عُكس ' + r.id + ' بقيد عكسي، وعاد رصيد الفاتورة أو رصيد المورد كما كان.' }; ctx.refresh(); }, 'secondary')); });
        var st1 = statement(s, sup, '', ''), sdoc = h('div', { class: 'sp-doc' });
        sdoc.appendChild(h('h3', { class: 'gs-sub' }, 'كشف حساب المورد ' + (S.ops && S.ops.pt ? S.ops.pt.sCode(s, sup) + ' · ' : '') + sup));
        sdoc.appendChild(h('table', { class: 'rpt-t' }, TH(['التاريخ', 'المستند', 'البيان', 'مدين (دفعات وسداد)', 'دائن (فواتير)', 'الرصيد']), h('tbody', null, st1.rows.map(function (e) { return h('tr', null, T(e.date), T(e.doc), T(e.text + (e.fc ? ' · ' + e.fc : '')), T(e.memo ? '' : FM(e.dr, 2), 'n'), T(e.memo ? '' : FM(e.cr, 2), 'n'), T(e.memo ? '' : FM(e.bal, 2), 'n')); }))));
        sdoc.appendChild(U.note('الرصيد الموجب مستحق للمورد بعد خصم الدفعات المقدمة وأرصدة الدفعات على الحساب. الأرقام بالريال.'));
        sec.appendChild(sdoc); sec.appendChild(U.exportBtn(function () { return sdoc; }, 'كشف حساب ' + sup));
        return sec;
    }

    // مفتاح الإعدادات: ضريبة الاستيراد والاحتساب العكسي على المشتريات الأجنبية (الافتراضي: مغلق، لأن الدولة لا تحصّلها حاليا)
    function importVatSwitch(ctx, s) {
        var ui = ctx.ui; ui.setIV = s.settings.importVat ? 'on' : 'off';
        var el = U.select(ui, 'setIV', 'ضريبة على المشتريات الأجنبية (ضريبة الاستيراد والاحتساب العكسي)', [['off', 'مغلق (الافتراضي): بلا ضريبة على المشتريات الأجنبية'], ['on', 'مفعّل: احتساب عكسي للأحجار وضريبة استيراد في الجمارك للذهب']]);
        el.querySelector('select').addEventListener('change', function () { s.settings.importVat = ui.setIV === 'on'; });
        return el;
    }
    // شراء سريع مرحّل (للبيانات الافتتاحية): ينشئ أمر شراء ويرحّله فورا، فتظهر كل المشتريات في مستند واحد
    function quick(s, m, kind, karat, qty, price, desc) {
        var o = { supplier: 'مورد (بيانات افتتاحية)', kind: kind, lines: [kind === 'gold' ? { karat: String(karat), qty: qty, price: price } : { desc: desc || 'ألماس وأحجار', qty: 1, price: price }] };
        o.noDraft = true; var c = create(s, o); if (c.error) throw new Error(c.error);
        var r = post(s, m, { po: c.po.id, invNo: 'OPEN-' + c.po.id }); if (r.error) throw new Error(r.error); return r;
    }
    S.po = { statementFx: statementFx, supCurrencies: supCurrencies, drafts: drafts, importVatSwitch: importVatSwitch, quick: quick, CUR: CUR, TERMS: TERMS, late: late, outFc: outFc, advance: advance, refundAdvance: refundAdvance, pay: pay, supPay: supPay, plan: plan, applyCredit: applyCredit, refundCredit: refundCredit, reverseSP: reverseSP, openInv: openInv, credits: credits, suppliers: suppliers, supOwed: supOwed, supCredit: supCredit, sp: spst, payUI: payUI, matching: matching, statement: statement, value: value, daysFrom: daysFrom, STATUS: STATUS, status: status, create: create, receive: receive, receiveCalc: receiveCalc, closeShort: closeShort, cancel: cancel, post: post, reverse: reverse, checks: checks, tab: tab, st: st };
})();
