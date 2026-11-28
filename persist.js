/*
 * persist.js: حفظ تلقائي لكل البيانات في متصفح المستخدم (localStorage) + تصدير نسخة كاملة (JSON) + استيراد نسخة.
 * الحفظ محلي في هذا المتصفح وهذا الجهاز فقط. لا خادم ولا مزامنة. لذلك يجب تصدير نسخة احتياطية بانتظام.
 * الحالة بيانات عادية (JSON) فتُحفظ كاملة: القيود، الأولية، سجل الفضة، الأحجار، الأصول، الحسابات الفرعية، الإعدادات.
 */
(function () {
    'use strict';
    var S = window.Sim, U = S.ui, h = U.h;
    var P = { app: null, get: null, set: null, last: null, timer: null, badge: null, msg: 'لم يُحفظ بعد', ok: true, loadedAt: null };
    function store() { try { var s = window.localStorage; var k = '__t'; s.setItem(k, '1'); s.removeItem(k); return s; } catch (e) { return null; } }
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    function clock() { var d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()); }
    function fmt(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()); }
    function valid(o) { return !!(o && typeof o === 'object' && o.book && Array.isArray(o.book.je) && o.inv && o.settings); }
    function say(t, ok) { P.msg = t; P.ok = ok !== false; if (P.badge) { P.badge.textContent = t; P.badge.className = 'gs-saved' + (P.ok ? '' : ' bad'); } }
    function key() { return 'goldsim-state-' + P.app; }
    function load() {
        var st = store(); if (!st) { say('الحفظ التلقائي غير متاح في هذا المتصفح: صدّر نسخة احتياطية', false); return null; }
        try {
            var raw = st.getItem(key()); if (!raw) return null; var o = JSON.parse(raw);
            if (o && o.v === 1 && o.app === P.app && valid(o.state)) { P.loadedAt = o.savedAt; P.last = JSON.stringify(o.state); say('استُعيدت بياناتك المحفوظة (' + fmt(o.savedAt) + ')'); return o.state; }
        } catch (e) { }
        return null;
    }
    function save() {
        if (!P.get) return; var st = store(); if (!st) { say('الحفظ التلقائي غير متاح في هذا المتصفح: صدّر نسخة احتياطية', false); return; }
        try {
            var js = JSON.stringify(P.get()); if (js === P.last) return;
            st.setItem(key(), JSON.stringify({ v: 1, app: P.app, savedAt: new Date().toISOString(), state: JSON.parse(js) })); P.last = js; say('تم الحفظ ' + clock());
        } catch (e) { say('تعذر الحفظ (المساحة ممتلئة أو ممنوعة): صدّر نسخة احتياطية', false); }
    }
    function schedule() { if (P.timer) clearTimeout(P.timer); P.timer = setTimeout(save, 300); }
    function init(app, get, set) {
        P.app = app; P.get = get; P.set = set;
        try { if (document.body && !P.badge) { P.badge = h('div', { class: 'gs-saved', role: 'status' }, P.msg); document.body.appendChild(P.badge); setInterval(save, 4000); } } catch (e) { }
    }
    function snapshot() { return { v: 1, app: P.app, kind: 'goldsim-backup', savedAt: new Date().toISOString(), state: JSON.parse(JSON.stringify(P.get())) }; }
    function exportJSON() {
        var d = new Date(), name = 'نسخة-كاملة-' + P.app + '-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + '.json';
        var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(snapshot())], { type: 'application/json' })); a.download = name; document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500); return name;
    }
    function importText(txt) {
        var o; try { o = JSON.parse(txt); } catch (e) { return { error: 'الملف ليس نسخة صالحة (JSON غير مقروء).' }; }
        if (!o || o.kind !== 'goldsim-backup') return { error: 'هذا الملف ليس نسخة كاملة من المحاكي.' };
        if (o.app !== P.app) return { error: 'هذه النسخة من محاكٍ آخر (' + o.app + ') ولا تناسب هذا المحاكي (' + P.app + ').' };
        if (!valid(o.state)) return { error: 'النسخة ناقصة أو تالفة.' };
        P.set(o.state); P.last = null; save(); return { ok: true, at: o.savedAt };
    }
    function panel(ctx) {
        var ui = ctx.ui, box = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'حفظ البيانات والنسخ الاحتياطي'));
        box.appendChild(U.note('بياناتك تُحفظ تلقائيا داخل هذا المتصفح وعلى هذا الجهاز فقط (لا خادم ولا مزامنة). مسح بيانات المتصفح أو استخدام متصفح آخر أو وضع التصفح الخاص يفقدها. صدّر نسخة كاملة بانتظام واحتفظ بها.'));
        box.appendChild(U.note('الحالة: ' + P.msg));
        var msg = U.msgBox ? U.msgBox() : h('div', { class: 'gs-msg' }); box.appendChild(msg);
        box.appendChild(U.btn('تصدير نسخة كاملة', function () { save(); var n = exportJSON(); U.setMsg(msg, 'نُزّلت النسخة: ' + n, false); }));
        var f = h('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
        f.addEventListener('change', function () {
            var file = f.files && f.files[0]; if (!file) return; var rd = new FileReader();
            rd.onload = function () { var r = importText(String(rd.result)); if (r.error) { U.setMsg(msg, r.error, true); return; } ctx.ui = {}; ctx.ui._flash = { t: 'استُوردت النسخة (محفوظة بتاريخ ' + fmt(r.at) + ') وحلّت محل البيانات الحالية.' }; ctx.refresh(); };
            rd.readAsText(file);
        });
        box.appendChild(f);
        box.appendChild(U.btn('استيراد نسخة (تستبدل البيانات الحالية)', function () { f.value = ''; f.click(); }, 'secondary'));
        return box;
    }
    S.persist = { init: init, load: load, save: save, schedule: schedule, exportJSON: exportJSON, importText: importText, panel: panel, snapshot: snapshot, valid: valid };
})();
