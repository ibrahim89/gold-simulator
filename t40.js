var n=process.argv[2]||'1';var S=require('./harness.js')(n),m=S['m'+n],acc=S.acc,fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok  ',t)}
var s=m.seed();S.stateOf=function(){return s};var TR=S.ops.tr,D=S.ops.dr,PT=S.ops.pt;s.settings.draftMode='direct';
var t0=TR.bal(s,'T1');
var r=D.submit(s,'trxf',{acct:'T1',to:'B1',amount:50000,date:'2026-11-10'});ok(r.posted,'fund B1 '+(r.error||''));
// supplier add
var a=PT.addSup(s,{name:'مورد جديد للاختبار',phone:'0500000000',country:'الإمارات'});ok(a.rec&&a.rec.code.indexOf('S-')===0,'addSup');
ok(!!PT.addSup(s,{name:'مورد جديد للاختبار'}).error,'dup supplier blocked');ok(!!PT.addSup(s,{name:' '}).error,'empty supplier blocked');
ok(PT.sync(s).some(function(x){return x.name==='مورد جديد للاختبار'&&x.country==='الإمارات'}),'supplier in list');
var c=PT.addCust(s,{name:'عميل جديد للاختبار',phone:'055',limit:'1000'});ok(c.rec&&c.rec.id&&c.rec.limit===1000,'addCust');
ok(!!PT.addCust(s,{name:'عميل جديد للاختبار'}).error,'dup customer blocked');
ok(s.inv.customers.some(function(x){return x.id===c.rec.id}),'customer saved');
// PO credit terms + bank
var po=S.po.create(s,{supplier:'مورد جديد للاختبار',kind:'gold',lines:[{karat:'22',qty:100,price:300}],terms:'credit',bank:'B1'});ok(po.po&&po.po.terms==='credit'&&po.po.bank==='B1','PO credit+bank '+(po.error||''));
// bank-tagged advance
var b1=TR.bal(s,'B1'),t1=TR.bal(s,'T1');
var x=D.submit(s,'poadv',{po:po.po.id,fc:1000,bank:'B1'});ok(x.posted,'advance via bank '+(x.error||''));
ok(Math.abs(TR.bal(s,'B1')-(b1-1000))<0.01&&Math.abs(TR.bal(s,'T1')-t1)<0.01,'bank down 1000, cash unchanged');
// insufficient bank
var y=D.submit(s,'scbuy',{bank:'B2',name:'فرد',idNo:'1',phone:'',pay:'bank',lines:[{karat:'21',gross:10,pure:'',price:200}]});ok(!!y.error&&/رصيد/.test(y.error),'blocked on empty bank: '+(y.error||'').slice(0,50));
// reversal keeps bank
var rec=S.po.st(s).list.filter(function(q){return q.id===po.po.id})[0];
// scrap via bank
var sb=TR.bal(s,'B1');var sc=D.submit(s,'scbuy',{bank:'B1',name:'فرد',idNo:'1',phone:'',pay:'bank',lines:[{karat:'21',gross:10,pure:'',price:200}]});ok(sc.posted,'scrap via bank '+(sc.error||''));
ok(TR.bal(s,'B1')<sb-1,'scrap reduced B1');
var sc0=S.ops.scr;var rv=sc0.reverse(s,sc.result.rec.id);ok(!rv.error&&Math.abs(TR.bal(s,'B1')-sb)<0.01,'scrap reversal restores B1 '+(rv.error||'')+TR.bal(s,'B1')+' vs '+sb);
// draft mode
s.settings.draftMode='draft';var dd=D.submit(s,'poadv',{po:po.po.id,fc:500,bank:'B1'});ok(dd.draft,'draft staged');var bb=TR.bal(s,'B1');var pp=D.post(s,dd.draft.id);ok(pp.ok&&Math.abs(TR.bal(s,'B1')-(bb-500))<0.01,'draft posted to bank '+(pp.error||''));
// sums
var tot=0;TR.st(s).accts.forEach(function(q){tot+=TR.bal(s,q.id)});ok(Math.abs(tot-acc.bal(s.book,'1101').s)<0.01,'sum of accounts = 1101');
// refund advance reversal by treasury? refund adv to B1
s.settings.draftMode='direct';var b2=TR.bal(s,'B1');var rf=D.submit(s,'porf',{po:po.po.id,bank:'B2'});ok(rf.posted,'refund adv '+(rf.error||''));ok(TR.bal(s,'B2')>0,'refund into B2');
tot=0;TR.st(s).accts.forEach(function(q){tot+=TR.bal(s,q.id)});ok(Math.abs(tot-acc.bal(s.book,'1101').s)<0.01,'sum still = 1101');
console.log(fails?'FAILS '+fails:'ALL PASS');
