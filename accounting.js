/*
 * accounting.js  (المحرك المحاسبي المشترك)
 * ------------------------------------------------------------
 * محرك قيد مزدوج صغير بدون أي مكتبات. يستخدمه المحاكيان.
 * كل حركة تشغيل تنتهي بنداء post() الذي يسجل قيدا واحدا.
 *
 * اصطلاح الإشارة في كل سطر قيد:
 *   s  = المبلغ بالريال: موجب = مدين، سالب = دائن
 *   w  = الوزن المكافئ عيار 24 بالجرام (بيان وزني): موجب = مدين، سالب = دائن
 * القيد يجب أن يتوازن بالريال (مجموع s = صفر). الوزن بيان مرافق للحسابات الذهبية.
 *
 * ترخيص: الكود حر الاستخدام والتعديل بلا أي قيود.
 */
(function () {
    'use strict';
    window.Sim = window.Sim || {};

    // دليل الحسابات. الحسابات المعلّمة added:true أضيفت للمحاكاة ولم تكن في الدليل المختصر الأصلي.
    var COA = [
        { id: '1101', name: 'النقدية والبنوك', type: 'asset', gold: false },
        { id: '1102', name: 'العملاء (ذمم مدينة) (مضاف للمحاكاة)', type: 'asset', gold: false, added: true },
        { id: '1104', name: 'دفعات مقدمة للموردين (مضاف للمحاكاة)', type: 'asset', gold: false, added: true },
        { id: '1301', name: 'ضريبة قيمة مضافة مدينة (مصروفات ومشتريات) (مضاف للمحاكاة)', type: 'asset', gold: false, added: true },
        { id: '1201', name: 'مخزون ذهب خام وكسر وسبائك للتشغيل', type: 'asset', gold: true },
        { id: '1202', name: 'ذهب تحت التشغيل: سبك', type: 'asset', gold: true },
        { id: '1203', name: 'سبائك وجنيهات تامة الصنع', type: 'asset', gold: true },
        { id: '1204', name: 'عهدة الصنايعية', type: 'asset', gold: true },
        { id: '1401', name: 'أصول ثابتة بالتكلفة (مضاف للمحاكاة)', type: 'asset', gold: false, added: true },
        { id: '1402', name: 'مجمع إهلاك الأصول الثابتة (مضاف للمحاكاة)', type: 'asset', gold: false, added: true },
        { id: '1208', name: 'مخزون فضة (مضاف للمحاكاة)', type: 'asset', gold: false, added: true },
        { id: '1205', name: 'مخزون ألماس وأحجار', type: 'asset', gold: false },
        { id: '1209', name: 'قطع الفروع داخل المصنع: تفكيك وتعديل (مضاف للمحاكاة)', type: 'asset', gold: true, added: true },
        { id: '1206', name: 'ذهب تحت التشغيل: مجوهرات', type: 'asset', gold: true },
        { id: '1207', name: 'مجوهرات تامة الصنع', type: 'asset', gold: true },
        { id: '2101', name: 'الموردون', type: 'liab', gold: false },
        { id: '2102', name: 'مصنعية مستحقة', type: 'liab', gold: false },
        { id: '2201', name: 'ضريبة القيمة المضافة مستحقة', type: 'liab', gold: false },
        { id: '2303', name: 'حساب الفروع: تحويلات بين الفروع (مضاف للمحاكاة)', type: 'liab', gold: false, added: true },
        { id: '2302', name: 'دفعات مقدمة من العملاء (مضاف للمحاكاة)', type: 'liab', gold: false, added: true },
        { id: '2301', name: 'أمانات العملاء (ذهب وأحجار)', type: 'liab', gold: true },
        { id: '3101', name: 'رأس المال (مضاف للمحاكاة)', type: 'equity', gold: false, added: true },
        { id: '4101', name: 'مبيعات سبائك وجنيهات', type: 'rev', gold: false },
        { id: '4104', name: 'أجور تعديل قطع الفروع المحمّلة على الفروع (مضاف للمحاكاة)', type: 'rev', gold: false, added: true },
        { id: '4103', name: 'مبيعات فضة (مضاف للمحاكاة)', type: 'rev', gold: false, added: true },
        { id: '4102', name: 'مبيعات مجوهرات', type: 'rev', gold: false },
        { id: '5101', name: 'هالك سبك', type: 'exp', gold: true },
        { id: '5102', name: 'تكلفة البضاعة المباعة', type: 'exp', gold: true },
        { id: '5103', name: 'هالك مجوهرات', type: 'exp', gold: true },
        { id: '5104', name: 'فروقات عهدة (مضاف لنواة الذهب)', type: 'exp', gold: true, added: true },
        { id: '5106', name: 'فروقات جرد المخزون (مضاف للمحاكاة)', type: 'exp', gold: true, added: true },
        { id: '5202', name: 'مصروف إهلاك الأصول الثابتة (مضاف للمحاكاة)', type: 'exp', gold: false, added: true },
        { id: '5203', name: 'أرباح وخسائر بيع الأصول الثابتة (مضاف للمحاكاة)', type: 'exp', gold: false, added: true },
        { id: '5107', name: 'فروقات جرد الأحجار (مضاف للمحاكاة)', type: 'exp', gold: false, added: true },
        { id: '5108', name: 'فروقات جرد الفضة (مضاف للمحاكاة)', type: 'exp', gold: false, added: true },
        { id: '5105', name: 'خياس السبائك والجنيهات (مضاف للمحاكاة)', type: 'exp', gold: true, added: true },
        { id: '5301', name: 'أرباح وخسائر فروق العملة (مضاف للمحاكاة)', type: 'exp', gold: false, added: true },
        { id: '5201', name: 'مصروفات عامة (مضاف للمحاكاة)', type: 'exp', gold: false, added: true }
    ];

    function acctName(id) {
        for (var i = 0; i < COA.length; i++) if (COA[i].id === id) return COA[i].name;
        return id;
    }
    function r2(x) { return Math.round(x * 100) / 100; }
    function r4(x) { return Math.round(x * 10000) / 10000; }
    function newBook() { return { je: [], seq: 0 }; }

    // ترحيل قيد. lines = [{a:'1201', w:12.5, s:4125}, ...]
    function post(book, desc, ref, lines) {
        var ls = [];
        lines.forEach(function (l) {
            if (Math.abs(l.s) > 1e-6 || Math.abs(l.w || 0) > 1e-6) ls.push({ a: l.a, w: r4(l.w || 0), s: r2(l.s || 0) });
        });
        if (!ls.length) return;
        var sum = r2(ls.reduce(function (t, l) { return t + l.s; }, 0));
        if (Math.abs(sum) > 0.03) throw new Error('قيد غير متوازن: ' + desc);
        if (sum !== 0) { // فرق تقريب أقل من هللة: يُمتص في أكبر سطر
            var k = 0;
            ls.forEach(function (l, i) { if (Math.abs(l.s) > Math.abs(ls[k].s)) k = i; });
            ls[k].s = r2(ls[k].s - sum);
        }
        book.seq += 1;
        book.je.push({ n: book.seq, desc: desc, ref: ref, lines: ls });
    }

    // رصيد حساب: s موجب = رصيد مدين، w وزن 24 صافي
    function bal(book, id) {
        var s = 0, w = 0, dr = 0, cr = 0;
        book.je.forEach(function (j) {
            j.lines.forEach(function (l) {
                if (l.a !== id) return;
                s += l.s; w += l.w;
                if (l.s > 0) dr += l.s; else cr -= l.s;
            });
        });
        return { s: r2(s), w: r4(w), dr: r2(dr), cr: r2(cr) };
    }

    // ---------- الحسابات الفرعية (أب/ابن) العامة ----------
    // registerSub(parentId, { list(): [{id,name}], of(entry, line): subId|null, unalloc: 'اسم بند غير موزع' })
    // رصيد الأب يبقى من القيود، والأبناء توزيع لسطور الأب نفسها، فمجموع الأبناء (مع غير الموزع) = الأب دائما.
    var SUBS = {};
    function registerSub(parentId, p) { SUBS[parentId] = p; }
    function subList(parentId) { var p = SUBS[parentId]; return p ? p.list() : []; }
    function subBalances(book, parentId) {
        var p = SUBS[parentId]; if (!p) return null; var m = {}, un = { s: 0, w: 0, n: 0 };
        p.list().forEach(function (x) { m[x.id] = { id: x.id, name: x.name, s: 0, dr: 0, cr: 0 }; });
        book.je.forEach(function (j) { j.lines.forEach(function (l) {
            if (l.a !== parentId) return; var id = p.of(j, l), o = id && m[id] ? m[id] : null;
            if (!o) { un.s += l.s; un.n++; return; } o.s += l.s; if (l.s > 0) o.dr += l.s; else o.cr -= l.s;
        }); });
        var rows = Object.keys(m).map(function (k) { var o = m[k]; o.s = r2(o.s); o.dr = r2(o.dr); o.cr = r2(o.cr); return o; });
        return { parent: parentId, rows: rows, unalloc: r2(un.s), unallocN: un.n, unallocName: p.unalloc || 'غير موزع' };
    }
    function subRows(book, parentId) {
        var raw = subBalances(book, parentId); if (!raw) return null; var by = {}; raw.rows.forEach(function (r) { by[r.id] = r; });
        return { rows: SUBS[parentId].list().map(function (x) { var r = by[x.id] || { s: 0, dr: 0, cr: 0 }; return { id: x.code, key: x.id, name: x.name, s: r.s, dr: r.dr, cr: r.cr }; }), unalloc: raw.unalloc, unallocName: raw.unallocName };
    }
    function trialBalance(book) {
        var rows = [];
        COA.forEach(function (a) {
            var b = bal(book, a.id);
            if (b.dr !== 0 || b.cr !== 0 || Math.abs(b.w) > 1e-5) rows.push({ a: a, s: b.s, w: b.w, dr: b.dr, cr: b.cr });
        });
        var totD = 0, totC = 0, totDr = 0, totCr = 0;
        rows.forEach(function (r) { if (r.s > 0) totD += r.s; else totC -= r.s; totDr += r.dr; totCr += r.cr; });
        totD = r2(totD); totC = r2(totC); totDr = r2(totDr); totCr = r2(totCr);
        return { rows: rows, totD: totD, totC: totC, totDr: totDr, totCr: totCr,
            ok: Math.abs(totD - totC) < 0.005 && Math.abs(totDr - totCr) < 0.005 };
    }

    function incomeStatement(book) {
        var revs = [], exps = [], rev = 0;
        COA.forEach(function (a) {
            var b = bal(book, a.id);
            if (a.type === 'rev') { revs.push({ a: a, v: r2(-b.s) }); rev += -b.s; }
            if (a.type === 'exp') exps.push({ a: a, v: b.s, w: b.w });
        });
        rev = r2(rev);
        var cogs = 0, cogsW = 0, other = [], otherT = 0;
        exps.forEach(function (e) {
            if (e.a.id === '5102') { cogs = e.v; cogsW = e.w; } else { other.push(e); otherT += e.v; }
        });
        otherT = r2(otherT);
        var gross = r2(rev - cogs);
        return { revs: revs, rev: rev, cogs: cogs, cogsW: cogsW, gross: gross, other: other, otherT: otherT, net: r2(gross - otherT) };
    }

    function balanceSheet(book) {
        var assets = [], liabs = [], totA = 0, totL = 0;
        COA.forEach(function (a) {
            var b = bal(book, a.id);
            if (a.type === 'asset' && (b.s !== 0 || Math.abs(b.w) > 1e-5)) { assets.push({ a: a, v: b.s, w: b.w }); totA += b.s; }
            if (a.type === 'liab' && b.s !== 0) { liabs.push({ a: a, v: r2(-b.s) }); totL += -b.s; }
        });
        var cap = r2(-bal(book, '3101').s);
        var net = incomeStatement(book).net;
        totA = r2(totA); totL = r2(totL);
        var totE = r2(cap + net);
        return { assets: assets, liabs: liabs, cap: cap, net: net, totA: totA, totL: totL, totE: totE,
            ok: Math.abs(totA - (totL + totE)) < 0.005 };
    }

    window.Sim.acc = { COA: COA, acctName: acctName, r2: r2, r4: r4, newBook: newBook, post: post, bal: bal,
        trialBalance: trialBalance, registerSub: registerSub, subList: subList, subBalances: subBalances, subRows: subRows, SUBS: SUBS, incomeStatement: incomeStatement, balanceSheet: balanceSheet };
})();
