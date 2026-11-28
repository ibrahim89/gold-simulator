var n='1';var S=require('./harness.js')(n),m=S.m1,acc=S.acc;var s=m.seed();S.stateOf=function(){return s};var P=S.ops.pt;
function rep(t){var x=P.subs(s.book,'2101');console.log(t,'unalloc',x.unalloc,'ctrl',acc.bal(s.book,'2101').s,'sum',x.rows.reduce(function(a,r){return a+r.s},0))}
rep('seed');
S.persist.init('sim1',function(){return s},function(x){s=x});
var r=S.persist.importText(JSON.stringify(S.persist.snapshot()));rep('after roundtrip');
var sub=acc.SUBS['2101'];s.book.je.forEach(function(j){j.lines.forEach(function(l){if(l.a==='2101'&&!sub.of(j,l))console.log('unres',j.ref,j.desc.slice(0,80),l.s)})});
console.log(Object.keys(S.po.st(s)), (S.po.st(s).sp||{}).list&&S.po.st(s).sp.list.length);
