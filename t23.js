var n=process.argv[2]||'1';var S=require('./harness.js')(n),m=S['m'+n],fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok  ',t)}
var s=m.seed(),D=S.ops.dr,V=S.ops.v;
var b=D.submit(s,'agbuy',{purity:999,grams:100,total:650});if(b.draft)D.post(s,b.draft.id);
var cust=s.inv.customers[1];
var R0=V.statement(s,cust.id).rows.length,C0=V.statement(s,cust.id).closing;
var d=D.submit(s,'inv',{cust:cust.id,type:'std',pay:'credit',date:s.inv.date,time:'12:00:00',lines:[],cat:[{no:'99000025',qty:10,price:6.8}]});
console.log(d.error||(d.draft?'draft':'direct'));
ok(d.draft,'staged as draft');
ok(V.statement(s,cust.id).rows.length===R0&&V.statement(s,cust.id).closing===C0&&!V.statement(s,cust.id).rows.some(function(r){return r.doc===d.draft.id}),'draft not in statement/aging');
var r=D.post(s,d.draft.id);ok(r.ok,'posted '+(r.error||''));
ok(V.statement(s,cust.id).rows.length===R0+1&&V.statement(s,cust.id).closing>C0,'posted appears in statement + aging');
console.log(fails?'FAILS '+fails:'ALL PASS');
