var n=process.argv[2]||'1';var S=require('./harness.js')(n),m=S['m'+n],acc=S.acc;var s=m.seed();S.stateOf=function(){return s};
var r=S.demo.run(s,m);console.log(r.steps.length,'steps; TB',r.tb.d,r.tb.c);r.steps.filter(function(x){return x.err}).forEach(function(x){console.log('ERR',x.op,x.err)});r.bugs.forEach(function(b){console.log('BUG',b)});
var chk=[];['inv','po','ops'].length;process.exit(Math.abs(r.tb.d-r.tb.c)<0.01&&!r.bugs.length?0:1);
