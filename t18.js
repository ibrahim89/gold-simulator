var n=process.argv[2]||'1';var S=require('./harness.js')(n),m=S['m'+n],acc=S.acc,fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok  ',t)}
var s=m.seed(),P=S.ops.mp,D=S.ops.dr;var dv=n==='1'?'MO':'';
var d=P.defaults(s,dv);ok(d.loss>0&&d.labor>0,'defaults '+JSON.stringify(d));
var je0=s.book.je.length;var r=P.plan(s,{name:'خاتم',div:dv,karat:21,gross:100,pieces:10,lossPct:d.loss,labor:d.labor});ok(!r.error&&Math.abs(r.mp.expOut-100*(1-d.loss/100))<1e-6,'plan expOut '+r.mp.expOut);ok(s.book.je.length===je0,'plan has no entry');
ok(!!P.plan(s,{name:'',karat:21,gross:5}).error&&!!P.plan(s,{name:'x',karat:21,gross:0}).error,'validation');
var st=D.submit(s,'mostart',{id:r.mp.id});ok(st.draft&&r.mp.status==='planned'&&s.book.je.length===je0,'start staged: no effect, plan still planned '+(st.error||''));
var p=D.post(s,st.draft.id);ok(p.ok&&P.list(s)[0].status==='started'&&!!P.list(s)[0].wo,'start posted, linked '+P.list(s)[0].wo+(p.error||''));
ok(s.book.je.length>je0,'gold issued entry exists');
var c=P.compare(s);ok(c.length===1&&c[0].a&&c[0].a.issued===100&&!c[0].a.done,'compare shows running order');
ok(!!P.cancel(s,r.mp.id).error,'cannot cancel started');
var r2_=P.plan(s,{name:'y',div:dv,karat:21,gross:10,lossPct:1,labor:50});ok(!P.cancel(s,r2_.mp.id).error,'cancel planned');
var big=P.plan(s,{name:'z',div:dv,karat:21,gross:99999,lossPct:1,labor:5});ok(!!D.submit(s,'mostart',{id:big.mp.id}).error,'start rejected when stock short');
ok(P.checks(s)[0].ok,'checks');var t=0;s.book.je.forEach(function(e){e.lines.forEach(function(l){t+=l.s})});ok(Math.abs(t)<0.05,'balanced');
console.log(fails?'FAILS '+fails:'ALL PASS');
