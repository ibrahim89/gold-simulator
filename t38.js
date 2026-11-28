var n=process.argv[2]||'1';var S=require('./harness.js')(n),m=S['m'+n],acc=S.acc,fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok  ',t)}
var s=m.seed(),Q=S.ops.ss,D=S.ops.dr;
var b=D.submit(s,'agbuy',{purity:999,grams:1000,total:6500});D.post(s,b.draft.id);
var cust=s.inv.customers.filter(function(c){return c.id!=='C0'})[0];
var r1=S.inv.create(s,m.invAdapter,{cust:'C0',type:'simplified',pay:'cash',date:'2026-11-10',time:'10:00:00',lines:[],cat:[{no:'99000025',qty:100,price:6.8}]});
var r2=S.inv.create(s,m.invAdapter,{cust:cust.id,type:'simplified',pay:'cash',date:'2026-11-20',time:'10:00:00',lines:[],cat:[{no:'99000025',qty:50,price:7}]});
ok(r1.invoice&&r2.invoice,'two invoices '+(r1.error||r2.error||''));
var SR=S.ops.sr,all=SR.collect(s,{}).rows;
var net=0,vat=0;s.inv.list.forEach(function(i){net+=i.net;vat+=i.vat});
var tn=0,tv=0,tc=0;all.forEach(function(r){tn+=r.net;tv+=r.vat;tc+=r.cost});
ok(Math.abs(tn-net)<0.01&&Math.abs(tv-vat)<0.01,'line totals equal invoice totals '+tn+' / '+net);
ok(all.length===s.inv.list.reduce(function(t,i){return t+i.lines.length},0),'one row per line');
ok(SR.collect(s,{from:'2026-11-15'}).rows.every(function(r){return r.date>='2026-11-15'})&&SR.collect(s,{from:'2026-11-15'}).rows.length<all.length,'date filter');
ok(SR.collect(s,{cust:cust.id}).rows.every(function(r){return r.cust===cust.name})&&SR.collect(s,{cust:cust.id}).rows.some(function(r){return r.inv===r2.invoice.id}),'customer filter');
ok(tc>0,'cost present for silver sales '+tc);
console.log(fails?'FAILED':'ALL PASS');
