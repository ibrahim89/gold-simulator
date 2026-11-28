/* استيراد القطع المستلمة من Excel دفعة واحدة (في المتصفح بلا خادم): قالب بعناوين عربية، رفع ملف xlsx أو csv، معاينة فحص بأخطاء الصفوف،
 * تجاوز التحذيرات (استيراد رغم النقص أو تكرار الباركود) وتخطي الصفوف أو تصحيحها في المعاينة، ثم الترحيل كله دفعة واحدة بقيد استلام لكل قطعة
 * (حسب وضع القيود أولي/مباشر)، مع سجل استيراد والقطع المستوردة بتحذير تحمل وسم الاستيراد. */
(function () {
    'use strict';
    var S = window.Sim, acc = S.acc, U = S.ui, r2 = acc.r2, h = U.h, M = U.M, num = U.num, N = U.N;
    S.ops = S.ops || {};
    var COLS = [['barcode', 'رقم القطعة / الباركود'], ['branch', 'الفرع الفعلي'], ['via', 'المسار (الخزنة أو مباشر)'], ['desc', 'الوصف'], ['karat', 'العيار'], ['weight', 'الوزن الإجمالي'], ['goldW', 'وزن الذهب'], ['stype', 'نوع الحجر'], ['scar', 'قيراط الأحجار'], ['scnt', 'عدد الأحجار'], ['cost', 'التكلفة التاريخية'], ['note', 'ملاحظات'], ['ptype', 'الغرض (تفكيك أو تعديل)']];
    function templateRows() { return [COLS.map(function (c) { return c[1]; }), ['RG-1001', 'المنار - جدة', 'الخزنة', 'خاتم سوليتير ذهب أبيض', '18', '6.2', '', 'ألماس', '0.5', '1', '3000', '', 'تفكيك'], ['RG-1002', 'حراء - جدة', 'مباشر', 'سوار ذهب (بلا بيانات الوزن)', '', '', '', '', '', '', '', 'الوزن يُعرف عند التفكيك', 'تفكيك']]; }
    function templateBlob() { return U.xlsxBlob(templateRows().map(function (r, i) { return r.map(function (c) { return { t: String(c), b: i === 0 }; }); }), 'قالب القطع'); }
    function norm(x) { return String(x == null ? '' : x).replace(/[\u064B-\u065F\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/\s+/g, ' ').trim(); }
    function parseCsv(text) {
        text = String(text).replace(/^\uFEFF/, ''); var rows = [], row = [], cur = '', q = false, i, c, sep = (text.split('\n')[0].split(';').length > text.split('\n')[0].split(',').length) ? ';' : ',';
        for (i = 0; i < text.length; i++) { c = text[i]; if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"') q = true; else if (c === sep) { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += c; }
        if (cur !== '' || row.length) { row.push(cur); rows.push(row); } return rows;
    }
    function u16(b, o) { return b[o] | (b[o + 1] << 8); } function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
    function unzip(buf) { // يرجع وعدا بخريطة اسم الملف إلى نصه
        var b = new Uint8Array(buf), e = b.length - 22; while (e >= 0 && u32(b, e) !== 0x06054b50) e--; if (e < 0) return Promise.reject(new Error('الملف ليس xlsx صالحا.'));
        var n = u16(b, e + 10), off = u32(b, e + 16), jobs = [], dec = new TextDecoder('utf-8'), out = {};
        for (var i = 0; i < n; i++) {
            var meth = u16(b, off + 10), csz = u32(b, off + 20), nl = u16(b, off + 28), xl = u16(b, off + 30), cl = u16(b, off + 32), lo = u32(b, off + 42), name = dec.decode(b.subarray(off + 46, off + 46 + nl));
            (function (name, meth, csz, lo) { var ds = lo + 30 + u16(b, lo + 26) + u16(b, lo + 28), data = b.subarray(ds, ds + csz);
                if (!/^xl\/(worksheets\/sheet1\.xml|sharedStrings\.xml)$/.test(name)) return;
                if (meth === 0) out[name] = dec.decode(data);
                else if (meth === 8 && typeof DecompressionStream !== 'undefined') jobs.push(new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer().then(function (ab) { out[name] = dec.decode(ab); }));
                else out[name] = '';
            })(name, meth, csz, lo);
            off += 46 + nl + xl + cl;
        }
        return Promise.all(jobs).then(function () { return out; });
    }
    function xmlText(x) { return String(x).replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&'); }
    function colIdx(ref) { var m = /^([A-Z]+)/.exec(ref), c = 0; for (var i = 0; i < m[1].length; i++) c = c * 26 + m[1].charCodeAt(i) - 64; return c - 1; }
    function sheetRows(files) {
        var ss = [], sx = files['xl/sharedStrings.xml'] || '', re = /<si[^>]*>([\s\S]*?)<\/si>/g, m; while ((m = re.exec(sx))) ss.push(xmlText(m[1]));
        var sh = files['xl/worksheets/sheet1.xml'] || '', rows = [], rr = /<row[^>]*>([\s\S]*?)<\/row>/g, rm;
        while ((rm = rr.exec(sh))) { var row = [], cr = /<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, cm; while ((cm = cr.exec(rm[1]))) { var at = cm[1], body = cm[2] || '', ref = /r="([A-Z]+\d+)"/.exec(at), t = /t="(\w+)"/.exec(at), v = /<v>([\s\S]*?)<\/v>/.exec(body), val = '';
            if (t && t[1] === 's' && v) val = ss[Number(v[1])] || ''; else if (t && t[1] === 'inlineStr') val = xmlText(body); else if (v) val = xmlText(v[1]); if (ref) row[colIdx(ref[1])] = val; } for (var k = 0; k < row.length; k++) if (row[k] == null) row[k] = ''; rows.push(row); }
        return rows;
    }
    function readFile(file) { // وعد بصفوف الخلايا
        var name = String(file.name || '').toLowerCase();
        if (/\.csv$|\.txt$/.test(name)) return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { res(parseCsv(fr.result)); }; fr.onerror = function () { rej(new Error('تعذرت قراءة الملف.')); }; fr.readAsText(file, 'utf-8'); });
        return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { unzip(fr.result).then(function (f) { res(sheetRows(f)); }, rej); }; fr.onerror = function () { rej(new Error('تعذرت قراءة الملف.')); }; fr.readAsArrayBuffer(file); });
    }
    function mapRows(raw) {
        if (!raw.length) return { error: 'الملف فارغ.' };
        var hd = raw[0].map(norm), idx = {}, found = 0; COLS.forEach(function (c, i) { var j = hd.indexOf(norm(c[1])); if (j < 0) j = hd.findIndex(function (x) { return x && x.indexOf(norm(c[1]).split(' ')[0]) === 0 && c[0] !== 'cost' && c[0] !== 'weight' && c[0] !== 'goldW' || false; }); if (j >= 0) { idx[c[0]] = j; found++; } });
        if (idx.barcode == null || idx.desc == null) return { error: 'لم أجد عمودي "رقم القطعة / الباركود" و"الوصف" في الصف الأول. استخدم القالب.' };
        var out = []; for (var i = 1; i < raw.length; i++) { var r = raw[i]; if (!r || !r.some(function (x) { return String(x).trim() !== ''; })) continue; var o = { n: i + 1 }; COLS.forEach(function (c) { o[c[0]] = idx[c[0]] != null ? String(r[idx[c[0]]] == null ? '' : r[idx[c[0]]]).trim() : ''; }); out.push(o); }
        return { rows: out };
    }
    function argsOf(s, r, force, dupOk) {
        var via = /مباشر|direct/i.test(r.via) ? 'direct' : 'treasury', pt = /تعديل|صيانة/.test(r.ptype) ? 'mod' : 'dis';
        return { force: force, dupOk: dupOk, via: via, ptype: pt, barcode: r.barcode, branch: r.branch, desc: r.desc, karat: r.karat, weight: r.weight, goldW: r.goldW, cost: r.cost, stones: r.stype || r.scar ? [{ type: r.stype, carats: r.scar, value: '' }] : [], note: r.note };
    }
    // فحص: كل صف إما سليم أو تحذير (قابل للتجاوز) أو خطأ صلب (تخطٍّ أو تصحيح)
    function validate(s, rows) {
        var seen = {}, DM = S.ops.dm; rows.forEach(function (r) { r.msgs = []; r.level = 'ok'; });
        rows.forEach(function (r) {
            var bc = r.barcode, dupFile = bc && seen[bc]; if (bc) seen[bc] = (seen[bc] || 0) + 1;
            var dupSys = DM.st(s).pcs.some(function (p) { return p.barcode === bc && p.status !== 'rev'; }), isDup = !!(bc && (dupFile || dupSys));
            var pl = DM.planReceive(s, argsOf(s, r, false, isDup));
            if (pl.error && !pl.warn) { r.level = 'err'; r.msgs.push(pl.error); }
            else { if (pl.warn) { r.level = 'warn'; r.msgs = r.msgs.concat(pl.warnings); } if (isDup) { r.level = r.level === 'err' ? 'err' : 'warn'; r.msgs.push(dupFile ? 'الباركود مكرر داخل الملف' : 'الباركود مسجل لقطعة أخرى'); } r.dup = isDup; }
            if (!r.action || r.level === 'err' && r.action === 'import') r.action = r.level === 'err' ? 'skip' : 'import';
        });
        return rows;
    }
    function importLog(s) { var d = DM(s); if (!d.implog) d.implog = []; return d.implog; }
    function DM(s) { return S.ops.dm.st(s); }
    function commit(s, rows, fileName) {
        var log = importLog(s), id = 'IM-' + (log.length + 1 < 10 ? '00' : log.length + 1 < 100 ? '0' : '') + (log.length + 1), res = { id: id, date: s.inv.date, file: fileName || '', total: rows.length, imported: 0, skipped: 0, flagged: 0, errors: 0, rows: [] };
        validate(s, rows);
        rows.forEach(function (r) {
            var rec = { n: r.n, barcode: r.barcode, level: r.level, msgs: r.msgs.slice(), result: '' };
            if (r.action === 'skip' || r.level === 'err') { rec.result = 'تخطّي'; res.skipped++; res.rows.push(rec); return; }
            var a = argsOf(s, r, true, r.dup); a.impRef = id; a.impFlags = r.msgs.slice();
            var x = S.ops.dr.submit(s, 'dmrecv', a);
            if (x.error) { rec.result = 'فشل: ' + x.error; res.errors++; res.skipped++; } else { rec.result = x.draft ? 'قيد أولي' : 'استُلمت ' + x.result.piece.id; res.imported++; if (r.msgs.length) res.flagged++; }
            res.rows.push(rec);
        });
        log.push(res); return res;
    }
    function T(v) { return h('td', null, String(v == null ? '' : v)); }
    function TH(c) { return h('thead', null, h('tr', null, c.map(function (x) { return h('th', null, x); }))); }
    function section(ctx, s) {
        var ui = ctx.ui, box = h('div', { class: 'gs-form' }, h('h4', { class: 'gs-h' }, 'استيراد قطع من Excel دفعة واحدة'));
        box.appendChild(U.note('نزّل القالب (عناوين عربية)، عبّئه، ثم ارفعه هنا. يجري فحص كل صف قبل الترحيل: الأخطاء الصلبة (عيار غير صالح، وزن أو تكلفة غير رقمية، فرع مجهول، وصف أو باركود ناقص) تُتخطى أو تُصحَّح في المعاينة، والتحذيرات (بيانات ناقصة أو باركود مكرر) يمكن استيرادها رغم النقص وتُوسم بها القطع وتُسجَّل في سجل الاستيراد.'));
        var dl = U.btn('نزّل قالب Excel', function () { var a = document.createElement('a'); a.href = URL.createObjectURL(templateBlob()); a.download = 'قالب القطع المستلمة.xlsx'; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }, 'secondary'); box.appendChild(dl);
        var fi = h('input', { type: 'file', accept: '.xlsx,.csv', class: 'gs-file' }); var mb = U.msgBox();
        fi.addEventListener('change', function () { var f = fi.files && fi.files[0]; if (!f) return; readFile(f).then(function (raw) { var m = mapRows(raw); if (m.error) { U.setMsg(mb, m.error, true); return; } ui.imp = { name: f.name, rows: validate(s, m.rows) }; ctx.refresh(); }, function (e) { U.setMsg(mb, e.message || 'تعذرت قراءة الملف.', true); }); });
        box.appendChild(h('label', { class: 'gs-field' }, h('span', null, 'ارفع ملف Excel (xlsx) أو csv'), fi)); box.appendChild(mb);
        if (ui._imp) { box.appendChild(h('div', { class: 'gs-msg gs-ok', role: 'status' }, ui._imp)); ui._imp = null; }
        if (ui.imp) {
            var rows = ui.imp.rows, ok = rows.filter(function (r) { return r.level === 'ok'; }).length, wn = rows.filter(function (r) { return r.level === 'warn'; }).length, er = rows.filter(function (r) { return r.level === 'err'; }).length;
            box.appendChild(U.note('معاينة ' + ui.imp.name + ': ' + rows.length + ' صف، سليم ' + ok + '، تحذير ' + wn + '، خطأ ' + er + '.'));
            var tb = h('tbody', null); rows.forEach(function (r) {
                var fx = function (k, w) { var i = h('input', { value: r[k], dir: 'ltr', style: 'width:' + (w || 70) + 'px' }); i.addEventListener('input', function () { r[k] = i.value; }); return h('td', null, i); };
                var sel = h('select', null, [['import', 'استورد'], ['skip', 'تخطَّ']].map(function (o) { return h('option', { value: o[0], selected: r.action === o[0] }, o[1]); })); sel.addEventListener('change', function () { r.action = sel.value; });
                tb.appendChild(h('tr', { class: r.level === 'err' ? 'bad' : r.level === 'warn' ? 'warn' : '' }, T(r.n), fx('barcode', 90), fx('branch', 110), T(r.desc), fx('karat', 40), fx('weight', 55), fx('cost', 70), T(r.level === 'ok' ? 'سليم' : r.level === 'warn' ? 'تحذير' : 'خطأ'), T(r.msgs.join('، ')), h('td', null, sel)));
            });
            var tbl = h('table', { class: 'rpt-t' }, TH(['صف', 'الباركود', 'الفرع', 'الوصف', 'العيار', 'الوزن', 'التكلفة', 'الفحص', 'الملاحظات', 'الإجراء']), tb);
            var doc = h('div', { class: 'vc-doc rpt-doc' }); doc.appendChild(h('h3', { class: 'gs-sub' }, 'معاينة الاستيراد')); doc.appendChild(tbl); box.appendChild(doc);
            box.appendChild(U.btn('أعد الفحص بعد التصحيح', function () { rows.forEach(function (r) { r.action = null; }); validate(s, rows); ctx.refresh(); }, 'secondary'));
            box.appendChild(U.btn('رحّل الصفوف المختارة دفعة واحدة', function () { var r = commit(s, rows, ui.imp.name); ui._imp = 'تم الاستيراد ' + r.id + ': ' + r.imported + ' قطعة، تخطّي ' + r.skipped + '، موسومة بتحذير ' + r.flagged + '.'; ui.imp = null; ctx.refresh(); }));
        }
        var lg = importLog(s); if (lg.length) { var rl = h('div', { class: 'vc-doc rpt-doc' }); rl.appendChild(h('h3', { class: 'gs-sub' }, 'سجل الاستيراد'));
            var body = h('tbody', null); lg.forEach(function (g) { g.rows.forEach(function (x) { body.appendChild(h('tr', null, T(g.id), T(g.date), T(g.file), T(x.n), T(x.barcode), T(x.level === 'ok' ? 'سليم' : x.level === 'warn' ? 'تحذير' : 'خطأ'), T(x.msgs.join('، ')), T(x.result))); }); });
            rl.appendChild(h('table', { class: 'rpt-t' }, TH(['الاستيراد', 'التاريخ', 'الملف', 'صف', 'الباركود', 'الفحص', 'الملاحظات', 'النتيجة']), body)); box.appendChild(rl); box.appendChild(U.exportBtn(function () { return rl; }, 'سجل الاستيراد')); }
        return box;
    }
    S.ops.imp = { COLS: COLS, templateRows: templateRows, templateBlob: templateBlob, parseCsv: parseCsv, unzip: unzip, sheetRows: sheetRows, mapRows: mapRows, validate: validate, commit: commit, log: importLog, section: section, readFile: readFile };
})();
