var n=process.argv[2]||'1';var S=require('./harness.js')(n),m=S['m'+n],acc=S.acc,fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok  ',t)}
var s=m.seed(),Q=S.ops.ss,D=S.ops.dr,V=S.ops.v;function B(a){return acc.bal(s.book,a).s}
function vc(){return S.inv.vatChecks(s).every(function(c){return c.ok})}
function tb(){var t=0;s.book.je.forEach(function(e){e.lines.forEach(function(l){t+=l.s})});return Math.abs(t)<0.05}
var b=D.submit(s,'agbuy',{purity:999,grams:1000,total:6500});D.post(s,b.draft.id);
var b2=D.submit(s,'agbuy',{purity:925,grams:116,total:1150});D.post(s,b2.draft.id);
var cust=s.inv.customers.filter(function(c){return c.id!=='C0'})[0];console.log('cust',cust.id);
function inv(cat,pay,mode){return S.inv.create(s,m.invAdapter,{cust:cust.id,type:'simplified',pay:pay,date:s.inv.date,time:'10:00:00',lines:[],cat:cat})}
var types=['simp','simplified','std'];
var tp=null;for(var i=0;i<types.length&&!tp;i++){var t=S.inv.compute(s,m.invAdapter,{cust:'C0',type:types[i],pay:'cash',lines:[],cat:[{no:'99000025',qty:1,price:6.8}]});if(!t.error)tp=types[i]}
console.log('type',tp);
var j0=s.book.je.length,g0=Q.st(s).ag[999].g,c0=Q.st(s).ag[999].cost;
var r1=S.inv.create(s,m.invAdapter,{cust:'C0',type:tp,pay:'cash',date:s.inv.date,time:'10:00:00',lines:[],cat:[{no:'99000025',qty:100,price:6.8}]});
ok(r1.invoice&&r1.invoice.vat===0,'999 invoice no VAT '+(r1.error||''));
ok(Math.abs(Q.st(s).ag[999].g-(g0-100))<1e-6&&Math.abs(B('1208')-(6500+1000-650))<0.01,'999 relieved 100g, 1208 reduced by 650 '+B('1208'));
ok(Math.abs(B('4103')+680)<0.01,'revenue 4103 = 680 '+B('4103'));
var r2=S.inv.create(s,m.invAdapter,{cust:'C0',type:tp,pay:'cash',date:s.inv.date,time:'10:01:00',lines:[],cat:[{no:'25011',qty:2}]});
ok(r2.invoice&&Math.abs(r2.invoice.total-232)<0.01&&Math.abs(r2.invoice.vat-30.26)<0.02,'925 riyal x2 total 232 incl VAT '+(r2.error||JSON.stringify([r2.invoice&&r2.invoice.total,r2.invoice&&r2.invoice.vat])));
ok(Math.abs(Q.st(s).ag[925].g-(116-23.2))<1e-6,'925 stock relieved');
ok(vc()&&tb(),'vat checks + balanced');
ok(!!S.inv.create(s,m.invAdapter,{cust:'C0',type:tp,pay:'cash',date:s.inv.date,time:'10:02:00',lines:[],cat:[{no:'99000025',qty:99999,price:6.8}]}).error,'oversell rejected');
var cn=S.inv.createCreditNote(s,m.invAdapter,{inv:r1.invoice.id,reason:'خطأ في السعر',date:s.inv.date,time:'11:00:00',lines:[0]});
ok(cn.note&&Math.abs(Q.st(s).ag[999].g-g0)<1e-6&&Math.abs(Q.st(s).ag[999].cost-c0)<0.01&&Math.abs(B('1208')-(7500-(r2.invoice.lines[0].cost)))<0.01,'credit note restores register & 1208 '+(cn.error||''));
ok(Q.checks(s).every(function(x){return x.ok}),'silver checks');
// draft mode: credit invoice not in statement until posted
s.settings.entryMode='draft';
var d=D.submit(s,'invoice',{cust:cust.id,type:tp==='std'?'std':tp,pay:'credit',date:s.inv.date,time:'12:00:00',lines:[],cat:[{no:'99000025',qty:10,price:6.8}]});
console.log('draft kind result',d.error||(d.draft?'draft':'direct'));
// parties
var P=S.ops.pt;ok(P.cCode(cust)==='C-001','code C-001');ok(P.cCode(s.inv.customers[0])==='C-000','cash C-000');
P.checks(s).forEach(function(c){ok(c.ok,c.label)});
cust.limit=100;var le=S.inv.create(s,m.invAdapter,{cust:cust.id,type:'std',pay:'credit',date:s.inv.date,time:'12:00:00',lines:[],cat:[{no:'99000025',qty:50,price:6.8}]});ok(!!le.error,'credit limit enforced: '+(le.error||''));
cust.limit=0;var ci=S.inv.create(s,m.invAdapter,{cust:cust.id,type:'std',pay:'credit',date:s.inv.date,time:'12:01:00',lines:[],cat:[{no:'99000025',qty:50,price:6.8}]});ok(ci.invoice&&ci.invoice.buyer.code==='C-001','credit invoice carries code '+(ci.error||''));
var stt=V.statement(s,cust.id);ok(stt.rows.some(function(r){return r.doc===ci.invoice.id}),'credit invoice in statement');
var ag=V.aging(s).filter(function(r){return r.cust.id===cust.id})[0];ok(ag&&ag.inv.some(function(x){return x.id===ci.invoice.id}),'in aging');
P.checks(s).forEach(function(c){ok(c.ok,c.label)});
console.log(fails?'FAILS '+fails:'ALL PASS');
