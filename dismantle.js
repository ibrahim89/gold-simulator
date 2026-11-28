/*
 * dismantle.js: قطع الفروع المستلمة للتفكيك في المصنع، مشترك بين المحاكيين.
 * القطعة ملك الشركة (نفس المنشأة القانونية) وتصل من فرع أو معرض. عند الاستلام تصير مخزون المصنع بالتكلفة المحوّلة.
 *   الاستلام:  مدين 1209 قطع مستلمة للتفكيك (بالوزن الخالص للذهب فيها) / دائن 2303 حساب الفروع (تحويلات بين الفروع).
 *              لا ضريبة على التحويل بين الفروع في المحاكي (نفس المنشأة). يُراجعها المحاسب (قد يلزم إشعار تحويل أو معالجة ضريبية حسب الحالة).
 *   التفكيك:   مدين 1201 ذهب (حسب العيار، بالخالص) + مدين 1205 أحجار + مدين 5105 فاقد الذهب (خياس) + مدين 5107 أحجار مفقودة / دائن 1209 بتكلفة القطعة.
 * طريقة توزيع التكلفة (مذكورة على الشاشة):
 *   1) قيمة الأحجار = مجموع القيم التقديرية المكتوبة عند الاستلام (وإن لم تُكتب فالأحجار بلا تكلفة والتكلفة كلها للذهب). 2) تكلفة الذهب = التكلفة - قيمة الأحجار.
 *   3) الذهب: يوزع بالوزن الخالص: المستعاد يدخل 1201 والفاقد (الخالص الأولي - المستعاد) يذهب إلى 5105 بنفس سعر الغرام الخالص.
 *   4) الأحجار: بالقيراط: المستعاد يدخل 1205 (ودفعة أحجار لكل بند) والناقص يذهب إلى 5107.
 * فحص الفاقد: نسبة الفاقد من الذهب الخالص مقابل النسبة المسموحة في الخياس (الافتراضي 0.5%) مع تحذير عند التجاوز.
 * أوامر التعديل (قطع الفروع المرسلة للتعديل أو الصيانة): تُستلم بنفس قيد الاستلام (1209 / 2303) ثم أمر تعديل بقيود: ذهب مضاف مدين 1209 / دائن 1201 بمتوسط التكلفة،
 *   أحجار مضافة مدين 1209 / دائن 1205 بمتوسط الدفعة، ذهب أو أحجار مسحوبة مدين 1201 أو 1205 / دائن 1209، فاقد الذهب مدين 5105 / دائن 1209،
 *   أجور المصنع: الافتراضي تُضاف لتكلفة القطعة (مدين 1209 / دائن 2102)، أو تُحمَّل على الفرع (مدين 2303 / دائن 4104) حسب إعداد الإعدادات. الإرجاع للفرع: مدين 2303 / دائن 1209 بالتكلفة المحدّثة.
 * كل مستند يمر بوضع القيود (أولي أو مباشر) وعكسه بقيد عكسي. التتبع: لكل مكوّن صينية أو موقع، وبحث عكسي من الصينية أو الدفعة إلى القطعة.
 */
(function () {
    'use strict';
    var S = window.Sim, acc = S.acc, U = S.ui, r2 = acc.r2, r4 = acc.r4, h = U.h, M = U.M, num = U.num, N = U.N;
    S.ops = S.ops || {};
    function mod() { return S.m1 || S.m2; }
    function fail(t) { return { error: t }; }
    function pad(n) { var x = String(n); while (x.length < 3) x = '0' + x; return x; }
    function st(s) { var o = s.inv.ops; if (!o) o = s.inv.ops = {}; if (!o.dm) o.dm = { pcs: [], seq: 0, ords: [], oseq: 0 }; var d = o.dm;
        if (!d.branches) { d.branches = ['المنار - جدة', 'حراء - جدة', 'العليا - الرياض', 'التحلية - الرياض', 'الظهران - الدمام'].map(function (n, i) { return { id: 'BR-' + (i + 1), name: n, active: true, type: 'branch', city: '' }; }); d.branches.push({ id: 'BR-6', name: 'السليمانية', active: true, type: 'treasury', city: '' }); d.bseq = 6; d.bor = []; d.boseq = 0; }
        if (!d.branches.some(function (b) { return b.name === 'السليمانية'; })) { d.bseq = Math.max(d.bseq, 5) + 1; d.branches.push({ id: 'BR-' + d.bseq, name: 'السليمانية', active: true, type: 'treasury', city: '' }); }
        return d; }
    function trName(s) { var b = st(s).branches.filter(function (x) { return x.type === 'treasury' && x.active; })[0]; return b ? b.name : ''; }
    function viaOf(s, v) { return v === 'direct' || v === '' && false ? '' : trName(s); }
    function pty(p) { return p.party != null ? p.party : p.branch; }
    function brOk(s, name) { return st(s).branches.some(function (b) { return b.name === name && b.active; }); }
    function addBranch(s, name) { name = String(name || '').trim(); if (!name) return fail('اكتب اسم الفرع.'); var d = st(s); if (d.branches.some(function (b) { return b.name === name; })) return fail('الفرع موجود بالفعل.'); d.bseq += 1; d.branches.push({ id: 'BR-' + d.bseq, name: name, active: true }); return { ok: true }; }
    function renameBranch(s, id, name) { name = String(name || '').trim(); var d = st(s), b = d.branches.filter(function (x) { return x.id === id; })[0]; if (!b) return fail('الفرع غير موجود.'); if (!name) return fail('اكتب الاسم.'); if (d.branches.some(function (x) { return x.name === name && x !== b; })) return fail('الاسم مستخدم.'); var old = b.name; b.name = name; d.pcs.forEach(function (p) { if (p.branch === old) p.branch = name; }); d.ords.forEach(function (o) { if (o.branch === old) o.branch = name; }); d.bor.forEach(function (o) { if (o.branch === old) o.branch = name; }); return { ok: true }; }
    function setBranchCity(s, id, city) { var b = st(s).branches.filter(function (x) { return x.id === id; })[0]; if (!b) return fail('الفرع غير موجود.'); b.city = String(city || '').trim(); return { ok: true }; }
    function toggleBranch(s, id) { var b = st(s).branches.filter(function (x) { return x.id === id; })[0]; if (!b) return fail('الفرع غير موجود.'); b.active = !b.active; return { ok: true }; }
    function pcOf(s, id) { var L = st(s).pcs; for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
    function ordOf(s, id) { var L = st(s).ords; for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
    function allowedPct(s) { return s.inv.cg && s.inv.cg.pct != null ? s.inv.cg.pct : 0.5; }
    var ST = { rec: 'مستلمة', dis: 'قيد التفكيك', done: 'تم التفكيك', rev: 'معكوسة', mod: 'تم التعديل (جاهزة للإرجاع)', ret: 'أُعيدت للفرع' };
    function stLabel(p) { return p.type === 'mod' && p.status === 'dis' ? 'قيد التعديل' : ST[p.status]; }
    var WORKS = ['إضافة ذهب', 'إضافة ألماس أو أحجار', 'تغيير قفل أو خطاف إلى حلقة تعليق', 'تكبير أو تصغير مقاس', 'تلميع', 'تحويل نوع القطعة (مثل فردة حلق إلى تعليقة)', 'إصلاح', 'أخرى'];
    function laborMode(s) { return s.settings && s.settings.dmLabor === 'charge' ? 'charge' : 'capitalize'; }
    var KINDS = { gold: 'ذهب (قطعة أو سبيكة)', scrap: 'كسر ذهب', stone: 'ألماس', other: 'حجر آخر' };

    // ---------- الاستلام ----------
    function cleanStones(a, s) { return (a.stones || []).map(function (x) { var ty = String(x.type || '').trim(), ca = r4(num(x.carats)), v = r2(num(x.value)); if (!(v > 0) && s && S.ops.mk && ca > 0) { var mp = S.ops.mk.stonePrice(s, ty); if (mp > 0) v = r2(ca * mp); } return { type: ty, carats: ca, value: v }; }).filter(function (x) { return x.carats > 0; }); }
    function planReceive(s, a) {
        var barcode = String(a.barcode || '').trim(), branch = String(a.branch || '').trim(), desc = String(a.desc || '').trim();
        if (!barcode) return fail('اكتب رقم القطعة أو الباركود.'); if (!branch) return fail('اختر الفرع المرسل.'); if (!brOk(s, branch)) return fail('الفرع ' + branch + ' غير موجود في قائمة الفروع أو موقوف.'); if (!desc) return fail('اكتب وصف القطعة.');
        if (!a.dupOk && st(s).pcs.some(function (p) { return p.barcode === barcode && p.status !== 'rev'; })) return fail('الباركود ' + barcode + ' مسجل لقطعة أخرى.');
        var kraw = String(a.karat == null ? '' : a.karat).trim(), wraw = String(a.weight == null ? '' : a.weight).trim(), craw = String(a.cost == null ? '' : a.cost).trim();
        var k = num(a.karat), w = r4(num(a.weight)), cost = r2(num(a.cost)), stones = cleanStones(a, s), warn = [];
        if (kraw && !(k > 0 && k <= 24)) return fail('العيار غير صالح (يجب بين 1 و24 أو يترك فارغا).'); if (wraw && !(w > 0)) return fail('الوزن الإجمالي غير صالح (رقم أكبر من صفر أو يترك فارغا).'); if (craw && !(cost >= 0)) return fail('التكلفة غير صالحة.');
        var car = 0, sv = 0; stones.forEach(function (x) { car = r4(car + x.carats); sv = r2(sv + x.value); });
        var gw = a.goldW !== '' && a.goldW != null && num(a.goldW) > 0 ? r4(num(a.goldW)) : (w > 0 ? r4(w - car * 0.2) : 0);
        if (w > 0 && !(gw > 0)) return fail('وزن الذهب في القطعة غير صالح. اكتبه يدويا.'); if (gw > w + 0.00005) return fail('وزن الذهب أكبر من الوزن الإجمالي.');
        if (cost > 0 && sv > cost + 0.005) return fail('القيمة التقديرية للأحجار (' + sv.toFixed(2) + ') أكبر من تكلفة القطعة (' + cost.toFixed(2) + ').');
        if (!(k > 0)) warn.push('العيار غير مدخل'); if (!(w > 0)) warn.push('الوزن غير مدخل'); if (!stones.length && !(w > 0)) warn.push('الأحجار غير مدخلة'); if (!(cost > 0)) warn.push('التكلفة التاريخية غير مدخلة (تُسجَّل صفرا)');
        var incomplete = !(k > 0 && w > 0 && gw > 0), pure = incomplete ? 0 : r4(gw * k / 24);
        if (warn.length && !a.force) return { error: 'بيانات غير مكتملة: ' + warn.join('، ') + '. يمكن الاستلام رغم النقص وتُعلَّم القطعة "بيانات ناقصة" حتى تكتمل عند التفكيك أو التعديل.', warn: true, warnings: warn };
        return { via: viaOf(s, a.via), type: a.ptype === 'mod' ? 'mod' : 'dis', barcode: barcode, branch: branch, desc: desc, karat: k, weight: w, goldW: gw, pure: pure, cost: cost, stones: stones, carats: car, stonesValue: sv, goldCost: r2(cost - sv), incomplete: incomplete, warnings: warn,
            lines: cost > 0 || pure > 0 ? [{ a: '1209', w: pure, s: cost }, { a: '2303', w: 0, s: -cost }] : [] };
    }
    function receive(s, a) {
        var pl = planReceive(s, a); if (pl.error) return pl;
        var p = st(s); p.seq += 1; var id = 'DP-' + pad(p.seq), n0 = s.book.je.length;
        if (pl.lines.length) acc.post(s.book, 'استلام قطعة ' + id + ' (' + pl.barcode + ') من فرع ' + pl.branch + (pl.via ? ' عبر ' + pl.via : ' مباشرة') + ': ' + pl.desc, id, pl.lines);
        var rec = { id: id, date: s.inv.date, barcode: pl.barcode, branch: pl.branch, desc: pl.desc, karat: pl.karat, weight: pl.weight, goldW: pl.goldW, pure: pl.pure, cost: pl.cost, stones: pl.stones, carats: pl.carats, stonesValue: pl.stonesValue,
            type: pl.type, via: pl.via, party: pl.via || pl.branch, cost0: pl.cost, goldCost: pl.goldCost, status: 'rec', order: null, mods: [], incomplete: pl.incomplete, warnings: pl.warnings, forced: pl.warnings.length > 0, imp: a.impRef || null, impFlags: a.impFlags || null, jeFrom: n0, jeTo: s.book.je.length };
        p.pcs.push(rec); return { piece: rec, plan: pl };
    }
    function revJE(s, from, to, ref) { for (var j = from; j < to; j++) { var e = s.book.je[j]; acc.post(s.book, 'عكس قيد J' + e.n + ': ' + e.desc, ref, e.lines.map(function (l) { return { a: l.a, w: -l.w, s: -l.s }; })); } }
    function reverseReceive(s, id) {
        var p = pcOf(s, id); if (!p) return fail('القطعة غير موجودة.'); if (p.status === 'rev') return fail('الاستلام معكوس بالفعل.');
        if (p.status === 'done') return fail('تم تفكيك القطعة. اعكس أمر التفكيك أولا.');
        if (p.status === 'ret' && p.ret) return fail('أُعيدت القطعة للفرع. اعكس الإرجاع أولا.');
        if (p.status === 'mod' || p.status === 'ret' || (p.mods || []).length) return fail('القطعة عليها أوامر تعديل أو أُعيدت للفرع. اعكسها أولا.');
        revJE(s, p.jeFrom, p.jeTo, p.id); p.status = 'rev'; return { piece: p };
    }
    function start(s, id) {
        var p = pcOf(s, id); if (!p) return fail('القطعة غير موجودة.'); if (p.status !== 'rec') return fail('القطعة ليست بحالة "مستلمة".');
        p.status = 'dis'; return { piece: p };
    }

    // ---------- أمر التفكيك ----------
    function o_val(s, x) { var sv = x.sv != null ? num(x.sv) : 0; if (sv > 0) return r2(sv); var mp = S.ops.mk ? S.ops.mk.stonePrice(s, x.stype || x.detail) : 0; return mp > 0 ? r2(mp * x.carats) : 0; }
    function plan(s, a) {
        var p = pcOf(s, a.piece); if (!p) return fail('اختر القطعة.'); if (p.type === 'mod') return fail('هذه قطعة تعديل وليست للتفكيك.'); if (p.status !== 'rec' && p.status !== 'dis') return fail('القطعة ليست في حالة تسمح بالتفكيك (' + ST[p.status] + ').');
        var outs = [], i, o;
        for (i = 0; i < (a.outs || []).length; i++) {
            o = a.outs[i]; var kind = o.kind, g = r4(num(o.grams)), c = r4(num(o.carats)), tray = String(o.tray || '').trim(), det = String(o.detail || '').trim();
            if (!kind && !g && !c && !tray && !det) continue;
            if (!KINDS[kind]) return fail('اختر نوع المكوّن في البند ' + (i + 1) + '.');
            if (!tray) return fail('اكتب الصينية أو الموقع للبند ' + (i + 1) + '.');
            if (kind === 'gold' || kind === 'scrap') {
                var k = num(o.karat); if (!(k > 0 && k <= 24)) return fail('اكتب العيار في البند ' + (i + 1) + '.'); if (!(g > 0)) return fail('اكتب الوزن بالجرام في البند ' + (i + 1) + '.');
                outs.push({ kind: kind, karat: k, grams: g, carats: 0, detail: det || KINDS[kind], tray: tray, pure: r4(g * k / 24), value: 0 });
            } else { if (!(c > 0)) return fail('اكتب القيراط في البند ' + (i + 1) + '.'); outs.push({ kind: kind, karat: 0, grams: 0, carats: c, detail: det || KINDS[kind], tray: tray, pure: 0, value: 0, sv: o.value, stype: String(o.stype || '').trim() }); }
        }
        if (!outs.length) return fail('اكتب مكوّنا واحدا على الأقل.');
        var gold = outs.filter(function (x) { return x.kind === 'gold' || x.kind === 'scrap'; }), stn = outs.filter(function (x) { return x.kind === 'stone' || x.kind === 'other'; });
        var recPure = 0, recCar = 0; gold.forEach(function (x) { recPure = r4(recPure + x.pure); }); stn.forEach(function (x) { recCar = r4(recCar + x.carats); });
        if (!p.incomplete && recPure > p.pure + 0.00005) return fail('الذهب المستعاد (' + recPure.toFixed(4) + ' خالص) أكبر من الذهب في القطعة (' + p.pure.toFixed(4) + ' خالص).');
        if (!p.incomplete && recCar > p.carats + 0.00005) return fail('الأحجار المستعادة (' + recCar + ' قيراط) أكبر من المستلمة (' + p.carats + ' قيراط).');
        if (!gold.length && !stn.length) return fail('لا مكوّنات.');
        if (p.incomplete) {
            // القطعة مستلمة بوصف عام: توزّع التكلفة التاريخية كلها على المكوّنات الفعلية. الأحجار بقيمتها المدخلة للبند أو بسعر السوق للقيراط، والباقي على الذهب بوزنه الخالص.
            var stV = 0; stn.forEach(function (x) { var iv = o_val(s, x); x.value = iv; stV = r2(stV + iv); });
            if (stV > p.cost + 0.005) return fail('قيمة الأحجار المقدّرة (' + stV.toFixed(2) + ') أكبر من التكلفة التاريخية للقطعة (' + p.cost.toFixed(2) + ').');
            var gV = r2(p.cost - stV); if (!gold.length && gV > 0.005) { gV = 0; stn.length && (stn[stn.length - 1].value = r2(stn[stn.length - 1].value + p.cost - stV)); stV = p.cost; }
            function spread2(list, total, key) { var left = total, base = 0; list.forEach(function (x) { base += x[key]; }); list.forEach(function (x, j) { var v = j === list.length - 1 ? left : (base > 0 ? r2(total * x[key] / base) : 0); x.value = v; left = r2(left - v); }); }
            if (gold.length) spread2(gold, gV, 'pure');
            var lines0 = []; if (gV > 0 || recPure > 0) lines0.push({ a: '1201', w: recPure, s: gV }); if (stV > 0) lines0.push({ a: '1205', w: 0, s: stV }); lines0.push({ a: '1209', w: 0, s: -p.cost });
            return { piece: p, outs: outs, recPure: recPure, recCar: recCar, lossPure: 0, lossVal: 0, goldRecVal: gV, stRecVal: stV, missCar: 0, missVal: 0, pct: 0, allowed: allowedPct(s), exceeded: false, lines: lines0, incompleteBasis: true };
        }
        var lossPure = r4(p.pure - recPure), goldRecVal = p.pure > 0 ? r2(p.goldCost * recPure / p.pure) : 0, lossVal = r2(p.goldCost - goldRecVal);
        var missCar = r4(p.carats - recCar), stRecVal = p.carats > 0 ? r2(p.stonesValue * recCar / p.carats) : 0, missVal = r2(p.stonesValue - stRecVal);
        if (lossPure < 0.00005) { lossPure = 0; goldRecVal = p.goldCost; lossVal = 0; }
        // توزيع القيم على البنود، والباقي على آخر بند حتى لا يضيع هللة
        function spread(list, total, key) { var left = total, base = 0; list.forEach(function (x) { base += x[key]; }); list.forEach(function (x, j) { var v = j === list.length - 1 ? left : (base > 0 ? r2(total * x[key] / base) : 0); x.value = v; left = r2(left - v); }); }
        spread(gold, goldRecVal, 'pure'); spread(stn, stRecVal, 'carats');
        var pct = p.pure > 0 ? r4(lossPure / p.pure * 100) : 0, allowed = allowedPct(s);
        var lines = [];
        if (goldRecVal > 0 || recPure > 0) lines.push({ a: '1201', w: recPure, s: goldRecVal });
        if (stRecVal > 0) lines.push({ a: '1205', w: 0, s: stRecVal });
        if (lossPure > 0 || lossVal > 0) lines.push({ a: '5105', w: lossPure, s: lossVal });
        if (missVal > 0) lines.push({ a: '5107', w: 0, s: missVal });
        lines.push({ a: '1209', w: -p.pure, s: -p.cost });
        return { piece: p, outs: outs, recPure: recPure, recCar: recCar, lossPure: lossPure, lossVal: lossVal, goldRecVal: goldRecVal, stRecVal: stRecVal, missCar: missCar, missVal: missVal, pct: pct, allowed: allowed, exceeded: pct > allowed + 1e-9, lines: lines };
    }
    function dismantle(s, a) {
        var pl = plan(s, a); if (pl.error) return pl; var p = pl.piece, d = st(s); d.oseq += 1; var id = 'DM-' + pad(d.oseq), n0 = s.book.je.length, ad = mod().invAdapter, ss = S.ops.ss;
        acc.post(s.book, 'تفكيك القطعة ' + p.id + ' (' + p.barcode + ')' + (pl.exceeded ? ' (فاقد متجاوز)' : ''), id, pl.lines);
        pl.outs.forEach(function (x, j) {
            x.n = j + 1;
            if (x.kind === 'gold' || x.kind === 'scrap') ad.adjustStock(s, x.karat, x.grams, id, 'ذهب من تفكيك القطعة ' + p.id + ' (' + x.detail + ')');
            else if (x.value > 0 && ss && ss.addLot) { var r = ss.addLot(s, { desc: x.detail + ' من القطعة ' + p.id + ' · ' + x.tray, carats: x.carats, pieces: 1, cost: x.value, date: s.inv.date }); if (r.error) throw new Error(r.error); x.lot = r.lot.id; x.lotRec = r.rec.id; }
        });
        var o = { id: id, date: s.inv.date, piece: p.id, barcode: p.barcode, branch: p.branch, outs: pl.outs, recPure: pl.recPure, lossPure: pl.lossPure, lossVal: pl.lossVal, pct: pl.pct, allowed: pl.allowed, exceeded: pl.exceeded, missCar: pl.missCar, missVal: pl.missVal, cost: p.cost, jeFrom: n0, jeTo: s.book.je.length, reversed: false };
        if (p.incomplete) { o.inc0 = { karat: p.karat, weight: p.weight, goldW: p.goldW, pure: p.pure, carats: p.carats, goldCost: p.goldCost, stonesValue: p.stonesValue, stones: p.stones }; o.basis = 'cost'; o.goldVal = pl.goldRecVal; o.stVal = pl.stRecVal; p.incomplete = false; p.completedAt = id; }
        d.ords.push(o); p.status = 'done'; p.order = id; return { order: o, plan: pl };
    }
    function reverseOrder(s, id) {
        var o = ordOf(s, id); if (!o || o.kind === 'mod') return fail('أمر التفكيك غير موجود.'); if (o.reversed) return fail('الأمر معكوس بالفعل.');
        var ad = mod().invAdapter, ss = S.ops.ss, need = {}, bad = null;
        o.outs.forEach(function (x) {
            if (x.kind === 'gold' || x.kind === 'scrap') need[x.karat] = r4((need[x.karat] || 0) + x.grams);
            else if (x.lot) { var l = ss.st(s).lots.filter(function (z) { return z.id === x.lot; })[0]; if (!l || Math.abs(l.rCar - l.carats) > 0.00005) bad = 'الأحجار ' + x.lot + ' صُرف منها. اعكس الصرف أولا.'; }
        });
        if (bad) return fail(bad);
        Object.keys(need).forEach(function (k) { if (need[k] > ad.stock(s, Number(k)).grams + 0.00005) bad = 'ذهب عيار ' + k + ' الناتج عن التفكيك استُخدم (المطلوب ' + need[k].toFixed(2) + ' جم والمتاح ' + ad.stock(s, Number(k)).grams.toFixed(2) + '). اعكس الحركات اللاحقة أولا.'; });
        if (bad) return fail(bad);
        for (var i = 0; i < o.outs.length; i++) { var x = o.outs[i]; if (x.lotRec) { var r = ss.reverse(s, x.lotRec); if (r.error) return r; } }
        revJE(s, o.jeFrom, o.jeTo, o.id);
        o.outs.forEach(function (x) { if (x.kind === 'gold' || x.kind === 'scrap') ad.adjustStock(s, x.karat, -x.grams, o.id, 'عكس تفكيك ' + o.id); });
        var p = pcOf(s, o.piece); if (p) { p.status = 'dis'; p.order = null; if (o.basis === 'cost') p.incomplete = true; } o.reversed = true; return { order: o };
    }


    // ---------- أوامر التعديل ----------
    function rows(a, keys) { return (a || []).map(function (x) { return x; }); }
    function planMod(s, a) {
        var p = pcOf(s, a.piece); if (!p) return fail('اختر القطعة.'); if (p.type !== 'mod') return fail('هذه قطعة تفكيك وليست للتعديل.');
        if (p.status !== 'rec' && p.status !== 'dis' && p.status !== 'mod') return fail('القطعة ليست في المصنع (' + ST[p.status] + ').');
        if (WORKS.indexOf(a.work) < 0) return fail('اختر نوع العمل.');
        var ad = mod().invAdapter, c24 = ad.stock(s, 24).cost24, i, x;
        var addG = [], remG = [], addS = [], remS = [], parts = [];
        for (i = 0; i < (a.addGold || []).length; i++) { x = a.addGold[i]; var g = r4(num(x.grams)), k = num(x.karat); if (!g && !x.karat) continue; if (!(g > 0) || !(k > 0 && k <= 24)) return fail('ذهب مضاف: اكتب العيار والوزن.'); addG.push({ karat: k, grams: g, pure: r4(g * k / 24), value: 0 }); }
        for (i = 0; i < (a.remGold || []).length; i++) { x = a.remGold[i]; var g2 = r4(num(x.grams)), k2 = num(x.karat); if (!g2 && !x.karat) continue; if (!(g2 > 0) || !(k2 > 0 && k2 <= 24)) return fail('ذهب مسحوب: اكتب العيار والوزن.'); if (!String(x.tray || '').trim()) return fail('ذهب مسحوب: اكتب الصينية أو الموقع.'); remG.push({ karat: k2, grams: g2, pure: r4(g2 * k2 / 24), tray: String(x.tray).trim(), detail: String(x.detail || '').trim(), value: 0 }); }
        for (i = 0; i < (a.addStones || []).length; i++) { x = a.addStones[i]; var c = r4(num(x.carats)); if (!x.lot && !c) continue; var l = S.ops.ss.lot(s, x.lot); if (!l) return fail('أحجار مضافة: اختر دفعة الأحجار.'); if (!(c > 0)) return fail('أحجار مضافة: اكتب القيراط.'); if (c > l.rCar + 0.00005) return fail('المتبقي في الدفعة ' + l.id + ' هو ' + l.rCar + ' قيراط.'); addS.push({ lot: l.id, type: l.desc, carats: c, value: c >= l.rCar - 0.00005 ? l.rCost : r2(l.rCost * c / l.rCar) }); }
        var lotUse = {}; addS.forEach(function (z) { lotUse[z.lot] = r4((lotUse[z.lot] || 0) + z.carats); }); var badLot = null; Object.keys(lotUse).forEach(function (k3) { if (lotUse[k3] > S.ops.ss.lot(s, k3).rCar + 0.00005) badLot = k3; }); if (badLot) return fail('مجموع القيراط من الدفعة ' + badLot + ' أكبر من المتبقي.');
        for (i = 0; i < (a.remStones || []).length; i++) { x = a.remStones[i]; var c2 = r4(num(x.carats)); if (!c2 && !x.type) continue; if (!(c2 > 0)) return fail('أحجار مسحوبة: اكتب القيراط.'); if (!String(x.tray || '').trim()) return fail('أحجار مسحوبة: اكتب الصينية أو الموقع.'); remS.push({ type: String(x.type || 'حجر').trim(), carats: c2, tray: String(x.tray).trim(), value: x.value !== '' && x.value != null && num(x.value) >= 0 ? r2(num(x.value)) : null }); }
        (a.parts || []).forEach(function (t) { var d = String(t || '').trim(); if (d) parts.push(d); });
        var labor = r2(num(a.labor)), lossG = r4(num(a.lossG)); if (labor < 0 || lossG < 0) return fail('لا قيم سالبة.');
        // الذهب
        var addP = 0, remP = 0, addV = 0, remV = 0; addG.forEach(function (z) { z.value = r2(z.pure * c24); addP = r4(addP + z.pure); addV = r2(addV + z.value); });
        var upg = p.pure > 0 ? p.goldCost / p.pure : c24; remG.forEach(function (z) { z.value = r2(z.pure * upg); remP = r4(remP + z.pure); remV = r2(remV + z.value); });
        var pure1 = r4(p.pure + addP - remP), gc1 = r2(p.goldCost + addV - remV); if (pure1 < -0.00005) return fail('الذهب المسحوب أكبر من الذهب في القطعة.');
        var lossP = r4(lossG * p.karat / 24); if (lossP > pure1 + 0.00005) return fail('فاقد الذهب أكبر من الذهب في القطعة.');
        var unit = pure1 > 0 ? gc1 / pure1 : 0, lossV = r2(lossP * unit);
        // الأحجار
        var addSV = 0, addSC = 0, remSC = 0, remSV = 0; addS.forEach(function (z) { addSV = r2(addSV + z.value); addSC = r4(addSC + z.carats); });
        var upc = p.carats > 0 ? p.stonesValue / p.carats : 0; remS.forEach(function (z) { if (z.value == null) z.value = r2(z.carats * upc); remSC = r4(remSC + z.carats); remSV = r2(remSV + z.value); });
        if (remSC > p.carats + addSC + 0.00005) return fail('الأحجار المسحوبة (' + remSC + ' قيراط) أكبر من الأحجار في القطعة.'); if (remSV > p.stonesValue + addSV + 0.005) return fail('قيمة الأحجار المسحوبة أكبر من قيمة الأحجار في القطعة.');
        var allowed = allowedPct(s), base = r4(p.pure + addP), pct = base > 0 ? r4(lossP / base * 100) : 0;
        var goldW1 = pure1 > 0 ? r4(pure1 * 24 / p.karat) : 0, expW = r4(p.weight + addG.reduce(function (t, z) { return t + z.grams; }, 0) + (addSC - remSC) * 0.2 - remG.reduce(function (t, z) { return t + z.grams; }, 0) - lossG);
        var wAfter = a.weightAfter !== '' && a.weightAfter != null && num(a.weightAfter) > 0 ? r4(num(a.weightAfter)) : expW, varW = r4(wAfter - expW);
        var mode = laborMode(s), lines = [];
        if (addP > 0 || addV > 0) { lines.push({ a: '1209', w: addP, s: addV }); lines.push({ a: '1201', w: -addP, s: -addV }); }
        if (addSV > 0) { lines.push({ a: '1209', w: 0, s: addSV }); lines.push({ a: '1205', w: 0, s: -addSV }); }
        if (remP > 0 || remV > 0) { lines.push({ a: '1201', w: remP, s: remV }); lines.push({ a: '1209', w: -remP, s: -remV }); }
        if (remSV > 0) { lines.push({ a: '1205', w: 0, s: remSV }); lines.push({ a: '1209', w: 0, s: -remSV }); }
        if (lossP > 0 || lossV > 0) { lines.push({ a: '5105', w: lossP, s: lossV }); lines.push({ a: '1209', w: -lossP, s: -lossV }); }
        if (labor > 0) { if (mode === 'capitalize') { lines.push({ a: '1209', w: 0, s: labor }); lines.push({ a: '2102', w: 0, s: -labor }); } else { lines.push({ a: '2303', w: 0, s: labor }); lines.push({ a: '4104', w: 0, s: -labor }); } }
        if (!lines.length) return fail('لا توجد إضافات أو سحوبات أو أجور أو فاقد في هذا الأمر.');
        var cost1 = r2(gc1 - lossV + p.stonesValue + addSV - remSV + (mode === 'capitalize' ? labor : 0));
        return { piece: p, work: a.work, note: String(a.note || '').trim(), addG: addG, remG: remG, addS: addS, remS: remS, parts: parts, labor: labor, mode: mode, lossG: lossG, lossP: lossP, lossV: lossV, pct: pct, allowed: allowed, exceeded: pct > allowed + 1e-9,
            addV: addV, remV: remV, addSV: addSV, remSV: remSV, addP: addP, remP: remP, pure1: r4(pure1 - lossP), goldW1: r4(goldW1 - lossG), expW: expW, wAfter: wAfter, varW: varW, cost1: cost1, goldCost1: r2(gc1 - lossV + (mode === 'capitalize' ? labor : 0)),
            carats1: r4(p.carats + addSC - remSC), stonesValue1: r2(p.stonesValue + addSV - remSV), lines: lines };
    }
    function snap(p) { return { desc: p.desc, barcode: p.barcode, weight: p.weight, goldW: p.goldW, pure: p.pure, cost: p.cost, goldCost: p.goldCost, carats: p.carats, stonesValue: p.stonesValue, stones: JSON.parse(JSON.stringify(p.stones)), status: p.status }; }
    function modify(s, a) {
        var pl = planMod(s, a); if (pl.error) return pl; var p = pl.piece, d = st(s), ad = mod().invAdapter, ss = S.ops.ss;
        // التحقق من مخزون الذهب المضاف
        var need = {}; pl.addG.forEach(function (z) { need[z.karat] = r4((need[z.karat] || 0) + z.grams); });
        var bad = null; Object.keys(need).forEach(function (k) { if (need[k] > ad.stock(s, Number(k)).grams + 0.00005) bad = 'مخزون الذهب عيار ' + k + ' هو ' + ad.stock(s, Number(k)).grams.toFixed(2) + ' جم فقط.'; }); if (bad) return fail(bad);
        var nDesc = String(a.newDesc || '').trim(), nCode = String(a.newBarcode || '').trim(); if (nCode && nCode !== p.barcode && (codeTaken(s, nCode) || d.pcs.some(function (q) { return q !== p && q.barcode === nCode && q.status !== 'rev'; }))) return fail('الكود الجديد ' + nCode + ' مستخدم لصنف أو قطعة أخرى.');
        d.oseq += 1; var id = 'MD-' + pad(d.oseq), n0 = s.book.je.length, before = snap(p);
        acc.post(s.book, 'تعديل القطعة ' + p.id + ' (' + p.barcode + '): ' + pl.work + (pl.exceeded ? ' (فاقد متجاوز)' : ''), id, pl.lines);
        pl.addG.forEach(function (z) { ad.adjustStock(s, z.karat, -z.grams, id, 'ذهب مضاف للقطعة ' + p.id); });
        pl.remG.forEach(function (z) { ad.adjustStock(s, z.karat, z.grams, id, 'ذهب مسحوب من القطعة ' + p.id + ' (' + z.detail + ')'); });
        pl.addS.forEach(function (z) { var r = ss.take(s, z.lot, z.carats, 'أحجار ' + z.lot + ' مضافة للقطعة ' + p.id); if (r.error) throw new Error(r.error); z.rec = r.rec.id; });
        pl.remS.forEach(function (z) { if (z.value > 0) { var r = ss.addLot(s, { desc: z.type + ' مسحوب من القطعة ' + p.id + ' · ' + z.tray, carats: z.carats, pieces: 1, cost: z.value, date: s.inv.date }); if (r.error) throw new Error(r.error); z.lot = r.lot.id; z.lotRec = r.rec.id; } });
        // تحديث القطعة
        var stones = p.stones.map(function (x) { return { type: x.type, carats: x.carats, value: x.value }; });
        pl.addS.forEach(function (z) { stones.push({ type: z.type, carats: z.carats, value: z.value }); });
        pl.remS.forEach(function (z) { var left = z.carats; stones.forEach(function (x) { if (left > 0 && x.carats > 0 && (x.type === z.type || true)) { var t = Math.min(left, x.carats); x.carats = r4(x.carats - t); left = r4(left - t); } }); });
        p.stones = stones.filter(function (x) { return x.carats > 0; });
        if (nDesc) p.desc = nDesc; if (nCode) p.barcode = nCode; p.pure = pl.pure1; p.goldW = pl.goldW1; p.goldCost = pl.goldCost1; p.carats = pl.carats1; p.stonesValue = pl.stonesValue1; p.cost = pl.cost1; p.weight = pl.wAfter; p.status = 'mod'; p.mods.push(id);
        var o = { id: id, kind: 'mod', date: s.inv.date, piece: p.id, barcode: p.barcode, branch: p.branch, work: pl.work, note: pl.note, before: before, after: snap(p), addG: pl.addG, remG: pl.remG, addS: pl.addS, remS: pl.remS, parts: pl.parts, labor: pl.labor, mode: pl.mode,
            party: pty(p), lossG: pl.lossG, lossP: pl.lossP, lossV: pl.lossV, pct: pl.pct, allowed: pl.allowed, exceeded: pl.exceeded, expW: pl.expW, varW: pl.varW, jeFrom: n0, jeTo: s.book.je.length, reversed: false };
        d.ords.push(o); return { order: o, plan: pl };
    }
    function reverseMod(s, id) {
        var o = ordOf(s, id); if (!o || o.kind !== 'mod') return fail('أمر التعديل غير موجود.'); if (o.reversed) return fail('الأمر معكوس بالفعل.');
        var p = pcOf(s, o.piece); if (!p) return fail('القطعة غير موجودة.'); if (p.status === 'ret') return fail('أُعيدت القطعة للفرع. اعكس الإرجاع أولا.');
        if (p.mods[p.mods.length - 1] !== id) return fail('اعكس أحدث أمر تعديل على القطعة أولا (' + p.mods[p.mods.length - 1] + ').');
        var ad = mod().invAdapter, ss = S.ops.ss, need = {}, bad = null;
        o.remG.forEach(function (z) { need[z.karat] = r4((need[z.karat] || 0) + z.grams); });
        Object.keys(need).forEach(function (k) { if (need[k] > ad.stock(s, Number(k)).grams + 0.00005) bad = 'ذهب عيار ' + k + ' المسحوب استُخدم. اعكس الحركات اللاحقة أولا.'; });
        o.remS.forEach(function (z) { if (z.lot) { var l = ss.lot(s, z.lot); if (!l || Math.abs(l.rCar - l.carats) > 0.00005) bad = 'الأحجار ' + z.lot + ' صُرف منها. اعكس الصرف أولا.'; } });
        if (bad) return fail(bad);
        for (var i = 0; i < o.remS.length; i++) if (o.remS[i].lotRec) { var r = ss.reverse(s, o.remS[i].lotRec); if (r.error) return r; }
        for (var j = 0; j < o.addS.length; j++) { var r2_ = ss.reverse(s, o.addS[j].rec); if (r2_.error) return r2_; }
        revJE(s, o.jeFrom, o.jeTo, o.id);
        o.addG.forEach(function (z) { ad.adjustStock(s, z.karat, z.grams, o.id, 'عكس إضافة ذهب ' + o.id); });
        o.remG.forEach(function (z) { ad.adjustStock(s, z.karat, -z.grams, o.id, 'عكس سحب ذهب ' + o.id); });
        var b = o.before; if (b.desc != null) { p.desc = b.desc; p.barcode = b.barcode; } p.weight = b.weight; p.goldW = b.goldW; p.pure = b.pure; p.cost = b.cost; p.goldCost = b.goldCost; p.carats = b.carats; p.stonesValue = b.stonesValue; p.stones = JSON.parse(JSON.stringify(b.stones));
        p.mods.pop(); p.status = p.mods.length ? 'mod' : (b.status === 'mod' ? 'dis' : b.status); o.reversed = true; return { order: o };
    }
    function returnPiece(s, a) {
        var p = pcOf(s, a.piece); if (!p) return fail('اختر القطعة.'); if (p.type !== 'mod') return fail('الإرجاع لقطع التعديل فقط.'); if (p.status !== 'mod') return fail('لا تُرجَع القطعة قبل تنفيذ أمر تعديل عليها (' + stLabel(p) + ').');
        var n0 = s.book.je.length; acc.post(s.book, 'إرجاع القطعة ' + p.id + ' (' + p.barcode + ') إلى فرع ' + p.branch + ' بعد التعديل', p.id, [{ a: '2303', w: 0, s: p.cost }, { a: '1209', w: -p.pure, s: -p.cost }]);
        p.ret = { party: (a.via === 'direct' ? '' : (a.via === 'treasury' ? trName(s) : pty(p) === p.branch ? '' : pty(p))) || p.branch, date: s.inv.date, cost: p.cost, pure: p.pure, jeFrom: n0, jeTo: s.book.je.length }; p.status = 'ret'; return { piece: p };
    }
    function reverseReturn(s, id) {
        var p = pcOf(s, id); if (!p || p.status !== 'ret') return fail('القطعة غير معادة.'); revJE(s, p.ret.jeFrom, p.ret.jeTo, p.id); p.ret = null; p.status = 'mod'; return { piece: p };
    }
    function settingBox(ctx, s) {
        var ui = ctx.ui, box = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'أجور المصنع على تعديل قطع الفروع'));
        ui.dmLab = laborMode(s);
        box.appendChild(U.select(ui, 'dmLab', 'معالجة أجور التعديل', [['capitalize', 'تُضاف إلى تكلفة القطعة (الافتراضي): مدين 1209 / دائن 2102'], ['charge', 'تُحمَّل على الفرع منفصلة: مدين 2303 / دائن 4104']]));
        box.appendChild(U.btn('احفظ اختيار الأجور', function () { s.settings.dmLab = undefined; s.settings.dmLabor = ui.dmLab; ctx.refresh(); }, 'secondary'));
        box.appendChild(U.note('يسري على أوامر التعديل التالية فقط، وكل أمر يحفظ المعالجة التي نُفذ بها.'));
        box.appendChild(U.note('تحويل طلبيات الفروع للفرع بتكلفة المواد والأجور فقط (تكلفة أمر التصنيع بعد الفاقد)، دون هامش.'));
        return box;
    }

    // ---------- التتبع ----------
    function trace(s) {
        var rows = []; st(s).ords.forEach(function (o) { if (o.kind === 'mod') return; (o.outs || []).forEach(function (x) { rows.push({ order: o.id, rev: o.reversed, piece: o.piece, barcode: o.barcode, branch: o.branch, date: o.date, kind: KINDS[x.kind], detail: x.detail, karat: x.karat || '', grams: x.grams || '', carats: x.carats || '', tray: x.tray, lot: x.lot || '', value: x.value }); }); });
        return rows;
    }
    function modTrace(s) {
        var rows = []; st(s).ords.forEach(function (o) { if (o.kind !== 'mod') return;
            function add(act, kind, det, karat, g, c, tray, lot, val) { rows.push({ order: o.id + (o.reversed ? ' (معكوس)' : ''), piece: o.piece, barcode: o.barcode, branch: o.branch, date: o.date, work: o.work, act: act, kind: kind, detail: det, karat: karat || '', grams: g || '', carats: c || '', tray: tray || '', lot: lot || '', value: val }); }
            o.addG.forEach(function (z) { add('أُضيف', 'ذهب', 'ذهب مضاف', z.karat, z.grams, '', '', '', z.value); }); o.addS.forEach(function (z) { add('أُضيف', 'أحجار', z.type, '', '', z.carats, '', z.lot, z.value); });
            o.remG.forEach(function (z) { add('سُحب', 'ذهب', z.detail || 'ذهب مسحوب', z.karat, z.grams, '', z.tray, '', z.value); }); o.remS.forEach(function (z) { add('سُحب', 'أحجار', z.type, '', '', z.carats, z.tray, z.lot, z.value); });
            o.parts.forEach(function (t) { add('قطعة / جزء', 'وصف', t, '', '', '', '', '', 0); });
            if (o.lossG > 0) add('فاقد', 'ذهب', 'فاقد إلى 5105', '', o.lossG, '', '', '', o.lossV); if (o.labor > 0) add('أجور', 'مصنعية', o.mode === 'capitalize' ? 'أُضيفت لتكلفة القطعة' : 'حُمّلت على الفرع', '', '', '', '', '', o.labor); });
        return rows;
    }
    function checks(s) {
        var d = st(s), out = [], open = 0, rec = 0, ret = 0, chg = 0;
        d.pcs.forEach(function (p) { if (p.status === 'rec' || p.status === 'dis' || p.status === 'mod') open = r2(open + p.cost); if (p.status !== 'rev') rec = r2(rec + p.cost0); if (p.status === 'ret') ret = r2(ret + p.ret.cost); });
        d.ords.forEach(function (o) { if (o.kind === 'mod' && !o.reversed && o.mode === 'charge') chg = r2(chg + o.labor); }); var dlv = 0; d.bor.forEach(function (b) { if (b.del && !b.del.reversed) dlv = r2(dlv + b.del.tv); }); chg = r2(chg + dlv);
        if (S.ops.cu) S.ops.cu.st(s).tr.forEach(function (r) { if (!r.reversed && r.mode === 'final' && r.cost > 0) rec = r2(rec + r.cost); });
        var b1 = acc.bal(s.book, '1209').s, b2 = -acc.bal(s.book, '2303').s, exp2 = r2(rec - ret - chg);
        out.push({ ok: Math.abs(b1 - open) < 0.02, label: 'قطع الفروع 1209 (' + U.sar(b1) + ') = تكلفة القطع الموجودة في المصنع غير المفككة وغير المعادة (' + U.sar(open) + ')' });
        out.push({ ok: Math.abs(b2 - exp2) < 0.02, label: 'حساب الفروع 2303 (' + U.sar(b2) + ') = المستلم (' + U.sar(rec) + ') ناقص المعاد (' + U.sar(ret) + ') ناقص أجور وتسليمات محمّلة على الفروع (' + U.sar(chg) + ')' });
        var w1 = acc.bal(s.book, '1209').w, pw = 0; d.pcs.forEach(function (p) { if (p.status === 'rec' || p.status === 'dis' || p.status === 'mod') pw = r4(pw + p.pure); });
        out.push({ ok: Math.abs(w1 - pw) < 0.0005, label: 'وزن الذهب الخالص في 1209 (' + w1.toFixed(4) + ') = وزن القطع داخل المصنع (' + pw.toFixed(4) + ')' });
        var bs = branchTotals(s), tot = 0; Object.keys(bs).forEach(function (k) { tot = r2(tot + bs[k].bal); });
        out.push({ ok: Math.abs(tot - b2) < 0.02, label: 'مجموع أرصدة الفروع (' + U.sar(tot) + ') = حساب الفروع 2303 (' + U.sar(b2) + ')' });
        d.bor.forEach(function (b) { if (b.mp) { var m = S.ops.mp.list(s).filter(function (z) { return z.id === b.mp; })[0]; if (!m) out.push({ ok: false, label: 'طلبية الفرع ' + b.id + ' مرتبطة بخطة تصنيع غير موجودة' }); } });
        return out;
    }


    function modDetail(s, p) {
        var d = st(s), box = h('div', { class: 'vc-doc rpt-doc' }); box.appendChild(h('h3', { class: 'gs-sub' }, 'تعديلات القطعة ' + p.id + ' (' + p.barcode + ')'));
        var os = d.ords.filter(function (o) { return o.kind === 'mod' && o.piece === p.id; });
        if (!os.length) { box.appendChild(U.note('لا أوامر تعديل بعد.')); return box; }
        box.appendChild(h('table', { class: 'rpt-t' }, TH(['الأمر', 'العمل', 'الوزن قبل → بعد', 'الذهب الخالص قبل → بعد', 'التكلفة قبل → بعد', 'أُضيف', 'سُحب', 'فاقد', 'أجور', 'الحالة']), h('tbody', null, os.map(function (o) {
            return h('tr', null, T(o.id), T(o.work), T(N(o.before.weight, 3) + ' → ' + N(o.after.weight, 3)), T(N(o.before.pure, 4) + ' → ' + N(o.after.pure, 4)), T(M(o.before.cost) + ' → ' + M(o.after.cost)),
                T(o.addG.map(function (z) { return 'ذهب ' + z.karat + ' ' + z.grams + ' جم'; }).concat(o.addS.map(function (z) { return z.type + ' ' + z.carats + ' ct'; })).concat(o.parts).join('، ') || '-'),
                T(o.remG.map(function (z) { return 'ذهب ' + z.karat + ' ' + z.grams + ' جم (' + z.tray + ')'; }).concat(o.remS.map(function (z) { return z.type + ' ' + z.carats + ' ct (' + z.tray + ')'; })).join('، ') || '-'), T(o.lossG ? N(o.lossG, 3) + ' جم' : '-'), T(o.labor ? M(o.labor) + (o.mode === 'capitalize' ? ' (على القطعة)' : ' (على الفرع)') : '-'), T(o.reversed ? 'معكوس' : 'منفّذ'));
        }))));
        return box;
    }
    function modUI(ctx, s, sec) {
        var ui = ctx.ui, d = st(s), dmode = S.ops.dr.on(s), avail = d.pcs.filter(function (p) { return p.type === 'mod' && (p.status === 'rec' || p.status === 'dis' || p.status === 'mod'); });
        var g = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'أمر تعديل قطعة (إضافة ذهب أو ألماس، تغيير قفل، تكبير، تلميع، إصلاح)'));
        if (!avail.length) { g.appendChild(U.note('لا توجد قطع تعديل داخل المصنع. استلم قطعة بالغرض "تعديل أو صيانة" أولا.')); sec.appendChild(g); } else {
            if (!avail.some(function (p) { return p.id === ui.mdP; })) ui.mdP = avail[0].id; if (ui.mdW == null) ui.mdW = WORKS[0];
            var keys = ['mdL', 'mdLoss', 'mdWa', 'mdND', 'mdNC', 'mdNote', 'mdPt0', 'mdPt1', 'mdPt2']; keys.forEach(function (k) { if (ui[k] == null) ui[k] = ''; });
            var lr = function (pre, n, extra) { for (var i = 0; i < n; i++) extra.forEach(function (q) { if (ui[pre + i + q] == null) ui[pre + i + q] = q === 'k' ? '18' : ''; }); };
            lr('mag', 2, ['k', 'g']); lr('mrg', 2, ['k', 'g', 't', 'd']); lr('mas', 2, ['l', 'c']); lr('mrs', 2, ['t', 'c', 'v', 'T']);
            var lots = (S.ops.ss ? S.ops.ss.st(s).lots : []).filter(function (l) { return l.rCar > 0.00005; });
            g.appendChild(h('div', { class: 'gs-pair' }, U.select(ui, 'mdP', 'القطعة', avail.map(function (p) { return [p.id, p.id + ' · ' + p.barcode + ' · ' + p.desc + ' · ' + stLabel(p)]; })), U.select(ui, 'mdW', 'نوع العمل', WORKS)));
            for (var i = 0; i < 2; i++) g.appendChild(h('div', { class: 'gs-pair' }, U.select(ui, 'mag' + i + 'k', 'ذهب مضاف ' + (i + 1) + ': العيار', ['24', '22', '21', '18', '14', '9']), U.field(ui, 'mag' + i + 'g', 'الوزن (جم) من مخزون الذهب')));
            for (i = 0; i < 2; i++) g.appendChild(h('div', { class: 'gs-pair' }, U.select(ui, 'mas' + i + 'l', 'أحجار مضافة ' + (i + 1) + ': الدفعة', [['', '-']].concat(lots.map(function (l) { return [l.id, l.id + ' · ' + l.desc + ' · متبقي ' + l.rCar + ' ct']; }))), U.field(ui, 'mas' + i + 'c', 'القيراط')));
            for (i = 0; i < 3; i++) g.appendChild(U.field(ui, 'mdPt' + i, 'جزء أو ملحق ' + (i + 1) + ' (وصف فقط، مثل قفل أو حلقة تعليق)', { text: true }));
            for (i = 0; i < 2; i++) g.appendChild(h('div', { class: 'gs-pair' }, U.select(ui, 'mrg' + i + 'k', 'ذهب مسحوب ' + (i + 1) + ': العيار', ['24', '22', '21', '18', '14', '9']), U.field(ui, 'mrg' + i + 'g', 'الوزن (جم)'), U.field(ui, 'mrg' + i + 't', 'الصينية / الموقع', { text: true }), U.field(ui, 'mrg' + i + 'd', 'التفاصيل', { text: true })));
            for (i = 0; i < 2; i++) g.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'mrs' + i + 't', 'حجر مسحوب ' + (i + 1) + ': النوع', { text: true }), U.field(ui, 'mrs' + i + 'c', 'القيراط'), U.field(ui, 'mrs' + i + 'v', 'القيمة (اختياري)'), U.field(ui, 'mrs' + i + 'T', 'الصينية / الموقع', { text: true })));
            g.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'mdL', 'أجور المصنع (ريال)'), U.field(ui, 'mdLoss', 'فاقد الذهب (جم)'), U.field(ui, 'mdWa', 'الوزن الفعلي بعد التعديل (جم)', { hint: 'اتركه فارغا لاستخدام الوزن المتوقع' })));
            g.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'mdND', 'وصف جديد للقطعة (اختياري، عند تحويل نوعها)', { text: true }), U.field(ui, 'mdNC', 'كود جديد للقطعة (اختياري)', { text: true })));
            g.appendChild(U.field(ui, 'mdNote', 'ملاحظة', { text: true }));
            var mo = function () { var a = { piece: ui.mdP, work: ui.mdW, labor: ui.mdL, lossG: ui.mdLoss, weightAfter: ui.mdWa, note: ui.mdNote, newDesc: ui.mdND, newBarcode: ui.mdNC, addGold: [], remGold: [], addStones: [], remStones: [], parts: [ui.mdPt0, ui.mdPt1, ui.mdPt2] };
                for (var i = 0; i < 2; i++) { a.addGold.push({ karat: ui['mag' + i + 'k'], grams: ui['mag' + i + 'g'] }); a.remGold.push({ karat: ui['mrg' + i + 'k'], grams: ui['mrg' + i + 'g'], tray: ui['mrg' + i + 't'], detail: ui['mrg' + i + 'd'] }); a.addStones.push({ lot: ui['mas' + i + 'l'], carats: ui['mas' + i + 'c'] }); a.remStones.push({ type: ui['mrs' + i + 't'], carats: ui['mrs' + i + 'c'], value: ui['mrs' + i + 'v'], tray: ui['mrs' + i + 'T'] }); } return a; };
            g.appendChild(U.live(function () {
                var pl = planMod(s, mo()); if (pl.error) return U.note(pl.error);
                return h('div', { class: 'gs-rows' }, U.row('الوزن المتوقع / الفعلي / الفرق', N(pl.expW, 3) + ' / ' + N(pl.wAfter, 3) + ' / ' + N(pl.varW, 3) + ' جم'), U.row('الذهب الخالص قبل → بعد', N(pl.piece.pure, 4) + ' → ' + N(pl.pure1, 4) + ' جم'), U.row('تكلفة القطعة قبل → بعد', M(pl.piece.cost) + ' → ' + M(pl.cost1)),
                    U.row('ذهب مضاف / أحجار مضافة', M(pl.addV) + ' / ' + M(pl.addSV)), U.row('فاقد إلى 5105', M(pl.lossV)),
                    U.check(!pl.exceeded, [pl.exceeded ? 'تحذير: فاقد الذهب ' : 'ضمن الحد: فاقد الذهب ', N(pl.pct, 3), '% من الذهب بعد الإضافة، النسبة المسموحة ', pl.allowed + '%']),
                    U.note('أجور المصنع ' + (pl.mode === 'capitalize' ? 'تُضاف لتكلفة القطعة: مدين 1209 / دائن 2102.' : 'تُحمَّل على الفرع: مدين 2303 / دائن 4104.') + ' (تُغيَّر من الإعدادات)'));
            }));
            var mb = U.msgBox(); g.appendChild(mb);
            g.appendChild(U.btn(dmode ? 'احفظ أمر التعديل كقيد أولي' : 'نفّذ التعديل وسجّل القيد', function () {
                var r = S.ops.dr.submit(s, 'dmmod', mo()); if (r.error) { U.setMsg(mb, r.error, true); return; }
                ['mdL', 'mdLoss', 'mdWa', 'mdND', 'mdNC', 'mdNote', 'mdPt0', 'mdPt1', 'mdPt2'].forEach(function (k) { ui[k] = ''; }); for (var q = 0; q < 2; q++) { ui['mag' + q + 'g'] = ''; ui['mrg' + q + 'g'] = ''; ui['mrg' + q + 't'] = ''; ui['mrg' + q + 'd'] = ''; ui['mas' + q + 'l'] = ''; ui['mas' + q + 'c'] = ''; ui['mrs' + q + 't'] = ''; ui['mrs' + q + 'c'] = ''; ui['mrs' + q + 'v'] = ''; ui['mrs' + q + 'T'] = ''; }
                ui._dm = { t: r.draft ? S.ops.dr.msgDraft(r, 'أمر التعديل') : 'نُفّذ ' + r.result.order.id + ' على القطعة.' }; ctx.refresh();
            }));
            sec.appendChild(g);
        }
        var os = d.ords.filter(function (o) { return o.kind === 'mod'; });
        if (os.length) { sec.appendChild(h('h3', { class: 'gs-sub' }, 'أوامر التعديل'));
            os.forEach(function (o) { sec.appendChild(h('div', { class: 'gs-row' }, h('span', null, o.id + ' · ' + o.piece + ' · ' + o.work + ' · ' + o.date + (o.reversed ? ' · معكوس' : ''))));
                if (!o.reversed) sec.appendChild(U.btn('اعكس ' + o.id, function () { var r = reverseMod(s, o.id); ui._dm = r.error ? { t: r.error, bad: true } : { t: 'عُكس ' + o.id + '.' }; ctx.refresh(); }, 'secondary')); }); }
        d.pcs.filter(function (p) { return p.type === 'mod' && (p.status === 'mod' || p.status === 'ret'); }).forEach(function (p) {
            sec.appendChild(h('div', { class: 'gs-row' }, h('span', null, p.id + ' · ' + p.barcode + ' · ' + stLabel(p) + ' · التكلفة المحدّثة ' + M(p.cost) + ' · الفرع ' + p.branch)));
            if (p.status === 'mod' && ui.dmRV == null) ui.dmRV = 'treasury';
            if (p.status === 'mod') sec.appendChild(U.select(ui, 'dmRV', 'مسار الإرجاع', [['treasury', 'عبر الخزنة الرئيسية (الافتراضي)'], ['direct', 'مباشرة إلى الفرع']]));
            if (p.status === 'mod') sec.appendChild(U.btn('أرجع ' + p.id + ' إلى ' + p.branch + ' (مدين 2303 / دائن 1209)', function () { var r = S.ops.dr.submit(s, 'dmret', { piece: p.id, via: ui.dmRV }); ui._dm = r.error ? { t: r.error, bad: true } : { t: r.draft ? S.ops.dr.msgDraft(r, 'إرجاع القطعة') : 'أُعيدت القطعة ' + p.id + ' إلى الفرع.' }; ctx.refresh(); }));
            else sec.appendChild(U.btn('اعكس إرجاع ' + p.id, function () { var r = reverseReturn(s, p.id); ui._dm = r.error ? { t: r.error, bad: true } : { t: 'عُكس الإرجاع.' }; ctx.refresh(); }, 'secondary'));
        });
    }


    // ---------- كشف حساب الفروع ----------
    function branchLines(s, name) {
        var d = st(s), L = [];
        var rb = function (b) { return b && b !== name ? ' (الفرع الفعلي ' + b + ')' : ''; };
        d.pcs.forEach(function (p) { if (p.status !== 'rev' && pty(p) === name) L.push({ date: p.date, ref: p.id, text: 'استلام قطعة ' + p.barcode + ' (' + (p.type === 'mod' ? 'تعديل' : 'تفكيك') + ') ' + p.desc + rb(p.branch), cr: p.cost0, dr: 0 }); if (p.status === 'ret' && p.ret && (p.ret.party || p.branch) === name) L.push({ date: p.ret.date, ref: p.id, text: 'إرجاع القطعة ' + p.barcode + ' بعد التعديل' + rb(p.branch), cr: 0, dr: p.ret.cost }); });
        d.ords.forEach(function (o) { if (o.kind === 'mod' && !o.reversed && o.mode === 'charge' && o.labor > 0 && (o.party != null ? o.party : o.branch) === name) L.push({ date: o.date, ref: o.id, text: 'أجور تعديل القطعة ' + o.barcode + rb(o.branch), cr: 0, dr: o.labor }); });
        d.bor.forEach(function (b) { if ((b.del && (b.del.party || b.branch)) === name && !b.del.reversed) L.push({ date: b.del.date, ref: b.id, text: 'تسليم طلبية ' + b.id + ' (' + b.desc + ') تحت الكود ' + (b.del.code || '') + ' بقيمة التحويل' + rb(b.branch), cr: 0, dr: b.del.tv }); });
        if (S.ops.cu) S.ops.cu.partyLines(s, name).forEach(function (x) { L.push(x); });
        L.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }); var run = 0; L.forEach(function (x) { run = r2(run + x.cr - x.dr); x.bal = run; }); return L;
    }
    function branchTotals(s) { var o = {}; st(s).branches.forEach(function (b) { var L = branchLines(s, b.name), c = 0, dd = 0; L.forEach(function (x) { c = r2(c + x.cr); dd = r2(dd + x.dr); }); o[b.name] = { cr: c, dr: dd, bal: r2(c - dd) }; }); return o; }

    function viaReport(s) {
        var d = st(s), byB = {}, byV = {};
        function add(m, k, p) { var o = m[k] || (m[k] = { key: k, n: 0, inF: 0, ret: 0, dis: 0, cost: 0 }); o.n += 1; o.cost = r2(o.cost + p.cost); if (p.status === 'ret') o.ret += 1; else if (p.status === 'done') o.dis += 1; else o.inF += 1; }
        d.pcs.forEach(function (p) { if (p.status === 'rev') return; add(byB, p.branch, p); add(byV, pty(p) === p.branch && !p.via ? 'مباشر (بلا وسيط)' : pty(p), p); });
        var f = function (m) { return Object.keys(m).sort().map(function (k) { return m[k]; }); }; return { byBranch: f(byB), byVia: f(byV) };
    }
    // ---------- طلبيات الفروع (قطعة جديدة تُصنع للفرع) ----------
    function boStatus(s, b) {
        if (b.del && !b.del.reversed) return 'delivered';
        var m = b.mp ? S.ops.mp.list(s).filter(function (z) { return z.id === b.mp; })[0] : null; if (!m || m.status !== 'started') return 'ordered';
        var it = mod().invAdapter.items(s).filter(function (z) { return z.id === m.wo; })[0]; return it ? 'ready' : 'prod';
    }
    var BST = { ordered: 'مطلوبة', prod: 'قيد التصنيع', ready: 'جاهزة للتسليم', delivered: 'سُلّمت للفرع' };
    function boCreate(s, a) {
        var branch = String(a.branch || '').trim(), desc = String(a.desc || '').trim(); if (!branch || !brOk(s, branch)) return fail('اختر فرعا من قائمة الفروع.'); if (!desc) return fail('اكتب وصف القطعة المطلوبة.');
        var k = num(a.karat), gw = r4(num(a.weight)); if (!(k > 0 && k <= 24)) return fail('اختر العيار.'); if (!(gw > 0)) return fail('اكتب الوزن المتوقع للقطعة.');
        var d = st(s); d.boseq += 1; var b = { id: 'BO-' + pad(d.boseq), date: s.inv.date, branch: branch, cust: String(a.cust || '').trim(), desc: desc, specs: String(a.specs || '').trim(), via: viaOf(s, a.via), karat: k, weight: gw, pieces: Math.max(1, Math.round(num(a.pieces) || 1)), mp: null, del: null }; d.bor.push(b); return { order: b };
    }
    function boStart(s, a) {
        var b = boOf(s, a.id); if (!b) return fail('الطلبية غير موجودة.'); if (b.mp) return fail('بدأ التصنيع لهذه الطلبية.');
        var lossPct = a.lossPct !== '' && a.lossPct != null ? num(a.lossPct) : 1, labor = num(a.labor), gross = r4(a.gross > 0 ? num(a.gross) : b.weight / (1 - lossPct / 100));
        var r = S.ops.mp.plan(s, { name: b.desc + ' · ' + b.id + ' · ' + b.branch, div: 'MO', karat: b.karat, gross: gross, pieces: b.pieces, lossPct: lossPct, labor: labor, note: 'طلبية فرع ' + b.id }); if (r.error) return r; b.mp = r.mp.id; r.mp.bo = b.id;
        var x = S.ops.dr.submit(s, 'mostart', { id: r.mp.id }); if (x.error) { S.ops.mp.cancel(s, r.mp.id); b.mp = null; return x; } return { order: b, mp: r.mp, draft: !!x.draft, sub: x };
    }
    function boOf(s, id) { var L = st(s).bor; for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
    function boItem(s, b) { var m = b.mp ? S.ops.mp.list(s).filter(function (z) { return z.id === b.mp; })[0] : null; if (!m || !m.wo) return null; return mod().invAdapter.items(s).filter(function (z) { return z.id === m.wo; })[0] || null; }
    function codeTaken(s, code) { var c = String(code).trim().toLowerCase(); return st(s).pcs.some(function (p) { return p.status !== 'rev' && String(p.barcode).toLowerCase() === c; }) || st(s).bor.some(function (b) { return b.item && String(b.item.code).toLowerCase() === c; }) || ((s.inv.catalog || []).some(function (x) { return String(x.no).toLowerCase() === c; })); }
    // تعيين رقم صنف (كود/باركود) للقطعة المنتهية: تصبح صنفا مسلسلا فريدا في سجل الأصناف المسلسلة
    function boAssign(s, a) {
        var b = boOf(s, a.id); if (!b) return fail('الطلبية غير موجودة.'); if (b.item) return fail('للطلبية كود صنف بالفعل: ' + b.item.code + '.'); if (b.del && !b.del.reversed) return fail('سُلّمت الطلبية.');
        var it = boItem(s, b); if (!it) return fail('لا يُعيَّن كود إلا بعد انتهاء أمر التصنيع (الحالة: ' + BST[boStatus(s, b)] + ').');
        var code = String(a.code || '').trim(); if (!code) return fail('اكتب كود الصنف أو الباركود.'); if (codeTaken(s, code)) return fail('الكود ' + code + ' مستخدم لصنف أو قطعة أخرى.');
        var stones = cleanStones({ stones: a.stones }, s), car = 0; stones.forEach(function (x) { car = r4(car + x.carats); });
        var gw = a.goldW !== '' && a.goldW != null && num(a.goldW) > 0 ? r4(num(a.goldW)) : r4(it.weight - car * 0.2); if (!(gw > 0) || gw > it.weight + 0.00005) return fail('وزن الذهب غير صالح.');
        b.item = { code: code, date: s.inv.date, wo: it.id, karat: it.karat, weight: r4(it.weight), goldW: gw, pure: r4(gw * it.karat / 24), stones: stones, carats: car, cost: r2(it.cost) }; return { item: b.item, order: b };
    }
    function boUnassign(s, id) { var b = boOf(s, id); if (!b || !b.item) return fail('لا كود لإلغائه.'); if (b.del && !b.del.reversed) return fail('سُلّمت الطلبية تحت هذا الكود. اعكس التسليم أولا.'); b.item = null; return { order: b }; }
    function itemRows(s) {
        var d = st(s), out = [];
        d.pcs.forEach(function (p) { if (p.status === 'rev') return; out.push({ code: p.barcode, src: 'قطعة مستلمة من فرع', ref: p.id, branch: p.branch, desc: p.desc, karat: p.karat, weight: p.weight, goldW: p.goldW, carats: p.carats, stones: stSum(p), cost: p.cost, status: stLabel(p) + (p.type === 'mod' ? ' (تعديل)' : ' (تفكيك)') }); });
        d.bor.forEach(function (b) { if (!b.item) return; var i = b.item, dl = b.del && !b.del.reversed; out.push({ code: i.code, src: 'طلبية فرع ' + b.id, ref: b.id + ' / ' + i.wo, branch: b.branch, desc: b.desc, karat: i.karat, weight: i.weight, goldW: i.goldW, carats: i.carats, stones: i.stones.length ? i.stones.map(function (x) { return (x.type || 'حجر') + ' ' + x.carats + ' ct'; }).join('، ') : '-', cost: i.cost, status: dl ? 'سُلّمت للفرع بقيمة تحويل ' + M(b.del.tv) : 'في المصنع (مُرقَّمة)' }); });
        return out;
    }
    function xferMode(s) { return 'cost'; }
    function boPlanDeliver(s, a) {
        var b = boOf(s, a.id); if (!b) return fail('الطلبية غير موجودة.'); if (b.del && !b.del.reversed) return fail('الطلبية سُلّمت بالفعل.'); var it = boItem(s, b); if (!it) return fail('المنتج لم يكتمل بعد. أنهِ أمر التصنيع أولا (الحالة: ' + BST[boStatus(s, b)] + ').'); if (!b.item) return fail('عيّن كود الصنف (الباركود) للقطعة قبل تسليمها للفرع.');
        var cost = r2(it.cost), tv = cost, p24 = r4(it.p24), lines = [{ a: '2303', w: 0, s: tv }, { a: it.fg, w: -p24, s: -cost }];
        var issued = 0; if (S.ops.ss) S.ops.ss.st(s).recs.forEach(function (x) { if (x.type === 'issue' && !x.reversed && x.wo === it.id) issued = r4(issued + (x.car || 0)); });
        var need = b.item ? r4(b.item.carats || 0) : 0, warn = need > 0.00005 && issued < need - 0.00005 ? 'أحجار الصنف ' + b.item.code + ' (' + need + ' قيراط) لم تُصرف كلها لأمر التصنيع (المصروف ' + issued + ' قيراط)، فلا تدخل قيمتها كاملة في تكلفة التسليم' : '';
        return { b: b, item: it, cost: cost, tv: tv, margin: 0, mode: 'cost', p24: p24, lines: lines, warn: warn, issued: issued, need: need };
    }
    function boDeliver(s, a) {
        var pl = boPlanDeliver(s, a); if (pl.error) return pl; if (pl.warn && !a.force) return { error: pl.warn + '. اصرف الأحجار من تبويب الأحجار أو اختر التسليم رغم التحذير.', warn: true }; var b = pl.b, n0 = s.book.je.length;
        acc.post(s.book, 'تسليم طلبية الفرع ' + b.id + ' (' + b.desc + ') إلى ' + b.branch + (b.via ? ' عبر ' + b.via : ' مباشرة') + ' بقيمة تحويل ' + pl.tv.toFixed(2), b.id, pl.lines); mod().invAdapter.markSold(s, pl.item.id, b.id);
        if (b.item) b.item.cost = pl.cost; b.del = { party: b.via || b.branch, code: b.item.code, date: s.inv.date, wo: pl.item.id, cost: pl.cost, tv: pl.tv, margin: pl.margin, mode: pl.mode, fg: pl.item.fg, p24: pl.p24, jeFrom: n0, jeTo: s.book.je.length, reversed: false }; return { order: b, plan: pl };
    }
    function boReverseDeliver(s, id) { var b = boOf(s, id); if (!b || !b.del || b.del.reversed) return fail('لا يوجد تسليم لعكسه.'); revJE(s, b.del.jeFrom, b.del.jeTo, b.id); mod().invAdapter.restore(s, b.del.wo, b.id); b.del.reversed = true; return { order: b }; }
    function boRows(s) { return st(s).bor.map(function (b) { var m = b.mp ? S.ops.mp.list(s).filter(function (z) { return z.id === b.mp; })[0] : null, it = boItem(s, b); return { id: b.id, date: b.date, branch: b.branch, cust: b.cust, desc: b.desc, specs: b.specs, karat: b.karat, weight: b.weight, code: b.item ? b.item.code : '', mp: b.mp || '', wo: m && m.wo ? m.wo : '', status: BST[boStatus(s, b)], cost: b.del && !b.del.reversed ? b.del.cost : (it ? r2(it.cost) : ''), tv: b.del && !b.del.reversed ? b.del.tv : '', margin: b.del && !b.del.reversed ? b.del.margin : '' }; }); }
    function broTab(ctx, s) {
        var ui = ctx.ui, d = st(s), sec = U.section('الفروع وطلبياتها'), dmode = S.ops.dr.on(s);
        if (ui._br) { sec.appendChild(h('div', { class: 'gs-msg ' + (ui._br.bad ? 'gs-err' : 'gs-ok'), role: 'status' }, ui._br.t)); ui._br = null; }
        var say = function (r, t) { ui._br = r.error ? { t: r.error, bad: true } : { t: t }; ctx.refresh(); };
        sec.appendChild(U.note('الفروع جزء من الشركة نفسها. لكل فرع حساب فرعي داخل حساب الفروع 2303: يُعرض في كشف حساب الفرع أدناه ويتطابق مجموعه مع 2303. الرصيد الدائن يعني أن المصنع مدين للفرع (قطع مستلمة لم تُرجع)، والمدين يعني أن الفرع مدين للمصنع (طلبيات سُلّمت أو أجور محمّلة).'));
        // قائمة الفروع
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'قائمة الفروع (قابلة للتعديل)'));
        d.branches.forEach(function (b) { var k = 'brN' + b.id; if (ui[k] == null) ui[k] = b.name; if (ui['brC' + b.id] == null) ui['brC' + b.id] = b.city || '';
            sec.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, k, b.id + (b.type === 'treasury' ? ' · الخزنة الرئيسية' : '') + (b.active ? '' : ' (موقوف)'), { text: true }), U.btn('احفظ الاسم', function () { say(renameBranch(s, b.id, ui[k]), 'عُدّل اسم الفرع.'); }, 'secondary'), U.field(ui, 'brC' + b.id, 'المدينة', { text: true }), U.btn('احفظ المدينة', function () { say(setBranchCity(s, b.id, ui['brC' + b.id]), 'حُفظت المدينة.'); }, 'secondary'), U.btn(b.active ? 'أوقف' : 'فعّل', function () { say(toggleBranch(s, b.id), 'تم.'); }, 'secondary'))); });
        if (ui.brNew == null) ui.brNew = ''; sec.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'brNew', 'فرع جديد', { text: true }), U.btn('أضف الفرع', function () { var r = addBranch(s, ui.brNew); if (!r.error) ui.brNew = ''; say(r, 'أُضيف الفرع.'); })));
        // كشف الفرع
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'كشف حساب الفروع (رصيد كل فرع في حساب الفروع 2303)'));
        var T0 = branchTotals(s), sm = h('div', { class: 'vc-doc rpt-doc' }); sm.appendChild(h('h3', { class: 'gs-sub' }, 'أرصدة الفروع في حساب الفروع'));
        var gt = 0; sm.appendChild(h('table', { class: 'rpt-t' }, TH(['الفرع', 'دائن (للفرع)', 'مدين (على الفرع)', 'الرصيد', 'الاتجاه']), h('tbody', null, d.branches.map(function (b) { var t = T0[b.name]; gt = r2(gt + t.bal); return h('tr', null, T(b.name), T(M(t.cr)), T(M(t.dr)), T(M(Math.abs(t.bal))), T(t.bal > 0.004 ? 'للفرع' : t.bal < -0.004 ? 'على الفرع' : 'متزن')); }).concat([h('tr', null, T('المجموع = 2303'), T(''), T(''), T(M(Math.abs(gt))), T(gt >= 0 ? 'دائن' : 'مدين'))]))));
        sec.appendChild(sm); sec.appendChild(U.exportBtn(function () { return sm; }, 'أرصدة الفروع'));
        if (!d.branches.some(function (b) { return b.name === ui.brS; })) ui.brS = d.branches[0].name;
        sec.appendChild(U.select(ui, 'brS', 'كشف حساب فرع', d.branches.map(function (b) { return b.name; })));
        sec.appendChild(U.liveQ(ui, 'dm3', ['brS'], function () { var L = branchLines(s, ui.brS), t = h('div', { class: 'vc-doc rpt-doc' }); t.appendChild(h('h3', { class: 'gs-sub' }, 'كشف حساب الفرع: ' + ui.brS));
            t.appendChild(L.length ? h('table', { class: 'rpt-t' }, TH(['التاريخ', 'المرجع', 'البيان', 'دائن (للفرع)', 'مدين (على الفرع)', 'الرصيد']), h('tbody', null, L.map(function (x) { return h('tr', null, T(x.date), T(x.ref), T(x.text), T(x.cr ? M(x.cr) : ''), T(x.dr ? M(x.dr) : ''), T(M(x.bal))); }))) : U.note('لا حركات.'));
            return h('div', null, t, U.exportBtn(function () { return t; }, 'كشف حساب ' + ui.brS)); }));
        var vr = viaReport(s);
        if (vr.byBranch.length) { var vt = h('div', { class: 'vc-doc rpt-doc' }); vt.appendChild(h('h3', { class: 'gs-sub' }, 'القطع حسب الفرع الفعلي وحسب الوسيط'));
            var mk = function (title, rows) { return h('table', { class: 'rpt-t' }, h('caption', null, title), TH(['الجهة', 'عدد القطع', 'في المصنع', 'تم تفكيكها', 'أُعيدت', 'التكلفة الحالية']), h('tbody', null, rows.map(function (x) { return h('tr', null, T(x.key), T(x.n), T(x.inF), T(x.dis), T(x.ret), T(M(x.cost))); }))); };
            vt.appendChild(mk('حسب الفرع الفعلي', vr.byBranch)); vt.appendChild(mk('حسب الوسيط (الجهة التي تُقيَّد عليها حركات 2303)', vr.byVia)); sec.appendChild(vt); sec.appendChild(U.exportBtn(function () { return vt; }, 'القطع حسب الفرع والوسيط')); }
        // طلبية جديدة
        var f = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'طلبية فرع جديدة (قطعة تُصنع لفرع أو لعميل فرع)'));
        ['boBr', 'boC', 'boD', 'boS', 'boW', 'boP'].forEach(function (k) { if (ui[k] == null) ui[k] = ''; }); if (ui.boK == null) ui.boK = '18'; if (!d.branches.some(function (b) { return b.name === ui.boBr && b.active; })) { var a0 = d.branches.filter(function (b) { return b.active; })[0]; ui.boBr = a0 ? a0.name : ''; }
        f.appendChild(h('div', { class: 'gs-pair' }, U.select(ui, 'boBr', 'الفرع الطالب', d.branches.filter(function (b) { return b.active; }).map(function (b) { return b.name; })), U.field(ui, 'boC', 'مرجع العميل (اختياري)', { text: true })));
        if (ui.boV == null) ui.boV = 'treasury'; f.appendChild(U.select(ui, 'boV', 'مسار التسليم', [['treasury', 'عبر الخزنة الرئيسية (الافتراضي)'], ['direct', 'مباشرة إلى الفرع']]));
        f.appendChild(U.field(ui, 'boD', 'وصف القطعة', { text: true, ph: 'مثال: خاتم ألماس سوليتير' })); f.appendChild(U.field(ui, 'boS', 'المواصفات المتوقعة (أحجار، مقاس، تصميم)', { text: true }));
        f.appendChild(h('div', { class: 'gs-pair' }, U.select(ui, 'boK', 'العيار', ['24', '22', '21', '18', '14', '9']), U.field(ui, 'boW', 'الوزن المتوقع (جم)'), U.field(ui, 'boP', 'عدد القطع')));
        var bf = U.msgBox(); f.appendChild(bf);
        f.appendChild(U.btn('سجّل الطلبية', function () { var r = boCreate(s, { branch: ui.boBr, cust: ui.boC, desc: ui.boD, specs: ui.boS, via: ui.boV, karat: ui.boK, weight: ui.boW, pieces: ui.boP }); if (r.error) { U.setMsg(bf, r.error, true); return; } ['boC', 'boD', 'boS', 'boW', 'boP'].forEach(function (k) { ui[k] = ''; }); say(r, 'سُجلت الطلبية ' + r.order.id + '.'); }));
        sec.appendChild(f);
        var rows = boRows(s);
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'طلبيات الفروع (' + rows.length + ')'));
        if (!rows.length) sec.appendChild(U.note('لا طلبيات بعد.')); else {
            sec.appendChild(U.note('قيمة التحويل للفرع = تكلفة المواد والأجور في أمر التصنيع فقط (دون هامش): مدين 2303 / دائن المنتجات التامة بالتكلفة نفسها.'));
            var tb = h('div', { class: 'vc-doc rpt-doc' }); tb.appendChild(h('h3', { class: 'gs-sub' }, 'طلبيات الفروع'));
            tb.appendChild(h('table', { class: 'rpt-t' }, TH(['الطلبية', 'التاريخ', 'الفرع', 'العميل', 'الوصف', 'المواصفات', 'العيار', 'الوزن المتوقع', 'كود الصنف', 'خطة التصنيع', 'أمر التشغيل', 'الحالة', 'التكلفة', 'قيمة التحويل']), h('tbody', null, rows.map(function (x) { return h('tr', null, T(x.id), T(x.date), T(x.branch), T(x.cust), T(x.desc), T(x.specs), T(x.karat), T(N(x.weight, 3)), T(x.code), T(x.mp), T(x.wo), T(x.status), T(x.cost === '' ? '' : M(x.cost)), T(x.tv === '' ? '' : M(x.tv))); }))));
            sec.appendChild(tb); sec.appendChild(U.exportBtn(function () { return tb; }, 'طلبيات الفروع'));
            d.bor.forEach(function (b) { var stt = boStatus(s, b), row = h('div', { class: 'gs-row' }, h('strong', null, b.id + ' · ' + b.branch + ' · ' + BST[stt] + ' '));
                if (!b.mp) { var k1 = 'boL' + b.id, k2 = 'boB' + b.id; if (ui[k1] == null) ui[k1] = '1'; if (ui[k2] == null) ui[k2] = '0';
                    row.appendChild(U.field(ui, k1, 'فاقد التصنيع المتوقع %')); row.appendChild(U.field(ui, k2, 'أجور المصنع المتوقعة (ريال)'));
                    row.appendChild(U.btn(dmode ? 'ابدأ التصنيع (قيد أولي لصرف الذهب)' : 'ابدأ التصنيع وصرف الذهب', function () { var r = boStart(s, { id: b.id, lossPct: ui[k1], labor: ui[k2] }); say(r, r.error ? '' : (r.draft ? 'حُفظت الخطة ' + r.mp.id + ' وقيد صرف الذهب أولي. رحّله ليبدأ أمر التشغيل.' : 'بدأ التصنيع: خطة ' + r.mp.id + '، تابع أمر التشغيل من تبويب التصنيع.')); })); }
                if ((stt === 'ready') && !b.item) { var kc = 'boCd' + b.id; ['', 't0', 'c0', 't1', 'c1', 'gw'].forEach(function (q) { if (ui[kc + q] == null) ui[kc + q] = ''; });
                    row.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, kc, 'كود الصنف / الباركود', { text: true }), U.field(ui, kc + 'gw', 'وزن الذهب (جم، اختياري)'))); row.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, kc + 't0', 'حجر 1: النوع', { text: true }), U.field(ui, kc + 'c0', 'القيراط'), U.field(ui, kc + 't1', 'حجر 2: النوع', { text: true }), U.field(ui, kc + 'c1', 'القيراط')));
                    row.appendChild(U.btn('عيّن كود الصنف وسجّله في سجل الأصناف', function () { say(boAssign(s, { id: b.id, code: ui[kc], goldW: ui[kc + 'gw'], stones: [{ type: ui[kc + 't0'], carats: ui[kc + 'c0'] }, { type: ui[kc + 't1'], carats: ui[kc + 'c1'] }] }), 'عُيّن الكود للقطعة.'); })); }
                if (b.item && stt === 'ready') row.appendChild(U.btn('ألغِ الكود ' + b.item.code, function () { say(boUnassign(s, b.id), 'أُلغي الكود.'); }, 'secondary'));
                if (stt === 'ready' && b.item) { var k3 = 'boX' + b.id; if (ui[k3] == null) ui[k3] = ''; 
                    if (ui[k3 + 'F'] == null) ui[k3 + 'F'] = ''; row.appendChild(U.select(ui, k3 + 'F', 'إن لم تُصرف الأحجار', [['', 'أظهر التحذير ولا تسلّم'], ['1', 'سلّم رغم التحذير']]));
                    row.appendChild(U.live(function () { var pl = boPlanDeliver(s, { id: b.id, price: ui[k3], force: ui[k3 + 'F'] === '1' }); return pl.error ? U.note(pl.error) : U.note((pl.warn ? 'تحذير: ' + pl.warn + '. ' : '') + 'عند التسليم: مدين 2303 ' + M(pl.tv) + ' / دائن ' + pl.item.fg + ' ' + M(pl.cost) + ''); }));
                    row.appendChild(U.btn(dmode ? 'احفظ التسليم كقيد أولي' : 'سلّم للفرع', function () { var r = S.ops.dr.submit(s, 'bodel', { id: b.id, price: ui[k3], force: ui[k3 + 'F'] === '1' }); say(r, r.error ? '' : (r.draft ? S.ops.dr.msgDraft(r, 'تسليم الطلبية') : 'سُلّمت ' + b.id + ' إلى ' + b.branch + '.')); })); }
                if (stt === 'delivered') row.appendChild(U.btn('اعكس التسليم', function () { say(boReverseDeliver(s, b.id), 'عُكس التسليم.'); }, 'secondary'));
                sec.appendChild(row); });
        }
        var ir = itemRows(s); sec.appendChild(h('h3', { class: 'gs-sub' }, 'سجل الأصناف المسلسلة: قطع مميزة بكود فريد (' + ir.length + ')'));
        sec.appendChild(U.note('كل قطعة لها كود فريد: القطع المستلمة من الفروع بباركودها، وقطع الطلبيات بالكود المعيَّن بعد انتهاء التصنيع. يُسجَّل لكل منها العيار ووزن الذهب والأحجار والتكلفة والارتباط بالطلبية أو الفرع. هذا السجل منفصل عن كتالوج البيع ولا تُباع منه فواتير في هذا الإصدار.'));
        if (ir.length) { var it2 = h('div', { class: 'vc-doc rpt-doc' }); it2.appendChild(h('h3', { class: 'gs-sub' }, 'سجل الأصناف المسلسلة'));
            it2.appendChild(h('table', { class: 'rpt-t' }, TH(['الكود', 'المصدر', 'المرجع', 'الفرع', 'الوصف', 'العيار', 'الوزن الإجمالي', 'وزن الذهب', 'قيراط الأحجار', 'الأحجار', 'التكلفة', 'الحالة']), h('tbody', null, ir.map(function (x) { return h('tr', null, T(x.code), T(x.src), T(x.ref), T(x.branch), T(x.desc), T(x.karat), T(N(x.weight, 3)), T(N(x.goldW, 3)), T(x.carats), T(x.stones), T(M(x.cost)), T(x.status)); }))));
            sec.appendChild(it2); sec.appendChild(U.exportBtn(function () { return it2; }, 'سجل الأصناف المسلسلة')); }
        return sec;
    }

    // ---------- الشاشة ----------
    function T(v) { return h('td', null, String(v == null ? '' : v)); }
    function TH(cols) { return h('thead', null, h('tr', null, cols.map(function (c) { return h('th', null, c); }))); }
    function stSum(p) { return p.stones.length ? p.stones.map(function (x) { return (x.type || 'حجر') + ' ' + x.carats + ' ct' + (x.value ? ' (' + x.value.toFixed(2) + ')' : ''); }).join('، ') : '-'; }
    function tab(ctx, s) {
        var ui = ctx.ui, sec = U.section('قطع الفروع المستلمة للتفكيك'), d = st(s), dmode = S.ops.dr.on(s);
        if (ui._dm) { sec.appendChild(h('div', { class: 'gs-msg ' + (ui._dm.bad ? 'gs-err' : 'gs-ok'), role: 'status' }, ui._dm.t)); ui._dm = null; }
        sec.appendChild(U.note('الفروع والمعارض ترسل قطعا تامة للمصنع ليفككها. القطعة ملك الشركة نفسها، فعند الاستلام تصير مخزون المصنع بتكلفتها المحوّلة: مدين 1209 قطع مستلمة للتفكيك (بوزن الذهب الخالص) / دائن 2303 حساب الفروع (تحويلات بين الفروع). لا ضريبة على التحويل بين الفروع في المحاكي لأنه داخل المنشأة نفسها، وعلى المحاسب مراجعة المعالجة الضريبية. القطعة لا تدخل كتالوج الأصناف.'));
        // ---- نموذج الاستلام ----
        var f = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'استلام قطعة من فرع'));
        ['dpB', 'dpBr', 'dpD', 'dpW', 'dpG', 'dpC'].forEach(function (k) { if (ui[k] == null) ui[k] = ''; }); if (!brOk(s, ui.dpBr)) { var ab = d.branches.filter(function (b) { return b.active; })[0]; ui.dpBr = ab ? ab.name : ''; } if (ui.dpK == null) ui.dpK = ''; if (ui.dpF == null) ui.dpF = ''; if (ui.dpT == null) ui.dpT = 'dis'; if (ui.dpV == null) ui.dpV = 'treasury';
        for (var i = 0; i < 3; i++) ['t', 'c', 'v'].forEach(function (q) { var k = 'dps' + i + q; if (ui[k] == null) ui[k] = ''; });
        f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'dpB', 'رقم القطعة / الباركود', { text: true }), U.select(ui, 'dpBr', 'الفرع المرسل', st(s).branches.filter(function (b) { return b.active; }).map(function (b) { return b.name; }))));
        f.appendChild(U.select(ui, 'dpT', 'الغرض من إرسال القطعة', [['dis', 'تفكيك'], ['mod', 'تعديل أو صيانة (تعود للفرع)']]));
        f.appendChild(U.select(ui, 'dpV', 'مسار القطعة', [['treasury', 'عبر الخزنة الرئيسية (الافتراضي)'], ['direct', 'مباشرة من الفرع بلا وسيط']]));
        f.appendChild(U.field(ui, 'dpD', 'وصف القطعة', { text: true, ph: 'مثال: خاتم سوليتير ذهب أبيض' }));
        f.appendChild(U.select(ui, 'dpF', 'عند نقص البيانات (عيار، وزن، أحجار، تكلفة)', [['', 'أظهر التحذير ولا تستلم'], ['1', 'استلم رغم النقص (تُعلَّم القطعة: بيانات ناقصة)']]));
        f.appendChild(h('div', { class: 'gs-pair' }, U.select(ui, 'dpK', 'عيار الذهب (اختياري)', ['', '24', '22', '21', '18', '14', '9']), U.field(ui, 'dpW', 'الوزن الإجمالي للقطعة (جم)')));
        f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'dpG', 'وزن الذهب فيها (جم)', { hint: 'اتركه فارغا ليُحسب: الوزن الإجمالي ناقص 0.2 جم لكل قيراط أحجار' }), U.field(ui, 'dpC', 'التكلفة المحوّلة من الفرع (ريال)')));
        for (var j = 0; j < 3; j++) f.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'dps' + j + 't', 'حجر ' + (j + 1) + ': النوع', { text: true, ph: 'ألماس / ياقوت ...' }), U.field(ui, 'dps' + j + 'c', 'القيراط'), U.field(ui, 'dps' + j + 'v', 'قيمته التقديرية (ريال، اختياري)')));
        var ropts = function () { var st2 = []; for (var q = 0; q < 3; q++) st2.push({ type: ui['dps' + q + 't'], carats: ui['dps' + q + 'c'], value: ui['dps' + q + 'v'] }); return { force: ui.dpF === '1', via: ui.dpV, ptype: ui.dpT, barcode: ui.dpB, branch: ui.dpBr, desc: ui.dpD, karat: ui.dpK, weight: ui.dpW, goldW: ui.dpG, cost: ui.dpC, stones: st2 }; };
        f.appendChild(U.live(function () {
            var pl = planReceive(s, ropts()); if (pl.error) return h('div', { class: 'gs-msg ' + (pl.warn ? 'gs-warn' : 'gs-err'), role: 'status' }, pl.error);
            return h('div', { class: 'gs-rows' }, pl.incomplete ? U.note('بيانات ناقصة: ' + pl.warnings.join('، ') + '. القيد بالتكلفة فقط.') : null, U.row('الذهب في القطعة', N(pl.goldW, 3) + ' جم عيار ' + pl.karat + ' = ' + N(pl.pure, 4) + ' جم خالص'), U.row('الأحجار', pl.carats + ' قيراط · قيمتها التقديرية ' + M(pl.stonesValue)), U.row('تكلفة الذهب (التكلفة ناقص قيمة الأحجار)', M(pl.goldCost)),
                U.note('القيد: مدين 1209 ' + M(pl.cost) + ' (وزن خالص ' + N(pl.pure, 4) + ') / دائن 2303 ' + M(pl.cost)));
        }));
        var fb = U.msgBox(); f.appendChild(fb);
        f.appendChild(U.btn(dmode ? 'احفظ الاستلام كقيد أولي' : 'سجّل استلام القطعة', function () {
            var r = S.ops.dr.submit(s, 'dmrecv', ropts()); if (r.error) { U.setMsg(fb, r.error, true); return; }
            ['dpB', 'dpD', 'dpW', 'dpG', 'dpC'].forEach(function (k) { ui[k] = ''; }); for (var q = 0; q < 3; q++) ['t', 'c', 'v'].forEach(function (z) { ui['dps' + q + z] = ''; });
            ui._dm = { t: r.draft ? S.ops.dr.msgDraft(r, 'استلام القطعة') : 'سُجلت القطعة ' + r.result.piece.id + ' ودخلت مخزون المصنع (1209).' }; ctx.refresh();
        }));
        sec.appendChild(f);
        if (S.ops.imp) sec.appendChild(S.ops.imp.section(ctx, s));
        // ---- سجل القطع ----
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'سجل القطع المستلمة (' + d.pcs.length + ')'));
        if (!d.pcs.length) sec.appendChild(U.note('لا توجد قطع مستلمة بعد.'));
        else {
            var reg = h('div', { class: 'vc-doc rpt-doc' }); reg.appendChild(h('h3', { class: 'gs-sub' }, 'سجل القطع المستلمة للتفكيك'));
            reg.appendChild(h('table', { class: 'rpt-t' }, TH(['القطعة', 'الباركود', 'الفرع الفعلي', 'عبر', 'الوصف', 'البيانات', 'الوزن الإجمالي', 'وزن الذهب', 'العيار', 'الأحجار', 'التكلفة الحالية', 'الحالة', 'الغرض', 'أمر التفكيك / التعديل']),
                h('tbody', null, d.pcs.map(function (p) { return h('tr', null, T(p.id), T(p.barcode), T(p.branch), T(p.via || 'مباشر'), T(p.desc), T((p.incomplete ? 'بيانات ناقصة' : 'مكتملة') + (p.imp ? ' · ' + p.imp + (p.impFlags && p.impFlags.length ? ' (تحذير: ' + p.impFlags.join('، ') + ')' : '') : '')), T(N(p.weight, 3)), T(N(p.goldW, 3)), T(p.karat), T(stSum(p)), T(M(p.cost)), T(stLabel(p)), T(p.type === 'mod' ? 'تعديل' : 'تفكيك'), T(p.order || (p.mods || []).join('، '))); }))));
            sec.appendChild(reg); sec.appendChild(U.exportBtn(function () { return reg; }, 'سجل قطع التفكيك'));
            d.pcs.forEach(function (p) {
                var b = h('div', { class: 'gs-row' }, h('strong', null, p.id + ' · ' + p.barcode + ' · ' + stLabel(p) + ' '));
                b.appendChild(U.btn(ui.dmOpen === p.id ? 'أخف التتبع' : 'أين ذهبت مكوّناتها؟', function () { ui.dmOpen = ui.dmOpen === p.id ? null : p.id; ctx.refresh(); }, 'secondary'));
                if (p.status === 'rec') { b.appendChild(U.btn(p.type === 'mod' ? 'ابدأ التعديل (تغيير الحالة فقط)' : 'ابدأ التفكيك (تغيير الحالة فقط)', function () { var r = start(s, p.id); ui._dm = r.error ? { t: r.error, bad: true } : { t: 'القطعة ' + p.id + ' قيد التفكيك.' }; ctx.refresh(); }, 'secondary')); }
                if (p.status === 'rec' || p.status === 'dis' || p.status === 'mod') b.appendChild(U.btn('اعكس الاستلام', function () { var r = reverseReceive(s, p.id); ui._dm = r.error ? { t: r.error, bad: true } : { t: 'عُكس استلام ' + p.id + ' بقيد عكسي.' }; ctx.refresh(); }, 'secondary'));
                sec.appendChild(b);
                if (ui.dmOpen === p.id) {
                    var o = p.order ? ordOf(s, p.order) : null; if (p.type === 'mod') sec.appendChild(modDetail(s, p));
                    sec.appendChild(o ? U.note('أمر التفكيك ' + o.id + ' بتاريخ ' + o.date + ': ذهب مستعاد ' + N(o.recPure, 4) + ' جم خالص، فاقد ' + N(o.lossPure, 4) + ' جم (' + N(o.pct, 3) + '%)' + (o.exceeded ? ' · تجاوز النسبة المسموحة ' + o.allowed + '%' : '') + '.') : U.note('لم تُفكك القطعة بعد، فلا مكوّنات مسجلة.'));
                    if (o) { var tt = h('div', { class: 'vc-doc rpt-doc' }); tt.appendChild(h('h3', { class: 'gs-sub' }, 'مكوّنات القطعة ' + p.id + ' (' + p.barcode + ')'));
                        tt.appendChild(h('table', { class: 'rpt-t' }, TH(['#', 'النوع', 'التفاصيل', 'العيار', 'الوزن (جم)', 'القيراط', 'الصينية / الموقع', 'دفعة الأحجار', 'القيمة المحمّلة']), h('tbody', null, o.outs.map(function (x) { return h('tr', null, T(x.n), T(KINDS[x.kind]), T(x.detail), T(x.karat || '-'), T(x.grams ? N(x.grams, 3) : '-'), T(x.carats || '-'), T(x.tray), T(x.lot || '-'), T(M(x.value))); }))));
                        sec.appendChild(tt); sec.appendChild(U.exportBtn(function () { return tt; }, 'تتبع القطعة ' + p.id)); }
                }
            });
        }
        // ---- أمر التفكيك ----
        var g = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'أمر تفكيك قطعة'));
        var avail = d.pcs.filter(function (p) { return p.type !== 'mod' && (p.status === 'rec' || p.status === 'dis'); });
        if (!avail.length) g.appendChild(U.note('لا توجد قطع جاهزة للتفكيك. استلم قطعة أولا (وإن كان وضع القيود "أولي" فرحّل قيد الاستلام).'));
        else {
            if (!avail.some(function (p) { return p.id === ui.dmP; })) ui.dmP = avail[0].id;
            if (ui.dmN == null) ui.dmN = 3;
            g.appendChild(U.select(ui, 'dmP', 'القطعة', avail.map(function (p) { return [p.id, p.id + ' · ' + p.barcode + ' · ' + p.desc]; })));
            g.appendChild(U.note('اكتب كل مكوّن ناتج عن التفكيك مع الصينية أو الموقع الذي وُضع فيه (مثال: ذهب عيار 18 وزن 6 جم في صينية رقم 5، ألماس 1.2 قيراط في خزنة الألماس رف 2). كسر الذهب يُكتب بعياره. الأحجار تُسجَّل كدفعات في تبويب الأحجار.'));
            var rows = [];
            for (var r0 = 0; r0 < ui.dmN; r0++) (function (r) {
                ['k', 'ka', 'g', 'c', 'd', 't'].forEach(function (q) { var key = 'dmo' + r + q; if (ui[key] == null) ui[key] = q === 'k' ? 'gold' : q === 'ka' ? '18' : ''; });
                g.appendChild(h('div', { class: 'gs-pair' }, U.select(ui, 'dmo' + r + 'k', 'بند ' + (r + 1) + ': النوع', Object.keys(KINDS).map(function (k) { return [k, KINDS[k]]; })), U.field(ui, 'dmo' + r + 'd', 'التفاصيل', { text: true, ph: 'مثال: سوار عيار 18' })));
                g.appendChild(h('div', { class: 'gs-pair' }, U.field(ui, 'dmo' + r + 'ka', 'العيار (للذهب والكسر)'), U.field(ui, 'dmo' + r + 'g', 'الوزن (جم)'), U.field(ui, 'dmo' + r + 'c', 'القيراط (للأحجار)'), U.field(ui, 'dmo' + r + 't', 'الصينية / الموقع', { text: true, ph: 'صينية رقم 5' })));
            })(r0);
            g.appendChild(U.btn('+ أضف بندا', function () { ui.dmN += 1; ctx.refresh(); }, 'secondary'));
            var dopts = function () { var outs = []; for (var r = 0; r < ui.dmN; r++) outs.push({ kind: ui['dmo' + r + 'k'], karat: ui['dmo' + r + 'ka'], grams: ui['dmo' + r + 'g'], carats: ui['dmo' + r + 'c'], detail: ui['dmo' + r + 'd'], tray: ui['dmo' + r + 't'] }); return { piece: ui.dmP, outs: outs }; };
            g.appendChild(U.live(function () {
                var pl = plan(s, dopts()); if (pl.error) return U.note(pl.error);
                var t = h('table', { class: 'rpt-t' }, TH(['المكوّن', 'الصينية', 'خالص / قيراط', 'القيمة المحمّلة']), h('tbody', null, pl.outs.map(function (x) { return h('tr', null, T(KINDS[x.kind] + ': ' + x.detail), T(x.tray), T(x.grams ? N(x.pure, 4) + ' جم خالص' : x.carats + ' ct'), T(M(x.value))); })));
                return h('div', null, t, h('div', { class: 'gs-rows' }, U.row('ذهب القطعة الخالص / المستعاد / الفاقد', N(pl.piece.pure, 4) + ' / ' + N(pl.recPure, 4) + ' / ' + N(pl.lossPure, 4) + ' جم'), U.row('قيمة الفاقد إلى 5105 خياس', M(pl.lossVal)), pl.missCar > 0 ? U.row('أحجار ناقصة ' + pl.missCar + ' قيراط إلى 5107', M(pl.missVal)) : null),
                    U.check(!pl.exceeded, [pl.exceeded ? 'تحذير: فاقد الذهب ' : 'ضمن الحد: فاقد الذهب ', N(pl.pct, 3), '% ', pl.exceeded ? 'أعلى من النسبة المسموحة ' : 'ضمن النسبة المسموحة ', pl.allowed + '% (تُعدَّل في الخياس).']),
                    U.note('القيد: مدين 1201 ' + M(pl.goldRecVal) + (pl.stRecVal ? ' + 1205 ' + M(pl.stRecVal) : '') + (pl.lossVal ? ' + 5105 ' + M(pl.lossVal) : '') + (pl.missVal ? ' + 5107 ' + M(pl.missVal) : '') + ' / دائن 1209 ' + M(pl.piece.cost) + '. طريقة التوزيع: الأحجار بقيمتها التقديرية المسجلة عند الاستلام ثم بالقيراط، والذهب بالوزن الخالص.'));
            }));
            var gb = U.msgBox(); g.appendChild(gb);
            g.appendChild(U.btn(dmode ? 'احفظ أمر التفكيك كقيد أولي' : 'نفّذ التفكيك وسجّل القيد', function () {
                var r = S.ops.dr.submit(s, 'dmdis', dopts()); if (r.error) { U.setMsg(gb, r.error, true); return; }
                for (var q = 0; q < ui.dmN; q++) ['g', 'c', 'd', 't'].forEach(function (z) { ui['dmo' + q + z] = ''; });
                ui._dm = { t: r.draft ? S.ops.dr.msgDraft(r, 'أمر التفكيك') : 'نُفّذ ' + r.result.order.id + ' وسُجّلت المكوّنات في مخزون الذهب والأحجار.' }; ctx.refresh();
            }));
        }
        sec.appendChild(g);
        // ---- أوامر التفكيك ----
        if (d.ords.some(function (o) { return o.kind !== 'mod'; })) {
            sec.appendChild(h('h3', { class: 'gs-sub' }, 'أوامر التفكيك'));
            d.ords.filter(function (o) { return o.kind !== 'mod'; }).forEach(function (o) {
                sec.appendChild(h('div', { class: 'gs-row' }, h('span', null, o.id + ' · القطعة ' + o.piece + ' (' + o.barcode + ') · ' + o.date + ' · ذهب مستعاد ' + N(o.recPure, 4) + ' جم خالص · فاقد ' + N(o.lossPure, 4) + ' جم (' + N(o.pct, 3) + '%)' + (o.exceeded ? ' · تجاوز' : '') + (o.reversed ? ' · معكوس' : ' '))));
                if (!o.reversed) sec.appendChild(U.btn('اعكس ' + o.id + ' بقيد عكسي', function () { var r = reverseOrder(s, o.id); ui._dm = r.error ? { t: r.error, bad: true } : { t: 'عُكس ' + o.id + '.' }; ctx.refresh(); }, 'secondary'));
            });
        }
        modUI(ctx, s, sec);
        // ---- التتبع العكسي ----
        sec.appendChild(h('h3', { class: 'gs-sub' }, 'التتبع: من الصينية أو الدفعة إلى القطعة'));
        sec.appendChild(U.note('اكتب جزءا من اسم الصينية أو الموقع أو رقم دفعة الأحجار (ST-...) أو رقم القطعة أو الباركود. اتركه فارغا لرؤية كل المكوّنات.'));
        if (ui.dmQ == null) ui.dmQ = '';
        var q = U.field(ui, 'dmQ', 'بحث', { text: true }); sec.appendChild(q);
        sec.appendChild(U.liveQ(ui, 'dm1', ['dmQ'], function () {
            var needle = String(ui.dmQ || '').trim().toLowerCase(), rows2 = trace(s).filter(function (x) { return !needle || [x.tray, x.lot, x.piece, x.barcode, x.detail, x.branch].join(' ').toLowerCase().indexOf(needle) >= 0; });
            var tr = h('div', { class: 'vc-doc rpt-doc' }); tr.appendChild(h('h3', { class: 'gs-sub' }, 'تتبع مكوّنات التفكيك' + (needle ? ' (بحث: ' + ui.dmQ + ')' : '')));
            tr.appendChild(rows2.length ? h('table', { class: 'rpt-t' }, TH(['الصينية / الموقع', 'المكوّن', 'العيار', 'الوزن (جم)', 'القيراط', 'دفعة الأحجار', 'القيمة', 'القطعة', 'الباركود', 'الفرع', 'أمر التفكيك']),
                h('tbody', null, rows2.map(function (x) { return h('tr', null, T(x.tray), T(x.kind + ': ' + x.detail), T(x.karat), T(x.grams === '' ? '' : N(x.grams, 3)), T(x.carats), T(x.lot), T(M(x.value)), T(x.piece), T(x.barcode), T(x.branch), T(x.order + (x.rev ? ' (معكوس)' : ''))); }))) : U.note('لا نتائج.'));
            return h('div', null, tr, U.exportBtn(function () { return tr; }, 'تتبع مكوّنات التفكيك'));
        }));
        sec.appendChild(U.liveQ(ui, 'dm2', ['dmQ'], function () {
            var needle = String(ui.dmQ || '').trim().toLowerCase(), rr = modTrace(s).filter(function (x) { return !needle || [x.tray, x.lot, x.piece, x.barcode, x.detail, x.branch, x.order].join(' ').toLowerCase().indexOf(needle) >= 0; });
            if (!rr.length) return h('div', null);
            var t2 = h('div', { class: 'vc-doc rpt-doc' }); t2.appendChild(h('h3', { class: 'gs-sub' }, 'تتبع التعديلات: ما أُضيف وما سُحب'));
            t2.appendChild(h('table', { class: 'rpt-t' }, TH(['أمر التعديل', 'القطعة', 'الباركود', 'الفرع', 'العمل', 'الإجراء', 'النوع', 'التفاصيل', 'العيار', 'الوزن (جم)', 'القيراط', 'الصينية', 'الدفعة', 'القيمة']), h('tbody', null, rr.map(function (x) { return h('tr', null, T(x.order), T(x.piece), T(x.barcode), T(x.branch), T(x.work), T(x.act), T(x.kind), T(x.detail), T(x.karat), T(x.grams === '' ? '' : N(x.grams, 3)), T(x.carats), T(x.tray), T(x.lot), T(M(x.value))); }))));
            return h('div', null, t2, U.exportBtn(function () { return t2; }, 'تتبع تعديلات القطع'));
        }));
        checks(s).forEach(function (c) { sec.appendChild(U.check(c.ok, [c.ok ? 'متطابق: ' : 'غير متطابق: ', c.label])); });
        return sec;
    }
    S.ops.dm = { st: st, receive: receive, planReceive: planReceive, reverseReceive: reverseReceive, start: start, plan: plan, dismantle: dismantle, reverseOrder: reverseOrder, trace: trace, modTrace: modTrace, planMod: planMod, modify: modify, reverseMod: reverseMod, returnPiece: returnPiece, reverseReturn: reverseReturn, settingBox: settingBox, setBranchCity: setBranchCity, boAssign: boAssign, boUnassign: boUnassign, itemRows: itemRows, broTab: broTab, addBranch: addBranch, renameBranch: renameBranch, toggleBranch: toggleBranch, branchLines: branchLines, branchTotals: branchTotals, viaReport: viaReport, trName: trName, boCreate: boCreate, boStart: boStart, boPlanDeliver: boPlanDeliver, boDeliver: boDeliver, boReverseDeliver: boReverseDeliver, boRows: boRows, boStatus: boStatus, xferMode: xferMode, laborMode: laborMode, checks: checks, tab: tab };
    if (S.ops.dr) { S.ops.dr.register('dmrecv', 'استلام قطعة للتفكيك', function (s, a) { return receive(s, a); }); S.ops.dr.register('bodel', 'تسليم طلبية فرع', function (s, a) { return boDeliver(s, a); }); S.ops.dr.register('dmmod', 'أمر تعديل قطعة', function (s, a) { return modify(s, a); }); S.ops.dr.register('dmret', 'إرجاع قطعة معدّلة إلى الفرع', function (s, a) { return returnPiece(s, a); }); S.ops.dr.register('dmdis', 'أمر تفكيك قطعة', function (s, a) { return dismantle(s, a); }); }
})();
