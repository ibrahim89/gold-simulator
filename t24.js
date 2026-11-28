var n=process.argv[2]||'1';var S=require('./harness.js')(n),m=S['m'+n],acc=S.acc,fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok  ',t)}
var s=m.seed();S.stateOf=function(){return s};var P=S.ops.pt,D=S.ops.dr;
function show(tag){['1102','2101','2302','1104'].forEach(function(p){var x=P.subs(s.book,p),sum=0;x.rows.forEach(function(r){sum+=r.s});var par=acc.bal(s.book,p).s;ok(Math.abs(sum+x.unalloc-par)<0.01,tag+' '+p+' children+unalloc = control '+par+' (unalloc '+x.unalloc+')');ok(Math.abs(x.unalloc)<0.01,tag+' '+p+' fully allocated')})}
show('seed');
// customer credit invoice + collection + credit note
var cust=s.inv.customers[1];var b=D.submit(s,'agbuy',{purity:999,grams:100,total:650});if(b.draft)D.post(s,b.draft.id);
var pre=P.subs(s.book,'1102').rows.filter(function(r){return r.key==='c:'+cust.id})[0].s;var i1=S.inv.create(s,m.invAdapter,{cust:cust.id,type:'std',pay:'credit',date:s.inv.date,time:'12:00:00',lines:[],cat:[{no:'99000025',qty:20,price:6.8}]});ok(i1.invoice,'inv '+(i1.error||''));
S.inv.collect(s,i1.invoice.id,50);show('after invoice+collect');
var x=P.subs(s.book,'1102').rows.filter(function(r){return r.key==='c:'+cust.id})[0];ok(Math.abs(x.s-pre-(i1.invoice.total-50))<0.01,'C-001 sub balance '+x.s+' id '+x.id);
S.inv.createCreditNote(s,m.invAdapter,{inv:i1.invoice.id,reason:'خطأ في السعر',date:s.inv.date,time:'13:00:00',lines:[0]});show('after CN');
var dr=D.submit(s,'inv',{cust:cust.id,type:'std',pay:'credit',date:s.inv.date,time:'14:00:00',lines:[],cat:[{no:'99000025',qty:10,price:6.8}]});
if(dr.draft){var withD=require('./harness.js');var book2={je:s.book.je.concat([{n:dr.draft.id,draft:true,id:dr.draft.id,desc:dr.draft.desc,ref:dr.draft.ref,lines:dr.draft.lines}])};var y=P.subs(book2,'1102');var yc=y.rows.filter(function(r){return r.key==='c:'+cust.id})[0];ok(yc.s>=68-0.01&&Math.abs(y.unalloc)<0.01,'draft attributed to customer: '+yc.s+' unalloc '+y.unalloc)}
// vouchers
var V=S.ops.v;var rv=V.receipt?V.receipt(s,{cust:cust.id,amount:30,method:'cash'}):null;console.log('rv',rv&&(rv.error||'ok'));show('after rv');
var x23=P.subs(s.book,'2302');ok(x23.rows.some(function(r){return r.id.indexOf('2302-C')===0}),'2302 sub ids '+x23.rows.map(function(r){return r.id+':'+r.s}).join(','));var x14=P.subs(s.book,'1104');ok(x14.rows.some(function(r){return r.id.indexOf('1104-S')===0}),'1104 sub ids '+x14.rows.map(function(r){return r.id+':'+r.s}).join(','));
console.log(fails?'FAILS '+fails:'ALL PASS');
