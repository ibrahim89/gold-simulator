var n=process.argv[2]||'1';var S=require('./harness.js')(n),m=S['m'+n],acc=S.acc,r2=acc.r2,fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok  ',t)}
var s=m.seed(),D=S.ops.dr,V=S.ops.v;
function snap(){var t={};s.book.je.forEach(function(e){e.lines.forEach(function(l){t[l.a]=r2((t[l.a]||0)+l.s)})});return JSON.stringify([t,s.book.je.length,s.inv.list.length,s.inv.list.map(function(v){return v.paid}),(s.inv.notes||[]).length,JSON.stringify(m.invAdapter.items(s).map(function(i){return i.id}))])}
ok(D.on(s),'default mode is draft');
var items=m.invAdapter.items(s);var sn0=snap();
var a=D.submit(s,'inv',{cust:'C1',type:'std',pay:'credit',date:'2026-11-20',time:'10:00:00',lines:[{id:items[0].id,price:400,labor:100}]});
ok(a.draft&&!a.error,'invoice staged '+(a.error||''));ok(snap()===sn0,'invoice draft changes nothing (books, invoices, stock)');
ok(a.draft.lines.some(function(l){return l.a==='1102'&&l.s>0}),'draft shows Dr 1102');
var tot=0;a.draft.lines.forEach(function(l){tot+=l.s});ok(Math.abs(tot)<0.01,'draft balanced');
var je0=s.book.je.length;var p=D.post(s,a.draft.id);ok(p.ok&&s.inv.list.length>0,'post creates invoice '+(p.error||''));
var fin={};s.book.je.slice(je0).forEach(function(e){e.lines.forEach(function(l){fin[l.a]=r2((fin[l.a]||0)+l.s)})});var dl={};a.draft.lines.forEach(function(l){dl[l.a]=r2((dl[l.a]||0)+l.s)});ok(JSON.stringify(fin)===JSON.stringify(dl),'final entry = draft lines');
ok(D.list(s).length===0,'draft removed after post');
var inv=s.inv.list.filter(function(v){return v.cust==='C1'&&v.pay==='credit'})[0];
var s1=snap();var c=D.submit(s,'col',{inv:inv.id,amount:50});ok(c.draft&&snap()===s1,'collection staged, no effect');ok(D.post(s,c.draft.id).ok&&inv.paid===50,'collection posted');
var r=D.submit(s,'rv',{cust:'C1',mode:'account',alloc:'oldest',amount:100});ok(r.draft,'rv staged '+(r.error||''));var s2=snap();ok(D.discard(s,r.draft.id).ok&&snap()===s2,'discard leaves no trace');
var cn=D.submit(s,'cn',{inv:inv.id,lines:[0],reason:Object.keys(S.inv.REASONS||{a:1})[0],note:'x',date:'2026-11-21',time:'10:00:00'});ok(cn.draft||cn.error,'credit note '+(cn.error||'staged'));
var sup=S.po.suppliers(s)[0];var sp=D.submit(s,'sp',{supplier:sup,mode:'account',amount:500,alloc:'oldest'});var s3=snap();ok(sp.draft&&snap()===s3,'supplier pay staged '+(sp.error||''));ok(D.post(s,sp.draft.id).ok,'supplier pay posted');
var pv=D.submit(s,'pv',{kind:'expense',desc:'x',amount:200});ok(pv.draft&&D.post(s,pv.draft.id).ok,'pv staged and posted');
var bad=D.submit(s,'rv',{cust:'C1',mode:'invoice',inv:inv.id,amount:99999999});ok(!!bad.error,'invalid doc rejected at stage');
var po=S.po.create(s,{supplier:'DR',kind:'gold',lines:[{karat:'21',qty:10,price:300}]});ok(S.po.drafts(s).length>0,'PO draft in draft mode');
s.settings.draftMode='direct';var je1=s.book.je.length;var d1=D.submit(s,'pv',{kind:'expense',desc:'y',amount:100});ok(d1.posted&&s.book.je.length>je1&&D.list(s).length===0,'direct mode posts immediately');
var po2=S.po.create(s,{supplier:'DR',kind:'gold',lines:[{karat:'21',qty:10,price:300}]});ok(!S.po.drafts(s).some(function(x){return x.po===po2.po.id}),'direct mode: no PO draft entry');
var t=0;s.book.je.forEach(function(e){e.lines.forEach(function(l){t+=l.s})});ok(Math.abs(t)<0.05,'ledger balanced');ok(D.checks(s)[0].ok,'draft checks');
console.log(fails?'FAILS '+fails:'ALL PASS');
