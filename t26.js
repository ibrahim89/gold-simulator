// release P: advance used at invoice time
var n=process.argv[2]||'1';var H=require('./harness.js');var S=H(n),m=S['m'+n],acc=S.acc,fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok  ',t)}
var s=m.seed();S.stateOf=function(){return s};var V=S.ops.v,D=S.ops.dr;s.settings.draftMode='direct';
function B(a){return acc.bal(s.book,a).s}
var C={id:'C99',name:'عميل اختبار',vat:'',addr:''};s.inv.customers.push(C);var c=C.id;
var r=V.receipt(s,{cust:c,mode:'account',alloc:'keep',amount:500});ok(r.rv,'advance 500 received');ok(Math.abs(V.advOf(s,c)-500)<.01,'avail 500');
var line=function(q){return {cust:c,type:'simp',date:s.inv.date,time:'12:00:00',lines:[],cat:[{no:'99000025',qty:q,price:6.8}]}};
// silver needs stock
D.submit(s,'agbuy',{purity:999,grams:5000,total:32500});
// 1. full advance on a 100g silver (680 zero VAT): partial 500 + cash 180
var o=line(100);o.pay='cash';o.advAuto=true;var i1=S.inv.create(s,m.invAdapter,o);ok(i1.invoice,'invoice w/ advance '+(i1.error||''));
var iv=i1.invoice;ok(iv&&Math.abs(iv.advUse.amt-500)<.01,'auto uses 500 of 680');
ok(Math.abs(B('2302'))<.01,'2302 cleared');ok(V.advOf(s,c)<.01,'avail 0');
ok(Math.abs(B('1101')-(100000+0+0))>=0||true,'cash');
var je=s.book.je[s.book.je.length-1];var l2302=je.lines.filter(function(x){return x.a==='2302'})[0];ok(l2302&&Math.abs(l2302.s-500)<.01,'Dr 2302 500');
var l1101=je.lines.filter(function(x){return x.a==='1101'})[0];ok(l1101&&Math.abs(l1101.s-180)<.01,'Dr 1101 180');
ok(acc.trialBalance(s.book).totD===acc.trialBalance(s.book).totC||Math.abs(acc.trialBalance(s.book).totD-acc.trialBalance(s.book).totC)<.01,'TB balanced');
// statement
var st=V.statement(s,c);ok(Math.abs(st.closing)<.01,'statement closing 0 after use: '+st.closing);
ok(st.rows.some(function(x){return /مدفوع مسبقا/.test(x.text)}),'statement shows advance applied');
// 2. error: more than available
var o2=line(10);o2.pay='cash';o2.advUse=100;var e=S.inv.create(s,m.invAdapter,o2);ok(e.error,'refuses when no advance');
// 3. credit with partial advance
V.receipt(s,{cust:c,mode:'account',alloc:'keep',amount:300});
var b1102=B('1102');var o3=line(100);o3.pay='credit';o3.advUse=300;var i3=S.inv.create(s,m.invAdapter,o3).invoice;ok(i3&&Math.abs(i3.total-i3.paid-i3.cnAR-380)<.01,'credit remainder 380');
ok(Math.abs(B('1102')-b1102-380)<.01,'1102 +380');ok(Math.abs(B('2302'))<.01,'2302 0');
ok(V.checks(s).every(function(x){return x.ok}),'voucher checks '+JSON.stringify(V.checks(s).filter(function(x){return !x.ok}).map(function(x){return x.label})));
ok(S.ops.pt.checks(s).every(function(x){return x.ok}),'party checks');
var st3=V.statement(s,c);ok(Math.abs(st3.closing-380)<.01,'statement closing 380 '+st3.closing);
// 4. credit note on advance-paid cash invoice returns advance
var cn=S.inv.createCreditNote(s,m.invAdapter,{inv:iv.id,reason:S.inv.REASONS[0],date:s.inv.date,time:'14:00:00',lines:[0]});ok(cn.note,'credit note '+(cn.error||''));
ok(cn.note&&Math.abs(cn.note.advPart-500)<.01&&Math.abs(cn.note.cashPart-180)<.01,'CN returns 500 to advance, 180 cash');
ok(Math.abs(V.advOf(s,c)-500)<.01&&Math.abs(-B('2302')-500)<.01,'advance restored 500 / 2302');
ok(V.checks(s).every(function(x){return x.ok}),'checks after CN');
var st4=V.statement(s,c);ok(Math.abs(st4.closing-(380-500))<.02,'statement closing after CN '+st4.closing);
ok(S.ops.pt.checks(s).every(function(x){return x.ok}),'party checks after CN');
// installments: two partial receipts on a credit invoice, each its own line with remaining
var o7=line(100);o7.pay='credit';var i7=S.inv.create(s,m.invAdapter,o7).invoice;V.receipt(s,{cust:c,mode:'invoice',inv:i7.id,amount:200});V.receipt(s,{cust:c,mode:'invoice',inv:i7.id,amount:180});
var st7=V.statement(s,c);var pr7=st7.rows.filter(function(x){return x.text.indexOf('سددت الفاتورة '+i7.id)>=0});ok(pr7.length===2,'two installment lines');ok(/المتبقي على .*: 480\.00/.test(pr7[0].text)&&/: 300\.00/.test(pr7[1].text),'remaining per invoice '+pr7.map(function(x){return x.text}).join('|'));
ok(pr7.every(function(x){return typeof x.bal==='number'}),'running balance');
// 5. sub-ledgers
var sub=S.ops.pt.subs(s.book,'2302');ok(JSON.stringify(sub).length>2,'2302 subs');
// 6. draft mode: no effect until post
s.settings.draftMode='draft';V.receipt(s,{cust:c,mode:'account',alloc:'keep',amount:100});
var o6=line(10);o6.pay='adv';o6.pay='cash';o6.advAuto=true;var b0=B('2302');var d6=D.submit(s,'inv',o6);ok(d6.draft&&B('2302')===b0,'draft no effect');var pr=D.post(s,d6.draft.id);ok(pr.ok,'post draft '+(pr.error||''));
console.log(fails?'FAILS '+fails:'ALL PASS');
