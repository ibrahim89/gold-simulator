var n=process.argv[2]||'1';var S=require('./harness.js')(n),m=S['m'+n],acc=S.acc,fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok  ',t)}
var s=m.seed();S.stateOf=function(){return s};s.settings.draftMode='direct';var D=S.ops.dr;
var f=S.po.create(s,{supplier:'ChinaCo',kind:'gold',origin:'foreign',currency:'USD',rate:3.75,lines:[{karat:'24',qty:100,price:80}]});S.po.post(s,m,{po:f.po.id,invNo:'F1'});
var stk=S.lc.shipments(s).filter(function(x){return x.po.id===f.po.id})[0];
// no VAT typed: nothing automatic
var n0=s.book.je.length,v0=acc.bal(s.book,'1301').s;var a=S.lc.post(s,{pi:stk.id,duty:500,broker:1000,other:400,pay:'cash'});
ok(!a.error&&a.calc.localVat===0&&a.calc.cap===1900&&a.calc.total===1900,'no VAT typed => no VAT, cost 1900 '+(a.error||''));
ok(acc.bal(s.book,'1301').s===v0,'1301 untouched when VAT empty');
// VAT typed on broker and other
var v1=acc.bal(s.book,'1301').s;var b=S.lc.post(s,{pi:stk.id,duty:0,broker:1000,brokerVat:150,other:400,otherVat:60,pay:'cash'});
ok(!b.error&&b.calc.cap===1400&&b.calc.localVat===210&&b.calc.total===1610,'typed VAT: cap 1400 (net), VAT 210, total 1610 '+(b.error||''));
ok(Math.abs(acc.bal(s.book,'1301').s-(v1+210))<0.01,'1301 up 210');
var je=s.book.je[s.book.je.length-1];ok(je.lines.some(function(l){return l.a==='1201'&&l.s===1400})&&je.lines.some(function(l){return l.a==='1301'&&l.s===210}),'entry: Dr 1201 1400, Dr 1301 210');
// VAT above amount blocked, freight VAT
ok(!!S.lc.post(s,{pi:stk.id,broker:100,brokerVat:200,pay:'cash'}).error,'VAT above fee blocked');
var c=S.lc.post(s,{pi:stk.id,freight:1000,freightVatAmt:150,pay:'cash'});ok(!c.error&&c.calc.localVat===150&&c.calc.cap===1000,'freight VAT optional');
// expense voucher
var e0=acc.bal(s.book,'5201').s,i0=acc.bal(s.book,'1301').s;var p1=D.submit(s,'pv',{kind:'expense',desc:'إيجار',amount:1000});ok(p1.posted&&acc.bal(s.book,'5201').s===e0+1000&&acc.bal(s.book,'1301').s===i0,'expense without VAT: no auto 15%');
var p2=D.submit(s,'pv',{kind:'expense',desc:'إيجار',amount:1000,vat:150});ok(p2.posted&&acc.bal(s.book,'1301').s===i0+150&&acc.bal(s.book,'5201').s===e0+2000,'expense with typed VAT 150 to 1301');
ok(!!D.submit(s,'pv',{kind:'expense',desc:'x',amount:100,vat:500}).error,'expense VAT above amount blocked');
console.log(fails?'FAILS '+fails:'ALL PASS');
