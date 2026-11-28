/* الخزينة والبنوك: حسابات نقدية وبنكية متعددة تحت الحساب العام 1101 "النقدية والبنوك" كحسابات فرعية.
 * رصيد 1101 يبقى من القيود، والحسابات الفرعية توزيع لسطوره، فمجموعها = 1101 دائما. كل سطر نقدي قديم بلا وسم يُحسب على الصندوق الرئيسي.
 * المستندات: سند قبض خزينة، سند صرف خزينة، تحويل بين الحسابات (كلها بقيود وبوضع القيود أولي/مباشر). كشف حساب، وتسوية بنكية أساسية بلا قيود.
 * لا يُسمح برصيد سالب في أي حساب. العكس بقيد عكسي. */
(function () {
    'use strict';
    var S = window.Sim, acc = S.acc, U = S.ui, r2 = acc.r2, h = U.h, M = U.M, num = U.num;
    S.ops = S.ops || {};
    // حسابات مقابلة مسموحة (لا حسابات عملاء أو موردين أو مخزون كي لا تختل أرصدتها الفرعية)
    var COUNTER = ['5201', '3101', '2102', '2303', '5301'];
    function fail(t) { return { error: t }; }
    function pad(n) { var x = String(n); while (x.length < 3) x = '0' + x; return x; }
    function cur() { return S.stateOf ? S.stateOf() : null; }
    function st(s) {
        var o = s.inv.ops; if (!o) o = s.inv.ops = {};
        if (!o.tr) o.tr = { seq: { R: 0, P: 0, X: 0, A: 2, B: 2 }, accts: [{ id: 'T1', name: 'الصندوق الرئيسي', type: 'cash', iban: '' }, { id: 'B1', name: 'بنك الراجحي: حساب جاري', type: 'bank', iban: '' }, { id: 'B2', name: 'البنك الأهلي: حساب جاري', type: 'bank', iban: '' }], tag: {}, dates: {}, recs: [], rec: {} };
        return o.tr;
    }
    function code(a) { return '1101-' + a.id; }
    function aOf(s, id) { var L = st(s).accts; for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
    function lab(a) { return a.name + ' · ' + code(a); }
    function tagArr(s, j) {
        var t = st(s).tag[j.n]; if (t) return t;
        var m = /^عكس قيد J(\d+):/.exec(j.desc || ''); if (!m) return null;
        var n = +m[1], o = s.book.je[n - 1]; if (!o || o.n !== n) o = s.book.je.filter(function (x) { return x.n === n; })[0];
        return o ? tagArr(s, o) : null;
    }
    function lineAcct(s, j, l) { var t = tagArr(s, j), i = j.lines.indexOf(l); return (t && t[i]) || 'T1'; }
    // يوسم كل سطور 1101 في القيود الجديدة (من n0) بحساب الخزينة المختار، لأي مستند.
    function tagFrom(s, n0, acct) {
        var T = st(s); for (var k = n0; k < s.book.je.length; k++) { var e = s.book.je[k], t = []; e.lines.forEach(function (l, i) { if (l.a === '1101') t[i] = acct; }); T.tag[e.n] = t; }
    }
    // يمنع الرصيد السالب في الحساب المختار: صافي حركة 1101 في القيود الجديدة
    function bankCheck(s, n0, acct) {
        var A = aOf(s, acct); if (!A) return 'اختر حساب الخزينة أو البنك.';
        var net = 0; for (var k = n0; k < s.book.je.length; k++) s.book.je[k].lines.forEach(function (l) { if (l.a === '1101') net += l.s; });
        net = r2(net); var before = bal(s, acct);
        if (net < -0.005 && -net > before + 0.005) return 'رصيد ' + A.name + ' (' + before.toFixed(2) + ') لا يكفي لدفع ' + (-net).toFixed(2) + '. اختر حسابا آخر أو حوّل مبلغا إليه أولا.';
        return null;
    }
    function bankSel(ui, key, s, label) {
        var o = accOpts(s); if (!ui[key] || !aOf(s, ui[key])) ui[key] = 'T1';
        return U.select(ui, key, label || 'حساب الخزينة أو البنك', o);
    }
    // سطور حساب: [{n, idx, date, ref, desc, s}]
    function moves(s, id) {
        var out = [], d = st(s).dates;
        s.book.je.forEach(function (j) { j.lines.forEach(function (l, i) { if (l.a === '1101' && lineAcct(s, j, l) === id) out.push({ n: j.n, idx: i, key: j.n + ':' + i, date: d[j.n] || j.date || '', ref: j.ref || '', desc: j.desc, s: l.s }); }); });
        return out;
    }
    function bal(s, id) { var t = 0; moves(s, id).forEach(function (m) { t += m.s; }); return r2(t); }
    function tagLast(s, n0, legs) {
        // legs: [{sign:+1|-1, acct}] تُطبّق على سطور 1101 في القيد الأخير بترتيب الإشارة
        var e = s.book.je[s.book.je.length - 1]; if (!e || s.book.je.length <= n0) return; var t = [];
        legs.forEach(function (g) { for (var i = 0; i < e.lines.length; i++) if (e.lines[i].a === '1101' && (e.lines[i].s > 0) === (g.sign > 0) && t[i] == null) { t[i] = g.acct; break; } });
        st(s).tag[e.n] = t;
    }
    function okAcct(s, id) { return aOf(s, id) ? null : fail('اختر حساب الخزينة أو البنك.'); }
    function dateOf(s, a) { return a.date || s.inv.date; }
    function counterName(id) { return id + ' ' + acc.acctName(id).replace(/ ?\((مضاف[^)]*)\)/, ''); }
    // ---- المستندات ----
    function doc(s, kind, a) {
        var T = st(s), amt = r2(num(a.amount)), isR = kind === 'R', isP = kind === 'P', isX = kind === 'X', e;
        if (!(amt > 0)) return fail('اكتب مبلغا أكبر من صفر.');
        var A = aOf(s, a.acct); if (!A) return fail('اختر ' + (isX ? 'الحساب المحوّل منه.' : 'حساب الخزينة أو البنك.'));
        var B = null, lines, desc, legs, vat = 0, net = amt;
        if (isX) {
            B = aOf(s, a.to); if (!B) return fail('اختر الحساب المحوّل إليه.'); if (B.id === A.id) return fail('الحسابان متطابقان، اختر حسابين مختلفين.');
            if (amt > bal(s, A.id) + 0.005) return fail('رصيد ' + A.name + ' (' + bal(s, A.id).toFixed(2) + ') لا يكفي لتحويل ' + amt.toFixed(2) + '.');
            lines = [{ a: '1101', w: 0, s: amt }, { a: '1101', w: 0, s: -amt }]; legs = [{ sign: 1, acct: B.id }, { sign: -1, acct: A.id }];
            desc = 'تحويل بين حسابات الخزينة من ' + A.name + ' إلى ' + B.name + (a.note ? ': ' + a.note : '');
        } else {
            if (COUNTER.indexOf(a.counter) < 0) return fail('اختر الحساب المقابل.');
            if (isP && amt > bal(s, A.id) + 0.005) return fail('رصيد ' + A.name + ' (' + bal(s, A.id).toFixed(2) + ') لا يكفي لصرف ' + amt.toFixed(2) + '.');
            if (a.vat && a.counter === '5201') { net = r2(amt / 1.15); vat = r2(amt - net); }
            var cn = counterName(a.counter), who = a.party ? ' (' + a.party + ')' : '';
            if (isR) { lines = [{ a: '1101', w: 0, s: amt }, { a: a.counter, w: 0, s: -amt }]; legs = [{ sign: 1, acct: A.id }]; desc = 'سند قبض خزينة في ' + A.name + ' مقابل ' + cn + who + (a.note ? ': ' + a.note : ''); }
            else { lines = [{ a: a.counter, w: 0, s: net }]; if (vat > 0) lines.push({ a: '1301', w: 0, s: vat }); lines.push({ a: '1101', w: 0, s: -amt }); legs = [{ sign: -1, acct: A.id }]; desc = 'سند صرف خزينة من ' + A.name + ' مقابل ' + cn + who + (a.vat && vat ? ' شامل ضريبة مدخلات' : '') + (a.note ? ': ' + a.note : ''); }
        }
        T.seq[kind] += 1; var id = 'TR' + kind + '-' + pad(T.seq[kind]), n0 = s.book.je.length;
        acc.post(s.book, desc, id, lines); tagLast(s, n0, legs); var en = s.book.je[s.book.je.length - 1]; T.dates[en.n] = dateOf(s, a);
        var rec = { id: id, kind: kind, date: dateOf(s, a), acct: A.id, to: B ? B.id : '', counter: a.counter || '', amount: amt, vat: vat, party: a.party || '', note: a.note || '', jeFrom: n0, jeTo: s.book.je.length, reversed: false };
        T.recs.push(rec); return { rec: rec };
    }
    function reverse(s, id) {
        var T = st(s), r = null; T.recs.forEach(function (x) { if (x.id === id) r = x; }); if (!r) return fail('المستند غير موجود.'); if (r.reversed) return fail('معكوس بالفعل.');
        var need = r.kind === 'P' ? null : { id: r.kind === 'X' ? r.to : r.acct, v: r.amount };
        if (need && need.v > bal(s, need.id) + 0.005) return fail('رصيد ' + aOf(s, need.id).name + ' لا يكفي لعكس المستند. اعكس الحركات اللاحقة أولا.');
        for (var j = r.jeFrom; j < r.jeTo; j++) {
            var e = s.book.je[j]; acc.post(s.book, 'عكس قيد J' + e.n + ': ' + e.desc, r.id, e.lines.map(function (q) { return { a: q.a, w: -q.w, s: -q.s }; }));
            var ne = s.book.je[s.book.je.length - 1]; if (T.tag[e.n]) T.tag[ne.n] = T.tag[e.n].slice(); T.dates[ne.n] = s.inv.date;
        }
        r.reversed = true; return { rec: r };
    }
    function addAcct(s, a) {
        var T = st(s), name = String(a.name || '').trim(), type = a.type === 'bank' ? 'bank' : 'cash', op = r2(num(a.opening));
        if (!name) return fail('اكتب اسم الحساب.'); if (T.accts.some(function (x) { return x.name === name; })) return fail('الاسم مستخدم لحساب آخر.');
        if (op < 0) return fail('الرصيد الافتتاحي لا يكون سالبا.');
        var p = type === 'bank' ? 'B' : 'T'; T.seq[type === 'bank' ? 'B' : 'A'] += 1; var id = p + T.seq[type === 'bank' ? 'B' : 'A'];
        while (aOf(s, id)) { T.seq[type === 'bank' ? 'B' : 'A'] += 1; id = p + T.seq[type === 'bank' ? 'B' : 'A']; }
        T.accts.push({ id: id, name: name, type: type, iban: String(a.iban || '').trim() });
        if (op > 0) { var n0 = s.book.je.length; acc.post(s.book, 'رصيد افتتاحي لحساب ' + name, 'TRA-' + id, [{ a: '1101', w: 0, s: op }, { a: '3101', w: 0, s: -op }]); tagLast(s, n0, [{ sign: 1, acct: id }]); T.dates[s.book.je[s.book.je.length - 1].n] = dateOf(s, a); }
        return { acct: aOf(s, id) };
    }
    function statement(s, id, f) {
        var run = 0, rows = [], all = moves(s, id); f = f || {};
        all.forEach(function (m) { run = r2(run + m.s); var o = { n: m.n, date: m.date, ref: m.ref, desc: m.desc, dr: m.s > 0 ? m.s : 0, cr: m.s < 0 ? -m.s : 0, bal: run }; rows.push(o); });
        var from = f.from || '', to = f.to || '', fil = !!(from || to), bf = 0, i0 = 0;
        var keep = rows.filter(function (r, i) { var ok = !fil || (r.date && (!from || r.date >= from) && (!to || r.date <= to)); if (!ok && !i0 && r.date && from && r.date < from) bf = r.bal; return ok; });
        if (from) { bf = 0; rows.forEach(function (r) { if (r.date && r.date < from) bf = r.bal; }); }
        return { rows: keep, all: rows, bf: bf, end: run, filtered: fil };
    }
    function recon(s, id, stmtBal) {
        var T = st(s), R = T.rec[id] || (T.rec[id] = { clr: {}, bal: '', date: '' }), mv = moves(s, id), cl = 0, odep = 0, opay = 0;
        mv.forEach(function (m) { if (R.clr[m.key]) cl += m.s; else if (m.s > 0) odep += m.s; else opay += -m.s; });
        var book = bal(s, id), sb = stmtBal != null ? stmtBal : (R.bal === '' ? null : r2(num(R.bal)));
        return { book: book, cleared: r2(cl), outDep: r2(odep), outPay: r2(opay), stmt: sb, diff: sb == null ? null : r2(sb - cl), mv: mv, R: R };
    }
    function checks(s) {
        var T = st(s), tot = 0, neg = []; T.accts.forEach(function (a) { var b = bal(s, a.id); tot = r2(tot + b); if (b < -0.005) neg.push(a.name); });
        var g = acc.bal(s.book, '1101').s;
        return [{ ok: Math.abs(tot - g) < 0.01, label: 'مجموع أرصدة حسابات الخزينة والبنوك (' + U.sar(tot) + ') = رصيد 1101 النقدية والبنوك (' + U.sar(g) + ')' },
            { ok: !neg.length, label: neg.length ? 'رصيد سالب في: ' + neg.join('، ') : 'لا رصيد سالب في أي حساب خزينة أو بنك' }];
    }
    // ---- الحسابات الفرعية في الأستاذ وميزان المراجعة ----
    if (acc.registerSub) acc.registerSub('1101', {
        list: function () { var s = cur(); if (!s) return []; return st(s).accts.map(function (a) { return { id: a.id, name: (a.type === 'bank' ? 'بنك: ' : 'خزينة: ') + a.name, code: code(a) }; }); },
        of: function (j, l) { var s = cur(); return s ? lineAcct(s, j, l) : 'T1'; }, unalloc: 'نقدية غير موزعة على حساب'
    });
    // ---- الواجهة ----
    function T(v) { return h('td', null, String(v == null ? '' : v)); }
    function TN(v) { return h('td', { class: 'n' }, M(v)); }
    function TH(c) { return h('thead', null, h('tr', null, c.map(function (x) { return h('th', null, x); }))); }
    function accOpts(s) { return st(s).accts.map(function (a) { return [a.id, lab(a) + ' (' + U.sar(bal(s, a.id)) + ')']; }); }
    function flash(ui, sec, k) { if (ui[k]) { sec.appendChild(h('div', { class: 'gs-msg ' + (ui[k].bad ? 'gs-err' : 'gs-ok'), role: 'status' }, ui[k].t)); ui[k] = null; } }
    var CFG = {
        R: { sec: 'سندات قبض الخزينة', kind: 'trrv', what: 'سند القبض', add: 'سند قبض جديد', accL: 'استلام في حساب', note: 'استلام مبلغ في صندوق أو حساب بنكي مقابل حساب غير العملاء والموردين (رأس مال، مصنعية مستحقة، حساب فروع، فروق عملة، مصروف مسترد). قبض العملاء على الفواتير من "السندات والعملاء". القيد: م 1101 (الحساب الفرعي المختار) / د الحساب المقابل.', cLab: 'الحساب المقابل (دائن)', btn: 'سند قبض', bd: 'احفظ سند قبض كقيد أولي', bn: 'سجّل سند قبض', k: 'trR' },
        P: { sec: 'سندات صرف الخزينة', kind: 'trpv', what: 'سند الصرف', add: 'سند صرف جديد', accL: 'الصرف من حساب', note: 'دفع من صندوق أو حساب بنكي لمصروفات عامة أو رسوم بنكية أو مصنعية مستحقة أو حساب فروع. سداد الموردين من "السندات والعملاء" أو "أوامر الشراء". لا يُسمح برصيد سالب. القيد: م الحساب المقابل / د 1101 (الحساب الفرعي المختار).', cLab: 'الحساب المقابل (مدين)', btn: 'سند صرف', bd: 'احفظ سند صرف كقيد أولي', bn: 'سجّل سند صرف', k: 'trP' },
        X: { sec: 'التحويل بين الحسابات', kind: 'trxf', what: 'التحويل', add: 'تحويل جديد', accL: 'من حساب', note: 'تحويل بين الصندوق والبنوك (إيداع نقدي أو سحب أو تحويل بنكي). القيد: م 1101 (الحساب المحوّل إليه) / د 1101 (الحساب المحوّل منه)، فلا يتغير مجموع النقدية والبنوك ولا يتأثر أي حساب آخر. لا ضريبة على التحويل.', cLab: '', btn: 'تحويل', bd: 'احفظ تحويل كقيد أولي', bn: 'سجّل تحويل', k: 'trX' }
    };
    function docTab(kind) {
        var C = CFG[kind];
        return function (ctx, s) {
            var ui = ctx.ui, sec = U.section(C.sec), p = C.k, d = st(s), dmode = S.ops.dr.on(s);
            flash(ui, sec, '_' + p); sec.appendChild(U.note(C.note));
            ['A', 'To', 'C', 'Amt', 'Party', 'Note', 'Vat'].forEach(function (x) { if (ui[p + x] == null) ui[p + x] = ''; }); if (!ui[p + 'D']) ui[p + 'D'] = s.inv.date;
            if (!ui[p + 'A']) ui[p + 'A'] = kind === 'X' ? 'B1' : 'T1'; if (kind === 'X' && !ui[p + 'To']) ui[p + 'To'] = 'T1'; if (kind !== 'X' && !ui[p + 'C']) ui[p + 'C'] = kind === 'R' ? '3101' : '5201';
            var f = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, C.add));
            f.appendChild(h('div', { class: 'gs-pair' }, U.select(ui, p + 'A', C.accL, accOpts(s)), kind === 'X' ? U.select(ui, p + 'To', 'إلى حساب', accOpts(s)) : U.combo(ui, p + 'C', C.cLab, COUNTER.map(function (c) { return [c, counterName(c)]; }), function () { ctx.refresh(); })));
            f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, p + 'Amt', 'المبلغ (ريال)'), U.field(ui, p + 'D', 'التاريخ', { date: true })));
            if (kind !== 'X') f.appendChild(U.field(ui, p + 'Party', 'الجهة أو اسم الدافع/المستلم (اختياري)', { text: true }));
            f.appendChild(U.field(ui, p + 'Note', 'بيان (اختياري)', { text: true }));
            if (kind === 'P' && ui[p + 'C'] === '5201') f.appendChild(U.select(ui, p + 'Vat', 'ضريبة المدخلات', [['', 'بلا ضريبة'], ['1', 'المبلغ شامل 15% ضريبة مدخلات']]));
            var o = function () { return { acct: ui[p + 'A'], to: ui[p + 'To'], counter: ui[p + 'C'], amount: ui[p + 'Amt'], date: ui[p + 'D'], party: ui[p + 'Party'], note: ui[p + 'Note'], vat: ui[p + 'Vat'] }; };
            f.appendChild(U.live(function () {
                var a = o(), amt = r2(num(a.amount)); if (!(amt > 0)) return U.note('اكتب المبلغ لتظهر معاينة القيد.');
                var A = aOf(s, a.acct), B = aOf(s, a.to); if (!A) return U.note('اختر الحساب.');
                var txt = kind === 'X' ? 'مدين 1101 ' + (B ? B.name : '') + ' ' + U.sar(amt) + ' / دائن 1101 ' + A.name : kind === 'R' ? 'مدين 1101 ' + A.name + ' ' + U.sar(amt) + ' / دائن ' + counterName(a.counter) : 'مدين ' + counterName(a.counter) + ' / دائن 1101 ' + A.name + ' ' + U.sar(amt) + (a.vat && a.counter === '5201' ? ' (يتضمن ضريبة مدخلات 1301 ' + U.sar(r2(amt - amt / 1.15)) + ')' : '');
                return U.note('معاينة القيد: ' + txt + ' · رصيد ' + A.name + ' الآن ' + U.sar(bal(s, A.id)));
            }));
            var fb = U.msgBox(); f.appendChild(fb);
            f.appendChild(U.btn(dmode ? C.bd : C.bn, function () {
                var r = S.ops.dr.submit(s, C.kind, o()); if (r.error) { U.setMsg(fb, r.error, true); return; }
                ui[p + 'Amt'] = ''; ui[p + 'Party'] = ''; ui[p + 'Note'] = ''; ui['_' + p] = { t: r.draft ? S.ops.dr.msgDraft(r, C.what) : 'سُجّل ' + C.what + ' ' + r.result.rec.id + '.' }; ctx.refresh();
            }));
            sec.appendChild(f);
            var L = d.recs.filter(function (x) { return x.kind === kind; });
            // فلاتر: حساب وتاريخ
            ['F', 'T', 'Ac'].forEach(function (x) { if (ui[p + 'f' + x] == null) ui[p + 'f' + x] = ''; });
            sec.appendChild(h('h3', { class: 'gs-sub' }, C.sec + ' (' + L.length + ')'));
            sec.appendChild(h('div', { class: 'gs-form rpt-noprint' }, h('div', { class: 'gs-pair' }, U.field(ui, p + 'fF', 'من تاريخ', { date: true }), U.field(ui, p + 'fT', 'إلى تاريخ', { date: true })), U.select(ui, p + 'fAc', 'الحساب', [['', 'كل الحسابات']].concat(st(s).accts.map(function (a) { return [a.id, lab(a)]; })))));
            sec.appendChild(U.liveQ(ui, 'tl' + p, [p + 'fF', p + 'fT', p + 'fAc'], function () {
                var R = L.filter(function (x) { return (!ui[p + 'fF'] || x.date >= ui[p + 'fF']) && (!ui[p + 'fT'] || x.date <= ui[p + 'fT']) && (!ui[p + 'fAc'] || x.acct === ui[p + 'fAc'] || x.to === ui[p + 'fAc']); });
                var box = h('div', { class: 'vc-doc rpt-doc' }); box.appendChild(h('h3', { class: 'gs-sub' }, C.sec));
                if (!R.length) { box.appendChild(U.note('لا مستندات مطابقة.')); return box; }
                var tot = 0; R.forEach(function (x) { if (!x.reversed) tot = r2(tot + x.amount); });
                box.appendChild(h('table', { class: 'rpt-t' }, TH(['الرقم', 'التاريخ', kind === 'X' ? 'من' : 'الحساب', kind === 'X' ? 'إلى' : 'الحساب المقابل', 'الجهة', 'المبلغ', 'الحالة']),
                    h('tbody', null, R.map(function (x) { return h('tr', null, T(x.id), T(x.date), T(aOf(s, x.acct).name), T(kind === 'X' ? aOf(s, x.to).name : counterName(x.counter)), T(x.party), TN(x.amount), T(x.reversed ? 'معكوس' : 'منفّذ')); }).concat([h('tr', { class: 'rpt-total' }, T('الإجمالي (غير المعكوس)'), T(''), T(''), T(''), T(''), TN(tot), T(''))]))));
                var wrap = h('div', null, box, U.exportBtn(function () { return box; }, C.sec));
                R.slice().reverse().forEach(function (x) { if (!x.reversed) wrap.appendChild(h('div', { class: 'gs-row' }, h('strong', null, x.id + ' · ' + U.sar(x.amount)), U.btn('اعكس ' + x.id, function () { var r = reverse(s, x.id); ui['_' + p] = r.error ? { t: r.error, bad: true } : { t: 'عُكس ' + x.id + ' بقيد عكسي.' }; ctx.refresh(); }, 'secondary'))); });
                return wrap;
            }));
            chk(sec, s); return sec;
        };
    }
    function chk(sec, s) { checks(s).forEach(function (c) { sec.appendChild(U.check(c.ok, [c.ok ? 'متطابق: ' : 'غير متطابق: ', c.label])); }); }
    function tabAccts(ctx, s) {
        var ui = ctx.ui, sec = U.section('حسابات الخزينة والبنوك والأرصدة'), d = st(s), dmode = S.ops.dr.on(s);
        flash(ui, sec, '_trA');
        sec.appendChild(U.note('كل حساب خزينة أو بنك حساب فرعي تحت 1101 "النقدية والبنوك". الصندوق الرئيسي يحمل كل الحركات النقدية القديمة (المبيعات والمشتريات والسندات والمصروفات) لأن شاشاتها تقيد على 1101 مباشرة، ثم تحوّل منه إلى البنوك من شاشة "التحويل بين الحسابات". مجموع الأرصدة يساوي 1101 دائما.'));
        var box = h('div', { class: 'vc-doc rpt-doc' }); box.appendChild(h('h3', { class: 'gs-sub' }, 'أرصدة الخزينة والبنوك'));
        var tot = 0, rows = d.accts.map(function (a) { var m = moves(s, a.id), dr = 0, cr = 0; m.forEach(function (x) { if (x.s > 0) dr += x.s; else cr -= x.s; }); var b = bal(s, a.id); tot = r2(tot + b); return h('tr', null, T(code(a)), T(a.name), T(a.type === 'bank' ? 'بنك' : 'خزينة'), T(a.iban || ''), T(m.length), TN(r2(dr)), TN(r2(cr)), TN(b)); });
        rows.push(h('tr', { class: 'rpt-total' }, T('الإجمالي'), T(''), T(''), T(''), T(''), T(''), T(''), TN(tot)));
        box.appendChild(h('table', { class: 'rpt-t' }, TH(['الرمز', 'الحساب', 'النوع', 'الآيبان', 'عدد الحركات', 'مدين', 'دائن', 'الرصيد']), h('tbody', null, rows)));
        sec.appendChild(box); sec.appendChild(U.exportBtn(function () { return box; }, 'أرصدة الخزينة والبنوك'));
        var f = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'حساب خزينة أو بنك جديد'));
        ['trNm', 'trIb', 'trOp'].forEach(function (k) { if (ui[k] == null) ui[k] = ''; }); if (!ui.trTy) ui.trTy = 'bank';
        f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'trNm', 'اسم الحساب', { text: true }), U.select(ui, 'trTy', 'النوع', [['bank', 'حساب بنكي'], ['cash', 'صندوق نقدي']])));
        f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'trIb', 'الآيبان أو رقم الحساب (اختياري)', { text: true }), U.field(ui, 'trOp', 'رصيد افتتاحي (اختياري، مقابل رأس المال 3101)')));
        var fb = U.msgBox(); f.appendChild(fb);
        f.appendChild(U.btn(dmode ? 'احفظ الحساب (الرصيد الافتتاحي كقيد أولي إن وُجد)' : 'أضف الحساب', function () {
            var r = S.ops.dr.submit(s, 'tracct', { name: ui.trNm, type: ui.trTy, iban: ui.trIb, opening: ui.trOp, date: s.inv.date }); if (r.error) { U.setMsg(fb, r.error, true); return; }
            ui.trNm = ''; ui.trIb = ''; ui.trOp = ''; ui._trA = { t: r.draft ? S.ops.dr.msgDraft(r, 'الحساب') : 'أُضيف الحساب ' + r.result.acct.name + '.' }; ctx.refresh();
        }));
        sec.appendChild(f); chk(sec, s); return sec;
    }
    function tabStmt(ctx, s) {
        var ui = ctx.ui, sec = U.section('كشف حساب الخزينة أو البنك');
        ['stF', 'stT'].forEach(function (k) { if (ui[k] == null) ui[k] = ''; }); if (!ui.stA) ui.stA = 'T1';
        sec.appendChild(U.note('حركات الحساب المختار بالترتيب مع الرصيد الجاري. القيود القديمة بلا تاريخ تظهر عند عدم اختيار فترة؛ عند اختيار فترة تظهر الحركات المؤرخة فقط ويظهر الرصيد المرحّل قبلها.'));
        sec.appendChild(h('div', { class: 'gs-form rpt-noprint' }, U.select(ui, 'stA', 'الحساب', accOpts(s)), h('div', { class: 'gs-pair' }, U.field(ui, 'stF', 'من تاريخ', { date: true }), U.field(ui, 'stT', 'إلى تاريخ', { date: true }))));
        sec.appendChild(U.liveQ(ui, 'tst', ['stA', 'stF', 'stT'], function () {
            var A = aOf(s, ui.stA) || st(s).accts[0], R = statement(s, A.id, { from: ui.stF, to: ui.stT }), box = h('div', { class: 'vc-doc rpt-doc' });
            box.appendChild(h('h3', { class: 'gs-sub' }, 'كشف حساب ' + A.name + ' (' + code(A) + ')'));
            var rows = []; if (ui.stF) rows.push(h('tr', null, T(''), T(''), T('رصيد مرحّل'), T(''), T(''), T(''), TN(R.bf)));
            R.rows.forEach(function (r) { rows.push(h('tr', null, T('J' + r.n), T(r.date || '-'), T(r.ref), T(r.desc), TN(r.dr), TN(r.cr), TN(r.bal))); });
            rows.push(h('tr', { class: 'rpt-total' }, T(''), T(''), T(''), T('الرصيد الحالي'), T(''), T(''), TN(R.end)));
            box.appendChild(R.rows.length || ui.stF ? h('table', { class: 'rpt-t' }, TH(['القيد', 'التاريخ', 'المرجع', 'البيان', 'مدين', 'دائن', 'الرصيد']), h('tbody', null, rows)) : U.note('لا حركات على هذا الحساب.'));
            return h('div', null, box, U.exportBtn(function () { return box; }, 'كشف حساب ' + A.name));
        }));
        return sec;
    }
    function tabRecon(ctx, s) {
        var ui = ctx.ui, sec = U.section('التسوية البنكية'); if (!ui.rcA) ui.rcA = 'B1';
        sec.appendChild(U.note('تسوية أساسية: اكتب رصيد كشف البنك، ثم علّم الحركات التي ظهرت في الكشف. الفرق = رصيد الكشف ناقص مجموع الحركات المعلّمة. الحركات غير المعلّمة معلقة (إيداعات في الطريق وشيكات لم تصرف). التسوية سجل متابعة ولا تنشئ قيودا؛ سجّل الرسوم والعمولات البنكية بسند صرف خزينة.'));
        sec.appendChild(h('div', { class: 'gs-form rpt-noprint' }, U.select(ui, 'rcA', 'الحساب', accOpts(s))));
        var A = aOf(s, ui.rcA) || st(s).accts[0], R0 = st(s).rec[A.id] || (st(s).rec[A.id] = { clr: {}, bal: '', date: '' });
        var bx = h('div', { class: 'gs-form rpt-noprint' });
        var o = { v: R0.bal, d: R0.date };
        var i1 = U.field(o, 'v', 'رصيد كشف البنك (ريال)'), i2 = U.field(o, 'd', 'تاريخ الكشف', { date: true });
        bx.appendChild(h('div', { class: 'gs-pair' }, i1, i2));
        bx.appendChild(U.btn('احفظ رصيد الكشف', function () { R0.bal = o.v; R0.date = o.d; ctx.refresh(); }, 'secondary')); sec.appendChild(bx);
        var R = recon(s, A.id), box = h('div', { class: 'vc-doc rpt-doc' }); box.appendChild(h('h3', { class: 'gs-sub' }, 'تسوية ' + A.name + (R0.date ? ' بتاريخ ' + R0.date : '')));
        box.appendChild(h('div', { class: 'gs-rows' }, U.row('رصيد الدفاتر', M(R.book)), U.row('رصيد الكشف', R.stmt == null ? 'لم يُدخل' : M(R.stmt)), U.row('مجموع الحركات المعلّمة (ظهرت في الكشف)', M(R.cleared)), U.row('إيداعات معلقة', M(R.outDep)), U.row('مدفوعات معلقة', M(R.outPay)), U.row('الفرق (الكشف ناقص المعلّم)', R.diff == null ? '-' : M(R.diff))));
        var rows = R.mv.map(function (m) { var cb = h('input', { type: 'checkbox' }); cb.checked = !!R.R.clr[m.key]; cb.addEventListener('change', function () { if (cb.checked) R.R.clr[m.key] = true; else delete R.R.clr[m.key]; ctx.refresh(); }); return h('tr', null, h('td', null, cb), T('J' + m.n), T(m.date || '-'), T(m.desc), TN(m.s > 0 ? m.s : 0), TN(m.s < 0 ? -m.s : 0), T(R.R.clr[m.key] ? 'مطابق' : 'معلق')); });
        box.appendChild(R.mv.length ? h('table', { class: 'rpt-t' }, TH(['علّم', 'القيد', 'التاريخ', 'البيان', 'مدين', 'دائن', 'الحالة']), h('tbody', null, rows)) : U.note('لا حركات على هذا الحساب.'));
        sec.appendChild(box); sec.appendChild(U.exportBtn(function () { return box; }, 'تسوية ' + A.name));
        if (R.diff != null) sec.appendChild(U.check(Math.abs(R.diff) < 0.005, [Math.abs(R.diff) < 0.005 ? 'الحساب مسوّى: رصيد الكشف يساوي الحركات المعلّمة' : 'فرق غير مسوّى: ' + U.sar(R.diff) + ' (راجع الحركات المعلقة أو سجّل رسوم البنك)']));
        return sec;
    }
    S.ops.tr = { tagFrom: tagFrom, bankCheck: bankCheck, bankSel: bankSel, accOpts: accOpts, st: st, bal: bal, moves: moves, doc: doc, reverse: reverse, addAcct: addAcct, statement: statement, recon: recon, checks: checks, COUNTER: COUNTER,
        tabAccts: tabAccts, tabRcv: docTab('R'), tabPay: docTab('P'), tabXfer: docTab('X'), tabStmt: tabStmt, tabRecon: tabRecon };
    if (S.ops.dr) {
        S.ops.dr.register('trrv', 'سند قبض خزينة', function (s, a) { return doc(s, 'R', a); });
        S.ops.dr.register('trpv', 'سند صرف خزينة', function (s, a) { return doc(s, 'P', a); });
        S.ops.dr.register('trxf', 'تحويل بين حسابات الخزينة', function (s, a) { return doc(s, 'X', a); });
        S.ops.dr.register('tracct', 'حساب خزينة أو بنك', function (s, a) { return addAcct(s, a); });
    }
})();
