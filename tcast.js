var n=process.argv[2];var base='/tmp/w/s'+n+'/src'+n;var H=require('/tmp/w/s'+n+'/src'+n+'/harness.js');var S=H(n);var m=S.m1||S.m2;var s=m.seed();var r=S.demo.run(s,m);
console.log('steps',r.steps.length,'bugs',JSON.stringify(r.bugs),'tb',r.tb.d,r.tb.c);
r.steps.filter(function(x){return /^23[بج]/.test(x.op)||x.err}).forEach(function(x){console.log(x.op,x.err||'ok',x.njes)});
var ca=S.ops.ca;console.log(JSON.stringify(ca.st(s).recs.map(function(x){return [x.id,x.sumW,x.alloy,x.actual,x.lossP,x.norm,x.abn,x.outCost]})));
console.log(JSON.stringify(ca.stockRows(s)));console.log(JSON.stringify(ca.movePeriod(s,'','')));
var p=ca.plan(s,{lines:[{karat:'24',grams:'100'}],target:'18',actual:'',alloyKind:'cu'});console.log(p.error||[p.theo,p.alloy,p.pureOut].join(' '));
if(S.m2){console.log(JSON.stringify(S.m2.reconcile(s).filter(function(x){return !x.ok})))}
var rv=ca.reverse(s,ca.st(s).recs[ca.st(s).recs.length-1].id);console.log('rev',JSON.stringify(rv.error||'ok'));var T=S.acc.trialBalance(s.book);console.log('tb after',T.totD,T.totC);
