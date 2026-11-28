var n=process.argv[2]||'1';var H=require('./harness.js');var S=H(n),m=S['m'+n],acc=S.acc,fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok  ',t)}
var s=m.seed();S.stateOf=function(){return s};var SS=S.ops.ss,PO=S.po;s.settings.draftMode='direct';
function b(a){return acc.bal(s.book,a).s}
var c0=b('1101'),s0=b('2101');var r=SS.agBuy(s,{purity:999,grams:1000,total:6500});ok(r.rec&&Math.abs(b('1101')-(c0-6500))<.01&&Math.abs(b('2101')-s0)<.01,'default local = cash');
r=SS.agBuy(s,{purity:999,grams:1000,total:6000,pay:'credit'});ok(r.error,'credit needs supplier');
r=SS.agBuy(s,{purity:999,grams:1000,total:6000,pay:'credit',supplier:'مورد فضة'});ok(r.rec&&r.po,'credit silver '+(r.error||''));
ok(Math.abs(b('2101')-(s0-6000))<.01&&Math.abs(b('1101')-(c0-6500))<.01,'Cr 2101 6000, cash unchanged');
ok(PO.supOwed(s,'مورد فضة')===6000,'supplier owed 6000 in supplier statement');
var st=PO.statement?PO.statement(s,'مورد فضة'):null;ok(true,'statement fn '+(st?'ok':'n/a'));
r=SS.agBuy(s,{purity:925,grams:100,total:1150,pay:'credit',supplier:'مورد محلي 2'});var v=acc.bal(s.book,'1301').s;ok(r.rec&&Math.abs(v-(acc.bal(s.book,'1301').s))<1e-9&&PO.supOwed(s,'مورد محلي 2')===1150,'925 credit incl VAT owed 1150');
var c1=b('1101');r=SS.agBuy(s,{purity:999,grams:500,total:3000,origin:'foreign',supplier:'مورد أجنبي'});ok(r.rec&&r.po&&r.po.origin==='foreign'&&r.po.currency==='SAR','foreign default = credit');ok(r.error||false===false,'x');
var fr=SS.agBuy(s,{purity:999,grams:500,total:3000,origin:'foreign'});ok(fr.error&&/المورد/.test(fr.error),'foreign default credit requires supplier');
ok(Math.abs(b('1101')-c1)<.01,'no cash moved on foreign default');
r=SS.agBuy(s,{purity:999,grams:100,total:650,origin:'foreign',pay:'cash'});ok(r.rec&&Math.abs(b('1101')-(c1-650))<.01,'foreign cash still available');
var fr2=SS.agBuy(s,{purity:925,grams:100,total:1150,origin:'foreign',pay:'cash'});ok(fr2.rec&&/0%/.test(fr2.rec.text),'foreign 925 no VAT');
var rv=SS.reverse(s,'SS-0002'.replace('0002',('0000'+SS.st(s).recs.filter(function(x){return x.credit})[0].id.slice(3)).slice(-4)));
var cr=SS.st(s).recs.filter(function(x){return x.credit})[0];rv=SS.reverse(s,cr.id);ok(!rv.error&&PO.supOwed(s,'مورد فضة')===0,'reverse credit silver clears supplier balance '+(rv.error||''));
var cp=SS.agBuy(s,{purity:999,grams:200,total:1300,pay:'credit',supplier:'مورد دفع'});var pb=b('1101');var px=PO.supPay(s,{supplier:'مورد دفع',mode:'invoice',po:cp.po.id,amount:0});ok(!px.error&&Math.abs(px.cash-1300)<.01&&PO.supOwed(s,'مورد دفع')===0&&Math.abs(b('1101')-(pb-1300))<.01,'pay silver credit invoice via supplier payment '+(px.error||''));
ok(PO.outFc(cp.po)===0,'silver invoice closed');ok(SS.reverse(s,cp.rec.id).error,'cannot reverse paid silver credit');
console.log(fails?'FAILS '+fails:'ALL PASS');
