/*
 * ui.js  (أدوات الواجهة المشتركة)
 * ------------------------------------------------------------
 * بدون مكتبات. دالة h() تبني عناصر الصفحة، و mountApp() تبني الأقسام (التبويبات)،
 * وفي الأسفل شاشات القوائم المالية المشتركة: القيود، ميزان المراجعة، قائمة الدخل، الميزانية.
 *
 * فكرة العمل: الحالة في كائن واحد. بعد كل عملية ننادي refresh() فتُعاد رسم الشاشة الحالية.
 * حقول الإدخال تحفظ قيمها في كائن ui حتى لا تضيع عند إعادة الرسم.
 *
 * ترخيص: الكود حر الاستخدام والتعديل بلا أي قيود.
 */
(function () {
    'use strict';
    var S = window.Sim = window.Sim || {};
    var acc = S.acc;

    // بناء عنصر: h('div', {class:'x', onclick:fn}, 'نص', [أبناء], عنصر)
    function h(tag, props) {
        var el = document.createElement(tag);
        if (props) Object.keys(props).forEach(function (k) {
            var v = props[k];
            if (v == null || v === false) return;
            if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
            else if (k === 'class') el.className = v;
            else if (k === 'value') el.value = v;
            else el.setAttribute(k, v === true ? '' : v);
        });
        for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
        return el;
    }
    function add(el, c) {
        if (c == null || c === false) return;
        if (Array.isArray(c)) c.forEach(function (x) { add(el, x); });
        else if (c.nodeType) el.appendChild(c);
        else el.appendChild(document.createTextNode(String(c)));
    }

    function sar(n) { if (typeof n !== 'number' || !isFinite(n)) n = Number(n) || 0; return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
    function g2(n) { return n.toFixed(2); }
    function g3(n) { return n.toFixed(3); }
    function num(t) { var v = parseFloat(String(t == null ? '' : t).replace(',', '.')); return isNaN(v) ? 0 : v; }
    function txtEl(e) { e.toString = function () { return e.textContent; }; return e; }
    function N(v, d) { return txtEl(h('bdi', { class: 'gs-num' }, (d === 3 ? g3 : d === 0 ? function (x) { return String(Math.round(x)); } : g2)(v))); }
    function M(v) { return txtEl(h('bdi', { class: 'gs-num' }, sar(v))); }

    var SL = { OK: 'سليم', WARN: 'تحذير', BLOCK: 'حظر' };
    function badge(st, text) { return h('span', { class: 'gs-badge gs-' + st }, text || SL[st]); }
    function row(label, val, col) { return h('div', { class: 'gs-row' + (col ? ' gs-col' : '') }, h('span', null, label), val); }
    function check(ok, children) { return h('div', { class: 'gs-check ' + (ok ? 'gs-OK' : 'gs-BLOCK') }, children); }
    function btn(label, fn, kind) { return h('button', { type: 'button', class: 'gs-btn ' + (kind || 'primary'), onclick: fn }, label); }
    function heading(t) { return h('h3', { class: 'gs-h' }, t); }
    function note(t) { return h('p', { class: 'gs-note' }, t); }
    function section(title) { return h('section', { class: 'gs-section' }, h('h2', { class: 'gs-title' }, title)); }

    // ---------- حقول مرتبطة بكائن ui ----------
    var liveFns = [];
    function field(ui, key, label, o) {
        o = o || {};
        var inp = h('input', { dir: o.text ? null : 'ltr', inputmode: o.text ? 'text' : 'decimal', value: ui[key] == null ? '' : ui[key], placeholder: o.ph || null });
        if (o.date) { inp = h('input', { type: o.date === 'month' ? 'month' : 'date', dir: 'ltr', value: ui[key] == null ? '' : ui[key] }); inp.addEventListener('change', function () { ui[key] = inp.value; runLive(); }); }
        inp.addEventListener('input', function () { ui[key] = inp.value; runLive(); });
        return h('label', { class: 'gs-field' }, h('span', null, label), inp, o.hint ? h('small', null, o.hint) : null);
    }
    function select(ui, key, label, options) {
        var sel = h('select', null, options.map(function (o) { var v = Array.isArray(o) ? o[0] : o, t = Array.isArray(o) ? o[1] : o; return h('option', { value: v, selected: String(ui[key]) === String(v) }, t); }));
        sel.addEventListener('change', function () { ui[key] = sel.value; runLive(); });
        return h('label', { class: 'gs-field' }, h('span', null, label), sel);
    }
    // قائمة الفروع من سجل الفروع (للمرشحات). opt.all: خيار الكل أولا
    function branchSel(ui, key, label, s, opt) {
        opt = opt || {}; var names = [];
        try { names = S.ops.dm.st(s).branches.filter(function (b) { return b.active || String(ui[key]) === b.name; }).map(function (b) { return b.name; }); } catch (e) { }
        if (ui[key] == null) ui[key] = '';
        return select(ui, key, label, [['', opt.allLabel || 'كل الفروع']].concat(names.map(function (n) { return [n, n]; })));
    }
    // قائمة منسدلة قابلة للبحث بالاسم أو الرقم (عملاء وموردون). options: [[قيمة، نص]]
    var comboN = 0;
    // extra.add: { label, form(done) } يظهر زر بجانب الحقل يفتح نموذج إضافة؛ done(قيمة) تختار العنصر الجديد.
    function combo(ui, key, label, options, onchange, extra) {
        function textOf(v) { var f = options.filter(function (o) { return String(o[0]) === String(v); })[0]; return f ? f[1] : (extra && extra.free && v != null ? String(v) : ''); }
        var inp = h('input', { type: 'text', dir: 'auto', value: textOf(ui[key]), placeholder: (extra && extra.ph) || 'اضغط لعرض القائمة أو اكتب للبحث بالاسم أو الرقم أو الجوال', autocomplete: 'off', role: 'combobox' });
        var list = h('div', { class: 'gs-cb-list', role: 'listbox' }); list.style.display = 'none';
        function resolve(t) {
            t = String(t || '').trim(); if (!t) return null; var low = t.toLowerCase();
            var ex = options.filter(function (o) { return o[1] === t || String(o[0]).toLowerCase() === low; })[0]; if (ex) return ex;
            var sub = options.filter(function (o) { return o[1].toLowerCase().indexOf(low) >= 0; }); return sub.length === 1 ? sub[0] : null;
        }
        function pick(m) { inp.value = m[1]; list.style.display = 'none'; if (String(ui[key]) !== String(m[0])) { ui[key] = m[0]; if (onchange) onchange(m[0]); runLive(); } }
        function render(q) {
            while (list.firstChild) list.removeChild(list.firstChild);
            var low = String(q || '').trim().toLowerCase(), L = options.filter(function (o) { return !low || o[1].toLowerCase().indexOf(low) >= 0 || String(o[0]).toLowerCase().indexOf(low) >= 0; });
            if (!L.length) list.appendChild(h('div', { class: 'gs-cb-empty' }, extra && extra.add ? 'لا نتائج. استخدم الزر المجاور للإضافة.' : 'لا نتائج'));
            L.forEach(function (o) {
                var d = h('div', { class: 'gs-cb-opt' + (String(o[0]) === String(ui[key]) ? ' on' : ''), role: 'option' }, o[1]);
                d.style.cursor = 'pointer'; d.addEventListener('mousedown', function (e) { e.preventDefault(); pick(o); }); d.addEventListener('click', function (e) { e.preventDefault(); pick(o); });
                list.appendChild(d);
            });
            list.style.display = '';
        }
        inp.addEventListener('focus', function () { try { inp.select(); } catch (e) { } render(''); });
        inp.addEventListener('click', function () { if (list.style.display === 'none') render(''); });
        inp.addEventListener('input', function () { render(inp.value); if (extra && extra.free) { var m0 = resolve(inp.value); ui[key] = m0 ? m0[0] : inp.value.trim(); runLive(); } });
        inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); var m = resolve(inp.value); if (m) pick(m); else if (extra && extra.free) { ui[key] = inp.value.trim(); list.style.display = 'none'; } if (extra && extra.free) { var sc = inp.closest('section'), sb = sc && sc.querySelector('.gs-search'); if (sb) sb.click(); } } if (e.key === 'Escape') { list.style.display = 'none'; inp.value = textOf(ui[key]); } });
        inp.addEventListener('blur', function () { setTimeout(function () { var m = resolve(inp.value); if (m) pick(m); else if (extra && extra.free) { ui[key] = inp.value.trim(); } else inp.value = textOf(ui[key]); list.style.display = 'none'; }, 220); });
        var arrow = h('button', { type: 'button', class: 'gs-cb-arrow', 'aria-label': 'القائمة', tabindex: '-1' }, '▾');
        arrow.style.cursor = 'pointer'; var _tg = function (e) { e.preventDefault(); if (list.style.display === 'none') { inp.focus(); render(''); } else list.style.display = 'none'; }; arrow.addEventListener('mousedown', _tg); arrow.addEventListener('click', function (e) { e.preventDefault(); if (list.style.display === 'none') { inp.focus(); render(''); } });
        var row = h('div', { class: 'gs-cb-row' }, h('div', { class: 'gs-cb-box' }, inp, arrow, list));
        var formBox = h('div', { class: 'gs-cb-form' }); formBox.style.display = 'none';
        if (extra && extra.add) {
            var ab = h('button', { type: 'button', class: 'gs-cb-add' }, extra.add.label || '+ جديد');
            ab.addEventListener('click', function () {
                if (extra.add.onClick) { extra.add.onClick(); return; }
                if (formBox.style.display !== 'none') { formBox.style.display = 'none'; return; }
                while (formBox.firstChild) formBox.removeChild(formBox.firstChild);
                formBox.appendChild(extra.add.form(function (val, lab) {
                    formBox.style.display = 'none';
                    if (val != null) { var o = options.filter(function (x) { return String(x[0]) === String(val); })[0]; if (!o) { o = [val, lab || String(val)]; options.push(o); } ui[key] = val; inp.value = o[1]; if (onchange) onchange(val); runLive(); }
                }));
                formBox.style.display = '';
            });
            row.appendChild(ab);
        }
        return h('div', { class: 'gs-field gs-combo' }, h('span', null, label), row, formBox);
    }
    function choice(ui, key, label, options, onchange) {
        var box = h('div', { class: 'gs-choice', role: 'group' });
        options.forEach(function (o) {
            var b = h('button', { type: 'button', class: 'gs-opt' + (String(ui[key]) === String(o) ? ' on' : '') }, String(o));
            b.addEventListener('click', function () {
                ui[key] = String(o);
                Array.prototype.forEach.call(box.children, function (c) { c.className = 'gs-opt'; });
                b.className = 'gs-opt on';
                if (onchange) onchange(); runLive();
            });
            box.appendChild(b);
        });
        return h('div', { class: 'gs-field' }, h('span', null, label), box);
    }
    // عنصر يتحدث أثناء الكتابة: live(() => عقدة)
    function live(fn) {
        var host = h('div', { class: 'gs-live' });
        var upd = function () { host.textContent = ''; add(host, fn()); };
        upd(); liveFns.push(upd);
        return host;
    }
    // تقرير بزر بحث: لا تظهر النتيجة إلا بعد الضغط على "بحث"، وتختفي إذا تغيّرت المرشحات (keys) حتى يُضغط بحث من جديد.
    function searchIcon() { var d = document.createElement('span'); d.className = 'gs-ico'; d.setAttribute('aria-hidden', 'true'); d.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>'; return d; }
    function liveQ(ui, key, keys, fn) {
        var btn0 = function (t, f) { return btn(t, f); };
        var host = h('div', { class: 'gs-liveq' }), out = h('div', { class: 'gs-live' });
        ui._q = ui._q || {};
        var sig = function () { return JSON.stringify(keys.map(function (k) { return ui[k] == null ? '' : ui[k]; })); };
        var run = function () { out.textContent = ''; if (ui._q[key] === sig()) { var b = fn(); add(out, b); } else out.appendChild(h('p', { class: 'gs-note rpt-noprint' }, 'اختر المرشحات ثم اضغط "بحث" لعرض النتيجة.')); };
        var sb = btn0('بحث', function () { ui._q[key] = sig(); out.textContent = ''; add(out, fn()); }); sb.insertBefore(searchIcon(), sb.firstChild); sb.classList.add('gs-search'); var bar = h('div', { class: 'rpt-noprint' }, sb);
        bar.appendChild(h('span', { class: 'gs-export', style: 'display:none' })); host.appendChild(bar); host.appendChild(out); run(); return host;
    }
    function runLive() { liveFns.forEach(function (f) { f(); }); }
    function msgBox() { return h('div', { class: 'gs-msg', role: 'status' }); }
    function setMsg(box, text, bad) { box.className = 'gs-msg ' + (bad ? 'gs-err' : 'gs-ok'); box.textContent = text; }

    // ---------- هيكل التطبيق ----------
    // tabs = [[key, label, function(ctx) -> عقدة]]
    function mountApp(root, opts) {
        var tab = opts.tabs[0][0];
        var ctx = { ui: {}, refresh: render, go: function (k) { tab = k; if (opts.menu) openG = groupOf(k); render(); } };
        if (opts.menu) { var have = {}, used = {}; opts.tabs.forEach(function (t) { have[t[0]] = 1; });
            opts.menu = opts.menu.map(function (G) { return { k: G.k, t: G.t, items: G.items.filter(function (it) { var k = typeof it === 'string' ? it : Array.isArray(it) ? it[0] : null; if (k) used[k] = 1; return !k || have[k]; }) }; }).filter(function (G) { return G.items.some(function (it) { return typeof it === 'string' || Array.isArray(it); }); });
            var rest = opts.tabs.filter(function (t) { return !used[t[0]]; }).map(function (t) { return t[0]; }); if (rest.length) opts.menu.push({ k: 'other', t: 'أخرى', items: rest }); }
        var openG = null, menuQ = '', menuShow = false;
        function labelOf(k) { var d = opts.tabs.filter(function (t) { return t[0] === k; })[0]; return d ? d[1] : k; }
        function groupOf(k) { var g = null; opts.menu.forEach(function (G) { if (!g && G.items.some(function (it) { return itKey(it) === k; })) g = G.k; }); return g; }
        function itKey(it) { return typeof it === 'string' ? it : Array.isArray(it) ? it[0] : null; }
        function sideMenu() {
            var cur = groupOf(tab); if (openG == null) openG = cur; opts.menu.forEach(function (G) { if (G.k === openG && G.items.some(function (it) { return itKey(it) === tab; })) cur = openG; });
            var q = menuQ.trim(), box = h('nav', { class: 'gs-side' + (menuShow ? ' show' : ''), 'aria-label': 'القائمة الرئيسية' });
            box.appendChild(h('button', { type: 'button', class: 'gs-side-tg', onclick: function () { menuShow = !menuShow; render(); } }, 'القائمة'));
            var inp = h('input', { type: 'search', class: 'gs-side-q', placeholder: 'ابحث في القائمة', value: menuQ }); inp.addEventListener('input', function () { menuQ = inp.value; var pos = inp.selectionStart; render(); var n = root.querySelector('.gs-side-q'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { } } });
            box.appendChild(inp);
            var shown = {}; opts.menu.forEach(function (G) {
                var its = G.items.filter(function (it) { return typeof it !== 'string' && !Array.isArray(it) ? !q : (!q || (Array.isArray(it) ? it[1] : labelOf(it)).indexOf(q) >= 0 || G.t.indexOf(q) >= 0); });
                if (q && !its.some(function (it) { return itKey(it); })) return;
                var open = q ? true : openG === G.k;
                var head = h('button', { type: 'button', class: 'gs-g' + (cur === G.k ? ' cur' : '') + (open ? ' open' : ''), 'aria-expanded': open ? 'true' : 'false', onclick: function () { if (G.items.length === 1 && itKey(G.items[0]) && !q) { tab = itKey(G.items[0]); openG = G.k; menuShow = false; render(); window.scrollTo(0, 0); return; } openG = openG === G.k ? '' : G.k; render(); } }, h('span', null, G.t), h('span', { class: 'gs-g-ar' }, open ? '\u25be' : '\u25c2'));
                box.appendChild(head);
                if (open && !(G.items.length === 1 && itKey(G.items[0]))) { var ul = h('div', { class: 'gs-sub-menu' });
                    its.forEach(function (it) { var k = itKey(it); if (!k) { ul.appendChild(h('div', { class: 'gs-sub-h' }, it.h)); return; }
                        ul.appendChild(h('button', { type: 'button', class: 'gs-mi' + (k === tab && (groupOf(tab) === G.k || true) && cur === G.k ? ' on' : ''), onclick: function () { tab = k; openG = G.k; menuShow = false; render(); window.scrollTo(0, 0); } }, Array.isArray(it) ? it[1] : labelOf(k))); });
                    box.appendChild(ul); }
            });
            return box;
        }
        function render() {
            liveFns = [];
            var y = window.scrollY;
            root.textContent = '';
            var nav = opts.menu ? sideMenu() : h('nav', { class: 'gs-tabs', 'aria-label': 'أقسام المحاكي' }, opts.tabs.map(function (t) {
                return h('button', { type: 'button', class: 'gs-tab' + (t[0] === tab ? ' on' : ''), onclick: function () { tab = t[0]; render(); window.scrollTo(0, 0); } }, t[1]);
            }));
            var body = h('div', { class: 'gs-main' });
            if (opts.menu) { var lay = h('div', { class: 'gs-layout' }, nav, body); root.appendChild(lay); } else root.appendChild(nav);
            var def = opts.tabs.filter(function (t) { return t[0] === tab; })[0];
            var node; try { node = def[2](ctx); } catch (err) { var _m = (err && err.message) || String(err); try { console.error('tab render failed', tab, err); } catch (e2) { }
                node = h('div', { class: 'gs-err', role: 'alert', style: 'padding:14px;border:2px solid #b91c1c;border-radius:6px;margin:12px 0' }, h('p', null, 'تعذر عرض هذه الشاشة: ' + _m), h('p', null, 'يمكنك اختيار شاشة أخرى من القائمة، أو إعادة ضبط البيانات المحفوظة والبدء ببيانات تجريبية جديدة.'),
                    h('button', { type: 'button', class: 'gs-btn', onclick: function () { try { Object.keys(window.localStorage).forEach(function (k) { if (k.indexOf('goldsim-state') === 0) window.localStorage.removeItem(k); }); } catch (e3) { } try { window.location.reload(); } catch (e4) { } } }, 'إعادة ضبط البيانات المحفوظة')); }
            // زر تصدير Excel احتياطي لكل شاشة لم تضع زرها الخاص (قوائم وتقارير ومستندات)
            if (node && node.querySelector && !node.querySelector('.gs-export')) node.insertBefore(exportBtn(function () { return node; }, def[1]), node.children[1] || null);
            (opts.menu ? body : root).appendChild(node);
            (opts.menu ? body : root).appendChild(h('p', { class: 'gs-foot' }, opts.footer || ''));
            window.scrollTo(0, y);
            if (opts.afterRender) opts.afterRender();
        }
        render();
        return ctx;
    }

    // ---------- شاشات القوائم المالية ----------
    function viewJournal(book, ctx, drafts) {
        drafts = drafts || [];
        var all = !!ctx.ui.jAll;
        var td = 0, tc = 0;
        book.je.forEach(function (j) { j.lines.forEach(function (l) { if (l.s > 0) td += l.s; else tc -= l.s; }); });
        var list = book.je.slice().reverse().slice(0, all ? 2000 : 10);
        var sec = section('دفتر القيود اليومية');
        sec.appendChild(exportAllBtn('دفتر القيود (كل القيود)', function () {
            // تصدير كل القيود (لا آخر 10 فقط): سطر لكل حساب في كل قيد
            var rows = [[{ t: 'دفتر القيود اليومية', b: true }], [{ t: 'رقم القيد', b: true }, { t: 'البيان', b: true }, { t: 'المرجع', b: true }, { t: 'رقم الحساب', b: true }, { t: 'اسم الحساب', b: true }, { t: 'مدين', b: true }, { t: 'دائن', b: true }, { t: 'وزن 24 (جم)', b: true }]];
            book.je.forEach(function (j) { j.lines.forEach(function (l) {
                rows.push([{ t: 'J' + j.n }, { t: String(j.desc) }, { t: String(j.ref == null ? '' : j.ref) }, { t: String(l.a) }, { t: acc.acctName(l.a) }, { n: l.s > 0 ? l.s : 0, d: 2 }, { n: l.s < 0 ? -l.s : 0, d: 2 }, { n: l.w, d: 3 }]);
            }); });
            drafts.forEach(function (j) { j.lines.forEach(function (l) { rows.push([{ t: 'أولي ' + j.id }, { t: String(j.desc) }, { t: String(j.ref == null ? '' : j.ref) }, { t: String(l.a) }, { t: acc.acctName(l.a) }, { n: l.s > 0 ? l.s : 0, d: 2 }, { n: l.s < 0 ? -l.s : 0, d: 2 }, { n: l.w, d: 3 }]); }); });
            return rows; }));
        if (drafts.length) {
            sec.appendChild(h('p', { class: 'gs-note' }, 'القيود الأولية (' + drafts.length + '): تظهر هنا فقط وبحالة "أولي". لا تدخل ميزان المراجعة ولا كشف الحساب ولا القوائم المالية ولا إقرار الضريبة ولا المخزون حتى تُرحَّل.'));
            sec.appendChild(h('div', { class: 'gs-list' }, drafts.slice().reverse().map(function (j) {
                return h('div', { class: 'gs-wo', style: 'border:2px dashed #b45309;background:#fffbeb' }, h('div', { class: 'gs-wo-head static' },
                    h('span', { class: 'gs-wo-title' }, h('strong', null, j.id), ' ', h('span', { class: 'gs-badge' }, 'أولي'), ' ', j.desc),
                    h('span', { class: 'gs-wo-meta' }, 'المرجع ', h('bdi', null, j.ref)),
                    h('span', { class: 'gs-rows' }, j.lines.map(function (l) {
                        return h('span', { class: 'gs-row gs-col' }, h('span', null, (l.s < 0 ? 'إلى حـ/ ' : 'من حـ/ '), h('bdi', null, l.a), ' ', acc.acctName(l.a)), h('span', null, l.s > 0 ? ['مدين ', M(l.s)] : ['دائن ', M(-l.s)], Math.abs(l.w) > 1e-5 ? [' · وزن 24 ', N(Math.abs(l.w), 3), ' جم'] : null));
                    }))));
            })));
        }
        sec.appendChild(check(Math.abs(td - tc) < 0.005, ['إجمالي المدين ', M(td), ' وإجمالي الدائن ', M(tc), ' ريال، عدد القيود ', h('bdi', null, String(book.je.length)), '. كل قيد يترحل تلقائيا من حركة التشغيل ولا يدخل يدويا.']));
        sec.appendChild(h('div', { class: 'gs-list' }, list.map(function (j) {
            return h('div', { class: 'gs-wo' }, h('div', { class: 'gs-wo-head static' },
                h('span', { class: 'gs-wo-title' }, h('strong', null, 'J' + j.n), ' ', j.desc),
                h('span', { class: 'gs-wo-meta' }, 'المرجع ', h('bdi', null, j.ref)),
                h('span', { class: 'gs-rows' }, j.lines.map(function (l) {
                    return h('span', { class: 'gs-row gs-col' },
                        h('span', null, (l.s < 0 ? 'إلى حـ/ ' : 'من حـ/ '), h('bdi', null, l.a), ' ', acc.acctName(l.a)),
                        h('span', null, l.s > 0 ? ['مدين ', M(l.s)] : l.s < 0 ? ['دائن ', M(-l.s)] : 'بدون مبلغ (بيان وزني فقط)',
                            Math.abs(l.w) > 1e-5 ? [' · وزن 24 ', l.w > 0 ? 'مدين ' : 'دائن ', N(Math.abs(l.w), 3), ' جم'] : null));
                }))));
        })));
        sec.appendChild(btn(all ? 'عرض آخر 10 قيود' : 'عرض كل القيود (' + book.je.length + ')', function () { ctx.ui.jAll = !all; ctx.refresh(); }, 'secondary'));
        return sec;
    }


    // كشف حساب (دفتر الأستاذ): حركات حساب واحد برصيد جار، مع تصدير Excel
    function r2x(x) { return Math.round(x * 100) / 100; }
    function viewLedger(book, ctx, drafts) {
        var ui = ctx.ui, sec = section('كشف حساب (دفتر الأستاذ)');
        sec.appendChild(h('div', { class: 'gs-form' }, modeSel(ctx, 'lgM', drafts)));
        if (ui.lgM === 'all') { book = withDrafts(book, drafts); sec.appendChild(note('العرض يشمل القيود الأولية وتظهر بعلامة "أولي" ولا تدخل الرصيد الرسمي.')); }
        if (!ui.lgA) ui.lgA = '1101';
        var lgOpts = []; acc.COA.forEach(function (a) { lgOpts.push([a.id, a.id + ' ' + a.name.replace(/ ?\((مضاف[^)]*)\)/, '')]); if (acc.SUBS && acc.SUBS[a.id]) acc.subList(a.id).forEach(function (c) { lgOpts.push([c.code, '\u00a0\u00a0\u21b3 ' + c.code + ' ' + c.name]); }); });
        var lgSub = null; Object.keys(acc.SUBS || {}).forEach(function (pid) { acc.subList(pid).forEach(function (c) { if (c.code === ui.lgA) lgSub = { parent: pid, key: c.id, p: acc.SUBS[pid] }; }); });
        var sel = select(ui, 'lgA', 'الحساب', lgOpts);
        sel.querySelector('select').addEventListener('change', function () { ctx.refresh(); });
        sec.appendChild(h('div', { class: 'gs-form' }, sel));
        var run = 0, rows = [], dr = 0, cr = 0, gw = 0;
        book.je.forEach(function (j) { j.lines.forEach(function (l) {
            if (lgSub ? (l.a !== lgSub.parent || lgSub.p.of(j, l) !== lgSub.key) : l.a !== ui.lgA) return;
            run += l.s; gw += l.w; if (l.s > 0) dr += l.s; else cr -= l.s;
            rows.push([{ t: j.draft ? 'أولي ' + j.id : 'J' + j.n }, { t: String(j.desc) }, { t: String(j.ref == null ? '' : j.ref) }, { n: l.s > 0 ? l.s : 0, d: 2 }, { n: l.s < 0 ? -l.s : 0, d: 2 }, { n: acc.r2 ? acc.r2(run) : run, d: 2 }, { n: l.w, d: 3 }]);
        }); });
        var head = ['القيد', 'البيان', 'المرجع', 'مدين', 'دائن', 'الرصيد الجاري', 'وزن 24 (جم)'];
        var tbl = h('table', { class: 'rpt-t' }, h('thead', null, h('tr', null, head.map(function (x) { return h('th', null, x); }))),
            h('tbody', null, rows.map(function (r) { return h('tr', null, r.map(function (c, i) { return h('td', { class: i > 2 ? 'n' : '' }, c.n != null ? (c.d === 3 ? g3(c.n) : sar(c.n)) : c.t); })); }),
                h('tr', { class: 'rpt-total' }, h('td', null, 'الإجمالي'), h('td'), h('td'), h('td', { class: 'n' }, sar(dr)), h('td', { class: 'n' }, sar(cr)), h('td', { class: 'n' }, sar(run)), h('td', { class: 'n' }, g3(gw)))));
        sec.appendChild(rows.length ? tbl : note('لا حركة على هذا الحساب.'));
        var nm = acc.acctName(ui.lgA);
        sec.appendChild(exportAllBtn('كشف حساب ' + ui.lgA + (ui.lgM === 'all' ? ' (مع الأولي)' : ''), function () {
            return [[{ t: 'كشف حساب: ' + ui.lgA + ' ' + nm, b: true }], head.map(function (x) { return { t: x, b: true }; })].concat(rows, [[{ t: 'الإجمالي', b: true }, { t: '' }, { t: '' }, { n: dr, d: 2, b: true }, { n: cr, d: 2, b: true }, { n: run, d: 2, b: true }, { n: gw, d: 3, b: true }]]);
        }));
        return sec;
    }

    function withDrafts(book, drafts) {
        return { seq: book.seq, je: book.je.concat((drafts || []).map(function (d) { return { n: d.id, draft: true, id: d.id, desc: d.desc, ref: d.ref, lines: d.lines }; })) };
    }
    function modeSel(ctx, key, drafts) {
        var ui = ctx.ui; if (!ui[key]) ui[key] = 'posted';
        var el = select(ui, key, 'العرض', [['posted', 'المرحَّل فقط (بدون القيود الأولية)'], ['all', 'كل الحركات: المرحَّل + الأولي (' + (drafts || []).length + ' قيد أولي)']]);
        el.querySelector('select').addEventListener('change', function () { ctx.refresh(); });
        return el;
    }
    function viewTB(book, ctx, drafts) {
        var all = ctx && ctx.ui.tbM === 'all', posted = acc.trialBalance(book), t = all ? acc.trialBalance(withDrafts(book, drafts)) : posted;
        var pmap = {}; posted.rows.forEach(function (r) { pmap[r.a.id] = r; });
        var ttl = all ? 'ميزان المراجعة (المرحَّل + الأولي)' : 'ميزان المراجعة (المرحَّل فقط)';
        var sec = section(ttl);
        if (ctx) sec.appendChild(h('div', { class: 'gs-form rpt-noprint' }, modeSel(ctx, 'tbM', drafts)));
        var withSubs = !ctx || ctx.ui.tbS !== 'main';
        if (ctx) { if (!ctx.ui.tbS) ctx.ui.tbS = 'sub'; var ss = select(ctx.ui, 'tbS', 'عرض الحسابات', [['main', 'رئيسية فقط'], ['sub', 'مع الحسابات الفرعية']]); ss.querySelector('select').addEventListener('change', function () { ctx.refresh(); }); sec.appendChild(h('div', { class: 'gs-form rpt-noprint' }, ss)); withSubs = ctx.ui.tbS !== 'main'; }
        sec.classList.add('rpt-doc'); sec.appendChild(btn('طباعة', function () { document.body.classList.add('pr-one'); sec.classList.add('printing'); try { window.print(); } finally { setTimeout(function () { document.body.classList.remove('pr-one'); sec.classList.remove('printing'); }, 500); } }, 'secondary'));
        sec.appendChild(note(all ? 'هذا الميزان يشمل القيود الأولية غير المرحَّلة، وهو توقع لما سيكون بعد ترحيلها. الأرقام الرسمية في عرض "المرحَّل فقط".' : 'هذا الميزان يشمل القيود المرحَّلة فقط ولا يتأثر بالقيود الأولية.'));
        sec.appendChild(exportBtn(function () { return sec; }, ttl));
        sec.appendChild(check(t.ok, [t.ok ? 'الميزان متوازن: ' : 'الميزان غير متوازن: ', 'مجموع الأرصدة المدينة ', M(t.totD), ' ومجموع الأرصدة الدائنة ', M(t.totC), ' ريال. (حركة المدين ', M(t.totDr), ' وحركة الدائن ', M(t.totCr), ')']));
        var rows = h('div', { class: 'gs-rows' });
        var tbRows = t.rows;
        if (withSubs && acc.subRows) { var have = {}; t.rows.forEach(function (r) { have[r.a.id] = r; }); var tbk = all ? withDrafts(book, drafts) : book;
            tbRows = []; acc.COA.forEach(function (a) { if (have[a.id]) { tbRows.push(have[a.id]); return; } var q = acc.SUBS && acc.SUBS[a.id] ? acc.subRows(tbk, a.id) : null; if (q && (Math.abs(q.unalloc) > 0.004 || q.rows.some(function (c) { return Math.abs(c.s) > 0.004; }))) tbRows.push({ a: a, s: 0, w: 0, dr: 0, cr: 0 }); }); }
        tbRows.forEach(function (r) {
            rows.appendChild(h('div', { class: 'gs-row gs-col' }, h('span', null, h('bdi', null, r.a.id), ' ', r.a.name),
                h('span', null, r.s >= 0 ? ['رصيد مدين ', M(r.s)] : ['رصيد دائن ', M(-r.s)], ' ريال', r.a.gold ? [' · وزن 24: ', N(r.w, 3), ' جم'] : null, all ? [' · منه مرحَّل ', M(pmap[r.a.id] ? pmap[r.a.id].s : 0), ' · أولي ', M(r2x(r.s - (pmap[r.a.id] ? pmap[r.a.id].s : 0)))] : null)));
            var sb = withSubs && acc.subRows ? acc.subRows(all ? withDrafts(book, drafts) : book, r.a.id) : null;
            if (sb) { sb.rows.forEach(function (c) { rows.appendChild(h('div', { class: 'gs-row gs-col gs-subrow' }, h('span', null, '\u00a0\u00a0\u00a0\u21b3 ', h('bdi', null, c.id), ' ', c.name), h('span', null, c.s >= 0 ? ['رصيد مدين ', M(c.s)] : ['رصيد دائن ', M(-c.s)], ' ريال'))); });
                if (Math.abs(sb.unalloc) > 0.004) rows.appendChild(h('div', { class: 'gs-row gs-col gs-subrow' }, h('span', null, '\u00a0\u00a0\u00a0\u21b3 ', sb.unallocName), h('span', null, sb.unalloc >= 0 ? ['رصيد مدين ', M(sb.unalloc)] : ['رصيد دائن ', M(-sb.unalloc)], ' ريال'))); }
        });
        rows.appendChild(h('div', { class: 'gs-row' }, h('strong', null, 'الإجمالي'), h('strong', null, 'مدين ', M(t.totD), ' / دائن ', M(t.totC))));
        sec.appendChild(rows);
        return sec;
    }

    // شجرة الحسابات: كل حساب برقمه واسمه ونوعه ورصيده الحي من الدفاتر. الحسابات المضافة للمحاكاة معلّمة.
    function viewCOA(book) {
        var types = [['asset', 'الأصول'], ['liab', 'الالتزامات'], ['equity', 'حقوق الملكية'], ['rev', 'الإيرادات'], ['exp', 'المصروفات والتكاليف']];
        var sec = section('شجرة الحسابات');
        sec.appendChild(exportBtn(function () { return sec; }, 'شجرة الحسابات'));
        var nAdd = acc.COA.filter(function (a) { return a.added; }).length;
        sec.appendChild(note('عدد الحسابات ' + acc.COA.length + '، منها ' + nAdd + ' مضافة للمحاكاة وتظهر بعلامة "مضاف". الرصيد حي من الدفاتر ويتغير مع كل قيد. رصيد الأصول والمصروفات الطبيعي مدين، والالتزامات وحقوق الملكية والإيرادات دائن.'));
        types.forEach(function (t) {
            var list = acc.COA.filter(function (a) { return a.type === t[0]; });
            if (!list.length) return;
            sec.appendChild(h('h3', { class: 'gs-sub' }, t[1] + ' (' + list.length + ')'));
            var rows = h('div', { class: 'gs-rows' });
            list.forEach(function (a) {
                var b = acc.bal(book, a.id);
                var nm = a.name.replace(/ ?\((مضاف[^)]*)\)/, '');
                rows.appendChild(h('div', { class: 'gs-row gs-col' },
                    h('span', null, h('bdi', null, a.id), ' ', nm, a.added ? h('span', { class: 'gs-tag' }, ' مضاف') : null),
                    h('span', null, b.s === 0 && Math.abs(b.w) < 1e-5 ? 'لا حركة أو رصيد صفر' : [b.s >= 0 ? 'مدين ' : 'دائن ', M(Math.abs(b.s)), ' ريال'], a.gold ? [' · وزن 24: ', N(b.w, 3), ' جم'] : null)));
                var sb = acc.subRows ? acc.subRows(book, a.id) : null;
                if (sb) sb.rows.forEach(function (c) { rows.appendChild(h('div', { class: 'gs-row gs-col gs-subrow' }, h('span', null, '\u00a0\u00a0\u00a0\u21b3 ', h('bdi', null, c.id), ' ', c.name, h('span', { class: 'gs-tag' }, ' فرعي')), h('span', null, c.s === 0 ? 'رصيد صفر' : [c.s >= 0 ? 'مدين ' : 'دائن ', M(Math.abs(c.s)), ' ريال']))); });
            });
            sec.appendChild(rows);
        });
        return sec;
    }

    function viewIS(book) {
        var i = acc.incomeStatement(book);
        var sec = section('قائمة الدخل');
        sec.appendChild(exportBtn(function () { return sec; }, 'قائمة الدخل'));
        sec.appendChild(note('عن الفترة منذ بداية المحاكاة، بالريال. الذهب بالتكلفة.'));
        var rows = h('div', { class: 'gs-rows' });
        function R(l, v, strong) { rows.appendChild(h('div', { class: 'gs-row' }, strong ? h('strong', null, l) : h('span', null, l), strong ? h('strong', null, M(v)) : M(v))); }
        i.revs.forEach(function (r) { if (r.v !== 0) R(r.a.name, r.v); });
        R('إجمالي الإيرادات', i.rev, true);
        R('تكلفة البضاعة المباعة', i.cogs);
        R('مجمل الربح', i.gross, true);
        i.other.forEach(function (e) { if (e.v !== 0) R(e.a.name, e.v); });
        if (i.otherT === 0) rows.appendChild(note('لا مصروفات أخرى بعد.')); else R('إجمالي المصروفات الأخرى', i.otherT);
        R(i.net >= 0 ? 'صافي الربح' : 'صافي الخسارة', i.net, true);
        sec.appendChild(rows);
        return sec;
    }

    function viewBS(book) {
        var b = acc.balanceSheet(book);
        var sec = section('الميزانية العمومية');
        sec.appendChild(exportBtn(function () { return sec; }, 'الميزانية العمومية'));
        sec.appendChild(check(b.ok, [b.ok ? 'الميزانية متوازنة: ' : 'الميزانية غير متوازنة: ', 'الأصول ', M(b.totA), ' = الخصوم ', M(b.totL), ' + حقوق الملكية ', M(b.totE), ' ريال']));
        function R(box, l, v, strong, w) {
            box.appendChild(h('div', { class: 'gs-row gs-col' }, h('span', null, strong ? h('strong', null, l) : l), h('span', null, M(v), w !== undefined && Math.abs(w) > 1e-5 ? [' · ', N(w, 3), ' جم 24'] : null)));
        }
        sec.appendChild(heading('الأصول'));
        var A = h('div', { class: 'gs-rows' }); b.assets.forEach(function (r) { R(A, r.a.name, r.v, false, r.a.gold ? r.w : undefined); }); R(A, 'إجمالي الأصول', b.totA, true); sec.appendChild(A);
        sec.appendChild(heading('الخصوم'));
        var L = h('div', { class: 'gs-rows' }); if (!b.liabs.length) L.appendChild(note('لا خصوم.')); b.liabs.forEach(function (r) { R(L, r.a.name, r.v); }); R(L, 'إجمالي الخصوم', b.totL, true); sec.appendChild(L);
        sec.appendChild(heading('حقوق الملكية'));
        var E = h('div', { class: 'gs-rows' }); R(E, 'رأس المال', b.cap); R(E, b.net >= 0 ? 'صافي ربح الفترة' : 'صافي خسارة الفترة', b.net); R(E, 'إجمالي حقوق الملكية', b.totE, true); R(E, 'إجمالي الخصوم وحقوق الملكية', b.totL + b.totE, true); sec.appendChild(E);
        sec.appendChild(note('المخزون والذهب تحت التشغيل بسعر التكلفة (متوسط متحرك) وليس بسعر السوق.'));
        return sec;
    }

    // ---------- تصدير Excel (ملف xlsx حقيقي بلا مكتبات) ----------
    // الفكرة: نقرأ الشاشة نفسها (جداول، صفوف، عناوين) ونحولها إلى صفوف خلايا، ثم نكتب ملف xlsx.
    // ملف xlsx هو أرشيف zip فيه ملفات XML. نكتب الأرشيف بلا ضغط (store) مع CRC32 فقط، وهذا يكفي لفتحه في Excel.
    // الأرقام تُكتب كأرقام حقيقية (للجمع والفرز)، والنصوص العربية بترميز UTF-8، والورقة من اليمين لليسار.
    var SKIP = /(^|\s)(gs-btn|gs-form|rpt-noprint|gs-msg|gs-tabs|gs-foot)(\s|$)/;
    var NUMRE = /^-?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/;
    // تحويل نص إلى خلية: رقم إن كان رقما صريحا، وإلا نص
    function mkCell(t, bold) {
        t = String(t).replace(/\s+/g, ' ').trim();
        if (NUMRE.test(t) && !/^-?0\d/.test(t)) {
            var d = t.indexOf('.') < 0 ? 0 : t.length - t.indexOf('.') - 1;
            return { n: parseFloat(t.replace(/,/g, '')), d: d, b: bold };
        }
        return { t: t, b: bold };
    }
    // تفكيك عقدة إلى خلايا: كل رقم خلية مستقلة، والنص المحيط به خلية
    function flat(node, bold, out) {
        var buf = '';
        function flush() { if (buf.replace(/\s+/g, '') !== '') out.push(mkCell(buf, bold)); buf = ''; }
        (function walk(n, b) {
            if (n.nodeType === 3) { buf += n.nodeValue; return; }
            if (n.nodeType !== 1 || SKIP.test(n.className || '') || /^(BUTTON|INPUT|SELECT|TEXTAREA|SCRIPT|STYLE)$/.test(n.tagName)) return;
            if (n.tagName === 'BDI' && /gs-num/.test(n.className)) { flush(); out.push(mkCell(n.textContent, b)); return; }
            var bb = b || n.tagName === 'STRONG' || n.tagName === 'TH';
            if (bb !== b) { flush(); }
            for (var i = 0; i < n.childNodes.length; i++) walk(n.childNodes[i], bb);
            if (bb !== b) flush();
        })(node, bold);
        flush();
        return out;
    }
    var BLOCK = /^(DIV|SECTION|TABLE|P|H1|H2|H3|H4|H5|UL|OL|LI)$/;
    function hasBlock(el) { for (var i = 0; i < el.children.length; i++) { var c = el.children[i]; if (BLOCK.test(c.tagName) || /gs-row|gs-rows/.test(c.className)) return true; } return false; }
    // مشي على الشاشة بالترتيب وتجميع الصفوف
    function toRows(root) {
        var rows = [];
        (function walk(el) {
            if (el.nodeType !== 1 || SKIP.test(el.className || '') || /^(BUTTON|INPUT|SELECT|SCRIPT|STYLE)$/.test(el.tagName)) return;
            if (el.tagName === 'TABLE') {
                var trs = el.querySelectorAll('tr');
                for (var i = 0; i < trs.length; i++) {
                    var r = [];
                    for (var j = 0; j < trs[i].children.length; j++) { var c = flat(trs[i].children[j], trs[i].children[j].tagName === 'TH', []); r.push(c.length ? c : [{ t: '' }]); }
                    // خلية فيها أكثر من قيمة تبقى نصا واحدا حتى لا تنزاح الأعمدة
                    rows.push(r.map(function (c) { return c.length === 1 ? c[0] : { t: c.map(function (x) { return x.t != null ? x.t : x.n; }).join(' '), b: c[0].b }; }));
                }
                return;
            }
            if (/(^|\s)gs-row(\s|$)/.test(el.className)) {
                var cells = []; for (var k = 0; k < el.childNodes.length; k++) flat(el.childNodes[k], false, cells);
                if (cells.length) rows.push(cells); return;
            }
            if (/gs-wo-head/.test(el.className)) {
                var hc = [];
                for (var q = 0; q < el.children.length; q++) { if (/gs-rows/.test(el.children[q].className)) continue; flat(el.children[q], false, hc); }
                if (hc.length) rows.push(hc);
                for (var q2 = 0; q2 < el.children.length; q2++) if (/gs-rows/.test(el.children[q2].className)) walk(el.children[q2]);
                return;
            }
            if (hasBlock(el)) { for (var m = 0; m < el.children.length; m++) walk(el.children[m]); return; }
            var one = flat(el, /^H[1-5]$/.test(el.tagName), []);
            if (one.length) rows.push(one);
        })(root);
        return rows;
    }
    function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function colName(i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
    function sheetXml(rows) {
        var widths = [], x = '';
        rows.forEach(function (r, ri) {
            x += '<row r="' + (ri + 1) + '">';
            r.forEach(function (c, ci) {
                var ref = colName(ci) + (ri + 1), len = c.n != null ? 14 : Math.min(String(c.t).length, 60);
                if (r.length > 1) widths[ci] = Math.max(widths[ci] || 8, len + 2);
                var st = (c.b ? 3 : 0) + (c.n != null ? (c.d === 3 ? 2 : c.d > 0 ? 1 : 0) : 0);
                if (c.n != null) x += '<c r="' + ref + '" s="' + st + '"><v>' + c.n + '</v></c>';
                else if (c.t !== '') x += '<c r="' + ref + '" t="inlineStr" s="' + st + '"><is><t xml:space="preserve">' + esc(c.t) + '</t></is></c>';
            });
            x += '</row>';
        });
        var cols = widths.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + (w || 10) + '" customWidth="1"/>'; }).join('');
        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>' +
            (cols ? '<cols>' + cols + '</cols>' : '') + '<sheetData>' + x + '</sheetData></worksheet>';
    }
    var CRC = (function () { var t = [], c, n, k; for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
    function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
    // كتابة أرشيف zip بلا ضغط: files = [[اسم, نص]]
    function zip(files) {
        var enc = new TextEncoder(), parts = [], cen = [], off = 0;
        function u16(v) { return [v & 255, (v >>> 8) & 255]; }
        function u32(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
        files.forEach(function (f) {
            var nm = enc.encode(f[0]), data = enc.encode(f[1]), crc = crc32(data);
            var lh = [].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(data.length), u32(data.length), u16(nm.length), u16(0));
            parts.push(new Uint8Array(lh), nm, data);
            cen.push([].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(data.length), u32(data.length), u16(nm.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(off)), nm);
            off += lh.length + nm.length + data.length;
        });
        var cd = [], cl = 0;
        cen.forEach(function (c) { var a = c.length != null && typeof c !== 'number' && c.constructor === Uint8Array ? c : new Uint8Array(c); cd.push(a); cl += a.length; });
        var end = new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(cl), u32(off), u16(0)));
        var all = parts.concat(cd, [end]), bl = new Blob(all, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }); bl._parts = all; return bl;
    }
    function xlsxBlob(rows, title) {
        var NS = 'http://schemas.openxmlformats.org/', nm = esc(String(title).replace(/[\\\/\?\*\[\]:]/g, ' ').slice(0, 31) || 'Sheet1');
        var H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
        return zip([
            ['[Content_Types].xml', H + '<Types xmlns="' + NS + 'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
            ['_rels/.rels', H + '<Relationships xmlns="' + NS + 'package/2006/relationships"><Relationship Id="rId1" Type="' + NS + 'officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
            ['xl/workbook.xml', H + '<workbook xmlns="' + NS + 'spreadsheetml/2006/main" xmlns:r="' + NS + 'officeDocument/2006/relationships"><sheets><sheet name="' + nm + '" sheetId="1" r:id="rId1"/></sheets></workbook>'],
            ['xl/_rels/workbook.xml.rels', H + '<Relationships xmlns="' + NS + 'package/2006/relationships"><Relationship Id="rId1" Type="' + NS + 'officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="' + NS + 'officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
            ['xl/styles.xml', H + '<styleSheet xmlns="' + NS + 'spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.000"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="4" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
            ['xl/worksheets/sheet1.xml', sheetXml(rows)]
        ]);
    }
    // تنزيل الملف: رابط مؤقت من الذاكرة
    function downloadXlsx(root, title) {
        var rows = toRows(root), blob = xlsxBlob(rows, title), a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = title + '.xlsx'; document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
        return rows.length;
    }
    // ---- تصدير وطباعة: شريط موحد (تصدير Excel + طباعة + رسالة حالة + رابط احتياطي) ----
    function filterText(root) {
        var sec = root.closest ? (root.closest('section') || document) : document, parts = [];
        sec.querySelectorAll('.gs-field, .gs-combo, label').forEach(function (l) {
            var sp = l.querySelector('span'), c = l.querySelector('select, input'); if (!sp || !c || c.type === 'hidden') return;
            var v = c.tagName === 'SELECT' ? (c.options[c.selectedIndex] ? c.options[c.selectedIndex].text : '') : c.value;
            if (v) parts.push(sp.textContent.trim() + ': ' + v);
        });
        return parts.join(' | ');
    }
    // ---- مسار النافذة المنبثقة: داخل العارض المعزول (sandbox) تُمنع التنزيلات والطباعة، فنفتح نافذة جديدة غير معزولة تتولى ذلك ----
    var POP_CSS = 'body{font-family:Tahoma,Arial,sans-serif;direction:rtl;margin:16px;color:#222}h2{margin:0 0 4px}.m{font-size:12px;color:#444;margin:2px 0}table{border-collapse:collapse;width:100%;font-size:12px;margin-top:10px}th,td{border:1px solid #999;padding:4px 6px;text-align:right}th{background:#eee}.bar{margin:10px 0;display:flex;gap:8px;align-items:center;flex-wrap:wrap}button{font:inherit;padding:6px 14px;cursor:pointer}.rpt-total td,.rpt-total th{font-weight:bold;background:#f6f3ea}@media print{.bar{display:none}@page{size:A4 landscape;margin:10mm}}';
    function sandboxed() { return location.protocol !== 'file:' && (window.origin === 'null' || window.top !== window.self); }
    function tableHtml(rows) {
        var esc = function (x) { return String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;'); };
        return '<table>' + rows.map(function (r, i) { return '<tr>' + r.map(function (c) { var t = c == null ? '' : (c.t != null ? c.t : (c.n != null ? (typeof c.n === 'number' && isFinite(c.n) && String(c.n).indexOf('e') < 0 && !/^\d{5,}$/.test(String(c.n)) ? sar(c.n) : c.n) : c)); return '<' + (i === 0 ? 'th' : 'td') + '>' + esc(t) + '</' + (i === 0 ? 'th' : 'td') + '>'; }).join('') + '</tr>'; }).join('') + '</table>';
    }
    function popupPage(title, meta, rows, b64, auto) {
        var js = 'var B64=' + JSON.stringify(b64 || '') + ',T=' + JSON.stringify(title) + ';' +
            'function dl(){if(!B64){alert("لا ملف");return}var bin=atob(B64),u=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);var bl=new Blob([u],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}),a=document.createElement("a");a.href=URL.createObjectURL(bl);a.download=T+".xlsx";document.body.appendChild(a);a.click();a.remove();}' +
            'function cp(){var t=document.getElementById("tsv");t.style.display="block";t.select();try{document.execCommand("copy")}catch(e){}}' +
            (auto === 'print' ? 'window.onload=function(){setTimeout(function(){window.print()},400)};' : auto === 'xlsx' ? 'window.onload=function(){setTimeout(dl,300)};' : '');
        var tsv = rows.map(function (r) { return r.map(function (c) { var t = c == null ? '' : (c.t != null ? c.t : (c.n != null ? c.n : c)); return String(t).replace(/[\t\r\n]+/g, ' '); }).join('\t'); }).join('\n');
        return '<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>' + title.replace(/</g, '') + '</title><style>' + POP_CSS + '</style></head><body>' +
            '<div class="bar"><button onclick="dl()">تنزيل Excel</button><button onclick="window.print()">طباعة</button><button onclick="cp()">نسخ كنص</button><span class="m">إن لم يبدأ التنزيل تلقائيا اضغط "تنزيل Excel".</span></div>' +
            '<textarea id="tsv" style="display:none;width:100%;height:120px" readonly>' + tsv.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</textarea>' +
            '<h2>' + title.replace(/</g, '') + '</h2><p class="m">' + meta.replace(/</g, '') + '</p>' + tableHtml(rows) + '<script>' + js.replace(/<\//g, '<\\/') + '<\/script></body></html>';
    }
    function xlsxBytes(rows, title) { var bl = xlsxBlob(rows, title), n = 0, i, P = bl._parts.map(function (x) { return x instanceof Uint8Array ? x : new Uint8Array(x); }); P.forEach(function (x) { n += x.length; }); var out = new Uint8Array(n), o = 0; for (i = 0; i < P.length; i++) { out.set(P[i], o); o += P[i].length; } return out; }
    function bytesToB64(u) { var s = '', i; for (i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); }
    function popupOpen(title, rows, root, auto, msg) {
        var meta = 'تاريخ الطباعة: ' + new Date().toLocaleDateString('en-GB') + ' ' + new Date().toLocaleTimeString('en-GB').slice(0, 5) + (root && filterText(root) ? ' | المرشحات: ' + filterText(root) : '');
        var rd = new FileReader(), done = false;
        // الصفحة تُبنى بعد قراءة الملف، لكن النافذة يجب أن تفتح داخل نفس ضغطة المستخدم: نفتح رابط blob مباشرة بعد التجهيز المتزامن
        var b64 = ''; try { var bytes = xlsxBytes(rows, title); b64 = bytesToB64(bytes); } catch (e) { b64 = ''; }
        var html = popupPage(title, meta, rows, b64, auto), url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' })), w = null;
        try { w = window.open(url, '_blank'); } catch (e) { w = null; }
        if (!w) return false;
        return true;
    }
    function doPrint(root, title) {
        var area = h('div', { class: 'gs-printarea' }, h('h2', null, title), h('p', { class: 'gs-pr-meta' }, 'تاريخ الطباعة: ' + new Date().toLocaleDateString('en-GB') + ' ' + new Date().toLocaleTimeString('en-GB').slice(0, 5)));
        var ft = filterText(root); if (ft) area.appendChild(h('p', { class: 'gs-pr-meta' }, 'المرشحات: ' + ft));
        var cl = root.cloneNode(true); cl.classList.remove('printing');
        [].forEach.call(cl.querySelectorAll('.gs-export, .gs-btn, button, .rpt-noprint'), function (e) { e.remove(); });
        area.appendChild(cl); document.body.appendChild(area); document.body.classList.add('pr-area');
        try { window.print(); } finally { setTimeout(function () { document.body.classList.remove('pr-area'); area.remove(); }, 600); }
    }
    function exportBar(getRows, getRoot, title) {
        var msg = h('span', { class: 'gs-exp-msg', role: 'status' }), bar = h('div', { class: 'gs-export gs-exp-bar' });
        var bad = function (t) { msg.textContent = t; msg.className = 'gs-exp-msg gs-err'; };
        var ex = btn('تصدير Excel', function () {
            var rows; try { rows = getRows(); } catch (e) { rows = null; }
            if (!rows || !rows.length) return bad('لا توجد نتيجة معروضة للتصدير. اضغط بحث أولا.');
            if (sandboxed() && popupOpen(title, rows, getRoot(), 'xlsx', msg)) { msg.className = 'gs-exp-msg gs-ok'; msg.textContent = 'فُتحت نافذة جديدة لتنزيل الملف ' + title + '.xlsx (' + rows.length + ' صف). إن لم تظهر النافذة فاسمح بالنوافذ المنبثقة لهذا الموقع.'; return; }
            var blob = xlsxBlob(rows, title), url = URL.createObjectURL(blob), a = document.createElement('a');
            a.href = url; a.download = title + '.xlsx'; document.body.appendChild(a); a.click(); a.remove();
            msg.className = 'gs-exp-msg gs-ok'; msg.textContent = 'تم إنشاء الملف ' + title + '.xlsx (' + rows.length + ' صف). إن لم يبدأ التنزيل: ';
            msg.appendChild(h('a', { href: url, download: title + '.xlsx', target: '_blank', rel: 'noopener' }, 'اضغط هنا لتنزيله'));
        }, 'secondary');
        var pr = btn('طباعة', function () {
            var r = getRoot(), rows = null; try { rows = getRows(); } catch (e) { rows = null; }
            if (!r || !rows || !rows.length) return bad('لا توجد نتيجة معروضة للطباعة. اضغط بحث أولا.');
            if (sandboxed()) { if (popupOpen(title, rows, r, 'print', msg)) { msg.className = 'gs-exp-msg gs-ok'; msg.textContent = 'فُتحت نافذة الطباعة. إن لم تظهر فاسمح بالنوافذ المنبثقة لهذا الموقع.'; return; } bad('المتصفح منع النافذة المنبثقة. اسمح بالنوافذ المنبثقة لهذا الموقع ثم أعد المحاولة.'); return; }
            doPrint(r, title);
        }, 'secondary');
        bar.appendChild(ex); bar.appendChild(pr); bar.appendChild(msg); return bar;
    }
    function exportAllBtn(title, getRows) { return exportBar(getRows, function () { var R = getRows() || []; return h('div', { class: 'rpt-doc' }, h('table', { class: 'rpt-t' }, h('tbody', null, R.map(function (r, i) { return h('tr', null, r.map(function (c) { return h(i === 0 ? 'th' : 'td', null, String(c && c.t != null ? c.t : (c && c.n != null ? c.n : (c == null ? '' : c)))); })); })))); }, title); }
    // getRoot دالة ترجع عنصر التقرير وقت الضغط (لأن التقرير يُعاد رسمه)
    function exportBtn(getRoot, title) {
        return exportBar(function () { var r = getRoot(); return r ? toRows(r) : null; }, getRoot, title);
    }

    S.ui = { liveQ: liveQ, exportBtn: exportBtn, toRows: toRows, xlsxBlob: xlsxBlob, h: h, add: add, sar: sar, g2: g2, g3: g3, num: num, N: N, M: M, badge: badge, row: row, check: check, btn: btn, heading: heading,
        note: note, section: section, field: field, select: select, branchSel: branchSel, combo: combo, choice: choice, live: live, runLive: runLive, msgBox: msgBox, setMsg: setMsg, mountApp: mountApp,
        viewJournal: viewJournal, viewLedger: viewLedger, exportAllBtn: exportAllBtn, viewTB: viewTB, viewCOA: viewCOA, viewIS: viewIS, viewBS: viewBS, SL: SL };
})();
