/*
 * parties.js: بطاقة العميل وبطاقة المورد برقم آلي (C-001 / S-001) وبيانات قابلة للتعديل:
 * الرقم الضريبي، الجوال، العنوان، حد الائتمان (للعميل). الرقم يظهر في الفاتورة وكشف الحساب وأعمار الذمم.
 * رقم العميل مشتق من معرفه (C1 → C-001) فلا يتغير. الموردون يُسجَّلون آليا بأول ظهور لاسمهم (S-001...).
 * حد الائتمان: 0 = بلا حد. الفاتورة الآجلة التي تجعل الرصيد المستحق يتجاوز الحد تُرفض.
 */
(function () {
    'use strict';
    var S = window.Sim, acc = S.acc, U = S.ui, r2 = acc.r2, h = U.h, M = U.M, num = U.num;
    S.ops = S.ops || {};
    function p3(n) { var x = String(n); while (x.length < 3) x = '0' + x; return x; }
    function st(s) { var o = s.inv.ops; if (!o) o = s.inv.ops = {}; if (!o.pt) o.pt = { sup: [], seq: 0 }; return o.pt; }
    function cCode(c) { var n = parseInt(String(c.id).replace(/\D/g, ''), 10); return 'C-' + p3(isNaN(n) ? 0 : n); }
    function sync(s) {
        var P = st(s), have = {}; P.sup.forEach(function (x) { have[x.name] = 1; });
        var po = s.inv.po && s.inv.po.list ? s.inv.po.list : (S.po && S.po.st ? S.po.st(s).list : []);
        po.forEach(function (o) { if (o.supplier && !have[o.supplier]) { have[o.supplier] = 1; P.seq += 1; P.sup.push({ code: 'S-' + p3(P.seq), name: o.supplier, vat: '', phone: '', addr: '' }); } });
        return P.sup;
    }
    function sCode(s, name) { var f = sync(s).filter(function (x) { return x.name === name; })[0]; return f ? f.code : ''; }
    // نص الاختيار في القوائم القابلة للبحث: الرقم · الاسم · الجوال
    function cLabel(c) { return cCode(c) + ' · ' + c.name + (c.phone ? ' · ' + c.phone : ''); }
    function sLabel(s, name) { var f = sync(s).filter(function (x) { return x.name === name; })[0]; return f ? f.code + ' · ' + f.name + (f.phone ? ' · ' + f.phone : '') : name; }
    function owed(s, cid) { var t = 0; s.inv.list.forEach(function (v) { if (v.cust === cid && v.pay === 'credit') t += v.total - v.paid - v.cnAR; }); return r2(t); }
    function limitErr(s, cust, total) {
        if (!cust || !(cust.limit > 0)) return null; var o = owed(s, cust.id);
        return o + total > cust.limit + 0.005 ? 'حد ائتمان العميل ' + cust.name + ' هو ' + cust.limit.toFixed(2) + ' ريال، والمستحق عليه ' + o.toFixed(2) + ' ريال، فلا تتسع له فاتورة آجلة بـ ' + total.toFixed(2) + ' ريال.' : null;
    }
    function inp(obj, key, ph, numeric) {
        var i = h('input', { value: obj[key] == null ? '' : obj[key], placeholder: ph || '', dir: numeric ? 'ltr' : null });
        i.addEventListener('change', function () { obj[key] = numeric ? (num(i.value) > 0 ? num(i.value) : 0) : String(i.value).trim(); });
        return i;
    }
    function checks(s) {
        var out = [], V = S.ops.v, ar = 0, adv = 0;
        s.inv.customers.forEach(function (c) { if (c.id === 'C0') return; var x = V.statement(s, c.id); ar += x.closing; });
        var g = acc.bal(s.book, '1102').s + acc.bal(s.book, '2302').s;
        out.push({ label: 'مجموع أرصدة كشوف العملاء بالأرقام (C-...) ' + r2(ar).toFixed(2) + ' يساوي حساب العملاء 1102 ناقص دفعات العملاء 2302 (' + r2(g).toFixed(2) + ')', ok: Math.abs(ar - g) < 0.02 });
        var sp = 0; sync(s).forEach(function (x) { var q = S.po.statement(s, x.name, '', ''); sp += q.closing; });
        var cg = -(acc.bal(s.book, '2101').s) - acc.bal(s.book, '1104').s;
        out.push({ label: 'مجموع أرصدة كشوف الموردين (S-...) ' + r2(sp).toFixed(2) + ' يساوي الموردين 2101 ناقص دفعات الموردين المقدمة 1104 (' + r2(cg).toFixed(2) + ')', ok: Math.abs(sp - cg) < 0.02 });
        return out;
    }
    // ---------- توزيع سطور 1102 و2101 على الأطراف (الحسابات الفرعية 1102-C001 و2101-S001) ----------
    function cur() { return S.stateOf ? S.stateOf() : null; }
    function ids(txt) { return String(txt || '').match(/(INV|CN|RV|PO|SP|PI|ADV|D|DR)-\d+/g) || []; }
    function custMap(s) {
        var m = {}; s.inv.list.forEach(function (v) { m[v.id] = v.cust; }); (s.inv.notes || []).forEach(function (n) { var v = s.inv.list.filter(function (x) { return x.id === n.orig; })[0]; if (v) m[n.id] = v.cust; });
        ((S.ops.v && S.ops.v.st(s).rv) || []).forEach(function (r) { if (r.cust) m[r.id] = r.cust; });
        return m;
    }
    function supMap(s) {
        var m = {}, ps = S.po && S.po.st ? S.po.st(s) : null; if (!ps) return m;
        (ps.list || []).forEach(function (po) { m[po.id] = po.supplier; ['receipts', 'adv', 'apps', 'refunds', 'revs'].forEach(function (k) { (po[k] || []).forEach(function (x) { if (x && x.id) m[x.id] = po.supplier; if (x && x.pi) m[x.pi] = po.supplier; if (x && x.adv) m[x.adv] = po.supplier; }); }); });
        Object.keys(ps).forEach(function (k) { var a = ps[k]; if (Array.isArray(a)) a.forEach(function (x) { if (x && typeof x === 'object' && x.id && x.supplier) m[x.id] = x.supplier; }); });
        if (ps.sp && ps.sp.list) ps.sp.list.forEach(function (x) { if (x.id && x.supplier) m[x.id] = x.supplier; });
        if (ps.drafts) Object.keys(ps.drafts).forEach(function (k) { var d = ps.drafts[k]; if (d && d.po && m[d.po]) m[d.id] = m[d.po]; });
        return m;
    }
    function draftParty(s, j, isCust) {
        var D = (S.ops.dr && S.ops.dr.list(s)) || [], d = D.filter(function (x) { return x.id === j.id; })[0]; if (!d) return null; var a = d.args || {};
        if (isCust) { if (a.cust) return a.cust; if (a.inv) { var v = s.inv.list.filter(function (x) { return x.id === a.inv; })[0]; return v ? v.cust : null; } return null; }
        return a.supplier || a.sup || null;
    }
    function ofCust(j, l) {
        var s = cur(); if (!s) return null; var m = custMap(s), c = m[j.ref] || null, i, f = ids(j.desc);
        for (i = 0; !c && i < f.length; i++) c = m[f[i]] || null; if (!c && j.draft) c = draftParty(s, j, true); return c ? 'c:' + c : null;
    }
    function ofSup(j, l) {
        var s = cur(); if (!s) return null; var m = supMap(s), c = m[j.ref] || null, i, f = ids(j.desc);
        for (i = 0; !c && i < f.length; i++) c = m[f[i]] || null; if (!c && j.draft) c = draftParty(s, j, false) || m[j.id] || null; return c ? 's:' + c : null;
    }
    // الحسابات الفرعية: معرّفها 1102-C001 و2101-S001. المفتاح الداخلي c:C1 أو s:اسم المورد
    function custSubsP(pre) { return function () { return custSubs().map(function (x) { return { id: x.id, name: x.name, code: pre + x.code.slice(4) }; }); }; }
    function supSubsP(pre) { return function () { return supSubs().map(function (x) { return { id: x.id, name: x.name, code: pre + x.code.slice(4) }; }); }; }
    function custSubs() { var s = cur(); if (!s) return []; return s.inv.customers.filter(function (c) { return c.id !== 'C0'; }).map(function (c) { return { id: 'c:' + c.id, name: 'العميل ' + c.name, code: '1102-' + cCode(c).replace('-', '') }; }); }
    function supSubs() { var s = cur(); if (!s) return []; return sync(s).map(function (x) { return { id: 's:' + x.name, name: 'المورد ' + x.name, code: '2101-' + x.code.replace('-', '') }; }); }
    function subs(book, parent) { return acc.subRows(book, parent); }
    if (acc.registerSub) {
        acc.registerSub('1102', { list: custSubs, of: ofCust, unalloc: 'ذمم عملاء غير موزعة على عميل' });
        acc.registerSub('2302', { list: custSubsP('2302'), of: ofCust, unalloc: 'دفعات عملاء مقدمة غير موزعة على عميل' });
        acc.registerSub('1104', { list: supSubsP('1104'), of: ofSup, unalloc: 'دفعات موردين مقدمة غير موزعة على مورد' });
        acc.registerSub('2101', { list: supSubs, of: ofSup, unalloc: 'ذمم موردين غير موزعة على مورد' });
    }
    function tab(ctx, s) {
        var sec = U.section('العملاء والموردون (البطاقات والأرقام)');
        sec.appendChild(U.note('كل عميل ومورد له رقم آلي ثابت. عدّل الرقم الضريبي والجوال والعنوان وحد الائتمان ثم اضغط خارج الحقل ليُحفظ. الأرقام تظهر في الفواتير وكشف الحساب وأعمار الذمم.'));
        var cd = h('div', { class: 'vc-doc rpt-doc' }); cd.appendChild(h('h3', { class: 'gs-sub' }, 'العملاء'));
        var cr = s.inv.customers.map(function (c) {
            return h('tr', null, h('td', null, cCode(c)), h('td', null, c.name), h('td', null, inp(c, 'vat', 'الرقم الضريبي', false)), h('td', null, inp(c, 'phone', 'الجوال')), h('td', null, inp(c, 'addr', 'العنوان')),
                h('td', null, c.id === 'C0' ? '-' : inp(c, 'limit', '0 = بلا حد', true)), h('td', { class: 'n' }, c.id === 'C0' ? '' : M(owed(s, c.id))));
        });
        cd.appendChild(h('table', { class: 'rpt-t' }, h('thead', null, h('tr', null, ['رقم العميل', 'الاسم', 'الرقم الضريبي', 'الجوال', 'العنوان', 'حد الائتمان', 'المستحق الآن'].map(function (x) { return h('th', null, x); }))), h('tbody', null, cr)));
        sec.appendChild(cd); sec.appendChild(U.exportBtn(function () { return cd; }, 'بطاقات العملاء'));
        var sd = h('div', { class: 'vc-doc rpt-doc' }); sd.appendChild(h('h3', { class: 'gs-sub' }, 'الموردون'));
        var sup = sync(s);
        sd.appendChild(sup.length ? h('table', { class: 'rpt-t' }, h('thead', null, h('tr', null, ['رقم المورد', 'الاسم', 'الرقم الضريبي', 'الجوال', 'العنوان'].map(function (x) { return h('th', null, x); }))),
            h('tbody', null, sup.map(function (x) { return h('tr', null, h('td', null, x.code), h('td', null, x.name), h('td', null, inp(x, 'vat', 'الرقم الضريبي')), h('td', null, inp(x, 'phone', 'الجوال')), h('td', null, inp(x, 'addr', 'العنوان'))); }))) : U.note('لا موردين بعد: يُسجَّل المورد برقمه تلقائيا عند أول أمر شراء.'));
        sec.appendChild(sd); sec.appendChild(U.exportBtn(function () { return sd; }, 'بطاقات الموردين'));
        checks(s).forEach(function (c) { sec.appendChild(U.check(c.ok, [c.ok ? 'متطابق: ' : 'غير متطابق: ', c.label])); });
        return sec;
    }

    // ---------- إضافة عميل أو مورد جديد من أي شاشة ----------
    function addSup(s, o) {
        var name = String(o.name || '').trim(); if (!name) return { error: 'اكتب اسم المورد.' };
        var P = st(s), dup = sync(s).some(function (x) { return x.name.toLowerCase() === name.toLowerCase(); }); if (dup) return { error: 'يوجد مورد بنفس الاسم. اخترْه من القائمة.' };
        P.seq += 1; var rec = { code: 'S-' + p3(P.seq), name: name, vat: String(o.vat || '').trim(), phone: String(o.phone || '').trim(), addr: String(o.addr || '').trim(), country: String(o.country || '').trim() };
        P.sup.push(rec); return { rec: rec };
    }
    function addCust(s, o) {
        var name = String(o.name || '').trim(); if (!name) return { error: 'اكتب اسم العميل.' };
        var I = s.inv; if (I.customers.some(function (c) { return c.name.toLowerCase() === name.toLowerCase(); })) return { error: 'يوجد عميل بنفس الاسم. اخترْه من القائمة.' };
        I.custSeq += 1; var c = { id: 'C' + I.custSeq, name: name, vat: String(o.vat || '').trim(), addr: String(o.addr || '').trim(), phone: String(o.phone || '').trim(), limit: num(o.limit) > 0 ? num(o.limit) : 0 };
        I.customers.push(c); return { rec: c };
    }
    function miniForm(title, fields, save, done) {
        var v = {}, box = h('div', null), msg = h('div', { class: 'gs-msg', role: 'status' });
        box.appendChild(h('h4', { class: 'gs-h' }, title));
        for (var i = 0; i < fields.length; i += 2) {
            var pair = h('div', { class: 'gs-pair' });
            fields.slice(i, i + 2).forEach(function (f) {
                var inpt = h('input', { type: 'text', dir: f.num ? 'ltr' : 'auto', placeholder: f.ph || '' }); inpt.addEventListener('input', function () { v[f.k] = inpt.value; });
                pair.appendChild(h('div', { class: 'gs-field' }, h('span', null, f.l), inpt));
            });
            box.appendChild(pair);
        }
        box.appendChild(msg);
        box.appendChild(U.btn('احفظ وأضف', function () { var r = save(v); if (r.error) { U.setMsg(msg, r.error, true); return; } done(r.val, r.label); }));
        box.appendChild(U.btn('إلغاء', function () { done(null); }, 'secondary'));
        return box;
    }
    // قائمة الموردين القابلة للبحث مع زر "مورد جديد". المفتاح هو اسم المورد.
    function supCombo(ctx, s, ui, key, label, onchange, noAdd) {
        var opts = sync(s).map(function (x) { return [x.name, sLabel(s, x.name)]; });
        return U.combo(ui, key, label || 'المورد (اضغط للقائمة أو ابحث بالاسم أو الرقم أو الجوال)', opts, onchange, noAdd ? null : { add: { label: '+ مورد جديد', form: function (done) {
            return miniForm('مورد جديد', [{ k: 'name', l: 'اسم المورد' }, { k: 'phone', l: 'الجوال', num: true }, { k: 'country', l: 'الدولة' }, { k: 'vat', l: 'الرقم الضريبي', num: true }, { k: 'addr', l: 'العنوان' }],
                function (v) { var r = addSup(s, v); return r.error ? r : { val: r.rec.name, label: sLabel(s, r.rec.name) }; }, function (val, lab) { done(val, lab); if (val != null && ctx && ctx.refresh) ctx.refresh(); });
        } } });
    }
    function custCombo(ctx, s, ui, key, label, onchange, filter, noAdd) {
        var L = s.inv.customers.filter(function (c) { return c.id !== 'C0' && (!filter || filter(c)); });
        return U.combo(ui, key, label || 'العميل (اضغط للقائمة أو ابحث بالاسم أو الرقم أو الجوال)', L.map(function (c) { return [c.id, cLabel(c)]; }), onchange, noAdd ? null : { add: { label: '+ عميل جديد', form: function (done) {
            return miniForm('عميل جديد', [{ k: 'name', l: 'اسم العميل' }, { k: 'phone', l: 'الجوال', num: true }, { k: 'vat', l: 'الرقم الضريبي', num: true }, { k: 'addr', l: 'العنوان' }, { k: 'limit', l: 'حد الائتمان (0 = بلا حد)', num: true }],
                function (v) { var r = addCust(s, v); return r.error ? r : { val: r.rec.id, label: cLabel(r.rec) }; }, function (val, lab) { done(val, lab); if (val != null && ctx && ctx.refresh) ctx.refresh(); });
        } } });
    }
    S.ops.pt = { addSup: addSup, addCust: addCust, supCombo: supCombo, custCombo: custCombo, cLabel: cLabel, sLabel: sLabel, cCode: cCode, sCode: sCode, sync: sync, owed: owed, limitErr: limitErr, subs: subs, checks: checks, tab: tab };
})();
