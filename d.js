var n=process.argv[2]||'1';var S=require('./harness.js')(n),m=S['m'+n];var s=m.seed();S.stateOf=function(){return s};var P=S.ops.pt;
var sub=S.acc.SUBS['2101'];s.book.je.forEach(function(j){j.lines.forEach(function(l){if(l.a==='2101'&&!sub.of(j,l))console.log(j.n,j.ref,j.desc.slice(0,90),l.s)})});
console.log(JSON.stringify(P.sync(s).map(function(x){return x.code+x.name})));
