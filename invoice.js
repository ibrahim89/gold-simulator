/*
 * invoice.js  (فاتورة المبيعات: وحدة مشتركة بين المحاكيين)
 * ------------------------------------------------------------
 * تنشئ فاتورة مبيعات (ضريبية أو مبسطة) من منتجات تامة، وترحّلها بقيد واحد متوازن:
 *   من حـ/ النقدية (1101) أو العملاء (1102)   بإجمالي الفاتورة شاملا الضريبة
 *   إلى حـ/ الإيراد (4101 أو 4102)             بصافي المبيعات
 *   إلى حـ/ ضريبة القيمة المضافة (2201)        بضريبة المخرجات: 15% لكل سطر عياره غير 24، وسطر عيار 24 يظهر بضريبة بنسبة 0%
 *   وأجور المصنعية سطر مستقل بإيراد نفس القسم وضريبة 15% دائما بلا تكلفة مخزون
 *   (قاعدة المستخدم: الضريبة على عيارات الذهب المختلفة ما عدا عيار 24)
 *   من حـ/ تكلفة البضاعة المباعة (5102)        بتكلفة المنتج التام + الوزن الخالص
 *   إلى حـ/ المنتجات التامة (1203 أو 1207)     بنفس التكلفة والوزن
 *
 * كل محاكي يمرر "محوّلا" (adapter) بدالتين:
 *   serviceAccts            => حسابات الإيراد المتاحة لأجور الخدمة [[رقم الحساب، الاسم]]
 *   items(state)            => المنتجات التامة القابلة للبيع [{id, desc, karat, pieces, weight, cost, p24, rev, fg, div}]
 *   markSold(state, id, no) => يعلّم المنتج مباعا ويحدّث سجلاته الخاصة
 *
 * حقول زاتكا الظاهرة: رقم الفاتورة، المعرف الفريد UUID، عداد الفاتورة ICV، تجزئة الفاتورة السابقة PIH،
 * تاريخ ووقت الإصدار، بيانات البائع والمشتري والرقم الضريبي، ونص QR بصيغة TLV المشفرة Base64.
 * رمز QR نفسه مكان محجوز فقط (لا رسم ولا توقيع تشفيري ولا ربط مع هيئة الزكاة).
 *
 * لا يستخدم الكود ساعة النظام: التاريخ والوقت حقلان يكتبهما المستخدم (قيمة تجريبية ثابتة).
 * ترخيص: حر الاستخدام والتعديل بلا أي قيود.
 */
(function () {
    'use strict';
    var S = window.Sim = window.Sim || {};
    var acc = S.acc, U = S.ui, r2 = acc.r2, r4 = acc.r4, h = U.h, N = U.N, M = U.M, num = U.num;

    // ---------- الحالة الأولية ----------
    function initState() {
        return {
            list: [], seq: 0, notes: [], cnSeq: 0, rc: [], pur: [],
            seller: { name: 'مصنع شركة محمد عثمان المعلم للذهب والمجوهرات', vat: '300000000000003', crn: '4030000000', addr: 'جدة، حي الفيصلية، شارع الأمير سلطان' },
            customers: [
                { id: 'C0', name: 'عميل نقدي', vat: '', addr: '' },
                { id: 'C1', name: 'مجوهرات الأفق التجارية (بيان تجريبي)', vat: '310000000000003', addr: 'الرياض، حي العليا' },
                { id: 'C2', name: 'مؤسسة الندى للذهب (بيان تجريبي)', vat: '300000000100003', addr: 'مكة المكرمة، حي العزيزية' }
            ],
            custSeq: 2, date: '2026-11-28', time: '12:00:00',
            imp: [], lc: { list: [], seq: 0 }, po: { list: [], seq: 0, piSeq: 0 }, // أوامر الشراء (po.js)
            cg: { jobs: [], seq: 0, monthly: [], pct: 0.5 }, // الخياس وذهب العملاء (khiyas.js)
            rates: JSON.parse(JSON.stringify((S.catalog && S.catalog.RATES) || {})), // أسعار الجرام الحالية (ذهب بالعيار وفضة): تُعدَّل من الشاشة
            catalog: JSON.parse(JSON.stringify((S.catalog && S.catalog.ITEMS) || [])) // كتالوج الأصناف (نسخة قابلة للتعديل لكل جلسة)
        };
    }

    // ---------- أدوات ----------
    function pad(n, w) { var s = String(n); while (s.length < w) s = '0' + s; return s; }
    function vatOk(v) { return /^3\d{13}3$/.test(String(v || '')); } // 15 رقما تبدأ وتنتهي بـ 3 (شكل الرقم الضريبي السعودي)
    function hash(str) { // تجزئة تجريبية بسيطة (ليست SHA-256) تكفي لإظهار فكرة سلسلة PIH
        var a = 5381, b = 52711;
        for (var i = 0; i < str.length; i++) { a = ((a * 33) ^ str.charCodeAt(i)) >>> 0; b = ((b * 31) + str.charCodeAt(i)) >>> 0; }
        return (pad(a.toString(16), 8) + pad(b.toString(16), 8)).repeat(4);
    }
    function tlvBase64(fields) { // ZATCA TLV: [وسم، طول، قيمة UTF-8] لكل حقل ثم Base64
        var bytes = [];
        fields.forEach(function (f, i) {
            var b = new TextEncoder().encode(String(f));
            bytes.push(i + 1, b.length);
            for (var k = 0; k < b.length; k++) bytes.push(b[k]);
        });
        var bin = ''; bytes.forEach(function (x) { bin += String.fromCharCode(x); });
        return btoa(bin);
    }
    // سعر الصنف من الكتالوج: أسعار الذهب والفضة = (وزن القطعة أو 1 جرام) × سعر الجرام الحالي، وغيرها سعر ثابت (أجور التصنيع وريال الفضة)
    function itemPrice(s, it) { if (it.priced === 'rate' && it.ovr > 0) return it.ovr; /* سعر خاص بالصنف يحدده المستخدم */ return it.priced === 'rate' ? r2((it.basis === 'piece' ? it.w : 1) * (s.inv.rates[it.rateKey] || 0)) : it.price; }
    var RATE_LABELS = [['24', 'سعر جرام عيار 24'], ['22', 'سعر جرام عيار 22'], ['21', 'سعر جرام عيار 21'], ['18', 'سعر جرام عيار 18'], ['ag', 'سعر جرام الفضة 999']];
    function ratePanel(ui, s) {
        var box = h('div', { class: 'gs-form inv-rates' }, h('h4', { class: 'gs-h' }, 'أسعار الجرام الحالية (من شاشة سعر الذهب اليوم)'));
        box.appendChild(U.note('تُضبط الأسعار من شاشة "سعر الذهب اليوم" فقط، وتُسجَّل بالتاريخ ومن ضبطها. الحالي: ' + RATE_LABELS.map(function (r) { return r[1].replace('سعر جرام ', '') + ' ' + U.M(s.inv.rates[r[0]]); }).join('، ') + '.'));
        return box;
    }
    function find2(list, no) { for (var i = 0; i < list.length; i++) if (list[i].no === no) return list[i]; return null; }
    function find(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }

    // ---------- الحساب (بدون ترحيل) ----------
    // o = {cust, type: 'std'|'simp', pay: 'cash'|'credit', date, time, lines: [{id, price}]}  price = سعر الجرام
    // الخصم: خصم لكل صنف (يخفض سطر الذهب) وخصم على مستوى الفاتورة يوزع على الأسطر بنسبة صافيها.
    // الضريبة تحسب على الصافي بعد الخصم لكل سطر حسب نسبته، والإيراد يُرحَّل بعد الخصم.
    function compute(s, ad, o) {
        var pct = s.settings.vat, avail = ad.items(s), lines = [], cost = 0, p24 = 0, seen = {}, exp = o.type === 'exp'; // فاتورة التصدير (احتياطية): كل الأسطر 0%
        var svc = null; // خدمة تصنيع: أجور فقط، تسعير للقطعة (العدد × أجر القطعة)
        if (o.service) { var sq = o.service.qty > 0 ? o.service.qty : 0, su = o.service.unit > 0 ? o.service.unit : 0; if (sq > 0 && su > 0) svc = { desc: o.service.desc, qty: sq, unit: su, amount: r2(sq * su), acct: o.service.acct }; else if (o.service.amount > 0) svc = { desc: o.service.desc, qty: 1, unit: r2(o.service.amount), amount: r2(o.service.amount), acct: o.service.acct }; }
        //  // خدمة تصنيع على ذهب العميل: أجور فقط بلا صنف من المخزون
        if ((!o.lines || !o.lines.length) && !svc && !(o.cat && o.cat.length)) return { error: 'اختر صنفا واحدا على الأقل من المنتجات التامة، أو اكتب أجور خدمة تصنيع.' };
        o.lines = o.lines || [];
        for (var i = 0; i < o.lines.length; i++) {
            var L = o.lines[i], it = find(avail, L.id);
            if (!it || seen[L.id]) return { error: 'الصنف ' + L.id + ' غير متاح للبيع.' };
            seen[L.id] = 1;
            if (!(L.price > 0)) return { error: 'اكتب سعر الجرام للصنف ' + it.id + '.' };
            var lp = (exp || it.karat === 24) ? 0 : pct; // قاعدة الضريبة: 15% لغير عيار 24، وعيار 24 بنسبة 0% (يظهر 0% في الفاتورة)
            var gross = r2(it.weight * L.price), ld = r2(L.disc > 0 ? L.disc : 0);
            if (ld > gross + 0.005) return { error: 'خصم الصنف ' + it.id + ' أكبر من قيمته.' };
            lines.push({ kind: 'gold', id: it.id, desc: it.desc, karat: it.karat, pieces: it.pieces, weight: it.weight, price: L.price, rate: lp, gross: gross, ldisc: ld, net0: r2(gross - ld),
                cost: it.cost, p24: it.p24, rev: it.rev, fg: it.fg });
            cost += it.cost; p24 += it.p24;
            // الأجور والمصنعية: سطر مستقل بضريبة 15% دائما مهما كان عيار الذهب (قاعدة المستخدم)
            var lab = L.labor > 0 ? r2(L.labor) : 0;
            if (lab > 0) lines.push({ kind: 'labor', id: it.id, desc: 'أجور ومصنعية: ' + it.desc, karat: it.karat, pieces: it.pieces, weight: 0, price: lab, rate: exp ? 0 : pct, gross: lab, ldisc: 0, net0: lab,
                cost: 0, p24: 0, rev: it.rev, fg: it.fg });
        }
        // أصناف الكتالوج: أجور تصنيع (15% دائما) | ذهب (عيار 24 صفر وغيره 15%، ويُصرف من مخزون الذهب بمتوسط التكلفة) | فضة (حسب علامة الصنف)
        var used = {}, silverUsed = {};
        for (var ci = 0; ci < (o.cat || []).length; ci++) {
            var CL = o.cat[ci], ci2 = find2(s.inv.catalog, CL.no);
            if (!ci2) return { error: 'صنف الكتالوج غير موجود: ' + CL.no };
            if (!(CL.qty > 0)) return { error: 'اكتب كمية للصنف ' + ci2.no + '.' };
            var cp = CL.price > 0 ? CL.price : itemPrice(s, ci2);
            if (!(cp > 0)) return { error: 'اكتب سعرا للصنف ' + ci2.no + '، أو اضبط سعر الجرام.' };
            var rt0 = exp ? 0 : ci2.type === 'labor' ? pct : ci2.type === 'gold' ? (ci2.karat === 24 ? 0 : pct) : (ci2.vat === 'none' ? 0 : pct);
            if (ci2.vatIncl && rt0 > 0) cp = r4(cp / (1 + rt0 / 100)); // السعر شامل الضريبة: يُفصل الصافي ثم تُحسب الضريبة
            var cg = r2(CL.qty * cp), cd = r2(CL.disc > 0 ? CL.disc : 0);
            if (cd > cg + 0.005) return { error: 'خصم الصنف ' + ci2.no + ' أكبر من قيمته.' };
            var grams = ci2.basis === 'gram' ? CL.qty : CL.qty * (ci2.w || 0);
            var rt = rt0;
            var ln = { kind: ci2.type === 'labor' ? 'labor' : ci2.type === 'gold' ? 'cgold' : 'cother', cat: true, id: ci2.no, desc: ci2.ar, karat: ci2.karat || 0,
                pieces: ci2.basis === 'piece' ? CL.qty : 0, weight: ci2.type === 'labor' ? 0 : r4(grams), price: cp, svc: ci2.type === 'labor', rate: rt, gross: cg, ldisc: cd, net0: r2(cg - cd),
                cost: 0, p24: 0, rev: ci2.rev, fg: null };
            if (ci2.type === 'labor' && ci2.w) ln.desc = ci2.ar;
            if (ci2.type === 'gold') { // صرف الذهب من المخزون: وزن 24 = الوزن × العيار / 24، والتكلفة بمتوسط تكلفة جرام 24
                var st = ad.stock(s, ci2.karat), u = used[ci2.karat] || 0;
                if (grams + u > st.grams + 1e-9) return { error: 'مخزون الذهب عيار ' + ci2.karat + ' هو ' + st.grams.toFixed(2) + ' جم فقط، ولا يكفي لبيع ' + (grams + u).toFixed(2) + ' جم. اشتر ذهبا من قسم العمليات أو أنتج سبائك أولا.' };
                used[ci2.karat] = u + grams;
                ln.p24 = r4(grams * ci2.karat / 24); ln.cost = r2(ln.p24 * st.cost24); ln.fg = '1201'; ln.issue = { karat: ci2.karat, grams: r4(grams) };
                cost += ln.cost; p24 += ln.p24;
            }
            if (ci2.type === 'silver') { // فضة: تُصرف من سجل الفضة (حساب 1208) بمتوسط التكلفة، والإيراد 4103
                var SS = S.ops && S.ops.ss, pu = Number(ci2.purity), ag = SS ? SS.st(s).ag[pu] : null;
                if (!ag) return { error: 'عيار الفضة غير معروف للصنف ' + ci2.no + '.' };
                var su = silverUsed[pu] || { g: 0, c: 0 };
                if (grams + su.g > ag.g + 0.00005) return { error: 'مخزون فضة ' + pu + ' هو ' + ag.g + ' جم فقط، ولا يكفي لبيع ' + r4(grams + su.g) + ' جم. اشتر فضة من تبويب الأحجار والفضة أولا.' };
                var scost = (grams + su.g >= ag.g - 0.00005) ? r2(ag.cost - su.c) : r2(ag.cost * grams / ag.g);
                silverUsed[pu] = { g: su.g + grams, c: su.c + scost };
                ln.cost = scost; ln.fg = '1208'; ln.rev = '4103'; ln.silver = { purity: pu, grams: r4(grams), cost: scost };
                cost += scost;
            }
            lines.push(ln);
        }
        if (svc) { // أجور الخدمة 15% دائما (إلا في فاتورة التصدير)
            var sn = r2(svc.amount);
            lines.push({ kind: 'labor', id: '', desc: 'أجور تصنيع: ' + (String(svc.desc || '').trim() || 'خدمة على ذهب العميل'), karat: 0, pieces: svc.qty, weight: 0, price: svc.unit, svc: true, rate: exp ? 0 : pct, gross: sn, ldisc: 0, net0: sn,
                cost: 0, p24: 0, rev: svc.acct || '4102', fg: null });
        }
        // خصم الفاتورة: توزيع بنسبة الصافي، والباقي (فرق التقريب) على أكبر سطر
        var base = 0, D = r2(o.discount > 0 ? o.discount : 0), big = 0, given = 0;
        lines.forEach(function (l, k) { base += l.net0; if (l.net0 > lines[big].net0) big = k; });
        if (D > base + 0.005) return { error: 'خصم الفاتورة أكبر من إجمالي الأسطر.' };
        lines.forEach(function (l) { l.ddisc = base > 0 ? r2(D * l.net0 / base) : 0; given += l.ddisc; });
        lines[big].ddisc = r2(lines[big].ddisc + D - given);
        var net = 0, vat = 0, gross0 = 0, ldisc = 0;
        lines.forEach(function (l) {
            l.net = r2(l.net0 - l.ddisc); l.vat = r2(l.net * l.rate / 100); l.total = r2(l.net + l.vat);
            net += l.net; vat += l.vat; gross0 += l.gross; ldisc += l.ldisc;
        });
        return { lines: lines, gross: r2(gross0), ldisc: r2(ldisc), ddisc: D, net: r2(net), vat: r2(vat), total: r2(net + vat), cost: r2(cost), p24: r4(p24), pct: pct };
    }

    // ---------- الإنشاء والترحيل ----------
    function create(s, ad, o) {
        var I = s.inv, cust = find(I.customers, o.cust);
        if (o.cust === 'new') {
            if (!String(o.newName || '').trim()) return { error: 'اكتب اسم العميل الجديد.' };
            cust = { id: 'C' + (I.custSeq + 1), name: String(o.newName).trim(), vat: String(o.newVat || '').trim(), addr: String(o.newAddr || '').trim() };
        }
        if (!cust) return { error: 'اختر العميل.' };
        if (!vatOk(I.seller.vat)) return { error: 'الرقم الضريبي للبائع يجب أن يكون 15 رقما يبدأ وينتهي بالرقم 3.' };
        if (!/^\d{4}-\d{2}-\d{2}$/.test(o.date || '')) return { error: 'اكتب التاريخ بصيغة 2026-11-28.' };
        if (!/^\d{2}:\d{2}:\d{2}$/.test(o.time || '')) return { error: 'اكتب الوقت بصيغة 12:00:00.' };
        if (o.type === 'std' && !vatOk(cust.vat)) return { error: 'الفاتورة الضريبية (بين منشآت) تحتاج رقما ضريبيا صحيحا للمشتري. استخدم الفاتورة المبسطة لعميل بلا رقم.' };
        if (o.pay === 'credit' && cust.id === 'C0') return { error: 'البيع الآجل لا يكون لعميل نقدي. اختر عميلا مسجلا.' };
        var c = compute(s, ad, o);
        if (c.error) return c;
        var advAmt = 0, V = S.ops && S.ops.v;
        if (o.advAuto || num0(o.advUse) > 0) {
            var avail = o.cust === 'new' || !V ? 0 : V.advOf(s, cust.id);
            advAmt = o.advAuto && !(num0(o.advUse) > 0) ? r2(Math.min(avail, c.total)) : r2(num0(o.advUse));
            if (advAmt > c.total + 0.005) return { error: 'المبلغ المستخدم من الدفعة المقدمة (' + advAmt.toFixed(2) + ') أكبر من إجمالي الفاتورة (' + c.total.toFixed(2) + ').' };
            if (advAmt > avail + 0.005) return { error: 'رصيد الدفعة المقدمة المتاح للعميل ' + avail.toFixed(2) + ' ريال فقط، والمطلوب استخدامه ' + advAmt.toFixed(2) + '.' };
            if (o.advAuto && advAmt < 0.005) return { error: 'لا يوجد رصيد دفعة مقدمة متاح لهذا العميل. اختر نقدا أو آجل.' };
        }
        var rem = r2(c.total - advAmt);
        if (o.pay === 'credit' && S.ops && S.ops.pt) { var le = S.ops.pt.limitErr(s, cust, rem); if (le) return { error: le }; }
        if (o.cust === 'new') { I.custSeq += 1; I.customers.push(cust); }
        I.seq += 1;
        var prev = I.list.length ? I.list[I.list.length - 1] : null;
        var inv = {
            id: 'INV-' + pad(I.seq, 5), uuid: '5f3c2a10-0000-4000-8000-' + pad(I.seq, 12), icv: I.seq,
            pih: prev ? prev.hash : hash('0'), type: o.type, pay: o.pay, date: o.date, time: o.time,
            seller: { name: I.seller.name, vat: I.seller.vat, crn: I.seller.crn, addr: I.seller.addr },
            buyer: { name: cust.name, vat: cust.vat, addr: cust.addr, code: S.ops && S.ops.pt ? S.ops.pt.cCode(cust) : '' }, cust: cust.id,
            lines: c.lines, gross: c.gross, ldisc: c.ldisc, ddisc: c.ddisc, net: c.net, vat: c.vat, total: c.total, pct: c.pct, paid: o.pay === 'cash' ? c.total : advAmt, receipts: advAmt > 0 && o.pay === 'credit' ? [advAmt] : [], cnAR: 0, advBack: 0
        };
        if (advAmt > 0) inv.advUse = { amt: advAmt, parts: V.takeAdv(s, cust.id, advAmt) };
        inv.hash = hash(inv.id + '|' + inv.pih + '|' + inv.total);
        inv.qr = tlvBase64([inv.seller.name, inv.seller.vat, inv.date + 'T' + inv.time + 'Z', c.total.toFixed(2), c.vat.toFixed(2)]);
        // قيد واحد: إيراد حسب القسم، وتكلفة من المنتجات التامة حسب حسابها
        var L = [{ a: o.pay === 'cash' ? '1101' : '1102', w: 0, s: rem }, { a: '2201', w: 0, s: -c.vat }, { a: '5102', w: c.p24, s: c.cost }];
        if (advAmt > 0) { var avs = 0; inv.advUse.parts.forEach(function (x) { avs = r2(avs + (x.vat || 0)); }); L.push({ a: '2302', w: 0, s: r2(advAmt - avs) }); if (avs > 0) { L.push({ a: '2201', w: 0, s: avs }); s.inv.oth = s.inv.oth || []; s.inv.oth.push({ ref: inv.id, label: 'تسوية ضريبة دفعة مقدمة على ' + inv.id, base: -r2(advAmt - avs), vat: -avs, zero: false }); } }
        c.lines.forEach(function (l) { L.push({ a: l.rev, w: 0, s: -l.net }); if ((l.kind === 'gold' || l.cat) && l.fg) L.push({ a: l.fg, w: -l.p24, s: -l.cost }); });
        acc.post(s.book, 'فاتورة مبيعات ' + inv.id + ' للعميل ' + cust.name + (o.pay === 'cash' ? ' (نقدا)' : ' (آجل)') + (advAmt > 0 ? ' · مدفوع مسبقا من دفعة مقدمة ' + advAmt.toFixed(2) : ''), inv.id, L);
        c.lines.forEach(function (l) { if (l.kind === 'gold') ad.markSold(s, l.id, inv.id); if (l.issue) ad.issueStock(s, l.issue.karat, l.issue.grams, inv.id); if (l.silver) { var ag1 = S.ops.ss.st(s).ag[l.silver.purity]; ag1.g = r4(ag1.g - l.silver.grams); ag1.cost = r2(ag1.cost - l.silver.cost); } });
        I.list.push(inv);
        return { invoice: inv };
    }

    // ---------- إشعار دائن (مرتجع مبيعات) ----------
    // يعكس بقيد واحد: الإيراد والضريبة والتكلفة للأسطر المرتجعة بقيمها الأصلية بعد الخصم.
    // التعويض: يخفض أولا المتبقي على العميل (1102) والباقي يُرد نقدا (1101). الصنف المرتجع يعود لمخزون المنتجات التامة.
    // أسباب الإرجاع قائمة اختيار (REASONS). رقم الفاتورة الأصلية يظهر داخل الإشعار.
    var REASONS = ['عيب في التصنيع', 'عدم مطابقة المواصفات المتفق عليها', 'خطأ في الوزن أو العيار', 'خطأ في السعر', 'رغبة العميل في الإلغاء', 'تأخر التسليم', 'أخرى'];
    function num0(x) { x = parseFloat(x); return x > 0 ? x : 0; }
    function createCreditNote(s, ad, o) {
        var I = s.inv, inv = find(I.list, o.inv);
        if (!inv) return { error: 'اختر الفاتورة الأصلية.' };
        if (REASONS.indexOf(o.reason) < 0) return { error: 'اختر سبب الإرجاع من القائمة.' };
        if (!/^\d{4}-\d{2}-\d{2}$/.test(o.date || '')) return { error: 'اكتب التاريخ بصيغة 2026-11-28.' };
        if (!/^\d{2}:\d{2}:\d{2}$/.test(o.time || '')) return { error: 'اكتب الوقت بصيغة 12:00:00.' };
        var idx = o.lines || [], sel = [], net = 0, vat = 0, cost = 0, p24 = 0, gross = 0, ld = 0, dd = 0;
        if (!idx.length) return { error: 'اختر سطرا واحدا على الأقل للإرجاع.' };
        for (var i = 0; i < idx.length; i++) {
            var l = inv.lines[idx[i]];
            if (!l || l.returned) return { error: 'السطر غير متاح للإرجاع.' };
            sel.push(l); net += l.net; vat += l.vat; cost += l.cost; p24 += l.p24; gross += l.gross; ld += l.ldisc; dd += l.ddisc;
        }
        net = r2(net); vat = r2(vat); var total = r2(net + vat), rest = r2(inv.total - inv.paid - inv.cnAR);
        var ar = Math.min(total, Math.max(rest, 0)), cashBack = r2(total - ar);
        var advLeft = inv.advUse ? r2(inv.advUse.amt - (inv.advBack || 0)) : 0, advPart = r2(Math.min(cashBack, Math.max(advLeft, 0))); cashBack = r2(cashBack - advPart);
        if (cashBack > acc.bal(s.book, '1101').s + 0.005) return { error: 'رصيد النقدية لا يكفي لرد ' + cashBack.toFixed(2) + ' ريال للعميل.' };
        I.cnSeq += 1;
        var n = { kind: 'cn', id: 'CN-' + pad(I.cnSeq, 5), uuid: '7a1b2c30-0000-4000-8000-' + pad(I.cnSeq, 12), icv: I.cnSeq, orig: inv.id, origDate: inv.date, type: inv.type, reason: o.reason, note: String(o.note || '').trim(),
            date: o.date, time: o.time, seller: inv.seller, buyer: inv.buyer, lines: sel.map(function (l) { return JSON.parse(JSON.stringify(l)); }), gross: r2(gross), ldisc: r2(ld), ddisc: r2(dd),
            net: net, vat: vat, total: total, pct: inv.pct, arPart: ar, cashPart: cashBack, advPart: advPart };
        n.hash = hash(n.id + '|' + n.orig + '|' + n.total);
        n.qr = tlvBase64([n.seller.name, n.seller.vat, n.date + 'T' + n.time + 'Z', total.toFixed(2), vat.toFixed(2)]);
        var L = [{ a: '2201', w: 0, s: vat }, { a: '5102', w: -p24, s: -cost }];
        if (ar > 0) L.push({ a: '1102', w: 0, s: -ar });
        if (advPart > 0) L.push({ a: '2302', w: 0, s: -advPart });
        if (cashBack > 0) L.push({ a: '1101', w: 0, s: -cashBack });
        sel.forEach(function (l) { L.push({ a: l.rev, w: 0, s: l.net }); if ((l.kind === 'gold' || l.cat) && l.fg) L.push({ a: l.fg, w: l.p24, s: l.cost }); });
        acc.post(s.book, 'إشعار دائن ' + n.id + ' على الفاتورة ' + inv.id + ' (' + o.reason + ')', n.id, L);
        idx.forEach(function (k) { inv.lines[k].returned = true; if (inv.lines[k].kind === 'gold') ad.restore(s, inv.lines[k].id, n.id); if (inv.lines[k].issue) ad.restoreStock(s, inv.lines[k].issue.karat, inv.lines[k].issue.grams, n.id); if (inv.lines[k].silver) { var ag2 = S.ops.ss.st(s).ag[inv.lines[k].silver.purity]; ag2.g = r4(ag2.g + inv.lines[k].silver.grams); ag2.cost = r2(ag2.cost + inv.lines[k].silver.cost); } });
        inv.cnAR = r2(inv.cnAR + ar);
        if (advPart > 0) { inv.advBack = r2((inv.advBack || 0) + advPart); S.ops.v.giveAdv(s, find(I.customers, inv.cust), advPart, n.id, n.date); }
        I.notes.push(n);
        return { note: n };
    }

    // تحصيل من عميل على فاتورة آجلة: من 1101 إلى 1102
    function collect(s, invId, amount) {
        if (S.ops && S.ops.v && !S.ops.v.inHook) return S.ops.v.collectHook(s, invId, amount); // التحصيل يمر بسند قبض RV
        var inv = find(s.inv.list, invId);
        if (!inv) return { error: 'الفاتورة غير موجودة.' };
        var rest = r2(inv.total - inv.paid - inv.cnAR);
        if (!(amount > 0)) return { error: 'اكتب مبلغا أكبر من صفر.' };
        if (amount > rest + 0.005) return { error: 'المتبقي على الفاتورة ' + rest.toFixed(2) + ' ريال فقط.' };
        acc.post(s.book, 'تحصيل من العميل ' + inv.buyer.name + ' على ' + inv.id, inv.id, [{ a: '1101', w: 0, s: amount }, { a: '1102', w: 0, s: -amount }]);
        inv.paid = r2(inv.paid + amount); inv.receipts.push(amount);
        return {};
    }

    // مطابقات الفواتير مع الدفاتر
    function reconcile(s) {
        var ar = 0, vt = 0, rv = 0;
        s.inv.list.forEach(function (i) { ar += i.total - i.paid - i.cnAR; vt += i.vat; rv += i.net; });
        s.inv.notes.forEach(function (n) { vt -= n.vat; rv -= n.net; });
        var rb = 0; ['4101', '4102'].forEach(function (a) { rb -= acc.bal(s.book, a).s; });
        return [
            { label: 'العملاء 1102 مقابل المتبقي على الفواتير', a: acc.bal(s.book, '1102').s, b: r2(ar) },
            { label: 'ضريبة المخرجات 2201 مقابل ضريبة الفواتير + الاحتساب العكسي', a: (-acc.bal(s.book, '2201').s) || 0, b: r2(vt + s.inv.rc.reduce(function (t, x) { return t + x.vat; }, 0)) },
            { label: 'إيرادات المبيعات 4101 و 4102 مقابل صافي الفواتير بعد المرتجعات', a: r2(rb), b: r2(rv) }
        ].map(function (x) { x.ok = Math.abs(x.a - x.b) < 0.005; return x; });
    }

    // ---------- ضريبة المدخلات على المشتريات والمصروفات المحلية ----------
    // تُرحَّل في نفس قيد الشراء إلى حـ/ 1301 (ضريبة قيمة مضافة مدينة). ذهب عيار 24 بنسبة 0%، وغيره والمصروفات 15%.
    // inputVat تحسب المبلغ فقط، و logInput تسجله لإقرار الضريبة (خانة 7) بعد نجاح الترحيل.
    function inputVat(s, base, karat) { return karat === 24 ? 0 : r2(base * s.settings.vat / 100); }
    function logInput(s, ref, label, base, vat, kind) { s.inv.pur.push({ ref: ref, label: label, base: r2(base), vat: vat, kind: kind }); }

    // ---------- الاحتساب العكسي (Reverse Charge) على الأحجار والألماس المستوردة ----------
    // لا ضريبة عند الشراء من الخارج. المنشأة تحسب 15% بنفسها: ضريبة مخرجات (2201) وضريبة مدخلات (1301) بنفس المبلغ،
    // فلا أثر نقدي صافٍ، لكنها تظهر في إقرار ضريبة القيمة المضافة (خانة 9). تُستدعى بعد ترحيل قيد الشراء.
    function reverseCharge(s, base, ref, label) {
        // مفتاح الإعدادات importVat (الافتراضي مغلق): بلا قيد ضريبة، وتبقى قيمة المشتريات الأجنبية في بند الاحتساب العكسي بإقرار الضريبة بضريبة صفر
        var v = s.settings.importVat ? r2(base * s.settings.vat / 100) : 0;
        if (v) acc.post(s.book, 'احتساب عكسي على ' + label + ' (' + s.settings.vat + '%): ضريبة مدخلات مقابل ضريبة مخرجات', ref, [{ a: '1301', w: 0, s: v }, { a: '2201', w: 0, s: -v }]);
        s.inv.rc.push({ ref: ref, label: label, base: r2(base), vat: v });
        return v;
    }

    // ---------- إقرار ضريبة القيمة المضافة (بنموذج إقرار هيئة الزكاة والضريبة والجمارك: 16 خانة) ----------
    // المبالغ بدون ضريبة. الفترة: كل ما سُجل منذ بداية المحاكاة.
    function vatReturn(s) {
        var cat = { std: { n: 0, v: 0 }, zero: { n: 0, v: 0 }, labor: { n: 0, v: 0 }, exp: { n: 0, v: 0 } }, rows = [];
        s.inv.list.forEach(function (i) {
            i.lines.forEach(function (l) {
                var k = i.type === 'exp' ? 'exp' : l.kind === 'labor' ? 'labor' : (l.rate > 0 ? 'std' : 'zero');
                cat[k].n += l.net; cat[k].v += l.vat;
                rows.push({ inv: i.id, date: i.date, buyer: i.buyer.name, desc: l.desc, karat: l.karat, rate: l.rate, net: l.net, vat: l.vat, kind: l.kind });
            });
        });
        (s.inv.oth || []).forEach(function (x) { var ck = x.zero ? 'zero' : 'std'; cat[ck].n += x.base; cat[ck].v += x.vat; rows.push({ inv: x.ref, date: '', buyer: '-', desc: x.label, karat: '', rate: x.base ? r2(x.vat / x.base * 100) : 0, net: x.base, vat: x.vat, kind: 'other' }); });
        var purB = 0, purV = 0; s.inv.pur.forEach(function (x) { purB += x.base; purV += x.vat; });
        var adj = { 1: [0, 0], 3: [0, 0], 4: [0, 0] };
        s.inv.notes.forEach(function (n) {
            n.lines.forEach(function (l) {
                var k = n.type === 'exp' ? 'exp' : l.kind === 'labor' ? 'labor' : (l.rate > 0 ? 'std' : 'zero'), b = k === 'exp' ? 4 : k === 'zero' ? 3 : 1;
                cat[k].n -= l.net; cat[k].v -= l.vat; adj[b][0] += l.net; adj[b][1] += l.vat;
                rows.push({ inv: n.id + ' (إشعار دائن على ' + n.orig + ')', date: n.date, buyer: n.buyer.name, desc: 'مرتجع: ' + l.desc, karat: l.karat, rate: l.rate, net: -l.net, vat: -l.vat, kind: l.kind });
            });
        });
        var imB = 0, imV = 0; (s.inv.imp || []).forEach(function (x) { imB += x.base; imV += x.vat; }); // ضريبة الاستيراد المدفوعة في الجمارك (خانة 8)
        var rcB = 0, rcV = 0; s.inv.rc.forEach(function (x) { rcB += x.base; rcV += x.vat; });
        var b1n = r2(cat.std.n + cat.labor.n), b1v = r2(cat.std.v + cat.labor.v), b3n = r2(cat.zero.n);
        var b4n = r2(cat.exp.n), b6n = r2(b1n + b3n + b4n), b6v = b1v;
        var b7n = r2(purB), b7v = r2(purV), b8n = r2(imB), b8v = r2(imV), b9n = r2(rcB), b9v = r2(rcV), b12n = r2(b7n + b8n + b9n), b12v = r2(b7v + b8v + b9v);
        // الاحتساب العكسي يضاف للمستحق ويخصم كمدخلات في نفس الوقت (أثره الصافي صفر)
        var b13 = r2(b6v + b9v - b12v), b14 = 0, b15 = 0, b16 = r2(b13 + b14 - b15);
        return { adj: adj, cat: cat, rows: rows, rc: s.inv.rc, pur: s.inv.pur,
            box: { 1: [b1n, b1v], 2: [0, 0], 3: [b3n, 0], 4: [b4n, 0], 5: [0, 0], 6: [b6n, b6v], 7: [b7n, b7v], 8: [b8n, b8v], 9: [b9n, b9v], 10: [0, 0], 11: [0, 0], 12: [b12n, b12v], 13: b13, 14: b14, 15: b15, 16: b16 },
            outTotal: r2(b6v + b9v) };
    }
    function vatChecks(s) {
        var R = vatReturn(s), out = -acc.bal(s.book, '2201').s, inp = acc.bal(s.book, '1301').s;
        return [
            { label: 'ضريبة المخرجات 2201 مقابل (ضريبة المبيعات + الاحتساب العكسي في الإقرار)', a: r2(out) || 0, b: R.outTotal },
            { label: 'ضريبة المدخلات 1301 مقابل خانة 12 في الإقرار', a: r2(inp) || 0, b: R.box[12][1] },
            { label: 'صافي الضريبة المستحقة في الدفاتر (2201 ناقص 1301) مقابل خانة 16', a: r2(out - inp) || 0, b: R.box[16] }
        ].map(function (x) { x.ok = Math.abs(x.a - x.b) < 0.005; return x; });
    }

    function tabVat(ctx, s) {
        var R = vatReturn(s), sec = U.section('إقرار ضريبة القيمة المضافة');
        sec.appendChild(U.note('الأرقام صافية بعد المرتجعات (الإشعارات الدائنة) وتُذكر قيمتها بجانب كل خانة. على نموذج إقرار هيئة الزكاة والضريبة والجمارك (16 خانة). المبالغ بدون ضريبة، وعمود الضريبة محسوب. الفترة: منذ بداية المحاكاة. نموذج تجريبي للتعلم وليس إقرارا رسميا ولا نسخة من شاشة نظام صاغة.'));
        vatChecks(s).forEach(function (r) { sec.appendChild(U.check(r.ok, [r.ok ? 'متطابق: ' : 'غير متطابق: ', r.label, ' ', M(r.a), ' مقابل ', M(r.b)])); });
        function box(n, label, v, strong) {
            var ad = R.adj[n];
            return h('div', { class: 'gs-row gs-col' }, h('span', null, strong ? h('strong', null, n + '. ' + label) : n + '. ' + label),
                h('span', null, 'المبلغ ', M(v[0]), ' ريال · الضريبة ', M(v[1]), ' ريال', ad && (ad[0] || ad[1]) ? [' · منها مرتجعات (إشعارات دائنة) ', M(ad[0]), ' بضريبة ', M(ad[1])] : null));
        }
        sec.appendChild(U.heading('ضريبة القيمة المضافة على المبيعات (المخرجات)'));
        sec.appendChild(h('div', { class: 'gs-rows' }, box(1, 'المبيعات الخاضعة للنسبة الأساسية 15% (ذهب غير عيار 24 + الأجور والمصنعية)', R.box[1]), box(2, 'مبيعات لمواطنين (صحة وتعليم أهلي)', R.box[2]),
            box(3, 'المبيعات المحلية الخاضعة للنسبة الصفرية (ذهب عيار 24)', R.box[3]), box(4, 'الصادرات', R.box[4]), box(5, 'المبيعات المعفاة', R.box[5]), box(6, 'إجمالي المبيعات', R.box[6], true)));
        sec.appendChild(U.heading('ضريبة القيمة المضافة على المشتريات (المدخلات)'));
        sec.appendChild(h('div', { class: 'gs-rows' }, box(7, 'المشتريات والمصروفات المحلية الخاضعة للنسبة الأساسية (ذهب غير عيار 24 ومصروفات)', R.box[7]), box(8, 'الاستيراد الذي سُددت ضريبته في الجمارك', R.box[8]),
            box(9, 'الاستيراد الخاضع لآلية الاحتساب العكسي (الأحجار والألماس المستوردة)', R.box[9]), box(10, 'المشتريات الخاضعة للنسبة الصفرية', R.box[10]), box(11, 'المشتريات المعفاة', R.box[11]), box(12, 'إجمالي المشتريات', R.box[12], true)));
        sec.appendChild(U.heading('صافي الضريبة'));
        sec.appendChild(h('div', { class: 'gs-rows' },
            U.row('13. إجمالي الضريبة المستحقة عن الفترة (ضريبة المبيعات + الاحتساب العكسي ناقص ضريبة المشتريات)', M(R.box[13])), U.row('14. التصحيحات من فترات سابقة', M(R.box[14])),
            U.row('15. رصيد الضريبة المرحّل من فترات سابقة', M(R.box[15])), U.row(R.box[16] >= 0 ? '16. صافي الضريبة المستحقة للسداد' : '16. صافي الضريبة (رصيد دائن لصالح المنشأة)', h('strong', null, M(R.box[16])))));
        sec.appendChild(U.heading('تفصيل حسب الفئة'));
        sec.appendChild(h('div', { class: 'gs-rows' },
            U.row('مبيعات الذهب بضريبة 15% (غير عيار 24)', h('span', null, M(R.cat.std.n), ' + ضريبة ', M(R.cat.std.v))),
            U.row('الأجور والمصنعية بضريبة 15%', h('span', null, M(R.cat.labor.n), ' + ضريبة ', M(R.cat.labor.v))),
            U.row('فواتير التصدير بنسبة 0% (احتياطي)', h('span', null, M(R.cat.exp.n), ' + ضريبة ', M(R.cat.exp.v))),
            U.row('ضريبة مدخلات على المشتريات والمصروفات المحلية', h('span', null, M(R.box[7][0]), ' + ضريبة ', M(R.box[7][1]))),
            U.row('مبيعات ذهب عيار 24 بنسبة 0%', h('span', null, M(R.cat.zero.n), ' + ضريبة ', M(R.cat.zero.v))),
            U.row('أحجار وألماس مستوردة (احتساب عكسي)', h('span', null, M(R.box[9][0]), ' + ضريبة مخرجات ومدخلات ', M(R.box[9][1]))),
            U.row('شراء الكسر من الزبائن (أي عيار)', h('span', null, 'بدون ضريبة، لأنه بلا فاتورة'))));
        sec.appendChild(U.note('الأحجار والألماس تُباع مركّبة في القطعة فقط، فتخضع للضريبة ضمن سعر القطعة.'));
        sec.appendChild(U.heading('تفصيل الأسطر المصدرة (' + R.rows.length + ')'));
        if (!R.rows.length) sec.appendChild(U.note('لا فواتير بعد.'));
        sec.appendChild(h('div', { class: 'gs-rows' }, R.rows.map(function (r) {
            return h('div', { class: 'gs-row gs-col' }, h('span', null, h('bdi', null, r.inv), ' · ', r.date, ' · ', r.buyer), h('span', null, r.desc, ' · نسبة ', r.rate + '%', ' · المبلغ ', M(r.net), ' · الضريبة ', M(r.vat)));
        })));
        sec.appendChild(U.heading('تفصيل ضريبة المدخلات المحلية (' + R.pur.length + ')'));
        if (!R.pur.length) sec.appendChild(U.note('لا مشتريات أو مصروفات خاضعة بعد.'));
        sec.appendChild(h('div', { class: 'gs-rows' }, R.pur.map(function (x) { return U.row(x.label + ' (' + x.ref + ')', h('span', null, M(x.base), ' · ضريبة ', M(x.vat))); })));
        sec.appendChild(U.heading('تفصيل الاحتساب العكسي (' + R.rc.length + ')'));
        if (!R.rc.length) sec.appendChild(U.note('لا مشتريات مستوردة بعد.'));
        sec.appendChild(h('div', { class: 'gs-rows' }, R.rc.map(function (x) { return U.row(x.label + ' (' + x.ref + ')', h('span', null, M(x.base), ' · ضريبة ', M(x.vat))); })));
        sec.appendChild(U.btn('طباعة الإقرار', function () { window.print(); }, 'secondary'));
        return sec;
    }

    // ---------- عرض الفاتورة بالعربية ----------
    function render(inv) {
        var std = inv.type === 'std', exp = inv.type === 'exp', cn = inv.kind === 'cn';
        function kv(k, v) { return h('div', { class: 'inv-kv' }, h('span', null, k), h('bdi', null, v)); }
        function party(title, p, extra) {
            return h('div', { class: 'inv-party' }, h('h4', null, title), (p.code ? kv('رقم العميل', p.code) : null), kv('الاسم', p.name), kv('الرقم الضريبي', p.vat || 'غير مطلوب (فاتورة مبسطة)'),
                p.crn ? kv('السجل التجاري', p.crn) : null, kv('العنوان', p.addr || '-'));
        }
        var table = h('table', { class: 'inv-table' },
            h('thead', null, h('tr', null, ['#', 'الصنف', 'العيار', 'القطع', 'الوزن (جم)', 'سعر الجرام / أجر القطعة', 'القيمة', 'الخصم', 'الصافي بعد الخصم', 'نسبة الضريبة', 'الضريبة', 'الإجمالي'].map(function (t) { return h('th', null, t); }))),
            h('tbody', null, inv.lines.map(function (l, i) {
                return h('tr', null, h('td', null, String(i + 1)), h('td', null, (l.kind === 'gold' || l.cat) ? l.desc + ' (' + l.id + ')' : l.desc), h('td', null, h('bdi', null, l.karat ? String(l.karat) : '-')), h('td', null, h('bdi', null, ((l.kind === 'gold' || l.svc || l.cat) && l.pieces) ? String(l.pieces) : '-')),
                    h('td', null, ((l.kind === 'gold' || l.cat) && l.weight) ? N(l.weight, 3) : '-'), h('td', null, (l.kind === 'gold' || l.svc || l.cat) ? M(l.price) : '-'), h('td', null, M(l.gross)), h('td', null, M(r2(l.ldisc + l.ddisc))), h('td', null, M(l.net)), h('td', null, l.rate + '%'), h('td', null, M(l.vat)), h('td', null, M(l.total)));
            })));
        var tot = h('div', { class: 'inv-totals' },
            h('div', null, h('span', null, 'إجمالي القيمة قبل الخصم'), M(inv.gross)), h('div', null, h('span', null, 'خصم الأصناف'), M(inv.ldisc)), h('div', null, h('span', null, 'خصم الفاتورة'), M(inv.ddisc)), h('div', null, h('span', null, 'الإجمالي قبل الضريبة (بعد الخصم)'), M(inv.net)), h('div', null, h('span', null, 'ضريبة القيمة المضافة (15% على غير عيار 24)'), M(inv.vat)),
            h('div', { class: 'inv-grand' }, h('span', null, cn ? 'إجمالي المرتجع (ريال)' : 'الإجمالي المستحق (ريال)'), M(inv.total)),
            (!cn && inv.advUse && inv.advUse.amt > 0) ? h('div', { class: 'inv-adv' }, h('span', null, 'مدفوع مسبقا من دفعة مقدمة (' + inv.advUse.parts.map(function (x) { return x.rv; }).join('، ') + ')'), '- ' + M(inv.advUse.amt)) : null,
            (!cn && inv.advUse && inv.advUse.amt > 0) ? h('div', { class: 'inv-adv' }, h('span', null, 'المتبقي للسداد ' + (inv.pay === 'credit' ? '(آجل)' : '(نقدا)')), M(r2(inv.total - inv.advUse.amt))) : null,
            (cn && inv.advPart > 0) ? h('div', { class: 'inv-adv' }, h('span', null, 'منه أُعيد إلى رصيد الدفعة المقدمة للعميل'), M(inv.advPart)) : null);
        var qrEl = h('div', { class: 'inv-qr' });
        try { var q = window.qrcode(0, 'M'); q.addData(inv.qr); q.make(); qrEl.innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } catch (e) { qrEl.textContent = 'تعذر توليد الرمز'; }
        var qr = h('div', { class: 'inv-qrbox' }, qrEl,
            h('div', { class: 'inv-tlv' }, h('strong', null, 'نص QR (TLV بصيغة Base64): '), h('bdi', { class: 'inv-b64' }, inv.qr)));
        return h('article', { class: 'inv-doc' },
            h('div', { class: 'inv-head' }, h('div', null, h('div', { class: 'inv-co' }, inv.seller.name), h('div', null, 'الرقم الضريبي: ', h('bdi', null, inv.seller.vat || '-')), inv.seller.crn ? h('div', null, 'السجل التجاري: ', h('bdi', null, inv.seller.crn)) : null, h('div', null, inv.seller.addr || '')),
                h('div', { class: 'inv-en' }, h('div', null, cn ? 'Credit Note' : std ? 'Tax Invoice' : 'Simplified Tax Invoice'), h('div', null, inv.id), h('div', null, inv.date + ' ' + inv.time))),
            h('h3', null, cn ? 'إشعار دائن (مرتجع مبيعات)' : exp ? 'فاتورة تصدير (ضريبة بنسبة 0%)' : std ? 'فاتورة ضريبية' : 'فاتورة ضريبية مبسطة'),
            h('div', { class: 'inv-meta' }, kv(cn ? 'رقم الإشعار الدائن' : 'رقم الفاتورة', inv.id), cn ? kv('رقم الفاتورة الأصلية', inv.orig) : null, cn ? kv('تاريخ الفاتورة الأصلية', inv.origDate) : null, cn ? kv('سبب الإرجاع', inv.reason + (inv.note ? ' - ' + inv.note : '')) : null, kv('تاريخ ووقت الإصدار', inv.date + ' ' + inv.time), cn ? kv('التعويض', (inv.arPart > 0 ? 'تخفيض ذمة العميل ' + inv.arPart.toFixed(2) + ' ' : '') + (inv.cashPart > 0 ? 'رد نقدي ' + inv.cashPart.toFixed(2) : '')) : kv('طريقة السداد', inv.pay === 'cash' ? 'نقدا' : 'آجل'),
                kv('المعرف الفريد UUID', inv.uuid), kv('عداد الفاتورة ICV', String(inv.icv)), cn ? null : kv('تجزئة الفاتورة السابقة PIH', inv.pih.slice(0, 24) + '...')),
            h('div', { class: 'inv-parties' }, party('البائع', inv.seller), party('المشتري', inv.buyer)),
            table, tot, qr,
            h('p', { class: 'gs-note' }, 'نموذج تجريبي لتعليم الفكرة. غير مرتبط بهيئة الزكاة والضريبة والجمارك، والتجزئة وQR غير معتمدين ولا يحملان توقيعا رقميا.'));
    }

    // ---------- شاشة فاتورة المبيعات ----------
    // بيانات المنشأة (الاسم، الرقم الضريبي، السجل التجاري، العنوان): تُعدَّل من الإعدادات أو من تبويب الفاتورة، وتظهر في كل فاتورة وإشعار
    function sellerFields(ctx, s) {
        var ui = ctx.ui, I = s.inv;
        function bind(key, label, prop, text) { if (ui[key] == null) ui[key] = I.seller[prop]; var f = U.field(ui, key, label, { text: text }); f.querySelector('input').addEventListener('input', function () { I.seller[prop] = ui[key]; }); return f; }
        return h('div', { class: 'gs-form' }, h('div', { class: 'gs-pair' }, bind('sName', 'اسم المنشأة', 'name', true), bind('sVat', 'الرقم الضريبي (15 رقما يبدأ وينتهي بـ 3)', 'vat')), h('div', { class: 'gs-pair' }, bind('sCrn', 'السجل التجاري', 'crn'), bind('sAddr', 'العنوان', 'addr', true)));
    }
    function tab(ctx, s, ad, preset) {
        var ui = ctx.ui, I = s.inv, sec = U.section('فاتورة المبيعات');
        if (ui._inv) { sec.appendChild(h('div', { class: 'gs-msg ' + (ui._inv.bad ? 'gs-err' : 'gs-ok'), role: 'status' }, ui._inv.t)); ui._inv = null; }
        sec.appendChild(U.note('أنشئ فاتورة من المنتجات التامة. الضريبة 15% تحسب لكل سطر حسب عياره: عيار 24 بدون ضريبة وباقي العيارات 15%. عند الإصدار تترحل تلقائيا: إيراد وضريبة مخرجات ومدينون أو نقدية وتكلفة مبيعات من المنتجات التامة، ثم تظهر في القيود وميزان المراجعة وقائمة الدخل والميزانية.'));
        // اختيارات أولية
        ui.iCust = ui.iCust || 'C1'; ui.iType = ui.iType || 'std'; ui.iPay = ui.iPay || 'cash';
        ui.iDate = ui.iDate == null ? I.date : ui.iDate; ui.iTime = ui.iTime == null ? I.time : ui.iTime;
        ui.iSel = ui.iSel || {};
        var items = ad.items(s);
        var box = U.msgBox();
        var form = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'فاتورة جديدة'));
        form.appendChild(h('div', { class: 'gs-pair' },
            U.select(ui, 'iType', 'نوع الفاتورة', [['std', 'فاتورة ضريبية (بين منشآت)'], ['simp', 'فاتورة ضريبية مبسطة (أفراد)'], ['exp', 'فاتورة تصدير (احتياطي، كل الأسطر 0%)']]),
            U.combo(ui, 'iCust', 'العميل (ابحث بالاسم أو الرقم أو الجوال)', I.customers.map(function (c) { return [c.id, (S.ops.pt && c.id !== 'C0' ? S.ops.pt.cLabel(c) : c.name)]; }).concat([['new', '+ عميل جديد']]), function () { ctx.refresh(); }, { add: { label: '+ عميل جديد', onClick: function () { ui.iCust = 'new'; ctx.refresh(); } } }),
            U.select(ui, 'iPay', 'طريقة السداد', [['cash', 'نقدا'], ['credit', 'آجل (ذمم العملاء)'], ['adv', 'من دفعة العميل المقدمة (الباقي نقدا)']])));
        form.appendChild(U.live(function () {
            var V = S.ops.v, av = (ui.iCust === 'new' || !V) ? 0 : V.advOf(s, ui.iCust);
            if (av < 0.005 && ui.iPay !== 'adv') return h('span');
            return h('div', null, U.note(av < 0.005 ? 'لا يوجد رصيد دفعة مقدمة متاح لهذا العميل.' : ['رصيد الدفعة المقدمة المتاح للعميل: ', h('strong', null, M(av)), ' ريال. اكتب المبلغ المراد استخدامه ليُخصم من الفاتورة (حتى إجمالي الفاتورة). عند اختيار "من دفعة العميل المقدمة" وترك الحقل فارغا يُستخدم أكبر مبلغ ممكن، والباقي يُسدد نقدا. وللباقي آجلا اختر "آجل" واكتب المبلغ هنا. القيد: مدين 2302.']), av < 0.005 ? null : U.field(ui, 'iAdv', 'المبلغ المستخدم من الدفعة المقدمة (ريال)', { hint: 'اتركه فارغا لاستخدام أكبر مبلغ ممكن عند اختيار الدفعة المقدمة' }));
        }));
        form.appendChild(U.live(function () {
            if (ui.iCust !== 'new') { var c = find(I.customers, ui.iCust); return U.note(c ? ['الرقم الضريبي للمشتري: ', h('bdi', null, c.vat || 'لا يوجد'), ' · ', c.addr || ''] : ''); }
            return h('div', { class: 'gs-pair' }, U.field(ui, 'nName', 'اسم العميل', { text: true }), U.field(ui, 'nVat', 'الرقم الضريبي (15 رقما)'), U.field(ui, 'nAddr', 'العنوان', { text: true }));
        }));
        form.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'iDate', 'تاريخ الإصدار', { date: true }), U.field(ui, 'iTime', 'وقت الإصدار', { hint: 'مثال 12:00:00' })));
        form.appendChild(h('h4', { class: 'gs-h' }, 'الأصناف (المنتجات التامة غير المباعة)'));
        if (!items.length) form.appendChild(U.note('لا توجد منتجات تامة للبيع الآن. أنهِ مراحل أمر تشغيل أولا.'));
        items.forEach(function (it) {
            var key = 'ip_' + it.id;
            if (ui[key] == null) ui[key] = String(r2(it.cost / it.weight * (1 + s.settings.markup / 100)));
            if (preset && preset === it.id) ui.iSel[it.id] = true;
            var cb = h('input', { type: 'checkbox', 'aria-label': 'اختيار ' + it.id }); cb.checked = !!ui.iSel[it.id];
            cb.addEventListener('change', function () { ui.iSel[it.id] = cb.checked; U.runLive(); });
            form.appendChild(h('div', { class: 'gs-wo' }, h('div', { class: 'gs-wo-head static inv-line' }, cb,
                h('span', { class: 'gs-wo-title' }, h('strong', null, it.id), ' ', it.desc),
                h('span', { class: 'gs-wo-meta' }, 'عيار ', h('bdi', null, String(it.karat)), ' · القطع ', h('bdi', null, String(it.pieces)), ' · الوزن ', N(it.weight, 3), ' جم · التكلفة ', M(it.cost), ' ريال'),
                U.field(ui, key, 'سعر الجرام (ريال)'), U.field(ui, 'il_' + it.id, 'أجور ومصنعية (ريال، اختياري، بضريبة 15%)'), U.field(ui, 'id_' + it.id, 'خصم على الصنف (ريال، اختياري)'))));
        });
        form.appendChild(U.field(ui, 'iDisc', 'خصم على الفاتورة كاملة (ريال، اختياري)', { hint: 'يوزع على الأسطر بنسبة صافيها، والضريبة بعد الخصم حسب نسبة كل سطر' }));
        form.appendChild(ratePanel(ui, s));
        // أصناف من كتالوج الأصناف: أجور تصنيع بالقطعة، سبائك وجنيهات بالقطعة، ذهب بالجرام، فضة
        form.appendChild(h('h4', { class: 'gs-h' }, 'أصناف من الكتالوج (أجور، سبائك، جنيهات، ذهب بالجرام، فضة)'));
        form.appendChild(U.note('اختر الصنف واكتب الكمية (قطع للأصناف بالقطعة، وجرامات للأصناف بالجرام) ثم أضفه. السعر قبل الضريبة وهو قابل للتعديل. أجور التصنيع 15% دائما، والذهب عيار 24 صفر وغيره 15%، والفضة حسب علامة الصنف. الذهب يُصرف من مخزون الذهب بمتوسط التكلفة.'));
        ui.catLines = ui.catLines || [];
        ui.cNo = ui.cNo || I.catalog[0].no;
        form.appendChild(U.select(ui, 'cNo', 'الصنف', I.catalog.map(function (c) { return [c.no, c.no + ' · ' + c.ar + (c.flag ? ' (للمراجعة)' : '')]; })));
        form.appendChild(U.live(function () {
            var c = find2(I.catalog, ui.cNo);
            return c ? U.note(['السعر الحالي ', M(itemPrice(s, c)), ' ريال ', c.basis === 'gram' ? 'للجرام' : 'للقطعة', c.priced === 'rate' ? (c.ovr > 0 ? ' (سعر خاص بالصنف)' : ' (الوزن × سعر الجرام)') : ' (ثابت)', c.vatIncl ? ' شامل الضريبة' : '', c.flag ? ' · تنبيه: ' + c.flag : '']) : '';
        }));
        form.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'cQ', 'الكمية'), U.field(ui, 'cP', 'السعر (اتركه فارغا للسعر التلقائي)'), U.field(ui, 'cD', 'خصم على السطر (اختياري)')));
        var cbox = U.msgBox();
        form.appendChild(U.btn('أضف الصنف للفاتورة', function () {
            if (!(num(ui.cQ) > 0)) { U.setMsg(cbox, 'اكتب كمية أكبر من صفر.', true); return; }
            if (ui.catLines.some(function (x) { return x.no === ui.cNo; })) { U.setMsg(cbox, 'الصنف مضاف بالفعل. احذفه وأضفه من جديد بالكمية الصحيحة.', true); return; }
            var cc = find2(I.catalog, ui.cNo);
            ui.catLines.push({ no: ui.cNo, qty: num(ui.cQ), price: num(ui.cP), disc: num(ui.cD), rateAt: cc.priced === 'rate' ? I.rates[cc.rateKey] : null }); ui.cQ = ''; ui.cP = ''; ui.cD = ''; ctx.refresh();
        }, 'secondary'));
        form.appendChild(cbox);
        form.appendChild(U.live(function () {
            var box2 = h('div');
            ui.catLines.forEach(function (x, k) {
                var c = find2(I.catalog, x.no), auto = !(x.price > 0), cur = itemPrice(s, c), stale = auto && c.priced === 'rate' && x.rateAt != null && x.rateAt !== s.inv.rates[c.rateKey];
                box2.appendChild(h('div', { class: 'gs-wo-head static inv-line' }, h('span', { class: 'gs-wo-title' }, h('bdi', null, x.no), ' ', c.ar),
                    h('span', { class: 'gs-wo-meta' }, 'الكمية ', N(x.qty, c.basis === 'gram' ? 3 : 0), c.basis === 'gram' ? ' جم' : ' قطعة', ' · السعر ', M(auto ? cur : x.price), auto && c.priced === 'rate' ? ' (تلقائي حسب سعر الجرام الحالي)' : (auto ? '' : ' (سعر يدوي ثابت)')),
                    stale ? h('span', { class: 'gs-warn' }, 'تغيّر سعر الجرام منذ إضافة السطر (كان ' + x.rateAt + ' وصار ' + s.inv.rates[c.rateKey] + ') وتم تحديث السعر تلقائيا.') : null,
                    U.btn('حذف', function () { ui.catLines.splice(k, 1); ctx.refresh(); }, 'secondary')));
            });
            return box2;
        }));
        form.appendChild(h('h4', { class: 'gs-h' }, 'خدمة تصنيع على ذهب العميل (فاتورة أجور فقط، تسعير للقطعة، بضريبة 15%)'));
        form.appendChild(U.note('مثال: 10 سبائك × 100 ريال أجر للسبيكة = 1,000 ريال والضريبة 15% على الأجور فقط. العميل يسلّم ذهبا ويطلب سبائك، فالفاتورة على الأجور فقط بلا قيمة ذهب. الذهب نفسه يبقى ملكا للعميل ولا يظهر في الفاتورة (أمانات العملاء 2301 غير مُحاكاة).'));
        ui.svR = ui.svR || ad.serviceAccts[0][0];
        form.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'svD', 'وصف الخدمة', { text: true, ph: 'مثال: 10 سبائك وزن 100 جرام' }), U.field(ui, 'svQ', 'عدد القطع (سبائك)'), U.field(ui, 'svU', 'أجر القطعة الواحدة (ريال)'),
            ad.serviceAccts.length > 1 ? U.select(ui, 'svR', 'حساب الإيراد', ad.serviceAccts) : null));
        function build() {
            var ls = []; items.forEach(function (it) { if (ui.iSel[it.id]) ls.push({ id: it.id, price: num(ui['ip_' + it.id]), labor: num(ui['il_' + it.id]), disc: num(ui['id_' + it.id]) }); });
            return { bank: ui.iBk, cust: ui.iCust, type: ui.iType, pay: ui.iPay === 'adv' ? 'cash' : ui.iPay, advAuto: ui.iPay === 'adv', advUse: num(ui.iAdv), date: ui.iDate, time: ui.iTime, lines: ls, cat: ui.catLines, discount: num(ui.iDisc), service: { desc: ui.svD, qty: num(ui.svQ), unit: num(ui.svU), acct: ui.svR || ad.serviceAccts[0][0] }, newName: ui.nName, newVat: ui.nVat, newAddr: ui.nAddr };
        }
        form.appendChild(U.live(function () {
            var c = compute(s, ad, build());
            if (c.error) return U.note(c.error);
            function advRows(c) {
                var b = build(), V = S.ops.v, av = (b.cust === 'new' || !V) ? 0 : V.advOf(s, b.cust), a = b.advAuto && !(b.advUse > 0) ? Math.min(av, c.total) : b.advUse;
                if (!(a > 0)) return null; var bad = a > av + 0.005 || a > c.total + 0.005;
                return h('div', { class: 'gs-rows' }, U.row('مدفوع مسبقا من دفعة العميل المقدمة' + (bad ? ' (أكبر من المتاح أو من الإجمالي)' : ''), '- ' + M(a)), U.row('المتبقي للسداد ' + (b.pay === 'credit' ? 'آجلا' : 'نقدا'), M(r2(c.total - a))));
            }
            return h('div', { class: 'gs-rows' }, U.row('القيمة قبل الخصم', M(c.gross)), U.row('إجمالي الخصم', M(r2(c.ldisc + c.ddisc))), U.row('الصافي قبل الضريبة', M(c.net)), U.row('ضريبة القيمة المضافة', M(c.vat)), U.row('الإجمالي', M(c.total)), advRows(c), U.row('تكلفة المبيعات من المنتجات التامة', M(c.cost)), U.row('مجمل الربح', M(r2(c.net - c.cost))));
        }));
        form.appendChild(S.ops.tr.bankSel(ui, 'iBk', s, 'استلم المبلغ النقدي في (الصندوق أو البنك)، يُستخدم عند السداد نقدا'));
        form.appendChild(box);
        form.appendChild(U.btn(S.ops.dr.on(s) ? 'حفظ الفاتورة كقيد أولي' : 'إصدار الفاتورة وترحيلها', function () {
            var r = S.ops.dr.submit(s, 'inv', build());
            if (r.error) { U.setMsg(box, r.error, true); return; }
            Object.keys(ui).forEach(function (k) { if (k.indexOf('ip_') === 0 || k.indexOf('il_') === 0 || k.indexOf('id_') === 0) ui[k] = null; }); ui.iSel = {}; ui.catLines = []; ui.svD = ''; ui.svQ = ''; ui.svU = ''; ui.iDisc = ''; ui.iAdv = ''; ui.nName = ''; ui.nVat = ''; ui.nAddr = '';
            if (r.draft) ui._inv = { t: S.ops.dr.msgDraft(r, 'فاتورة المبيعات') }; else { ui.iOpen = r.result.invoice.id; ui._inv = { t: 'صدرت الفاتورة ' + r.result.invoice.id + ' وتم ترحيلها: إيراد وضريبة وتكلفة مبيعات. راجع القيود وميزان المراجعة.' }; }
            ctx.refresh();
        }));
        sec.appendChild(form);

        // بيانات البائع
        sec.appendChild(h('h4', { class: 'gs-h' }, 'بيانات البائع (تظهر في كل فاتورة)'));
        sec.appendChild(sellerFields(ctx, s));

        // المطابقة
        reconcile(s).forEach(function (r) { sec.appendChild(U.check(r.ok, [r.ok ? 'متطابق: ' : 'غير متطابق: ', r.label, ' ', M(r.a), ' مقابل ', M(r.b)])); });

        // إشعار دائن (مرتجع)
        sec.appendChild(h('h4', { class: 'gs-h' }, 'إشعار دائن (مرتجع مبيعات)'));
        var cform = h('div', { class: 'gs-form' }), cbox = U.msgBox();
        var withLines = I.list.filter(function (i) { return i.lines.some(function (l) { return !l.returned; }); });
        if (!withLines.length) cform.appendChild(U.note('لا توجد فواتير قابلة للإرجاع.'));
        else {
            if (!ui.cInv || !find(withLines, ui.cInv)) ui.cInv = withLines[withLines.length - 1].id;
            ui.cReason = ui.cReason || REASONS[0]; ui.cDate = ui.cDate == null ? I.date : ui.cDate; ui.cTime = ui.cTime == null ? I.time : ui.cTime; ui.cSel = ui.cSel || {};
            var sel = h('select', null, withLines.map(function (i) { return h('option', { value: i.id, selected: ui.cInv === i.id }, i.id + ' · ' + i.buyer.name + ' · ' + i.total.toFixed(2)); }));
            sel.addEventListener('change', function () { ui.cInv = sel.value; ui.cSel = {}; ctx.refresh(); });
            cform.appendChild(h('label', { class: 'gs-field' }, h('span', null, 'الفاتورة الأصلية'), sel));
            var oi = find(withLines, ui.cInv);
            oi.lines.forEach(function (l, k) {
                if (l.returned) return;
                var cb = h('input', { type: 'checkbox', 'aria-label': 'إرجاع السطر' }); cb.checked = !!ui.cSel[k];
                cb.addEventListener('change', function () { ui.cSel[k] = cb.checked; });
                cform.appendChild(h('div', { class: 'gs-wo-head static inv-line' }, cb, h('span', { class: 'gs-wo-title' }, l.desc), h('span', { class: 'gs-wo-meta' }, 'الصافي ', M(l.net), ' + ضريبة ', M(l.vat), ' (', l.rate + '%', ')')));
            });
            cform.appendChild(U.select(ui, 'cReason', 'سبب الإرجاع', REASONS));
            cform.appendChild(U.field(ui, 'cNote', 'ملاحظة (اختياري)', { text: true }));
            cform.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'cDate', 'تاريخ الإشعار', { date: true }), U.field(ui, 'cTime', 'وقت الإشعار')));
            cform.appendChild(cbox);
            cform.appendChild(S.ops.tr.bankSel(ui, 'cBk', s, 'يُرد النقد (إن وُجد) من (الصندوق أو البنك)'));
            cform.appendChild(U.btn(S.ops.dr.on(s) ? 'حفظ الإشعار الدائن كقيد أولي' : 'إصدار الإشعار الدائن', function () {
                var ks = []; Object.keys(ui.cSel).forEach(function (k) { if (ui.cSel[k]) ks.push(Number(k)); });
                var r = S.ops.dr.submit(s, 'cn', { bank: ui.cBk, inv: ui.cInv, lines: ks, reason: ui.cReason, note: ui.cNote, date: ui.cDate, time: ui.cTime });
                if (r.error) { U.setMsg(cbox, r.error, true); return; }
                ui.cSel = {}; ui.cNote = '';
                if (r.draft) ui._inv = { t: S.ops.dr.msgDraft(r, 'الإشعار الدائن') }; else { ui.cOpen = r.result.note.id; ui._inv = { t: 'صدر الإشعار الدائن ' + r.result.note.id + ' على الفاتورة ' + r.result.note.orig + ': عُكس الإيراد والضريبة والتكلفة وعاد الصنف للمنتجات التامة.' }; } ctx.refresh();
            }, 'secondary'));
        }
        sec.appendChild(cform);
        I.notes.slice().reverse().forEach(function (n) {
            var open = ui.cOpen === n.id;
            var head = h('button', { type: 'button', class: 'gs-wo-head', 'aria-expanded': open ? 'true' : 'false', onclick: function () { ui.cOpen = open ? null : n.id; ctx.refresh(); } },
                h('span', { class: 'gs-wo-title' }, h('strong', null, n.id), ' على ', h('bdi', null, n.orig)), h('span', { class: 'gs-wo-meta' }, n.reason, ' · ', M(n.total), ' ريال'));
            var body = h('div', { class: 'gs-wo-body' }); if (open) { body.appendChild(render(n)); body.appendChild(U.btn('طباعة الإشعار', function () { window.print(); }, 'secondary')); }
            sec.appendChild(h('div', { class: 'gs-wo' }, head, body));
        });

        // الفواتير الصادرة
        sec.appendChild(h('h4', { class: 'gs-h' }, 'الفواتير الصادرة (' + I.list.length + ')'));
        if (!I.list.length) sec.appendChild(U.note('لم تصدر فواتير بعد.'));
        I.list.slice().reverse().forEach(function (inv) {
            var open = ui.iOpen === inv.id, rest = r2(inv.total - inv.paid - inv.cnAR);
            var head = h('button', { type: 'button', class: 'gs-wo-head', 'aria-expanded': open ? 'true' : 'false', onclick: function () { ui.iOpen = open ? null : inv.id; ctx.refresh(); } },
                h('span', { class: 'gs-wo-title' }, h('strong', null, inv.id), ' ', inv.buyer.name),
                h('span', { class: 'gs-wo-meta' }, inv.date, ' · الإجمالي ', M(inv.total), ' ريال · ', (rest > 0.005 ? 'المتبقي ' + rest.toFixed(2) : 'مسددة') + (inv.cnAR > 0 || inv.lines.some(function (l) { return l.returned; }) ? ' · فيها مرتجع' : '')));
            var body = h('div', { class: 'gs-wo-body' });
            if (open) {
                body.appendChild(render(inv));
                var bx = U.msgBox();
                if (rest > 0.005) {
                    var rk = 'rc_' + inv.id; if (ui[rk] == null) ui[rk] = String(rest);
                    body.appendChild(h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'تسجيل تحصيل'), U.field(ui, rk, 'المبلغ المحصل (ريال)'), S.ops.tr.bankSel(ui, 'colBk', s, 'استلم في (الصندوق أو البنك)'), bx,
                        U.btn(S.ops.dr.on(s) ? 'احفظ التحصيل كقيد أولي' : 'سجّل التحصيل', function () {
                            var r = S.ops.dr.submit(s, 'col', { inv: inv.id, amount: num(ui[rk]), bank: ui.colBk });
                            if (r.error) { U.setMsg(bx, r.error, true); return; }
                            ui[rk] = null; ui._inv = { t: r.draft ? S.ops.dr.msgDraft(r, 'التحصيل') : 'تم التحصيل: من حـ/ 1101 إلى حـ/ 1102.' }; ctx.refresh();
                        })));
                }
                body.appendChild(U.btn('طباعة الفاتورة', function () { window.print(); }, 'secondary'));
            }
            sec.appendChild(h('div', { class: 'gs-wo' }, head, body));
        });
        return sec;
    }

        // ---------- تبويب كتالوج الأصناف ----------
    function tabCatalog(ctx, s) {
        var ui = ctx.ui, sec = U.section('كتالوج الأصناف'), I = s.inv;
        sec.appendChild(U.note('الأصناف محمّلة من ملف المستخدم بأرقامها ووصفيها (إنجليزي وعربي). أسعار الذهب والفضة تُحسب من سعر الجرام (الوزن × السعر) فلا تُكتب يدويا. أجور التصنيع وريال الفضة بسعر ثابت قابل للتعديل. الأصناف المعلّمة تحتاج مراجعة قبل الاعتماد. الكمية في الأصناف بالجرام تظهر في الفاتورة كوزن.'));
        sec.appendChild(ratePanel(ui, s));
        var groups = [['labor', 'أجور التصنيع (بالقطعة، ضريبة 15%)'], ['gold', 'الذهب: سبائك وجنيهات ومشغولات (عيار 24 صفر، وغيره 15%)'], ['silver', 'الفضة (عيار 999 بلا ضريبة 0%، والمشغولة مثل الريال 925 بضريبة 15%)']];
        groups.forEach(function (g) {
            var list = I.catalog.filter(function (c) { return c.type === g[0]; });
            sec.appendChild(h('h3', { class: 'gs-sub' }, g[1] + ' (' + list.length + ')'));
            var rows = h('div', { class: 'gs-rows' });
            list.forEach(function (c) {
                var f;
                if (c.priced === 'rate') {
                    var ok = 'ov_' + c.no; if (ui[ok] == null) ui[ok] = c.ovr > 0 ? String(c.ovr) : '';
                    var fo = U.field(ui, ok, 'سعر خاص لهذا الصنف ' + (c.basis === 'gram' ? '(للجرام)' : '(للقطعة)') + ' - اتركه فارغا لاستخدام سعر الجرام');
                    fo.querySelector('input').addEventListener('input', function () { var v = num(ui[ok]); c.ovr = v > 0 ? v : null; });
                    f = h('div', null, U.note([c.ovr > 0 ? 'سعر خاص مفعّل: ' : 'السعر الحالي ', M(itemPrice(s, c)), ' ريال ', c.basis === 'gram' ? 'للجرام' : 'للقطعة', c.ovr > 0 ? '' : [' = ', c.basis === 'piece' ? c.w + ' جم × ' : '', 'سعر الجرام ', M(s.inv.rates[c.rateKey])]]), fo);
                }
                else {
                    var key = 'cat_' + c.no; if (ui[key] == null) ui[key] = String(c.price);
                    f = U.field(ui, key, 'السعر الثابت ' + (c.basis === 'gram' ? '(للجرام)' : '(للقطعة)') + (c.vatIncl ? ' شامل الضريبة' : ' قبل الضريبة'));
                    f.querySelector('input').addEventListener('input', function () { var v = num(ui[key]); if (v > 0) c.price = v; });
                }
                var vtxt = c.type === 'labor' ? '15%' : c.type === 'gold' ? (c.karat === 24 ? '0%' : '15%') : (c.vat === 'none' ? 'بدون ضريبة' : '15%');
                rows.appendChild(h('div', { class: 'gs-row gs-col' }, h('span', null, h('bdi', null, c.no), ' ', c.ar, c.flag ? h('span', { class: 'gs-tag' }, ' للمراجعة') : null),
                    h('small', null, c.en, ' · ', c.karat ? 'عيار ' + c.karat + ' · ' : '', c.w ? 'وزن القطعة ' + c.w + ' جم · ' : '', 'الضريبة ' + vtxt, c.flag ? ' · ' + c.flag : ''), f));
            });
            sec.appendChild(rows);
        });
        return sec;
    }

    S.inv = { sellerFields: sellerFields, tabCatalog: tabCatalog, REASONS: REASONS, createCreditNote: createCreditNote, inputVat: inputVat, logInput: logInput, reverseCharge: reverseCharge, vatReturn: vatReturn, vatChecks: vatChecks, tabVat: tabVat, initState: initState, compute: compute, create: create, collect: collect, reconcile: reconcile, render: render, tab: tab, tlvBase64: tlvBase64 };
})();
