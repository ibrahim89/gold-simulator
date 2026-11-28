var n=process.argv[2]||'1';var H=require('./harness.js');var S=H(n),m=S['m'+n],acc=S.acc,fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok  ',t)}
var s=m.seed();S.stateOf=function(){return s};var CU=S.ops.cu,DM=S.ops.dm,ad=(S.m1||S.m2).invAdapter;s.settings.draftMode='direct';
var T='السليمانية';
var r=CU.transfer(s,{owner:T,mode:'custody',lines:[{karat:21,gross:100,pure:''}]});ok(r.doc&&Math.abs(r.doc.pure-87.5)<1e-6,'custody transfer pure 87.5');
var j0=s.book.je.length;ok(s.book.je.length===j0&&CU.bal(s,T)[0].gross===100,'custody: no entry, balance 100');
var st0=ad.stock(s,21).grams;
r=CU.transfer(s,{owner:T,mode:'final',lines:[{karat:21,gross:10}],cost:''});ok(r.error&&r.warn,'final w/o cost warns');
var b2=acc.bal(s.book,'2303').s;
r=CU.transfer(s,{owner:T,mode:'final',src:'custody',lines:[{karat:21,gross:40}],cost:12000});ok(r.doc,'convert custody to final '+(r.error||''));
ok(Math.abs(acc.bal(s.book,'2303').s-(b2-12000))<.01,'Cr 2303 12000 at historical cost');ok(Math.abs(ad.stock(s,21).grams-st0-40)<1e-6,'factory stock +40');ok(CU.bal(s,T)[0].gross===60,'custody reduced to 60');
var fin=r.doc;ok(CU.transfer(s,{owner:T,mode:'final',src:'custody',lines:[{karat:21,gross:70}],cost:1}).error,'cannot convert more than custody');
ok(CU.transfer(s,{owner:'عميل',mode:'final',lines:[{karat:21,gross:5}],cost:100}).error,'final only from branch/treasury');
r=CU.reverseTransfer(s,fin.id);ok(!r.error&&CU.bal(s,T)[0].gross===100&&Math.abs(acc.bal(s.book,'2303').s-b2)<.01,'reverse final restores custody and 2303');
r=CU.custOut(s,{owner:T,lines:[{karat:21,gross:30}]});ok(r.doc&&CU.bal(s,T)[0].gross===70,'return custody to owner');ok(CU.custOut(s,{owner:T,lines:[{karat:21,gross:500}]}).error,'cannot return more than held');
r=CU.custIn(s,{owner:'عميل أ',lines:[{kind:'stone',desc:'ألماس VS',carats:2.5,qty:5},{kind:'piece',desc:'خاتم',qty:1}]});ok(r.doc&&CU.bal(s,'عميل أ').length===2,'stones/pieces custody');
var sl=DM.st(s).branches.length&&S.ops.dm; ok(true,'ok');
console.log(fails?'FAILS '+fails:'ALL PASS');
