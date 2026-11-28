/*
 * reports.js: تقارير المشتريات القابلة للطباعة (عربي من اليمين لليسار):
 *   1) أوامر الشراء الخارجية (الأجنبية): المورد والتاريخ والأصناف والكميات والمبالغ والشحن والخصم والحالة.
 *   2) مصاريف المشتريات الخارجية: الشحن والجمارك وأتعاب التخليص والتكاليف الأخرى لكل شحنة مع توزيعها على الأسطر.
 *   3) المشتريات المحلية: أوامر الشراء المحلية وفواتير الشراء الصادرة منها بالمورد والتاريخ والكميات والمبالغ وضريبة المدخلات والخصم والحالة.
 * المرشحات: من تاريخ وإلى تاريخ (بصيغة 2026-11-28)، المورد، الحالة. زر الطباعة يطبع التقرير وحده (انظر @media print في style.css).
 * التقارير تعتمد على po.js و landed.js. كود مفتوح المصدر وحر الاستخدام والتعديل.
 */
(function () {
    'use strict';
    var S = window.Sim, U = S.ui, acc = S.acc, r2 = acc.r2, h = U.h, N = U.N, FM = function (x, d) { return Number(x).toLocaleString('en-US', { minimumFractionDigits: d == null ? 0 : d, maximumFractionDigits: d == null ? 3 : d }); }, M = U.M;
    var TYPES = [['f', 'أوامر الشراء الخارجية'], ['x', 'مصاريف المشتريات الخارجية (شحن وجمارك وتخليص)'], ['d', 'المشتريات المحلية'], ['s', 'كشف حساب المورد']];
    var STATUS = [['all', 'كل الحالات'], ['open', 'مفتوح'], ['partial', 'مستلم جزئيا'], ['closed', 'مغلق'], ['cancelled', 'ملغى']];
    function inRange(d, from, to) { d = String(d || ''); return (!from || d >= from) && (!to || d <= to); }
    function th(cols) { return h('thead', null, h('tr', null, cols.map(function (c) { return h('th', null, c); }))); }
    function td(v, cls) { return h('td', { class: cls || '' }, v); }
    function tot(label, span, vals) { return h('tr', { class: 'rpt-total' }, [h('td', { colspan: String(span) }, label)].concat(vals.map(function (v) { return td(v, 'n'); }))); }
    function items(po) { return po.lines.map(function (l) { return l.desc + ' × ' + FM(l.qty, 3) + (po.kind === 'gold' ? ' جم' : ''); }).join('، '); }
    function poFilter(s, o, origin) {
        return S.po.st(s).list.filter(function (po) {
            if (origin && (po.origin === 'foreign') !== (origin === 'foreign')) return false;
            if (!inRange(po.date, o.from, o.to)) return false;
            if (o.sup && o.sup !== 'all' && po.supplier !== o.sup) return false;
            if (o.status && o.status !== 'all' && S.po.status(po) !== o.status) return false;
            return true;
        });
    }
    function poValue(po) { var t = 0; po.lines.forEach(function (l) { t += po.kind === 'gold' ? l.qty * l.karat / 24 * l.price : l.qty * l.price; }); return r2(t); }

    // 1) أوامر الشراء الخارجية
    function repForeign(s, o) {
        var list = poFilter(s, o, 'foreign'), rows = [], T = { v: 0, sh: 0, di: 0, b: 0 };
        list.forEach(function (po) {
            var billed = 0; po.receipts.forEach(function (r) { if (r.reversed) return; billed += r.landed; });
            T.v += poValue(po); T.sh += po.ship; T.di += po.disc; T.b += billed;
            rows.push(h('tr', null, td(po.id), td(po.date), td(po.supplier), td(po.kind === 'gold' ? 'ذهب مستورد' : 'أحجار وألماس'), td(items(po)), td(FM(poValue(po), 2) + ' ' + po.currency, 'n'), td(FM(po.ship, 2), 'n'), td(FM(po.disc, 2), 'n'), td(M(r2(billed)), 'n'), td(S.po.STATUS[S.po.status(po)] + (S.po.late(s, po) ? ' · متأخر' : ''))));
        });
        if (!rows.length) return h('p', { class: 'gs-note' }, 'لا توجد أوامر شراء خارجية بهذه المرشحات.');
        return h('table', { class: 'rpt-t' }, th(['الأمر', 'التاريخ', 'المورد', 'النوع', 'الأصناف والكميات', 'القيمة المتوقعة (بعملة الأمر)', 'الشحن (بعملة الأمر)', 'الخصم (بعملة الأمر)', 'المستلم بفواتير الشراء (واصل بالريال)', 'الحالة']), h('tbody', null, rows, tot('الإجمالي بالريال للمستلم (' + list.length + ' أمر، القيم بعملات مختلفة)', 5, ['', '', '', M(r2(T.b))].concat([''])))); 
    }
    // 2) مصاريف المشتريات الخارجية لكل شحنة
    function repExpenses(s, o) {
        var ships = S.lc.shipments(s).filter(function (x) { return x.po.origin === 'foreign' && (!o.sup || o.sup === 'all' || x.po.supplier === o.sup); });
        var rows = [], T = { sh: 0, di: 0, du: 0, br: 0, ot: 0, fr: 0, iv: 0, cap: 0 }, n = 0, detail = [];
        ships.forEach(function (x) {
            var inR = inRange(x.r.date, o.from, o.to), docs = S.lc.st(s).list.filter(function (d) { return d.pi === x.id && inRange(d.date, o.from, o.to); });
            if (!inR && !docs.length) return;
            var sh = inR ? x.r.ship : 0, di = inR ? x.r.disc : 0, du = 0, br = 0, ot = 0, iv = 0, fr = 0;
            docs.forEach(function (d) { du += d.duty; br += d.broker; ot += d.other; fr += d.freight || 0; iv += d.imVat; });
            var cap = r2(sh - di + du + br + ot + fr);
            T.sh += sh; T.di += di; T.du += du; T.br += br; T.ot += ot; T.fr += fr; T.iv += iv; T.cap += cap; n++;
            rows.push(h('tr', null, td(x.id), td(x.po.id), td(x.r.date), td(x.po.supplier), td(M(sh), 'n'), td(M(di), 'n'), td(M(r2(du)), 'n'), td(M(r2(br)), 'n'), td(M(r2(fr)), 'n'), td(M(r2(ot)), 'n'), td(M(r2(cap)), 'n'), td(M(r2(iv)), 'n')));
            docs.forEach(function (d) {
                d.rows.forEach(function (l) { detail.push(h('tr', null, td(x.id + ' / ' + d.id), td(d.date), td('سطر ' + (l.li + 1) + ': ' + l.desc), td(d.method === 'qty' ? 'بالوزن/الكمية' : 'بالقيمة'), td(M(l.before), 'n'), td(M(l.alloc), 'n'), td(M(l.after), 'n'))); });
            });
        });
        if (!rows.length) return h('p', { class: 'gs-note' }, 'لا توجد مصاريف مشتريات خارجية بهذه المرشحات.');
        var out = [h('table', { class: 'rpt-t' }, th(['الشحنة', 'الأمر', 'تاريخ الاستلام', 'المورد', 'الشحن', 'الخصم (−)', 'رسوم جمركية', 'أتعاب تخليص', 'شحن دولي إضافي (0%)', 'تكاليف أخرى', 'المرسمل في المخزون', 'ضريبة استيراد (لا تُرسمل)']), h('tbody', null, rows, tot('الإجمالي (' + n + ' شحنة)', 4, [M(r2(T.sh)), M(r2(T.di)), M(r2(T.du)), M(r2(T.br)), M(r2(T.fr)), M(r2(T.ot)), M(r2(T.cap)), M(r2(T.iv))])))];
        if (detail.length) out.push(h('h4', { class: 'gs-h' }, 'توزيع الجمارك والتخليص على أسطر الشحنات'), h('table', { class: 'rpt-t' }, th(['الشحنة / المستند', 'التاريخ', 'السطر', 'طريقة التوزيع', 'قبل', 'الموزَّع', 'بعد']), h('tbody', null, detail)));
        out.push(h('p', { class: 'gs-note' }, 'الشحن والخصم من فاتورة المورد (توزيعهما على الأسطر في فاتورة الشراء). المرسمل = الشحن − الخصم + الجمارك + التخليص + الأخرى قبل الضريبة. ضريبة أتعاب التخليص والتكاليف المحلية (15%) ضريبة مدخلات قابلة للاسترداد تُسجَّل في 1301 ولا تدخل التكلفة ولا تظهر هنا.'));
        return h('div', null, out);
    }
    // 3) المشتريات المحلية (أوامر محلية وفواتير الشراء الصادرة منها)
    function repDomestic(s, o) {
        var list = poFilter(s, o, 'domestic'), rows = [], inv = [], T = { v: 0, di: 0, b: 0, vat: 0, g: 0 };
        list.forEach(function (po) {
            var billed = 0; po.receipts.forEach(function (r) { if (r.reversed) return; billed += r.landed; });
            T.v += poValue(po);
            rows.push(h('tr', null, td(po.id), td(po.date), td(po.supplier), td(items(po)), td(M(poValue(po)), 'n'), td(M(po.ship), 'n'), td(M(po.disc), 'n'), td(S.po.STATUS[S.po.status(po)])));
            po.receipts.forEach(function (r) { if (r.reversed) return; T.b += r.landed; T.vat += r.vat; T.g += r.gross; T.di += r.disc; inv.push(h('tr', null, td(r.id), td(po.id), td(r.date), td(po.supplier), td(M(r.base), 'n'), td(M(r.ship), 'n'), td(M(r.disc), 'n'), td(M(r.landed), 'n'), td(M(r.vat), 'n'), td(M(r.gross), 'n'))); });
        });
        if (!rows.length) return h('p', { class: 'gs-note' }, 'لا توجد مشتريات محلية بهذه المرشحات.');
        return h('div', null, h('h4', { class: 'gs-h' }, 'أوامر الشراء المحلية'), h('table', { class: 'rpt-t' }, th(['الأمر', 'التاريخ', 'المورد', 'الأصناف والكميات', 'القيمة المتوقعة', 'الشحن', 'الخصم', 'الحالة']), h('tbody', null, rows, tot('الإجمالي (' + list.length + ' أمر)', 4, [M(r2(T.v))].concat(['', '', ''])))),
            h('h4', { class: 'gs-h' }, 'فواتير الشراء المحلية'), inv.length ? h('table', { class: 'rpt-t' }, th(['الفاتورة', 'الأمر', 'التاريخ', 'المورد', 'الأصناف', 'الشحن', 'الخصم', 'التكلفة قبل الضريبة', 'ضريبة المدخلات', 'الإجمالي']), h('tbody', null, inv, tot('الإجمالي', 6, [M(r2(T.di)), M(r2(T.b)), M(r2(T.vat)), M(r2(T.g))]))) : h('p', { class: 'gs-note' }, 'لم تصدر فواتير شراء بعد.'),
            h('p', { class: 'gs-note' }, 'المشتريات المباشرة من تبويب "المشتريات والمدفوعات" بلا أمر شراء لا تظهر هنا.'));
    }

    function tab(ctx, s) {
        var ui = ctx.ui, sec = U.section('تقارير المشتريات');
        ['rpF', 'rpT'].forEach(function (k) { if (ui[k] == null) ui[k] = ''; });
        if (!ui.rpY) ui.rpY = 'f'; if (!ui.rpS) ui.rpS = 'all'; if (!ui.rpU) ui.rpU = 'all';
        var sups = {}; S.po.st(s).list.forEach(function (po) { sups[po.supplier] = 1; });
        var filt = h('div', { class: 'gs-form rpt-noprint' });
        var ts = U.select(ui, 'rpY', 'التقرير', TYPES); ts.querySelector('select').addEventListener('change', function () { ctx.refresh(); });
        filt.appendChild(ts);
        filt.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'rpF', 'من تاريخ', { date: true }), U.field(ui, 'rpT', 'إلى تاريخ', { date: true }), U.combo(ui, 'rpU', 'المورد (ابحث بالاسم أو الرقم أو الجوال)', [['all', 'كل الموردين']].concat(Object.keys(sups).map(function (k) { return [k, (S.ops.pt ? S.ops.pt.sLabel(s, k) : k)]; })))));
        if (ui.rpY !== 'x' && ui.rpY !== 's') filt.appendChild(U.select(ui, 'rpS', 'الحالة', STATUS));
        if (ui.rpY === 's') { if (!ui.rpC) ui.rpC = 'auto'; filt.appendChild(U.select(ui, 'rpC', 'عملة الكشف', [['auto', 'عملة المورد (تلقائي) مع الريال'], ['ALL', 'بالريال فقط (كل المستندات)']].concat(Object.keys(S.po.CUR).map(function (k) { return [k, k + ' · ' + S.po.CUR[k][0] + ' مع الريال']; })))); }
        filt.appendChild(U.btn('طباعة التقرير', function () { window.print(); }));
        filt.appendChild(U.exportBtn(function () { return sec.querySelector('.rpt-doc'); }, TYPES.filter(function (t) { return t[0] === ui.rpY; })[0][1]));
        filt.appendChild(U.note('الطباعة تطبع التقرير وحده. إن لم تعمل الطباعة داخل الصفحة المستضافة فاستخدم نسخة المصدر على جهازك.'));
        sec.appendChild(filt);
        var doc = h('div', { class: 'rpt-doc' });
        sec.appendChild(U.liveQ(ui, 'rp', ['rpY', 'rpF', 'rpT', 'rpU', 'rpS', 'rpC'], function () {
            var o = { from: String(ui.rpF || '').trim(), to: String(ui.rpT || '').trim(), sup: ui.rpU, status: ui.rpS, cur: ui.rpC };
            var title = TYPES.filter(function (t) { return t[0] === ui.rpY; })[0][1];
            var meta = 'الفترة: ' + (o.from || 'من البداية') + ' إلى ' + (o.to || 'اليوم') + ' · المورد: ' + (o.sup === 'all' ? 'الكل' : o.sup) + (ui.rpY !== 'x' && ui.rpY !== 's' ? ' · الحالة: ' + STATUS.filter(function (x) { return x[0] === o.status; })[0][1] : '');
            var body = ui.rpY === 'f' ? repForeign(s, o) : ui.rpY === 'x' ? repExpenses(s, o) : ui.rpY === 'm' ? repMatch(s, o) : ui.rpY === 's' ? repStatement(s, o) : repDomestic(s, o);
            return h('div', { class: 'rpt-doc' }, h('h2', { class: 'rpt-title' }, title), h('p', { class: 'rpt-meta' }, s.inv.seller ? s.inv.seller.name : '', ' · ', meta), body);
        }));
        return sec;
    }
    // 4) مطابقة أمر الشراء مع فاتورة المورد
    function repMatch(s, o) {
        var rows = [], bad = 0;
        poFilter(s, o, null).forEach(function (po) {
            S.po.matching(s, po).forEach(function (x) {
                var flags = []; if (x.priceDiff) flags.push('فرق سعر'); if (x.rateDiff) flags.push('فرق سعر صرف'); if (x.closedShort) flags.push('أُغلق بنقص ' + FM(x.short, 3)); if (!flags.length && x.short > 0) flags.push('متبقي ' + FM(x.short, 3));
                if (x.priceDiff || x.closedShort) bad++;
                rows.push(h('tr', { class: x.priceDiff || x.closedShort ? 'rpt-warn' : '' }, td(x.pi + ' / ' + x.po), td(x.desc), td(FM(x.ordered, 3), 'n'), td(FM(x.qty, 3), 'n'), td(FM(x.cum, 3), 'n'), td(FM(x.poPrice, 2) + ' ' + x.cur, 'n'), td(FM(x.price, 2) + ' ' + x.cur, 'n'), td(FM(x.pct, 2) + '%', 'n'), td(FM(x.varSar, 2), 'n'), td(FM(x.poRate, 4) + ' ← ' + FM(x.rate, 4), 'n'), td(flags.length ? flags.join('، ') : 'مطابق')));
            });
        });
        if (!rows.length) return h('p', { class: 'gs-note' }, 'لا توجد فواتير شراء بهذه المرشحات.');
        return h('div', null, h('p', { class: 'gs-note' }, bad ? 'تحذير: ' + bad + ' سطر بفرق سعر أو بنقص في الكمية. الصفوف المظللة تحتاج مراجعة.' : 'كل الفواتير مطابقة لأوامر الشراء.'), h('table', { class: 'rpt-t' }, th(['الفاتورة / الأمر', 'الصنف', 'كمية الأمر', 'كمية الفاتورة', 'المستلم تراكميا', 'سعر الأمر', 'سعر الفاتورة', 'فرق السعر %', 'أثر الفرق بالريال', 'سعر الصرف (الأمر ← الفاتورة)', 'النتيجة']), h('tbody', null, rows)));
    }
    // 5) كشف حساب المورد بالريال وبعملة المورد
    function repStatement(s, o) {
        var sups = {}; S.po.st(s).list.forEach(function (po) { sups[po.supplier] = 1; });
        var names = o.sup && o.sup !== 'all' ? [o.sup] : Object.keys(sups), out = [];
        names.forEach(function (n) {
            var cs = S.po.supCurrencies(s, n), cur = o.cur && o.cur !== 'auto' ? o.cur : (cs.filter(function (c) { return c !== 'SAR'; })[0] || 'SAR');
            var q = S.po.statementFx(s, n, cur, o.from, o.to), fcy = cur !== 'ALL' && cur !== 'SAR', lbl = cur === 'ALL' ? 'بالريال' : cur;
            var F = function (v) { return fcy ? FM(v, 2) : ''; };
            var rows = [h('tr', { class: 'rpt-total' }, td('رصيد افتتاحي', 'x'), td(''), td(''), td(''), td(''), td(''), td(''), td(''), td(F(q.openF), 'n'), td(M(q.openS), 'n'), td(''))];
            q.rows.forEach(function (e) {
                var due = e.due ? (e.due < String(s.inv.date) ? ' (استحقاق ' + e.due + ' متأخر)' : ' (استحقاق ' + e.due + ')') : '';
                rows.push(h('tr', null, td(e.date), td(e.doc), td(e.text + due), td(e.rate === '' || e.rate == null || !fcy ? '' : FM(e.rate, 4), 'n'), td(fcy && e.fd ? FM(e.fd, 2) : '', 'n'), td(fcy && e.fc ? FM(e.fc, 2) : '', 'n'), td(M(e.sd), 'n'), td(M(e.sc), 'n'), td(F(e.bf), 'n'), td(M(e.bs), 'n'), td(e.fx ? M(e.fx) : '', 'n')));
            });
            rows.push(h('tr', { class: 'rpt-total' }, td('إجمالي الفترة', 'x'), td(''), td(''), td(''), td(fcy ? FM(q.tot.fd, 2) : '', 'n'), td(fcy ? FM(q.tot.fc, 2) : '', 'n'), td(M(q.tot.sd), 'n'), td(M(q.tot.sc), 'n'), td(''), td(''), td(M(q.tot.fx), 'n')));
            rows.push(h('tr', { class: 'rpt-total' }, td('الرصيد الختامي (مستحق للمورد بعد الدفعات المقدمة)', 'x'), td(''), td(''), td(''), td(''), td(''), td(''), td(''), td(F(q.closeF), 'n'), td(M(q.closeS), 'n'), td('')));
            var cr = ' ريال'; 
            out.push(h('h4', { class: 'gs-h' }, n + ' · ' + (S.ops.pt ? S.ops.pt.sCode(s, n) : '') + ' · عملة الكشف: ' + (cur === 'ALL' ? 'الريال (كل المستندات)' : cur)),
                h('table', { class: 'rpt-t' }, th(['التاريخ', 'المستند', 'البيان', 'سعر الصرف', 'مدين (' + lbl + ')', 'دائن (' + lbl + ')', 'مدين بالريال', 'دائن بالريال', 'الرصيد (' + (fcy ? cur : 'بالعملة') + ')', 'الرصيد بالريال', 'فرق العملة (ريال)']), h('tbody', null, rows)));
            out.push(h('p', { class: 'gs-note' }, 'أعمدة المدين والدائن الأجنبية بعملة المورد، والدائن بالريال هو قيمة الفواتير بسعر صرف كل فاتورة. مدين بالريال = ما خُفض من التزام المورد بالدفاتر. الرصيد موجب = مستحق للمورد. فرق العملة الموجب خسارة على المنشأة (يُقيَّد في 5301 ولا يغيّر رصيد المورد بالعملة الأجنبية). سعر الصرف المعروض هو سعر المستند نفسه.'));
        });
        if (!out.length) return h('p', { class: 'gs-note' }, 'لا يوجد موردون.');
        out.push(h('p', { class: 'gs-note' }, 'المشتريات المباشرة بلا أمر شراء لا تظهر في الكشف.'));
        return h('div', null, out);
    }
    S.rpt = { tab: tab, repForeign: repForeign, repExpenses: repExpenses, repDomestic: repDomestic };
})();
