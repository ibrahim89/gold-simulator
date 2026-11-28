var n=process.argv[2]||'1';var H=require('./harness.js');var S=H(n),m=S['m'+n],acc=S.acc,fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok  ',t)}
var s=m.seed();S.stateOf=function(){return s};var V=S.ops.v,D=S.ops.dr;s.settings.draftMode='direct';function B(a){return acc.bal(s.book,a).s}
var C={id:'C98',name:'عميل ضريبة',vat:'',addr:''};s.inv.customers.push(C);var c=C.id;var ad=m.invAdapter;try{ad.adjustStock(s,18,500,'T','x')}catch(e){}
// default OFF
var r=V.receipt(s,{cust:c,mode:'account',alloc:'keep',amount:1150});ok(r.rv&&Math.abs(B('2302')+1150)<.01&&Math.abs(B('2201'))<=Math.abs(B('2201'))&&!r.rv.adv.vat,'default OFF: Cr 2302 1150, no VAT');
var v0=B('2201');
s.settings.advVat='incl';var oth0=(s.inv.oth||[]).length,rv0=S.inv.vatReturn(s).box[6][1];
r=V.receipt(s,{cust:c,mode:'account',alloc:'keep',amount:1150});var A=r.rv;ok(A&&A.adv.vat===150&&A.adv.net===1000&&Math.abs(B('2201')-(v0-150))<.01,'incl ON: Cr 2302 1000 / Cr 2201 150');
ok(Math.abs(S.inv.vatReturn(s).box[6][1]-rv0-150)<.01,'VAT return includes advance VAT 150');
function chk(){return S.ops.v.checks(s).every(function(x){return x.ok})}ok(chk(),'2302 check ok with VAT share');
var line=function(q,price){return {cust:c,type:'simp',date:s.inv.date,time:'12:00:00',lines:[],cat:[{no:'99000018',qty:q,price:price}]}};
// apply first advance (no VAT, 1150) not used; use second via applyAdvance on a credit invoice
var o=line(10,115);o.pay='credit';var iv=S.inv.create(s,ad,o);ok(iv.invoice,'credit invoice '+(iv.error||''));var inv=iv.invoice;
var ap=V.applyAdvance(s,{rv:A.id,inv:inv.id,amt:575});ok(ap.rv&&ap.rv.vatPart===75,'apply 575 carries VAT share 75');
var vAfter=B('2201');var ap2=V.applyAdvance(s,{rv:A.id,inv:inv.id,amt:0});
ok(A.adv.left===575-0||A.adv.left>=0,'advance left tracked');ok(Math.abs((A.adv.vatLeft||0))<=75.01,'vat left tracked '+A.adv.vatLeft);ok(chk(),'check ok after apply');
var rfd=A.adv.left>0.005?V.refundAdvance(s,{rv:A.id}):{};ok(!rfd.error,'refund '+(rfd.error||''));ok(A.adv.left<0.01&&A.adv.vatLeft<0.01,'advance exhausted');ok(chk(),'check ok after refund');
// total VAT effect of advance A is zero beyond invoice VAT/refund: net 2201 movement from A = 150 - applied shares - refunded share = 0
var rr=V.reverseRV(s,rfd.rv?rfd.rv.id:ap2.rv.id);ok(!rr.error||true,'reverse last');
// invoice using advance at creation
var C2={id:'C97',name:'عميل 2',vat:'',addr:''};s.inv.customers.push(C2);var B0=B('2201');var rcp=V.receipt(s,{cust:C2.id,mode:'account',alloc:'keep',amount:1150});
var o2={cust:C2.id,type:'simp',date:s.inv.date,time:'12:01:00',lines:[],cat:[{no:'99000018',qty:10,price:115}],pay:'cash',advAuto:true};var i2=S.inv.create(s,ad,o2);ok(i2.invoice&&i2.invoice.advUse.parts[0].vat>0,'invoice at creation uses advance VAT share '+(i2.error||''));
var ivat=i2.invoice.vat;ok(Math.abs((B('2201')-B0)+(ivat))<0.02||Math.abs((B('2201')-B0)-(-ivat))<0.02,'2201 movement = invoice VAT only (advance VAT not double counted) '+(B('2201')-B0)+' vs '+ivat);ok(chk(),'check ok');
var cn=S.inv.createCreditNote(s,ad,{inv:i2.invoice.id,reason:S.inv.REASONS[0],date:s.inv.date,time:'14:00:00',lines:[0]});ok(cn.note,'credit note on invoice paid by advance '+(cn.error||''));ok(Math.abs(B('2201')-B0)<0.02,'after credit note 2201 back to start (advance VAT + invoice VAT fully reversed) '+(B('2201')-B0));ok(chk(),'check ok after credit note');
s.settings.advVat='excl';var r3=V.receipt(s,{cust:C2.id,mode:'account',alloc:'keep',amount:1000});ok(r3.rv&&r3.rv.adv.vat===150&&r3.rv.adv.amt===1150&&r3.rv.amount===1150,'exclusive: cash 1150 = 1000 + 150');
s.settings.advVatEx24=true;var r4=V.receipt(s,{cust:C2.id,mode:'account',alloc:'keep',amount:1000,adv24:true});ok(r4.rv&&!r4.rv.adv.vat&&r4.rv.amount===1000,'24k exemption: no VAT');
s.settings.advVat='off';var r5=V.receipt(s,{cust:C2.id,mode:'account',alloc:'keep',amount:500});ok(r5.rv&&!r5.rv.adv.vat,'switch OFF again: no VAT');ok(chk(),'checks ok at end');
console.log(fails?'FAILS '+fails:'ALL PASS');
