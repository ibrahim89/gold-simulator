var n=process.argv[2]||'1';var H=require('./harness.js');var S=H(n),m=S['m'+n],acc=S.acc,fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok  ',t)}
var s=m.seed();S.stateOf=function(){return s};var SC=S.ops.scr,ad=m.invAdapter;s.settings.draftMode='direct';function B(a){return acc.bal(s.book,a)}
var cash0=B('1101').s,g21=ad.stock(s,21).grams,g18=ad.stock(s,18).grams,v0=B('2201').s;
ok(SC.buy(s,{name:'',idNo:'1',lines:[{karat:21,gross:10}]}).error,'name required');ok(SC.buy(s,{name:'أحمد',idNo:'',lines:[{karat:21,gross:10}]}).error,'ID required');ok(SC.buy(s,{name:'أحمد',idNo:'1',lines:[]}).error,'line required');
var r=SC.buy(s,{name:'أحمد علي',idNo:'1012345678',pay:'cash',lines:[{karat:21,gross:10,price:380},{karat:18,gross:5,price:'',pure:''}]});ok(r.rec,'buy '+(r.error||''));
var p18=s.inv.rates['18'];var tot=10*380+5*p18;ok(r.rec&&Math.abs(r.rec.total-tot)<.01,'total '+(r.rec&&r.rec.total)+' vs '+tot);
ok(Math.abs(cash0-B('1101').s-tot)<.01,'cash down by total');ok(Math.abs(B('2201').s-v0)<.001,'no VAT');
ok(Math.abs(ad.stock(s,21).grams-(g21+10))<1e-6&&Math.abs(ad.stock(s,18).grams-(g18+5))<1e-6,'stock by karat up');
ok(Math.abs(r.rec.pure-(10*21/24+5*18/24))<1e-4,'pure weight');ok(acc.trialBalance(s.book).ok,'TB');
ok(SC.report(s,'day').length===1&&SC.report(s,'cust')[0].key.indexOf('أحمد')===0&&SC.report(s,'karat').length===2,'reports by day/customer/karat');
ok(SC.buy(s,{name:'x',idNo:'2',lines:[{karat:21,gross:1e9,price:380}]}).error,'cash limit');
ok(SC.reverse(s,r.rec.id).rec&&Math.abs(B('1101').s-cash0)<.01&&Math.abs(ad.stock(s,21).grams-g21)<1e-6,'reverse');ok(SC.report(s,'day').length===0,'reversed excluded');ok(acc.trialBalance(s.book).ok,'TB after rev');
s.settings.draftMode='draft';var j=s.book.je.length;var d=S.ops.dr.submit(s,'scbuy',{name:'س',idNo:'3',lines:[{karat:24,gross:2,price:440}]});ok(d.draft&&s.book.je.length===j,'draft mode no entry');
console.log(fails?'FAILS '+fails:'ALL PASS');
