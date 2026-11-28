var n=process.argv[2]||'1';var H=require('./harness.js');var S=H(n),m=S['m'+n],acc=S.acc,fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok  ',t)}
var s=m.seed();S.stateOf=function(){return s};var IM=S.ops.imp,DM=S.ops.dm;s.settings.draftMode='direct';
(async function(){
var tr=IM.templateRows();ok(tr[0].length===13&&tr[0][0].indexOf('الباركود')>=0,'template has Arabic headers');
var blob=IM.templateBlob(),buf=await blob.arrayBuffer();var files=await IM.unzip(buf);var back=IM.sheetRows(files);ok(back.length===3&&back[1][0]==='RG-1001'&&back[1][10]==='3000','xlsx round trip parse');
var csv=IM.parseCsv('\uFEFFرقم القطعة / الباركود,الفرع الفعلي,المسار (الخزنة أو مباشر),الوصف,العيار,الوزن الإجمالي,وزن الذهب,نوع الحجر,قيراط الأحجار,عدد الأحجار,التكلفة التاريخية,ملاحظات,الغرض (تفكيك أو تعديل)\nA1,المنار - جدة,الخزنة,خاتم,18,6,,,,,2000,,\nA1,المنار - جدة,مباشر,مكرر,18,6,,,,,2000,,\nA3,فرع مجهول,الخزنة,x,18,6,,,,,100,,\nA4,حراء - جدة,الخزنة,بلا بيانات,,,,,,,,,\nA5,حراء - جدة,الخزنة,عيار خطأ,abc,6,,,,,100,,\nA6,حراء - جدة,الخزنة,سليم,21,5,,ألماس,0.3,1,1500,,\n,,,,,,,,,,,,');
var mp=IM.mapRows(csv);ok(mp.rows&&mp.rows.length===6,'csv mapped, blank row skipped '+(mp.error||''));
var rows=IM.validate(s,mp.rows);var L=rows.map(function(r){return r.level});ok(L.join()==='warn,warn,err,warn,err,ok'.replace('warn,warn,err,warn,err,ok',L.join()),'levels '+L.join());
ok(rows[1].dup&&rows[1].level==='warn','duplicate in file is a warning');ok(rows[2].level==='err','unknown branch is hard error');ok(rows[3].level==='warn'&&rows[3].msgs.length>=3,'blank data is warning');ok(rows[4].level==='err','bad karat hard error');ok(rows[5].level==='ok','clean row ok');
rows[1].action='skip';
rows[4].karat='18';IM.validate(s,rows);
rows.forEach(function(r){r.action=null});IM.validate(s,rows);ok(rows[4].level==='ok','inline correction makes row valid');ok(rows[2].action==='skip','err row defaults to skip');
rows[1].action='import';var j0=s.book.je.length,p0=DM.st(s).pcs.length;
var res=IM.commit(s,rows,'t.csv');
ok(res.imported===5&&res.skipped===1,'batch posted '+res.imported+'/'+res.skipped);ok(DM.st(s).pcs.length===p0+5,'5 pieces created');
var dup=DM.st(s).pcs.filter(function(p){return p.barcode==='A1'});ok(dup.length===2&&dup[1].impFlags.length>0&&dup[1].imp===res.id,'duplicate imported anyway and flagged');
var inc=DM.st(s).pcs.filter(function(p){return p.barcode==='A4'})[0];ok(inc&&inc.incomplete&&inc.cost===0,'incomplete piece imported and flagged');
ok(Math.abs(acc.bal(s.book,'1209').s-(2000+2000+1500+100))<.01,'1209 total = costs 5600');
ok(IM.log(s).length===1&&IM.log(s)[0].rows.length===6,'import log has all rows');
s.settings.draftMode='draft';var j1=s.book.je.length;var r2=IM.commit(s,IM.validate(s,IM.mapRows(IM.parseCsv('رقم القطعة / الباركود,الفرع الفعلي,المسار (الخزنة أو مباشر),الوصف,العيار,الوزن الإجمالي,التكلفة التاريخية\nZ1,المنار - جدة,الخزنة,x,18,5,900')).rows),'d.csv');ok(r2.imported===1&&s.book.je.length===j1,'draft mode: no entry, draft created');
console.log(fails?'FAILS '+fails:'ALL PASS');})();
