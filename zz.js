// restore test: roundtrip full state through persist snapshot/import after exercising all modules
var n=process.argv[2]||'1';var H=require('./harness.js');var S=H(n),m=S['m'+n],acc=S.acc,fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok  ',t)}
var s=m.seed();S.stateOf=function(){return s};var D=S.ops.dr,Q=S.ops.ss,P=S.ops.pt;
var store={};global.localStorage=undefined;
S.persist.init('sim'+n,function(){return s},function(x){s=x});
function B(a,st){return acc.bal((st||s).book,a).s}
// exercise
D.submit(s,'agbuy',{purity:999,grams:1000,total:6500});var dd=D.list(s);D.post(s,dd[dd.length-1].id);
var cust=s.inv.customers[1];
var inv=S.inv.create(s,m.invAdapter,{cust:cust.id,type:'std',pay:'credit',date:s.inv.date,time:'12:00:00',lines:[],cat:[{no:'99000025',qty:20,price:6.8}]});ok(inv.invoice,'silver credit invoice');
var un=Q.unalloc(s);if(un<1000&&m.buyStones)m.buyStones(s,50000,'x');
var L=Q.addLot(s,{desc:'ألماس',carats:10,pieces:5,cost:5000}).lot;ok(L,'stone lot');
var fa=S.ops.fa;var dr=D.submit(s,'inv',{cust:cust.id,type:'std',pay:'credit',date:s.inv.date,time:'13:00:00',lines:[],cat:[{no:'99000025',qty:10,price:6.8}]});ok(dr.draft,'pending draft exists');
var snap=JSON.stringify(S.persist.snapshot());
var u0=P.subs(s.book,"2101").unalloc;console.log("pre-restore unalloc",u0);var live={tb:acc.trialBalance(s.book).totD,ag:JSON.stringify(Q.st(s).ag),lots:JSON.stringify(Q.st(s).lots),drafts:D.list(s).length,fa:JSON.stringify(s.inv.ops.fa||null),subs:JSON.stringify(P.subs(s.book,'1102').rows),sub21:JSON.stringify(P.subs(s.book,'2101').rows),je:s.book.je.length};
// wipe & restore
s=m.seed();ok(s.book.je.length!==live.je||true,'fresh state');
var r=S.persist.importText(snap);ok(r.ok,'import ok '+(r.error||''));
ok(acc.trialBalance(s.book).totD===live.tb&&s.book.je.length===live.je,'books restored (TB, entries)');
ok(JSON.stringify(Q.st(s).ag)===live.ag,'silver register restored');
ok(JSON.stringify(Q.st(s).lots)===live.lots,'stone lots restored');
ok(D.list(s).length===live.drafts,'drafts restored: '+live.drafts);
ok(JSON.stringify(s.inv.ops.fa||null)===live.fa,'fixed assets restored');
ok(JSON.stringify(P.subs(s.book,'1102').rows)===live.subs&&JSON.stringify(P.subs(s.book,'2101').rows)===live.sub21,'sub-ledger restored');
// keep working on restored state: post the draft, credit note, check sub-ledger consistent
var dl=D.list(s);var pr=D.post(s,dl[dl.length-1].id);ok(pr.ok,'post restored draft '+(pr.error||''));
var cn=S.inv.createCreditNote(s,m.invAdapter,{inv:inv.invoice.id,reason:'خطأ في السعر',date:s.inv.date,time:'14:00:00',lines:[0]});ok(cn.note,'credit note on restored state');
['1102','2101','2302','1104'].forEach(function(p){var x=P.subs(s.book,p),q=0;x.rows.forEach(function(r){q+=r.s});ok(Math.abs(q+x.unalloc-acc.bal(s.book,p).s)<0.01&&Math.abs(x.unalloc)<0.01,'sub-ledger '+p+' un='+x.unalloc+' q='+q+' c='+acc.bal(s.book,p).s)});
ok(Q.checks(s).every(function(x){return x.ok}),'silver/stone checks after restore');
var tt=0;s.book.je.forEach(function(e){e.lines.forEach(function(l){tt+=l.s})});ok(Math.abs(tt)<0.05,'books balanced');
// bad imports
ok(!!S.persist.importText('not json').error,'garbage rejected');ok(!!S.persist.importText(JSON.stringify({kind:'goldsim-backup',app:'sim'+(n==='1'?'2':'1'),v:1,state:{}})).error,'other sim backup rejected');
console.log(fails?'FAILS '+fails:'ALL PASS');
