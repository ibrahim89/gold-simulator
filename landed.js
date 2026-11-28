/*
 * landed.js: شاشة تحميل البضاعة بتكلفة الجمارك وأتعاب التخليص (التكلفة الواصلة Landed Cost).
 * تختار شحنة مستلمة (فاتورة شراء PI-xxx صادرة من أمر شراء، po.js) وتُدخل: رسوم جمركية، أتعاب تخليص، تكاليف أخرى (ميناء ونقل)،
 * وضريبة الاستيراد المدفوعة في الجمارك (اختياري). تُوزَّع التكاليف على أسطر الشحنة بالقيمة (الافتراضي) أو بالوزن/الكمية، والسطر الأخير يأخذ فرق التقريب فيطابق المجموع تماما.
 * القيد:  مدين 1201 (ذهب) أو 1205 (أحجار) بالتكلفة الموزَّعة، بلا تغيير في الوزن فيتحدث متوسط التكلفة
 *         مدين 1301 ضريبة مدخلات (ضريبة أتعاب التخليص والتكاليف المحلية، وضريبة الاستيراد المدفوعة في الجمارك) - لا تُرسمل
 *         دائن 1101 النقدية والبنوك أو 2101 الموردون.
 * ضريبة الاستيراد المدفوعة في الجمارك قابلة للاسترداد: تذهب إلى 1301 وتظهر في خانة 8 من إقرار الضريبة، ولا تدخل تكلفة المخزون.
 * لا تُقبل على شحنة طُبّق عليها الاحتساب العكسي (الأحجار والألماس) ولا على ذهب المورد المحلي، منعا لتكرار الضريبة.
 * الرسوم الجمركية بلا ضريبة. أتعاب التخليص والتكاليف المحلية الأخرى بضريبة مدخلات بحسب نسبة المصروفات (15%).
 * كود مفتوح المصدر وحر الاستخدام والتعديل.
 */
(function () {
    'use strict';
    var S = window.Sim, acc = S.acc, U = S.ui, r2 = acc.r2, r4 = acc.r4, h = U.h, N = U.N, M = U.M, num = U.num;
    var METHODS = [['value', 'بالقيمة (الافتراضي)'], ['qty', 'بالوزن / الكمية']];
    function pad(n) { var s = String(n); while (s.length < 3) s = '0' + s; return s; }
    function st(s) {
        if (!s.inv.lc) s.inv.lc = { list: [], seq: 0 };
        if (!s.inv.imp) s.inv.imp = [];
        return s.inv.lc;
    }
    // كل الشحنات المستلمة (فواتير الشراء) من أوامر الشراء
    function shipments(s) {
        var out = [];
        S.po.st(s).list.forEach(function (po) { po.receipts.forEach(function (r) { if (r.reversed) return; out.push({ po: po, r: r, id: r.id }); }); });
        return out;
    }
    function findShip(s, id) { var a = shipments(s); for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i]; return null; }
    // ما أُضيف سابقا على أسطر الشحنة من تكاليف جمركية
    function added(s, id, li) { var t = 0; st(s).list.forEach(function (d) { if (d.pi === id) d.rows.forEach(function (x) { if (x.li === li) t += x.alloc; }); }); return r2(t); }
    function allocate(total, weights) {
        var sum = 0, out = [], used = 0; weights.forEach(function (w) { sum += w; });
        weights.forEach(function (w, i) { var a = i === weights.length - 1 ? r2(total - used) : (sum > 0 ? r2(total * w / sum) : 0); out.push(a); used = r2(used + a); });
        return out;
    }
    function calc(s, o) {
        var sh = findShip(s, o.pi); if (!sh) return { error: 'اختر الشحنة.' };
        var method = o.method === 'qty' ? 'qty' : 'value', duty = r2(o.duty || 0), broker = r2(o.broker || 0), other = r2(o.other || 0), freight = r2(o.freight || 0), bV = r2(Math.max(0, num(o.brokerVat))), oV = r2(Math.max(0, num(o.otherVat))), fV = r2(Math.max(0, num(o.freightVatAmt))), fvat = fV > 0 ? 'std' : 'zero';
        if (bV > broker + 0.005) return { error: 'ضريبة أتعاب التخليص أكبر من الأتعاب نفسها. اكتب الضريبة المدفوعة فعلا.' };
        if (oV > other + 0.005) return { error: 'ضريبة التكاليف الأخرى أكبر من التكاليف نفسها. اكتب الضريبة المدفوعة فعلا.' };
        if (fV > freight + 0.005) return { error: 'ضريبة الشحن أكبر من الشحن نفسه. اكتب الضريبة المدفوعة فعلا.' };
        var rows = sh.r.rows, cap = r2(duty + broker + other + freight);
        var w = rows.map(function (x) { return method === 'qty' ? x.qty : x.landed + added(s, o.pi, x.li); });
        var al = allocate(cap, w);
        var out = rows.map(function (x, i) {
            var before = r2(x.landed + added(s, o.pi, x.li)), after = r2(before + al[i]);
            var unitB = sh.po.kind === 'gold' ? before / (x.qty * x.karat / 24) : before / x.qty, unitA = sh.po.kind === 'gold' ? after / (x.qty * x.karat / 24) : after / x.qty;
            return { li: x.li, desc: x.desc, qty: x.qty, before: before, alloc: al[i], after: after, unitB: unitB, unitA: unitA };
        });
        var local = r2((bV > 0 ? broker : 0) + (oV > 0 ? other : 0) + (fV > 0 ? freight : 0)), localVat = r2(bV + oV + fV);
        var imBase = r2(sh.r.landed + sh.r.rows.reduce(function (t, x) { return t + added(s, o.pi, x.li); }, 0) + duty);
        var autoImp = s.settings.importVat && sh.po.origin === 'foreign' && sh.po.kind === 'gold' ? r2(imBase * s.settings.vat / 100) : 0;
        var imVat = !s.settings.importVat ? 0 : (o.impVat != null && o.impVat !== '' ? r2(o.impVat) : autoImp); // بدون تفعيل المفتاح: لا ضريبة استيراد
        return { sh: sh, rows: out, method: method, duty: duty, broker: broker, other: other, freight: freight, freightVat: fvat, brokerVat: bV, otherVat: oV, freightVatAmt: fV, cap: cap, local: local, localVat: localVat, imBase: imBase, imVat: imVat, autoImp: autoImp, total: r2(cap + localVat + imVat) };
    }
    function post(s, o) {
        var c = calc(s, o); if (c.error) return c;
        if (!(c.cap > 0) && !(c.imVat > 0)) return { error: 'اكتب رسوما جمركية أو أتعاب تخليص أو تكلفة أخرى أكبر من صفر.' };
        if (o.duty < 0 || o.broker < 0 || o.other < 0 || o.freight < 0) return { error: 'المبالغ لا تكون سالبة.' };
        if (c.imVat > 0 && !(c.sh.po.origin === 'foreign' && c.sh.po.kind === 'gold')) return { error: c.sh.po.kind === 'stones' ? 'هذه الشحنة محتسبة بالاحتساب العكسي (ألماس وأحجار)، فلا تُسجَّل عليها ضريبة استيراد من الجمارك لأن الضريبة تتكرر.' : 'هذه شحنة من مورد محلي ضريبتها في فاتورة المورد. ضريبة الاستيراد للشحنات الأجنبية فقط.' };
        var pay = o.pay === 'payable' ? '2101' : '1101';
        if (pay === '1101' && c.total > acc.bal(s.book, '1101').s + 0.005) return { error: 'رصيد النقدية والبنوك لا يكفي لسداد ' + c.total.toFixed(2) + ' ريال. اختر "على حساب الموردين" أو قلل المبلغ.' };
        var inv = c.sh.po.kind === 'gold' ? '1201' : '1205', L = [];
        c.rows.forEach(function (x) { if (x.alloc !== 0) L.push({ a: inv, w: 0, s: x.alloc }); });
        if (c.localVat + c.imVat > 0) L.push({ a: '1301', w: 0, s: r2(c.localVat + c.imVat) });
        L.push({ a: pay, w: 0, s: -c.total });
        var p = st(s); p.seq += 1; var id = 'LC-' + pad(p.seq);
        acc.post(s.book, 'تكلفة واصلة على الشحنة ' + c.sh.id + ' (' + c.sh.po.id + '): جمارك ' + c.duty.toFixed(2) + '، تخليص ' + c.broker.toFixed(2) + '، أخرى ' + c.other.toFixed(2) + (c.freight ? '، شحن دولي ' + c.freight.toFixed(2) + (c.freightVat === 'std' ? ' (بضريبة)' : ' (بلا ضريبة)') : '') + (c.imVat ? '، ضريبة استيراد ' + c.imVat.toFixed(2) : '') + ' · ' + id, id, L);
        if (c.localVat > 0) S.inv.logInput(s, id, 'أتعاب تخليص وتكاليف أخرى على الشحنة ' + c.sh.id, c.local, c.localVat, 'exp');
        if (c.imVat > 0) s.inv.imp.push({ ref: id, label: 'ضريبة استيراد مدفوعة في الجمارك على ' + c.sh.id, base: c.imBase, vat: c.imVat });
        p.list.push({ id: id, pi: c.sh.id, po: c.sh.po.id, date: s.inv.date, method: c.method, duty: c.duty, broker: c.broker, other: c.other, freight: c.freight, freightVat: c.freightVat, brokerVat: c.brokerVat, otherVat: c.otherVat, freightVatAmt: c.freightVatAmt, otherLabel: o.otherLabel || '', localVat: c.localVat, imVat: c.imVat, pay: pay, rows: c.rows, cap: c.cap, total: c.total });
        return { doc: p.list[p.list.length - 1], calc: c };
    }
    function checks(s) {
        var p = st(s), bad = 0; p.list.forEach(function (d) { var t = 0; d.rows.forEach(function (x) { t += x.alloc; }); if (Math.abs(t - d.cap) > 0.005) bad++; });
        return [{ label: 'مجموع التكاليف الموزَّعة على أسطر الشحنات مقابل المبالغ المدخلة (عدد المستندات المختلفة)', a: bad, b: 0, ok: bad === 0 }];
    }

    function tab(ctx, s) {
        var ui = ctx.ui, p = st(s), sec = U.section('التكلفة الواصلة (جمارك وتخليص)'), ships = shipments(s);
        if (ui._lc) { sec.appendChild(h('div', { class: 'gs-msg ' + (ui._lc.bad ? 'gs-err' : 'gs-ok'), role: 'status' }, ui._lc.t)); ui._lc = null; }
        sec.appendChild(U.note('حمّل على شحنة مستلمة رسوم الجمارك وأتعاب التخليص وأي تكاليف أخرى. تُوزَّع على أسطر الشحنة وتدخل تكلفة المخزون (يتحدث متوسط التكلفة). ضريبة الاستيراد المدفوعة في الجمارك قابلة للاسترداد: تذهب إلى 1301 ولا تُرسمل. الرسوم الجمركية بلا ضريبة. المبالغ تُدخل قبل الضريبة وتُرسمل بصافيها فقط في تكلفة المخزون. بجانب كل مبلغ خانة اختيارية للضريبة المدفوعة عليه: إن كتبتها تُسجَّل في 1301 ضريبة مدخلات قابلة للاسترداد ولا تدخل التكلفة ولا المصروف، وإن تركتها فارغة فلا ضريبة ولا احتساب تلقائي.'));
        var f = h('div', { class: 'gs-form' }), box = U.msgBox();
        if (!ships.length) f.appendChild(U.note('لا توجد شحنات مستلمة. أنشئ أمر شراء وسجّل استلامه من تبويب أوامر الشراء أولا.'));
        else {
            if (!findShip(s, ui.lP)) ui.lP = ships[ships.length - 1].id;
            ['lD', 'lB', 'lO', 'lV', 'lT', 'lF', 'lBV', 'lOV', 'lFVt'].forEach(function (k) { if (ui[k] == null) ui[k] = ''; }); if (!ui.lFV) ui.lFV = 'zero';
            if (!ui.lM) ui.lM = 'value'; if (!ui.lY) ui.lY = 'cash';
            var sel = U.select(ui, 'lP', 'الشحنة (فاتورة الشراء)', ships.map(function (x) { return [x.id, x.id + ' · ' + x.po.id + ' · ' + x.po.supplier + ' · ' + M(x.r.landed).textContent]; }));
            sel.querySelector('select').addEventListener('change', function () { ctx.refresh(); });
            f.appendChild(sel);
            f.appendChild(U.field(ui, 'lD', 'الرسوم الجمركية (بلا ضريبة)'));
            f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'lB', 'أتعاب التخليص الجمركي (قبل الضريبة)'), U.field(ui, 'lBV', 'ضريبة مدخلات مدفوعة على الأتعاب (اختياري، فارغ = لا ضريبة)')));
            f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'lF', 'شحن دولي (أجور الشحن من الخارج) قبل الضريبة'), U.field(ui, 'lFVt', 'ضريبة مدخلات مدفوعة على الشحن (اختياري)')));
            f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'lO', 'تكاليف أخرى (ميناء، نقل، تأمين محلي) قبل الضريبة'), U.field(ui, 'lOV', 'ضريبة مدخلات مدفوعة على التكاليف الأخرى (اختياري)')));
            f.appendChild(U.field(ui, 'lT', 'وصف التكاليف الأخرى (اختياري)', { text: true }));
            f.appendChild(!s.settings.importVat ? U.note('لا ضريبة استيراد على المشتريات الأجنبية (الإعداد الحالي). يمكن تفعيلها من الإعدادات. لا تُحتسب أي ضريبة تلقائيا على أتعاب التخليص والشحن والتكاليف الأخرى: اكتب الضريبة المدفوعة فعلا في خانتها الاختيارية، فتذهب إلى 1301 ضريبة مدخلات قابلة للاسترداد وتبقى التكلفة بالصافي.') : U.field(ui, 'lV', 'ضريبة الاستيراد المدفوعة في الجمارك (فارغ = نسبة الضريبة على قيمة الشحنة مع الرسوم، للذهب المستورد فقط)'));
            f.appendChild(S.ops.tr.bankSel(ui, 'lBk', s, 'الدفع من (الصندوق أو البنك) عند السداد نقدا أو بنك'));
            f.appendChild(h('div', { class: 'gs-pair' }, U.select(ui, 'lM', 'طريقة التوزيع على الأسطر', METHODS), U.select(ui, 'lY', 'السداد', [['cash', 'نقدا أو بنك (1101)'], ['payable', 'على حساب الموردين (2101)']])));
            f.appendChild(U.live(function () {
                var c = calc(s, { pi: ui.lP, method: ui.lM, duty: num(ui.lD), broker: num(ui.lB), other: num(ui.lO), freight: num(ui.lF), freightVatAmt: num(ui.lFVt), brokerVat: num(ui.lBV), otherVat: num(ui.lOV), impVat: ui.lV }); if (c.error) return U.note(c.error);
                var out = [];
                c.rows.forEach(function (x) { out.push(h('div', { class: 'gs-row gs-col' }, h('span', null, 'سطر ', String(x.li + 1), ' · ', x.desc, ' · ', N(x.qty, 3)), h('span', null, 'قبل ', M(x.before), ' + موزَّع ', M(x.alloc), ' = بعد ', h('strong', null, M(x.after)), ' · للوحدة ', N(x.unitB, 2), ' ← ', N(x.unitA, 2)))); });
                out.push(h('div', { class: 'gs-rows' }, U.row('مدين مخزون: تكلفة مرسملة بالصافي بلا ضريبة (جمارك + تخليص + شحن دولي + أخرى)', M(c.cap)), U.row('مدين 1301: ضريبة مدخلات قابلة للاسترداد على التخليص والأخرى (ليست تكلفة)', M(c.localVat)), U.row('ضريبة الاستيراد المدفوعة في الجمارك (1301، لا تُرسمل)', M(c.imVat)), U.row('دائن 1101 أو 2101: إجمالي المدفوع / المستحق (التكلفة الصافية + الضريبة)', M(c.total))));
                if (c.sh.po.kind === 'stones') out.push(U.note('شحنة أحجار بالاحتساب العكسي: لا ضريبة استيراد في الجمارك.'));
                return h('div', null, out);
            }));
            f.appendChild(box);
            f.appendChild(U.btn('حمّل التكلفة على المخزون وارحّل القيد', function () {
                if (ui.lY !== 'payable') { var cc = calc(s, { pi: ui.lP, method: ui.lM, duty: num(ui.lD), broker: num(ui.lB), other: num(ui.lO), freight: num(ui.lF), freightVatAmt: num(ui.lFVt), brokerVat: num(ui.lBV), otherVat: num(ui.lOV), impVat: ui.lV }); if (!cc.error && cc.total > S.ops.tr.bal(s, ui.lBk || 'T1') + 0.005) { U.setMsg(box, 'رصيد الحساب المختار لا يكفي لدفع ' + cc.total.toFixed(2) + ' ريال. اختر حسابا آخر أو حوّل إليه أولا.', true); return; } }
                var n0 = s.book.je.length, r = post(s, { pi: ui.lP, method: ui.lM, duty: num(ui.lD), broker: num(ui.lB), other: num(ui.lO), freight: num(ui.lF), freightVatAmt: num(ui.lFVt), brokerVat: num(ui.lBV), otherVat: num(ui.lOV), otherLabel: ui.lT, impVat: ui.lV, pay: ui.lY === 'payable' ? 'payable' : 'cash' });
                if (r.error) { U.setMsg(box, r.error, true); return; }
                if (ui.lY !== 'payable') S.ops.tr.tagFrom(s, n0, ui.lBk || 'T1');
                ['lD', 'lB', 'lO', 'lV', 'lT', 'lF', 'lBV', 'lOV', 'lFVt'].forEach(function (k) { ui[k] = ''; });
                ui._lc = { t: 'رُحِّل ' + r.doc.id + ' على الشحنة ' + r.doc.pi + ': تكلفة مرسملة ' + r.doc.cap.toFixed(2) + ' ريال، وإجمالي المدفوع ' + r.doc.total.toFixed(2) + ' ريال.' }; ctx.refresh();
            }));
        }
        sec.appendChild(f);
        checks(s).forEach(function (r) { sec.appendChild(U.check(r.ok, [r.ok ? 'متطابق: ' : 'غير متطابق: ', r.label])); });
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'مستندات التكلفة الواصلة (' + p.list.length + ')'));
        p.list.slice().reverse().forEach(function (d) {
            var b = h('div', { class: 'gs-wo' });
            b.appendChild(h('div', { class: 'gs-wo-head static' }, h('span', { class: 'gs-wo-title' }, h('strong', null, d.id), ' على ', d.pi, ' (', d.po, ')'), h('span', { class: 'gs-wo-meta' }, h('bdi', null, d.date), ' · جمارك ', M(d.duty), ' · تخليص ', M(d.broker), ' · أخرى ', M(d.other), d.freight ? [' · شحن دولي ', M(d.freight), d.freightVat === 'std' ? ' (بضريبة)' : ' (0%)'] : '', d.imVat ? [' · ضريبة استيراد ', M(d.imVat)] : '', ' · ', d.method === 'qty' ? 'توزيع بالوزن/الكمية' : 'توزيع بالقيمة')));
            d.rows.forEach(function (x) { b.appendChild(h('div', { class: 'gs-row gs-col' }, h('span', null, 'سطر ', String(x.li + 1), ' · ', x.desc), h('span', null, M(x.before), ' + ', M(x.alloc), ' = ', M(x.after)))); });
            sec.appendChild(b);
        });
        return sec;
    }
    S.lc = { shipments: shipments, calc: calc, post: post, checks: checks, tab: tab, st: st };
})();
