var n=process.argv[2]||'1';var S=require('./harness.js')(n),m=S['m'+n],acc=S.acc,r2=acc.r2,fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok  ',t)}
var s=m.seed();function tb(){var t=0;s.book.je.forEach(function(e){e.lines.forEach(function(l){t+=l.s})});return Math.abs(t)<0.05}
var V=S.ops.v;
// make two credit invoices for C1 + one for C2 via seed's invoice machinery
var inv0=s.inv.list.filter(function(v){return v.pay==='credit'});console.log('credit invoices in seed:',inv0.length);
function mk(cust,price,date){var items=m.invAdapter.items(s).filter(function(i){return !s.inv.list.some(function(v){return v.lines.some(function(l){return l.id===i.id})})});return items;}
var items=m.invAdapter.items(s);console.log('sellable items',items.length);
var made=[];for(var i=0;i<Math.min(3,items.length);i++){var it=items[i];var r=S.inv.create(s,m.invAdapter,{cust:i<2?'C1':'C2',type:'std',pay:'credit',date:['2026-08-15','2026-10-20','2026-11-20'][i],time:'10:00:00',lines:[{id:it.id,price:it.cost/it.p24*0+ (it.karat?400:400),labor:100}]});if(r.error)console.log('inv err',r.error);else made.push(r.invoice)}
ok(made.length>=2,'created credit invoices '+made.length);
var c1=made.filter(function(v){return v.cust==='C1'});var tot1=0;S.inv.list_=null;s.inv.list.forEach(function(v){if(v.cust==='C1'&&v.pay==='credit')tot1+=v.total});
console.log('chk0',JSON.stringify(V.checks(s).map(function(c){return c.ok})));
var ag=V.aging(s);ok(ag.length>=1,'aging rows '+ag.length+' '+JSON.stringify(ag.map(function(r){return r.b})));
var first=V.openInv(s,'C1')[0];var r=V.receipt(s,{cust:'C1',mode:'invoice',inv:first.id,amount:100});ok(!r.error&&Math.abs(first.paid-100)<0.01,'receipt on specific invoice '+(r.error||''));
r=V.receipt(s,{cust:'C1',mode:'invoice',inv:first.id,amount:99999999});ok(!!r.error,'overpay rejected');
var due=V.openInv(s,'C1').reduce(function(t,v){return t+(v.total-v.paid-v.cnAR)},0);
var big=V.receipt(s,{cust:'C1',mode:'account',alloc:'oldest',amount:r2(due+500)});ok(!big.error&&big.rv.adv&&Math.abs(big.rv.adv.amt-500)<0.01&&V.openInv(s,'C1').length===0,'lump oldest closes all + 500 advance '+(big.error||''));
ok(V.checks(s).every(function(c){return c.ok}),'checks after lump');
ok(Math.abs(-acc.bal(s.book,'2302').s-500)<0.01,'2302 = 500');
var rv=V.reverseRV(s,r.error?big.rv.id:big.rv.id);ok(!rv.error&&V.openInv(s,'C1').length>0,'reverse lump restores invoices');
ok(V.checks(s).every(function(c){return c.ok}),'checks after reversal');
var k=V.receipt(s,{cust:'C1',mode:'account',alloc:'keep',amount:300});ok(!k.error&&k.rv.adv.amt===300,'keep as advance');
var ap=V.applyAdvance(s,{rv:k.rv.id,inv:V.openInv(s,'C1')[0].id,amt:120});ok(!ap.error,'apply advance 120');
ok(!!V.reverseRV(s,k.rv.id).error,'cannot reverse used advance');
var rf=V.refundAdvance(s,{rv:k.rv.id});ok(!rf.error&&Math.abs(rf.rv.amount-180)<0.01,'refund 180');
ok(!V.reverseRV(s,rf.rv.id).error&&!V.reverseRV(s,ap.rv.id).error&&!V.reverseRV(s,k.rv.id).error,'unwind in order');
var o=V.openInv(s,'C1');var man=V.receipt(s,{cust:'C1',mode:'account',alloc:'manual',amount:1000,allocs:[{inv:o[0].id,amt:200}]});ok(!man.error&&Math.abs(man.rv.adv.amt-800)<0.01,'manual alloc, rest advance');
// legacy collect goes via voucher
var before=V.st(s).rv.length;var c=S.inv.collect?S.inv.collect(s,V.openInv(s,'C2')[0]?V.openInv(s,'C2')[0].id:o[0].id,50):null;
// payment vouchers
var pv=V.payment(s,m,{kind:'expense',desc:'إيجار',amount:1000});ok(!pv.error,'expense voucher '+(pv.error||''));
var vat0=s.inv.pur.length;var rpv=V.reversePV(s,pv.pv.id);ok(!rpv.error&&s.inv.pur.length>vat0,'reverse expense voucher incl VAT log');
var lab=V.payment(s,m,{kind:'labor',amount:100});ok(!lab.error||/المستحق/.test(lab.error),'labor voucher '+(lab.error||'ok'));
var sup=S.po.suppliers(s)[0];var spv=V.payment(s,m,{kind:'supplier',supplier:sup,mode:'account',amount:1000,alloc:'oldest'});ok(!spv.error,'supplier voucher '+(spv.error||''));ok(!V.reversePV(s,spv.pv.id).error,'reverse supplier voucher');
var stt=V.statement(s,'C1');ok(stt.rows.length>3,'statement rows '+stt.rows.length);
var ar=0;s.inv.list.forEach(function(v){if(v.cust==='C1'&&v.pay==='credit')ar+=v.total-v.paid-v.cnAR});ok(Math.abs(stt.closing-r2(ar-V.advOf(s,'C1')))<0.02,'statement closing = open AR '+stt.closing+' vs '+r2(ar));
ok(tb(),'ledger balanced');ok(V.checks(s).every(function(c){return c.ok}),'final checks');
console.log(fails?'FAILS '+fails:'ALL PASS');
