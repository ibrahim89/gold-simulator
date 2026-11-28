/*
 * vouchers.js: سندات القبض والصرف، كشف حساب العميل، وأعمار الذمم المدينة.
 * مشترك بين المحاكيين. يعتمد على accounting.js و ui.js و invoice.js و po.js.
 * سند القبض RV: من العميل على فاتورة آجلة محددة، أو دفعة مبلغ مقطوع على الحساب (توزيع الأقدم أولا، يدوي، أو رصيد للعميل 2302).
 *   القيد: مدين 1101 / دائن 1102 بما وُزّع / دائن 2302 دفعات مقدمة من العملاء بما بقي.
 * سند الصرف PV: لمورد (فاتورة أو دفعة على الحساب عبر po.js)، لمصنعية مستحقة 2102، أو لمصروف عام (ضريبة مدخلات 15%).
 * العكس بقيد عكسي لكل سند. كل سند له رقم وتاريخ ويظهر في كشف الحساب والتقارير. التحصيل القديم في تبويب الفاتورة صار سند قبض أيضا.
 */
(function () {
    'use strict';
    var S = window.Sim, acc = S.acc, U = S.ui, r2 = acc.r2, h = U.h, M = U.M, num = U.num, N = U.N;
    var FM = function (x, d) { return Number(x).toLocaleString('en-US', { minimumFractionDigits: d == null ? 2 : d, maximumFractionDigits: d == null ? 2 : d }); };
    function fail(t) { return { error: t }; }
    function pad(n) { var s = String(n); while (s.length < 3) s = '0' + s; return s; }
    function FMs(n) { return (Math.round(n * 100) / 100).toFixed(2); }
    function st(s) { var o = s.inv.ops; if (!o) o = s.inv.ops = {}; if (!o.rv) { o.rv = []; o.rvSeq = 0; } if (!o.pv) { o.pv = []; o.pvSeq = 0; } return o; }
    function find(a, id) { for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i]; return null; }
    function rest(inv) { return r2(inv.total - inv.paid - inv.cnAR); }
    function openInv(s, cid) { return s.inv.list.filter(function (v) { return v.pay === 'credit' && v.cust === cid && rest(v) > 0.005; }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.icv - b.icv; }); }
    function custs(s) { return s.inv.customers.filter(function (c) { return c.id !== 'C0'; }); }
    function advOf(s, cid) { var t = 0; st(s).rv.forEach(function (x) { if (x.cust === cid && x.type === 'rv' && !x.reversed && x.adv) t += x.adv.left; }); return r2(t); }
    function days(a, b) { var p = function (d) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : 0; }; return Math.round((p(b) - p(a)) / 86400000); }

    // ---------- ضريبة الدفعة المقدمة من العميل (مفتاح في الإعدادات، الافتراضي مغلق) ----------
    function advMode(s) { var m = s.settings && s.settings.advVat; return m === 'incl' || m === 'excl' ? m : 'off'; }
    function advVatOf(s, adv, is24) {
        var m = advMode(s), pc = s.settings.vat, ex = !!(s.settings.advVatEx24) && !!is24;
        if (!(adv > 0) || m === 'off' || ex) return { vat: 0, net: adv, gross: adv, extra: 0 };
        if (m === 'incl') { var v = r2(adv * pc / (100 + pc)); return { vat: v, net: r2(adv - v), gross: adv, extra: 0 }; }
        var v2 = r2(adv * pc / 100); return { vat: v2, net: adv, gross: r2(adv + v2), extra: v2 };
    }
    function advShare(src, a) { var ad = src.adv; if (!ad || !(ad.vatLeft > 0)) return 0; if (a >= ad.left - 0.005) return ad.vatLeft; return Math.min(ad.vatLeft, r2(ad.vat * a / ad.amt)); }
    function othAdv(s, ref, label, net, vat) { if (!(vat !== 0)) return; s.inv.oth = s.inv.oth || []; s.inv.oth.push({ ref: ref, label: label, base: net, vat: vat, zero: false }); }
    function advVatBox(ctx, s) {
        var ui = ctx.ui, box = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'ضريبة القيمة المضافة على الدفعات المقدمة من العملاء'));
        ui.setAV = advMode(s); ui.setAE = s.settings.advVatEx24 ? 'on' : 'off';
        var a = U.select(ui, 'setAV', 'ضريبة الدفعة المقدمة', [['off', 'مغلق (الافتراضي): لا ضريبة عند قبض الدفعة، وتُحسب عند الفاتورة'], ['incl', 'مفعّل: المبلغ المقبوض شامل الضريبة'], ['excl', 'مفعّل: تُضاف الضريبة فوق المبلغ المدخل']]); a.querySelector('select').addEventListener('change', function () { s.settings.advVat = ui.setAV; });
        var b = U.select(ui, 'setAE', 'إعفاء دفعات الذهب عيار 24 (بحسب النظام)', [['off', 'لا إعفاء: الضريبة على كل دفعة'], ['on', 'مفعّل: دفعة يعلّمها المستخدم "ذهب 24" بلا ضريبة']]); b.querySelector('select').addEventListener('change', function () { s.settings.advVatEx24 = ui.setAE === 'on'; });
        box.appendChild(a); box.appendChild(b); box.appendChild(U.note('عند التفعيل: قبض الدفعة مدين 1101 / دائن 2302 (الصافي) / دائن 2201 (الضريبة). عند تسويتها على فاتورة يُدين حصتها من 2201 فلا تُحتسب مرتين. الرد النقدي أو الإشعار الدائن يعكس الضريبة. وتظهر في إقرار الضريبة في فترة القبض.'));
        return box;
    }
    // ---------- سند قبض ----------
    function planRV(s, o) {
        var cust = find(s.inv.customers, o.cust); if (!cust || cust.id === 'C0') return fail('اختر عميلا مسجلا.');
        var open = openInv(s, cust.id), allocs = [], amount = r2(o.amount || 0), mode = o.mode === 'invoice' ? 'invoice' : 'account', method = o.alloc === 'manual' || o.alloc === 'keep' ? o.alloc : 'oldest';
        if (mode === 'invoice') {
            var inv = find(open, o.inv); if (!inv) return fail('اختر فاتورة آجلة مفتوحة للعميل.');
            var rs = rest(inv), a = amount > 0 ? amount : rs; if (a > rs + 0.005) return fail('المتبقي على الفاتورة ' + inv.id + ' هو ' + rs.toFixed(2) + ' ريال فقط. للمبلغ الأكبر استخدم "دفعة على الحساب".');
            a = r2(Math.min(a, rs)); allocs = [{ inv: inv, amt: a }]; amount = a; method = 'invoice';
        } else {
            if (!(amount > 0)) return fail('اكتب مبلغ السند.');
            if (method === 'oldest') { var rem = amount; open.forEach(function (v) { var t = r2(Math.min(rem, rest(v))); if (t > 0.004) { allocs.push({ inv: v, amt: t }); rem = r2(rem - t); } }); }
            else if (method === 'manual') {
                var sum = 0, seen = {};
                for (var i = 0; i < (o.allocs || []).length; i++) {
                    var x = o.allocs[i]; if (!(x.amt > 0)) continue; var v = find(open, x.inv); if (!v) return fail('الفاتورة ' + x.inv + ' غير متاحة للتحصيل.'); if (seen[v.id]) return fail('فاتورة مكررة.'); seen[v.id] = 1;
                    if (x.amt > rest(v) + 0.005) return fail('المخصص للفاتورة ' + v.id + ' أكبر من متبقيها ' + rest(v).toFixed(2) + '.');
                    allocs.push({ inv: v, amt: r2(x.amt) }); sum += x.amt;
                }
                if (sum > amount + 0.005) return fail('مجموع التوزيع أكبر من مبلغ السند.');
            }
        }
        var sumA = 0; allocs.forEach(function (a) { sumA = r2(sumA + a.amt); });
        var adv = r2(amount - sumA); if (adv < 0.005) adv = 0;
        var av = advVatOf(s, adv, o.adv24), L = [{ a: '1101', w: 0, s: r2(sumA + adv + av.extra) }, { a: '1102', w: 0, s: -sumA }, { a: '2302', w: 0, s: -av.net }]; if (av.vat > 0) L.push({ a: '2201', w: 0, s: -av.vat });
        return { cust: cust, mode: mode, method: method, amount: amount, allocs: allocs, adv: adv, sumA: sumA, advVat: av.vat, advNet: av.net, advGross: av.gross, cash: r2(sumA + adv + av.extra), lines: L };
    }
    function receipt(s, o) {
        var pl = planRV(s, o); if (pl.error) return pl;
        var p = st(s); p.rvSeq += 1; var id = 'RV-' + pad(p.rvSeq), n0 = s.book.je.length;
        var rec = { id: id, type: 'rv', cust: pl.cust.id, custName: pl.cust.name, date: s.inv.date, amount: pl.cash, mode: pl.mode, method: pl.method, allocs: [], adv: pl.adv ? { amt: pl.advGross, left: pl.advGross, vat: pl.advVat, vatLeft: pl.advVat, net: pl.advNet } : null, reversed: false, note: String(o.note || '').trim() };
        pl.allocs.forEach(function (a) { a.inv.paid = r2(a.inv.paid + a.amt); a.inv.receipts.push(a.amt); rec.allocs.push({ inv: a.inv.id, amt: a.amt }); });
        acc.post(s.book, 'سند قبض ' + id + ' من العميل ' + pl.cust.name + (pl.mode === 'invoice' ? ' على ' + pl.allocs[0].inv.id : ' دفعة على الحساب') + (pl.adv ? ' وبقي رصيدا للعميل' : ''), id, pl.lines);
        rec.jeFrom = n0; rec.jeTo = s.book.je.length; p.rv.push(rec); if (pl.advVat > 0) othAdv(s, id, 'ضريبة دفعة مقدمة من عميل ' + pl.cust.name, pl.advNet, pl.advVat); return { rv: rec, plan: pl };
    }
    // استهلاك رصيد الدفعات المقدمة للعميل عند إصدار فاتورة (الأقدم أولا). يعيد الأجزاء للرجوع إليها
    function takeAdv(s, cid, amt) {
        var parts = [], left = amt;
        st(s).rv.forEach(function (x) { if (left < 0.005 || x.cust !== cid || x.type !== 'rv' || x.reversed || !x.adv || x.adv.left < 0.005) return; var a = r2(Math.min(left, x.adv.left)), vs = advShare(x, a); x.adv.left = r2(x.adv.left - a); x.adv.vatLeft = r2((x.adv.vatLeft || 0) - vs); left = r2(left - a); parts.push({ rv: x.id, amt: a, vat: vs }); });
        return parts;
    }
    // إعادة جزء إلى رصيد العميل المقدم عند مرتجع على فاتورة سددت جزئيا من دفعة مقدمة: سجل رصيد جديد
    function giveAdv(s, cust, amt, doc, date) {
        var p = st(s); p.rvSeq += 1; var id = 'RV-' + pad(p.rvSeq);
        var rec = { id: id, type: 'rv', cust: cust.id, custName: cust.name, date: date, amount: amt, mode: 'cn', method: '', allocs: [], adv: { amt: amt, left: amt }, reversed: false, note: 'رد دفعة مقدمة بسبب الإشعار الدائن ' + doc, from: doc, jeFrom: s.book.je.length, jeTo: s.book.je.length };
        p.rv.push(rec); return rec;
    }
    function applyAdvance(s, o) {
        var p = st(s), src = find(p.rv, o.rv), inv = find(s.inv.list, o.inv);
        if (!src || src.reversed || !src.adv || src.adv.left < 0.005) return fail('لا يوجد رصيد متاح في هذا السند.');
        if (!inv || inv.cust !== src.cust || inv.pay !== 'credit' || rest(inv) < 0.005) return fail('اختر فاتورة آجلة مفتوحة لنفس العميل.');
        var a = o.amt > 0 ? o.amt : Math.min(src.adv.left, rest(inv)); if (a > src.adv.left + 0.005 || a > rest(inv) + 0.005) return fail('المبلغ أكبر من الرصيد المتاح (' + src.adv.left.toFixed(2) + ') أو من متبقي الفاتورة (' + rest(inv).toFixed(2) + ').');
        a = r2(Math.min(a, src.adv.left, rest(inv))); p.rvSeq += 1; var id = 'RV-' + pad(p.rvSeq), n0 = s.book.je.length;
        var vs = advShare(src, a), L = [{ a: '2302', w: 0, s: r2(a - vs) }, { a: '1102', w: 0, s: -a }]; if (vs > 0) L.push({ a: '2201', w: 0, s: vs });
        acc.post(s.book, 'تسوية رصيد العميل ' + src.custName + ' من ' + src.id + ' على ' + inv.id + ' ' + id, id, L);
        src.adv.left = r2(src.adv.left - a); src.adv.vatLeft = r2((src.adv.vatLeft || 0) - vs); othAdv(s, id, 'تسوية ضريبة دفعة مقدمة على ' + inv.id, -r2(a - vs), -vs); inv.paid = r2(inv.paid + a); inv.receipts.push(a);
        var rec = { id: id, type: 'apply', vatPart: vs, cust: src.cust, custName: src.custName, date: s.inv.date, from: src.id, inv: inv.id, amount: a, reversed: false, jeFrom: n0, jeTo: s.book.je.length }; p.rv.push(rec); return { rv: rec };
    }
    function refundAdvance(s, o) {
        var p = st(s), src = find(p.rv, o.rv); if (!src || src.reversed || !src.adv || src.adv.left < 0.005) return fail('لا يوجد رصيد متاح في هذا السند.');
        var a = src.adv.left; if (a > acc.bal(s.book, '1101').s + 0.005) return fail('رصيد النقدية لا يكفي.');
        p.rvSeq += 1; var id = 'RV-' + pad(p.rvSeq), n0 = s.book.je.length;
        var vs = advShare(src, a), L = [{ a: '2302', w: 0, s: r2(a - vs) }, { a: '1101', w: 0, s: -a }]; if (vs > 0) L.push({ a: '2201', w: 0, s: vs });
        acc.post(s.book, 'رد رصيد العميل ' + src.custName + ' من ' + src.id + ' ' + id, id, L);
        src.adv.left = 0; src.adv.vatLeft = 0; othAdv(s, id, 'رد دفعة مقدمة وعكس ضريبتها', -r2(a - vs), -vs); var rec = { id: id, type: 'refund', vatPart: vs, cust: src.cust, custName: src.custName, date: s.inv.date, from: src.id, amount: a, reversed: false, jeFrom: n0, jeTo: s.book.je.length }; p.rv.push(rec); return { rv: rec };
    }
    function reverseRV(s, id) {
        var p = st(s), r = find(p.rv, id); if (!r) return fail('السند غير موجود.'); if (r.reversed) return fail('السند معكوس بالفعل.'); if (r.mode === 'cn') return fail('هذا رصيد ناتج عن إشعار دائن. يُسترد نقدا أو يُسوّى على فاتورة، ولا يُعكس.');
        if (r.type === 'rv' && r.adv && Math.abs(r.adv.left - r.adv.amt) > 0.004) return fail('رصيد هذا السند استُخدم أو رُد. اعكس التسوية أو الرد أولا.');
        if (r.type !== 'rv') { var src = find(p.rv, r.from); if (!src || src.reversed) return fail('السند الأصلي معكوس.'); }
        function unpaid(invId, a) { var v = find(s.inv.list, invId); v.paid = r2(v.paid - a); var k = v.receipts.lastIndexOf(a); if (k >= 0) v.receipts.splice(k, 1); }
        if (r.type === 'rv') r.allocs.forEach(function (a) { unpaid(a.inv, a.amt); });
        else if (r.type === 'apply') { unpaid(r.inv, r.amount); var sa = find(p.rv, r.from); sa.adv.left = r2(sa.adv.left + r.amount); sa.adv.vatLeft = r2((sa.adv.vatLeft || 0) + (r.vatPart || 0)); othAdv(s, r.id, 'عكس تسوية ضريبة دفعة مقدمة', r2(r.amount - (r.vatPart || 0)), r.vatPart || 0); }
        else { var sr = find(p.rv, r.from); sr.adv.left = r2(sr.adv.left + r.amount); sr.adv.vatLeft = r2((sr.adv.vatLeft || 0) + (r.vatPart || 0)); othAdv(s, r.id, 'عكس رد دفعة مقدمة', r2(r.amount - (r.vatPart || 0)), r.vatPart || 0); }
        if (r.type === 'rv' && r.adv && r.adv.vat > 0) othAdv(s, r.id, 'عكس ضريبة دفعة مقدمة', -r.adv.net, -r.adv.vat);
        for (var j = r.jeFrom; j < r.jeTo; j++) { var e = s.book.je[j]; acc.post(s.book, 'عكس قيد J' + e.n + ': ' + e.desc, r.id, e.lines.map(function (l) { return { a: l.a, w: -l.w, s: -l.s }; })); }
        r.reversed = true; r.rdate = s.inv.date; return { rv: r };
    }
    // التحصيل القديم من تبويب الفاتورة يمر الآن بسند قبض
    function collectHook(s, invId, amount) {
        var inv = find(s.inv.list, invId); if (!inv) return fail('الفاتورة غير موجودة.');
        if (!(amount > 0)) return fail('اكتب مبلغا أكبر من صفر.'); if (inv.pay !== 'credit') return fail('الفاتورة نقدية.');
        var r = receipt(s, { cust: inv.cust, mode: 'invoice', inv: invId, amount: amount }); return r.error ? r : {};
    }

    // ---------- سند صرف ----------
    function payment(s, m, o) {
        var p = st(s), kind = o.kind, amount = r2(o.amount || 0), rec;
        if (kind === 'supplier') {
            var r = S.po.supPay(s, { supplier: o.supplier, mode: o.mode, po: o.po, cur: o.cur, rate: o.rate, amount: amount, alloc: o.alloc, allocs: o.allocs }); if (r.error) return r;
            p.pvSeq += 1; rec = { id: 'PV-' + pad(p.pvSeq), kind: 'supplier', date: s.inv.date, party: o.supplier, amount: r.cash, sp: r.sp.id, text: 'دفعة لمورد ' + o.supplier + ' (' + r.sp.id + ')', reversed: false };
        } else if (kind === 'labor') {
            var n0 = s.book.je.length, r2_ = m.payAccount(s, '2102', amount, 'سند صرف: مصنعية مستحقة'); if (r2_ && r2_.error) return r2_;
            p.pvSeq += 1; rec = { id: 'PV-' + pad(p.pvSeq), kind: 'labor', date: s.inv.date, party: 'الصنايعية', amount: amount, jeFrom: n0, jeTo: s.book.je.length, text: 'سداد مصنعية مستحقة', reversed: false };
        } else if (kind === 'expense') {
            if (!String(o.desc || '').trim()) return fail('اكتب بيان المصروف.');
            var ev = Math.max(0, Number(o.vat) || 0), n1 = s.book.je.length, pur0 = s.inv.pur.length, e = m.expense(s, amount, String(o.desc).trim(), ev); if (e && e.error) return e;
            p.pvSeq += 1; rec = { id: 'PV-' + pad(p.pvSeq), kind: 'expense', date: s.inv.date, party: String(o.desc).trim(), amount: amount, jeFrom: n1, jeTo: s.book.je.length, logs: [pur0, s.inv.pur.length], text: 'مصروف: ' + String(o.desc).trim() + ' (قبل الضريبة' + (ev > 0 ? '، ضريبة مدخلات ' + ev.toFixed(2) + ' ريال' : '، بلا ضريبة') + ')', reversed: false };
        } else return fail('اختر نوع سند الصرف.');
        p.pv.push(rec); return { pv: rec };
    }
    function reversePV(s, id) {
        var p = st(s), r = find(p.pv, id); if (!r) return fail('السند غير موجود.'); if (r.reversed) return fail('السند معكوس بالفعل.');
        if (r.kind === 'supplier') { var x = S.po.reverseSP(s, r.sp); if (x.error) return x; }
        else {
            for (var j = r.jeFrom; j < r.jeTo; j++) { var e = s.book.je[j]; acc.post(s.book, 'عكس قيد J' + e.n + ': ' + e.desc, r.id, e.lines.map(function (l) { return { a: l.a, w: -l.w, s: -l.s }; })); }
            if (r.logs) for (var k = r.logs[0]; k < r.logs[1]; k++) { var y = s.inv.pur[k]; s.inv.pur.push({ ref: y.ref, label: 'عكس: ' + y.label, base: -y.base, vat: -y.vat, kind: y.kind }); }
        }
        r.reversed = true; r.rdate = s.inv.date; return { pv: r };
    }

    // ---------- كشف حساب العميل وأعمار الذمم ----------
    function statement(s, cid) {
        var ev = [], p = st(s), seq = 0;
        s.inv.list.forEach(function (v) { if (v.cust === cid && v.pay === 'credit') ev.push({ k: seq++, date: v.date, doc: v.id, text: 'فاتورة مبيعات آجلة', dr: v.total, cr: 0, iv: v.id, d: v.total }); });
        s.inv.list.forEach(function (v) { if (v.cust !== cid || !v.advUse || !(v.advUse.amt > 0)) return; var src = v.advUse.parts.map(function (x) { return x.rv + ' ' + FMs(x.amt); }).join('، ');
            ev.push({ k: seq++, date: v.date, doc: v.id, text: 'مدفوع مسبقا من دفعة مقدمة ' + FMs(v.advUse.amt) + ' ريال (' + src + ')' + (v.pay === 'credit' ? ' - مخصوم من رصيد الدفعة والفاتورة معا' : ' - مخصوم من رصيد الدفعة'), dr: v.pay === 'credit' ? 0 : v.advUse.amt, cr: 0, iv: v.pay === 'credit' ? v.id : null, d: -v.advUse.amt }); });
        (s.inv.notes || []).forEach(function (n) { var v = find(s.inv.list, n.orig); if (v && v.cust === cid && n.arPart > 0) ev.push({ k: seq++, date: n.date, doc: n.id, text: 'إشعار دائن على ' + n.orig, dr: 0, cr: n.arPart, iv: n.orig, d: -n.arPart }); });
        p.rv.forEach(function (r) {
            if (r.cust !== cid) return; var base = [];
            if (r.type === 'rv') { r.allocs.forEach(function (a) { base.push({ doc: r.id, text: 'دفعة من العميل بسند قبض ' + r.id + ' سددت الفاتورة ' + a.inv, dr: 0, cr: a.amt, iv: a.inv, d: -a.amt }); }); if (r.adv) base.push({ doc: r.id, text: r.mode === 'cn' ? 'رد دفعة مقدمة إلى رصيد العميل بسبب ' + r.from : 'سند قبض ' + r.id + ' دفعة على الحساب (رصيد للعميل)', dr: 0, cr: r.adv.amt }); }
            else if (r.type === 'apply') ev.push({ k: seq++, date: r.date, doc: r.id, text: 'تطبيق دفعة مقدمة ' + FMs(r.amount) + ' ريال من ' + r.from + ' على ' + r.inv + ' (لا يغيّر الرصيد)', dr: 0, cr: 0, iv: r.inv, d: -r.amount });
            else if (r.type === 'refund') base.push({ doc: r.id, text: 'رد رصيد العميل من ' + r.from, dr: r.amount, cr: 0 });
            base.forEach(function (e) { ev.push({ k: seq++, date: r.date, doc: e.doc, text: e.text, dr: e.dr, cr: e.cr, iv: e.iv, d: e.d }); if (r.reversed) ev.push({ k: seq++, date: r.rdate, doc: 'عكس/' + r.id, text: 'عكس بقيد عكسي: ' + e.text, dr: e.cr, cr: e.dr, iv: e.iv, d: e.d ? -e.d : e.d }); });
        });
        ev.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.k - b.k; });
        var bal = 0, ir = {}; ev.forEach(function (e) { bal = r2(bal + e.dr - e.cr); e.bal = bal; if (e.iv) { ir[e.iv] = r2((ir[e.iv] || 0) + e.d); if (e.d < 0 || (e.d > 0 && /عكس/.test(e.doc))) e.text += ' · المتبقي على ' + e.iv + ': ' + FMs(ir[e.iv]); } });
        return { rows: ev, closing: bal };
    }
    var BUCKETS = [['0-30 يوما', 0, 30], ['31-60 يوما', 31, 60], ['61-90 يوما', 61, 90], ['أكثر من 90 يوما', 91, 1e9]];
    function aging(s, asOf) {
        asOf = asOf || s.inv.date; var out = [];
        custs(s).forEach(function (c) {
            var row = { cust: c, b: [0, 0, 0, 0], total: 0, adv: advOf(s, c.id), inv: [] };
            openInv(s, c.id).forEach(function (v) { var age = days(v.date, asOf), k = 0; BUCKETS.forEach(function (b, i) { if (age >= b[1] && age <= b[2]) k = i; }); var rs = rest(v); row.b[k] = r2(row.b[k] + rs); row.total = r2(row.total + rs); row.inv.push({ id: v.id, date: v.date, age: age, rest: rs, bucket: k }); });
            if (row.total > 0.004 || row.adv > 0.004) out.push(row);
        });
        return out;
    }
    function checks(s) {
        var ar = 0; s.inv.list.forEach(function (v) { if (v.pay === 'credit') ar += rest(v); }); var adv = 0; st(s).rv.forEach(function (x) { if (x.type === 'rv' && !x.reversed && x.adv) adv += x.adv.left - (x.adv.vatLeft || 0); });
        var g1 = acc.bal(s.book, '1102').s, g2 = -acc.bal(s.book, '2302').s;
        return [{ label: 'العملاء 1102 مقابل المتبقي على الفواتير الآجلة (' + r2(g1).toFixed(2) + ' مقابل ' + r2(ar).toFixed(2) + ')', ok: Math.abs(g1 - ar) < 0.01 }, { label: 'دفعات العملاء المقدمة 2302 مقابل أرصدة سندات القبض (' + r2(g2).toFixed(2) + ' مقابل ' + r2(adv).toFixed(2) + ')', ok: Math.abs(g2 - adv) < 0.01 }];
    }

    // ---------- الشاشة ----------
    function printDoc(d) { return U.btn('طباعة', function () { document.body.classList.add('pr-one'); d.classList.add('printing'); try { window.print(); } finally { setTimeout(function () { document.body.classList.remove('pr-one'); d.classList.remove('printing'); }, 500); } }, 'secondary'); }
    function T(v, c) { return h('td', { class: c || '' }, v); }
    function TH(cols) { return h('thead', null, h('tr', null, cols.map(function (c) { return h('th', null, c); }))); }
    function tab(ctx, s, m) {
        var ui = ctx.ui, sec = U.section('السندات وحسابات العملاء'), p = st(s);
        if (ui._vc) { sec.appendChild(h('div', { class: 'gs-msg ' + (ui._vc.bad ? 'gs-err' : 'gs-ok'), role: 'status' }, ui._vc.t)); ui._vc = null; }
        sec.appendChild(U.note('سند القبض من العميل (على فاتورة محددة أو دفعة على الحساب)، وسند الصرف (لمورد، أو مصنعية، أو مصروف). لكل سند رقم وقيد ويُعكس بقيد عكسي. تحت السندات كشف حساب العميل وأعمار الذمم المدينة، وكلها بتصدير Excel.'));
        var cl = custs(s);
        // ---- سند قبض ----
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'سند قبض من عميل'));
        var f = h('div', { class: 'gs-form' }), fb = U.msgBox();
        if (!cl.length) f.appendChild(U.note('لا يوجد عملاء مسجلون.'));
        else {
            if (!find(cl, ui.vC)) ui.vC = cl[0].id; if (!ui.vM) ui.vM = 'invoice'; if (!ui.vL) ui.vL = 'oldest'; ['vA'].forEach(function (k) { if (ui[k] == null) ui[k] = ''; });
            var cs = S.ops.pt.custCombo(ctx, s, ui, 'vC', null, function () { ctx.refresh(); }); f.appendChild(cs);
            var open = openInv(s, ui.vC);
            f.appendChild(U.note('المستحق على العميل بالفواتير الآجلة: ' + FM(open.reduce(function (t, v) { return t + rest(v); }, 0)) + ' ريال · رصيد دفعات العميل المقدمة: ' + FM(advOf(s, ui.vC)) + ' ريال'));
            var ms = U.select(ui, 'vM', 'طريقة القبض', [['invoice', '1) تحصيل فاتورة محددة'], ['account', '2) دفعة مبلغ مقطوع من العميل (على الحساب)']]); ms.querySelector('select').addEventListener('change', function () { ctx.refresh(); }); f.appendChild(ms);
            if (ui.vM === 'invoice') { if (!find(open, ui.vI)) ui.vI = open.length ? open[0].id : ''; if (open.length) { var is = U.select(ui, 'vI', 'الفاتورة', open.map(function (v) { return [v.id, v.id + ' · ' + v.date + ' · متبقي ' + FM(rest(v))]; })); f.appendChild(is); } else f.appendChild(U.note('لا توجد فواتير آجلة مفتوحة لهذا العميل.')); }
            else { var ls = U.select(ui, 'vL', 'توزيع الدفعة', [['oldest', 'الأقدم أولا (تلقائي)'], ['manual', 'يدوي على فواتير أختارها'], ['keep', 'بلا توزيع: رصيد للعميل']]); ls.querySelector('select').addEventListener('change', function () { ctx.refresh(); }); f.appendChild(ls); }
            f.appendChild(U.field(ui, 'vA', ui.vM === 'invoice' ? 'المبلغ (ريال) فارغ = كامل المتبقي' : 'مبلغ السند (ريال)'));
            var manual = ui.vM === 'account' && ui.vL === 'manual';
            if (manual) open.forEach(function (v) { var k = 'va_' + v.id; if (ui[k] == null) ui[k] = ''; f.appendChild(U.field(ui, k, v.id + ' · متبقي ' + FM(rest(v)))); });
            if (s.settings.advVatEx24 && advMode(s) !== 'off') { if (ui.vK == null) ui.vK = ''; f.appendChild(U.select(ui, 'vK', 'الدفعة المقدمة لذهب عيار 24 (معفاة)', [['', 'لا'], ['1', 'نعم']])); }
            var opts = function () { return { bank: ui.vB, adv24: ui.vK === '1', cust: ui.vC, mode: ui.vM, inv: ui.vI, amount: num(ui.vA), alloc: ui.vL, allocs: manual ? open.map(function (v) { return { inv: v.id, amt: num(ui['va_' + v.id]) }; }) : [] }; };
            f.appendChild(U.live(function () { var pl = planRV(s, opts()); if (pl.error) return U.note(pl.error); return h('div', null, h('p', { class: 'gs-note' }, 'معاينة القيد: مدين 1101 النقدية ', M(pl.cash), ' / دائن 1102 العملاء ', M(pl.sumA), pl.adv ? [' / دائن 2302 رصيد للعميل ', M(pl.advNet)] : '', pl.advVat > 0 ? [' / دائن 2201 ضريبة دفعة مقدمة ', M(pl.advVat)] : '', ' · التوزيع: ', pl.allocs.length ? pl.allocs.map(function (a) { return a.inv.id + ' ← ' + FM(a.amt); }).join('، ') : 'لا شيء')); }));
            f.appendChild(fb);
            f.appendChild(S.ops.tr.bankSel(ui, 'vB', s, 'استلم في (الصندوق أو البنك)'));
            f.appendChild(U.btn(S.ops.dr.on(s) ? 'احفظ سند القبض كقيد أولي' : 'سجّل سند القبض', function () { var r = S.ops.dr.submit(s, 'rv', opts()); if (r.error) { U.setMsg(fb, r.error, true); return; } ui.vA = ''; open.forEach(function (v) { ui['va_' + v.id] = ''; }); if (r.draft) ui._vc = { t: S.ops.dr.msgDraft(r, 'سند القبض') }; else { r = r.result; ui._vc = { t: 'سُجّل ' + r.rv.id + ': ' + FM(r.rv.amount) + ' ريال' + (r.rv.adv ? '، منها رصيد للعميل ' + FM(r.rv.adv.amt) : '') + '.' }; } ctx.refresh(); }));
        }
        sec.appendChild(f);
        // أرصدة العملاء المقدمة
        var advs = p.rv.filter(function (x) { return x.type === 'rv' && !x.reversed && x.adv && x.adv.left > 0.004; });
        if (advs.length) {
            sec.appendChild(h('h3', { class: 'gs-sub' }, 'دفعات العملاء المقدمة غير المسوّاة (2302)'));
            advs.forEach(function (x) {
                var b = h('div', { class: 'gs-wo' }), tg = openInv(s, x.cust); b.appendChild(h('div', { class: 'gs-row gs-col' }, h('span', null, x.id, ' · ', x.custName, ' · ', h('bdi', null, x.date)), h('span', null, M(x.adv.left), ' ريال')));
                if (tg.length) { var k = 'vT_' + x.id; if (!find(tg, ui[k])) ui[k] = tg[0].id; b.appendChild(U.select(ui, k, 'سوِّ على الفاتورة', tg.map(function (v) { return [v.id, v.id + ' · متبقي ' + FM(rest(v))]; }))); b.appendChild(U.btn('سوِّ الرصيد (مدين 2302 / دائن 1102)', function () { var r = S.ops.dr.submit(s, 'radv', { rv: x.id, inv: ui[k] }); ui._vc = r.error ? { t: r.error, bad: true } : { t: r.draft ? S.ops.dr.msgDraft(r, 'تسوية الرصيد') : 'سُوّي الرصيد بسند ' + r.result.rv.id + '.' }; ctx.refresh(); })); }
                b.appendChild(U.btn('رد الرصيد نقدا (مدين 2302 / دائن 1101)', function () { var r = S.ops.dr.submit(s, 'rref', { rv: x.id, bank: ui.vB || 'T1' }); ui._vc = r.error ? { t: r.error, bad: true } : { t: r.draft ? S.ops.dr.msgDraft(r, 'رد الرصيد') : 'رُد ' + FM(r.result.rv.amount) + ' ريال بسند ' + r.result.rv.id + '.' }; ctx.refresh(); }, 'secondary')); sec.appendChild(b);
            });
        }
        // ---- سند صرف ----
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'سند صرف'));
        var g = h('div', { class: 'gs-form' }), gb = U.msgBox(); if (!ui.pK) ui.pK = 'supplier'; if (ui.pA == null) ui.pA = '';
        var ks = U.select(ui, 'pK', 'نوع السند', [['supplier', 'دفعة لمورد'], ['labor', 'سداد مصنعية مستحقة (2102)'], ['expense', 'مصروف عام نقدي']]); ks.querySelector('select').addEventListener('change', function () { ctx.refresh(); }); g.appendChild(ks);
        var sups = S.po.suppliers(s), pOpts = null;
        if (ui.pK === 'supplier') {
            if (!sups.length) g.appendChild(U.note('لا يوجد موردون بفواتير مرحّلة.'));
            else {
                if (!ui.pS) ui.pS = sups[0]; var ss = S.ops.pt.supCombo(ctx, s, ui, 'pS', null, function () { ui.pP = ''; ctx.refresh(); }); g.appendChild(ss); if (sups.indexOf(ui.pS) < 0) { g.appendChild(U.note('لا توجد فواتير شراء مرحّلة لهذا المورد بعد.')); return sec; }
                var oi = S.po.openInv(s, ui.pS); if (!ui.pM) ui.pM = 'invoice';
                var pm = U.select(ui, 'pM', 'طريقة الصرف', [['invoice', 'فاتورة شراء محددة'], ['account', 'دفعة على الحساب (الأقدم أولا)']]); pm.querySelector('select').addEventListener('change', function () { ctx.refresh(); }); g.appendChild(pm);
                if (ui.pM === 'invoice') { if (!find(oi, ui.pP)) ui.pP = oi.length ? oi[0].id : ''; g.appendChild(oi.length ? U.select(ui, 'pP', 'الفاتورة', oi.map(function (q) { return [q.id, q.id + ' · متبقي ' + FM(S.po.outFc(q)) + ' ' + q.currency]; })) : U.note('لا توجد فواتير مفتوحة.')); }
                var cur = ui.pM === 'invoice' && find(oi, ui.pP) ? find(oi, ui.pP).currency : 'SAR';
                pOpts = function () { return { bank: ui.pBk, kind: 'supplier', supplier: ui.pS, mode: ui.pM, po: ui.pP, cur: cur, amount: num(ui.pA), alloc: 'oldest' }; };
                g.appendChild(U.field(ui, 'pA', 'المبلغ (' + cur + ')' + (ui.pM === 'invoice' ? ' فارغ = كامل المتبقي' : '')));
                g.appendChild(U.note('للتوزيع اليدوي وسعر الصرف وأرصدة الموردين استخدم تبويب المشتريات والمدفوعات > سداد الموردين. هذا السند يُسجَّل بالتوزيع التلقائي.'));
            }
        } else if (ui.pK === 'labor') { g.appendChild(U.note('المصنعية المستحقة 2102: ' + FM(-acc.bal(s.book, '2102').s) + ' ريال')); g.appendChild(U.field(ui, 'pA', 'المبلغ (ريال)')); pOpts = function () { return { bank: ui.pBk, kind: 'labor', amount: num(ui.pA) }; }; }
        else { if (ui.pD == null) ui.pD = ''; g.appendChild(U.field(ui, 'pD', 'البيان', { text: true, ph: 'مثال: إيجار' })); g.appendChild(U.note('المبلغ قبل الضريبة والمصروف يُسجَّل بالصافي. إن دفعت ضريبة اكتبها في الخانة الاختيارية فتُرحَّل إلى 1301 ضريبة مدخلات قابلة للاسترداد؛ وإن تركتها فارغة فلا ضريبة ولا احتساب تلقائي.')); g.appendChild(U.field(ui, 'pA', 'المبلغ قبل الضريبة (ريال)')); g.appendChild(U.field(ui, 'pVt', 'ضريبة المدخلات المدفوعة (اختياري)')); pOpts = function () { return { bank: ui.pBk, kind: 'expense', desc: ui.pD, amount: num(ui.pA), vat: num(ui.pVt) }; }; }
        if (pOpts) { g.appendChild(S.ops.tr.bankSel(ui, 'pBk', s, 'ادفع من (الصندوق أو البنك)')); g.appendChild(gb); g.appendChild(U.btn(S.ops.dr.on(s) ? 'احفظ سند الصرف كقيد أولي' : 'سجّل سند الصرف', function () { var r = S.ops.dr.submit(s, 'pv', pOpts()); if (r.error) { U.setMsg(gb, r.error, true); return; } ui.pA = ''; ui._vc = { t: r.draft ? S.ops.dr.msgDraft(r, 'سند الصرف') : 'سُجّل ' + r.result.pv.id + ': ' + r.result.pv.text + '.' }; ctx.refresh(); })); }
        sec.appendChild(g);
        // ---- سجل السندات ----
        var doc = h('div', { class: 'vc-doc' });
        doc.appendChild(h('h3', { class: 'gs-sub' }, 'سجل السندات'));
        var all = [];
        p.rv.forEach(function (r) { all.push({ id: r.id, date: r.date, type: r.type === 'rv' ? 'سند قبض' : r.type === 'apply' ? 'تسوية رصيد عميل' : 'رد رصيد عميل', det: r.custName + (r.type === 'rv' ? (r.mode === 'invoice' ? ' · ' + r.allocs[0].inv : ' · على الحساب (' + (r.method === 'oldest' ? 'الأقدم أولا' : r.method === 'manual' ? 'يدوي' : 'بلا توزيع') + ')') + (r.adv ? ' · رصيد ' + FM(r.adv.amt) : '') : r.type === 'apply' ? ' · ' + r.from + ' ← ' + r.inv : ' · من ' + r.from), amt: r.amount, rev: r.reversed, rdate: r.rdate, kind: 'rv' }); });
        p.pv.forEach(function (r) { all.push({ id: r.id, date: r.date, type: 'سند صرف', det: r.text, amt: r.amount, rev: r.reversed, rdate: r.rdate, kind: 'pv' }); });
        all.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.id < b.id ? -1 : 1); });
        doc.appendChild(all.length ? h('table', { class: 'rpt-t' }, TH(['السند', 'التاريخ', 'النوع', 'التفاصيل', 'المبلغ بالريال', 'الحالة']), h('tbody', null, all.map(function (x) { return h('tr', null, T(x.id), T(x.date), T(x.type), T(x.det), T(FM(x.amt), 'n'), T(x.rev ? 'معكوس بتاريخ ' + x.rdate : 'نافذ')); }))) : U.note('لا توجد سندات بعد.'));
        sec.appendChild(doc); sec.appendChild(U.exportBtn(function () { return doc; }, 'سجل السندات'));
        all.filter(function (x) { return !x.rev; }).forEach(function (x) { sec.appendChild(U.btn('اعكس ' + x.id + ' بقيد عكسي', function () { var r = x.kind === 'rv' ? reverseRV(s, x.id) : reversePV(s, x.id); ui._vc = r.error ? { t: r.error, bad: true } : { t: 'عُكس ' + x.id + ' بقيد عكسي.' }; ctx.refresh(); }, 'secondary')); });
        // ---- كشف حساب العميل ----
        if (cl.length) {
            if (!find(cl, ui.vSC)) ui.vSC = cl[0].id; var sc = S.ops.pt.custCombo(ctx, s, ui, 'vSC', 'كشف حساب العميل', function () { ctx.refresh(); }, null, true); sec.appendChild(h('h3', { class: 'gs-sub' }, 'كشف حساب العميل')); sec.appendChild(sc);
            sec.appendChild(U.liveQ(ui, 'vst', ['vSC'], function () {
            var sd = h('div', { class: 'vc-doc rpt-doc' }), c0 = find(cl, ui.vSC), stt = statement(s, ui.vSC), sl = s.inv.seller || {};
            sd.appendChild(h('h2', { class: 'rpt-title' }, sl.name || ''));
            sd.appendChild(h('p', { class: 'rpt-meta' }, 'الرقم الضريبي: ' + (sl.vat || '') + (sl.crn ? ' · السجل التجاري: ' + sl.crn : '') + (sl.addr ? ' · ' + sl.addr : '')));
            sd.appendChild(h('h4', { class: 'gs-h' }, 'كشف حساب العميل ' + c0.name));
            sd.appendChild(h('p', { class: 'rpt-meta' }, 'رقم العميل: ' + (S.ops.pt ? S.ops.pt.cCode(c0) : c0.id) + ' · العميل: ' + c0.name + (c0.phone ? ' · جوال: ' + c0.phone : '') + (c0.addr ? ' · ' + c0.addr : '') + (c0.vat ? ' · الرقم الضريبي: ' + c0.vat : '') + ' · كما في تاريخ ' + s.inv.date + ' · المستندات المرحّلة فقط (الأولية لا تظهر حتى ترحيلها)'));
            sd.appendChild(h('table', { class: 'rpt-t' }, TH(['التاريخ', 'المستند', 'البيان', 'مدين', 'دائن', 'الرصيد']), h('tbody', null, stt.rows.map(function (e) { return h('tr', null, T(e.date), T(e.doc), T(e.text), T(e.dr ? FM(e.dr) : '', 'n'), T(e.cr ? FM(e.cr) : '', 'n'), T(FM(e.bal), 'n')); }))));
            sd.appendChild(U.note('الرصيد الموجب مستحق على العميل. رصيد دفعاته المقدمة غير المسوّاة: ' + FM(advOf(s, ui.vSC)) + ' ريال (حـ/ 2302).'));
            sd.appendChild(U.note('الرصيد النهائي المستحق على العميل: ' + FM(stt.closing) + ' ريال.')); return h('div', null, sd, printDoc(sd), U.exportBtn(function () { return sd; }, 'كشف حساب ' + c0.name)); }));
        }
        // ---- أعمار الذمم ----
        var ag = aging(s), ad = h('div', { class: 'vc-doc rpt-doc' }); ad.appendChild(h('h2', { class: 'rpt-title' }, (s.inv.seller || {}).name || '')); ad.appendChild(h('h3', { class: 'gs-sub' }, 'أعمار الذمم المدينة بتاريخ ' + s.inv.date));
        var tot = [0, 0, 0, 0], tt = 0, ta = 0;
        var rows = ag.map(function (r) { r.b.forEach(function (x, i) { tot[i] = r2(tot[i] + x); }); tt = r2(tt + r.total); ta = r2(ta + r.adv); return h('tr', null, T((S.ops.pt ? S.ops.pt.cCode(r.cust) + ' · ' : '') + r.cust.name), r.b.map(function (x) { return T(x ? FM(x) : '', 'n'); }), T(FM(r.total), 'n'), T(r.adv ? FM(r.adv) : '', 'n')); });
        rows.push(h('tr', { class: 'rpt-total' }, T('الإجمالي'), tot.map(function (x) { return T(FM(x), 'n'); }), T(FM(tt), 'n'), T(FM(ta), 'n')));
        ad.appendChild(ag.length ? h('table', { class: 'rpt-t' }, TH(['العميل'].concat(BUCKETS.map(function (b) { return b[0]; })).concat(['إجمالي المستحق', 'دفعات مقدمة للعميل'])), h('tbody', null, rows)) : U.note('لا توجد ذمم مدينة.'));
        ad.appendChild(U.note('العمر من تاريخ الفاتورة حتى تاريخ اليوم في المحاكي. للفواتير الآجلة فقط.'));
        ag.forEach(function (r) { r.inv.forEach(function (v) { }); });
        sec.appendChild(ad); sec.appendChild(printDoc(ad)); sec.appendChild(U.exportBtn(function () { return ad; }, 'أعمار الذمم المدينة'));
        checks(s).forEach(function (c) { sec.appendChild(U.check(c.ok, [c.ok ? 'متطابق: ' : 'غير متطابق: ', c.label])); });
        return sec;
    }
    S.ops = S.ops || {};
    S.ops.v = { advVatBox: advVatBox, advMode: advMode, advOf: advOf, takeAdv: takeAdv, giveAdv: giveAdv, tab: tab, receipt: receipt, planRV: planRV, applyAdvance: applyAdvance, refundAdvance: refundAdvance, reverseRV: reverseRV, payment: payment, reversePV: reversePV, statement: statement, aging: aging, checks: checks, collectHook: collectHook, advOf: advOf, openInv: openInv, st: st };
})();
