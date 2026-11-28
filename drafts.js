/*
 * drafts.js: القيد الأولي الموحد لكل المستندات (فواتير المبيعات، الإشعارات الدائنة، سداد الموردين، سندات القبض والصرف،
 * تسوية واسترداد الدفعات المقدمة، وأي مستند جديد). مشترك بين المحاكيين.
 * الفكرة: عند الحفظ لا يُنفّذ المستند. نُجري المستند على نسخة مؤقتة من الدفاتر فقط لنرى قيده، ونحفظ المعاملات والقيد الأولي.
 * القيد الأولي يظهر في دفتر القيود بحالة "أولي"، ولا يغيّر أي حساب أو تقرير أو رصيد فاتورة أو مخزون حتى الترحيل.
 * عند الترحيل ينفّذ المستند فعليا بنفس معاملاته ويصدر قيده النهائي، ويُحذف الأولي. الحذف لا يترك أي أثر.
 * أوامر الشراء لها قيدها الأولي الخاص في po.js بنفس السلوك.
 */
(function () {
    'use strict';
    var S = window.Sim, acc = S.acc, U = S.ui, r2 = acc.r2, h = U.h, M = U.M;
    S.ops = S.ops || {};
    function mod() { return S.m1 || S.m2; }
    function st(s) { var o = s.inv.ops; if (!o) o = s.inv.ops = {}; if (!o.dr) { o.dr = []; o.drSeq = 0; } return o; }
    function pad(n) { var x = String(n); while (x.length < 3) x = '0' + x; return x; }
    function clone(s) { return JSON.parse(JSON.stringify(s)); }
    var KINDS = {
        inv: { name: 'فاتورة مبيعات', run: function (s, a) { return S.inv.create(s, mod().invAdapter, a); } },
        cn: { name: 'إشعار دائن', run: function (s, a) { return S.inv.createCreditNote(s, mod().invAdapter, a); } },
        col: { name: 'تحصيل على فاتورة', run: function (s, a) { return S.inv.collect(s, a.inv, a.amount); } },
        sp: { name: 'سداد مورد', run: function (s, a) { return S.po.supPay(s, a); } },
        poadv: { name: 'دفعة مقدمة لمورد', run: function (s, a) { return S.po.advance(s, a); } },
        porf: { name: 'استرداد دفعة مقدمة من مورد', run: function (s, a) { return S.po.refundAdvance(s, a.po); } },
        rv: { name: 'سند قبض', run: function (s, a) { return S.ops.v.receipt(s, a); } },
        pv: { name: 'سند صرف', run: function (s, a) { return S.ops.v.payment(s, mod(), a); } },
        radv: { name: 'تسوية رصيد عميل', run: function (s, a) { return S.ops.v.applyAdvance(s, a); } },
        rref: { name: 'رد رصيد عميل', run: function (s, a) { return S.ops.v.refundAdvance(s, a); } }
    };
    // أي مستند نقدي يقبل args.bank (حساب خزينة أو بنك): نتحقق من رصيده على نسخة ثم ننفذ ونوسم سطور 1101.
    function runK(s, kind, args) {
        var K = KINDS[kind], tr = S.ops.tr, bank = args && args.bank;
        if (!(bank && tr && tr.tagFrom)) return K.run(s, args);
        var sx = clone(s), m0 = sx.book.je.length, r0 = K.run(sx, JSON.parse(JSON.stringify(args)));
        if (!r0 || r0.error) return r0;
        var ce = tr.bankCheck(sx, m0, bank); if (ce) return { error: ce };
        var n0 = s.book.je.length, r = K.run(s, args); if (r && !r.error) tr.tagFrom(s, n0, bank); return r;
    }
    function register(kind, name, run) { KINDS[kind] = { name: name, run: run }; }
    function list(s) { return st(s).dr; }
    // يعيد {draft} أو {error}. extra.desc يصف المستند، extra.ref مرجعه.
    function stage(s, kind, args, extra) {
        var K = KINDS[kind]; if (!K) return { error: 'نوع مستند غير معروف.' };
        var sx = clone(s), n0 = sx.book.je.length, r;
        try { r = runK(sx, kind, JSON.parse(JSON.stringify(args))); } catch (e) { return { error: 'تعذر إعداد القيد الأولي: ' + e.message }; }
        if (!r || r.error) return { error: (r && r.error) || 'تعذر إعداد القيد الأولي.' };
        var es = sx.book.je.slice(n0), lines = [];
        es.forEach(function (e) { e.lines.forEach(function (l) { lines.push({ a: l.a, s: l.s, w: l.w || 0 }); }); });
        var p = st(s); p.drSeq += 1;
        var d = { id: 'DR-' + pad(p.drSeq), kind: kind, name: K.name, args: JSON.parse(JSON.stringify(args)), date: es.length ? es[0].date : s.inv.date, ref: (extra && extra.ref) || (es.length ? es[0].ref : ''), desc: 'قيد أولي: ' + K.name + (extra && extra.desc ? ' ' + extra.desc : '') + '، لا يؤثر على أي حساب حتى الترحيل', lines: lines };
        p.dr.push(d); return { draft: d };
    }
    function post(s, id) {
        var p = st(s), d = null, i; for (i = 0; i < p.dr.length; i++) if (p.dr[i].id === id) { d = p.dr[i]; break; }
        if (!d) return { error: 'القيد الأولي غير موجود.' };
        var r = runK(s, d.kind, JSON.parse(JSON.stringify(d.args)));
        if (!r || r.error) return { error: 'تعذر الترحيل: ' + ((r && r.error) || '') + ' (القيد الأولي باق كما هو).' };
        p.dr.splice(i, 1); return { ok: true, result: r, draft: d };
    }
    function on(s) { return s.settings.draftMode !== 'direct'; }
    // وضع القيود: draft (الافتراضي) = كل مستند يبدأ قيدا أوليا، direct = كل مستند يرحّل مباشرة. السلوك واحد لكل أنواع المستندات.
    function submit(s, kind, args, extra) {
        if (on(s)) return stage(s, kind, args, extra);
        var K = KINDS[kind]; if (!K) return { error: 'نوع مستند غير معروف.' };
        var r = runK(s, kind, args); if (!r || r.error) return { error: (r && r.error) || 'تعذر التنفيذ.' };
        return { posted: true, result: r };
    }
    function msgDraft(r, what) { return 'حُفظ ' + what + ' كقيد أولي ' + r.draft.id + ' بلا أي أثر على الحسابات. رحّله من تبويب "القيود الأولية".'; }
    function modeSwitch(ctx, s) {
        var ui = ctx.ui; ui.setDM = on(s) ? 'draft' : 'direct';
        var el = U.select(ui, 'setDM', 'وضع القيود (يسري على كل المستندات بنفس الطريقة)', [['draft', 'قيد أولي أولا (الافتراضي): كل مستند يُحفظ كقيد "أولي" ولا يؤثر على الحسابات حتى الترحيل'], ['direct', 'ترحيل مباشر: كل مستند يدخل الدفاتر وميزان المراجعة فور إصداره']]);
        el.querySelector('select').addEventListener('change', function () { s.settings.draftMode = ui.setDM; });
        return el;
    }
    function discard(s, id) { var p = st(s); for (var i = 0; i < p.dr.length; i++) if (p.dr[i].id === id) { p.dr.splice(i, 1); return { ok: true }; } return { error: 'غير موجود.' }; }
    function checks(s) {
        var bad = list(s).filter(function (d) { var t = 0; d.lines.forEach(function (l) { t += l.s; }); return Math.abs(t) > 0.05; });
        return [{ ok: bad.length === 0, label: 'كل قيد أولي متوازن (مدين = دائن)' }];
    }
    function tab(ctx, s) {
        var ui = ctx.ui, sec = U.section('القيود الأولية للمستندات');
        if (ui._dr) { sec.appendChild(h('div', { class: 'gs-msg ' + (ui._dr.bad ? 'gs-err' : 'gs-ok'), role: 'status' }, ui._dr.t)); ui._dr = null; }
        sec.appendChild(U.note('كل مستند (فاتورة، إشعار دائن، سداد مورد، سند قبض أو صرف، تسوية رصيد) يُحفظ أولا كقيد "أولي". لا يؤثر على أي حساب أو تقرير أو رصيد فاتورة أو مخزون حتى تضغط ترحيل. أوامر الشراء تعمل بنفس الطريقة من تبويب المشتريات.'));
        var L = list(s);
        if (!L.length) { sec.appendChild(U.note('لا توجد قيود أولية معلقة.')); return sec; }
        var box = h('div', { class: 'gs-list' });
        L.slice().reverse().forEach(function (d) {
            var body = h('div', { class: 'gs-wo-body' }), dr = 0, cr = 0;
            d.lines.forEach(function (l) { if (l.s > 0) dr += l.s; else cr -= l.s; body.appendChild(h('div', { class: 'gs-row gs-col' }, h('span', null, (l.s >= 0 ? 'مدين ' : 'دائن ') + l.a + ' ' + acc.acctName(l.a)), h('span', null, M(Math.abs(l.s)) + (l.w ? ' · ' + l.w.toFixed(3) + ' جم' : '')))); });
            var fb = h('div', { class: 'gs-msg', role: 'status' });
            body.appendChild(fb);
            body.appendChild(U.btn('ترحيل', function () { var r = post(s, d.id); if (r.error) { U.setMsg(fb, r.error, true); return; } ui._dr = { t: 'رُحّل ' + d.id + ' (' + d.name + ') وصدر قيده النهائي.' }; ctx.refresh(); }));
            body.appendChild(U.btn('حذف القيد الأولي', function () { discard(s, d.id); ui._dr = { t: 'حُذف ' + d.id + ' بلا أي أثر على الحسابات.' }; ctx.refresh(); }, 'secondary'));
            box.appendChild(h('details', { class: 'gs-wo' }, h('summary', null, h('strong', null, d.id), ' · أولي · ' + d.name + ' · ' + d.date + ' · مدين ' + M(dr)), body));
        });
        sec.appendChild(box);
        var ex = h('div', null, h('table', null, h('thead', null, h('tr', null, ['رقم', 'المستند', 'التاريخ', 'الحساب', 'اسم الحساب', 'مدين', 'دائن'].map(function (x) { return h('th', null, x); }))),
            h('tbody', null, L.reduce(function (rows, d) { d.lines.forEach(function (l) { rows.push(h('tr', null, [d.id, d.name, d.date, l.a, acc.acctName(l.a)].map(function (x) { return h('td', null, String(x)); }).concat([h('td', { 'data-n': l.s > 0 ? l.s : 0 }, String(l.s > 0 ? r2(l.s) : 0)), h('td', { 'data-n': l.s < 0 ? -l.s : 0 }, String(l.s < 0 ? r2(-l.s) : 0))]))); }); return rows; }, []))));
        sec.appendChild(U.exportBtn(function () { return ex; }, 'القيود الأولية'));
        return sec;
    }
    S.ops.dr = { submit: submit, on: on, msgDraft: msgDraft, modeSwitch: modeSwitch, stage: stage, post: post, discard: discard, list: list, checks: checks, tab: tab, register: register, KINDS: KINDS };
})();
