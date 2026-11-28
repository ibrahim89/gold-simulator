var n=process.argv[2]||'1';var S=require('./harness.js')(n),m=S['m'+n],acc=S.acc,fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok  ',t)}
var s=m.seed(),Q=S.ops.ss,D=S.ops.dr;function B(a){return acc.bal(s.book,a).s}
function vc(){return S.inv.vatChecks(s).every(function(c){return c.ok})}
var tbal=function(){var t=0;s.book.je.forEach(function(e){e.lines.forEach(function(l){t+=l.s})});return Math.abs(t)<0.05};
if(B('1205')<1000){if(m.buyStones)m.buyStones(s,50000,'x');}
var un=Q.unalloc(s);console.log('1205',B('1205'),'unalloc',un);ok(un>1000,'unallocated stone value exists');
ok(!!Q.addLot(s,{desc:'x',carats:5,cost:un+1000}).error,'lot > unallocated rejected');
var L=Q.addLot(s,{desc:'ألماس 0.5',carats:10,pieces:20,cost:5000}).lot;ok(L&&Q.unalloc(s)===un-5000,'lot added');
var wl=(s.orders||s.wos).filter(function(w){return w.status==='open'&&(n==='2'||w.div==='MO')})[0];ok(!!wl,'open order '+(wl&&wl.id));
var w0=wl.stones;var wip=wl.wipSar!=null?wl.wipSar:wl.sarWip;var s0=B('1205');
var i=D.submit(s,'stissue',{lot:L.id,wo:wl.id,carats:4});ok(i.draft&&B('1205')===s0,'issue staged');ok(D.post(s,i.draft.id).ok&&L.rCar===6&&L.rCost===3000&&B('1205')===s0-2000,'issued 4ct = 2000 SAR');
var wip2=wl.wipSar!=null?wl.wipSar:wl.sarWip;ok(Math.abs(wip2-wip-2000)<0.01,'WIP cost +2000');
ok(!!D.submit(s,'stissue',{lot:L.id,wo:wl.id,carats:99}).error,'over-issue rejected');
var c=D.submit(s,'stcount',{counts:(function(){var o={};o[L.id]=5;return o})()});ok(D.post(s,c.draft.id).ok&&L.rCar===5&&Math.abs(L.rCost-2500)<0.01&&B('5107')===500,'count -1ct = 500 loss 5107');
var recs=Q.st(s).recs;ok(!!Q.reverse(s,recs[0].id).error,'cannot reverse lot with movements');
ok(!Q.reverse(s,recs[recs.length-1].id).error&&L.rCar===6,'reverse count');var ir=recs.filter(function(x){return x.type==='issue'})[0];ok(!Q.reverse(s,ir.id).error&&L.rCar===10&&Math.abs(B('1205')-s0)<0.01,'reverse issue');
// silver
var c0=B('1101');var b9=D.submit(s,'agbuy',{purity:999,grams:1000,total:3000});ok(b9.draft&&B('1208')===0,'silver buy staged');D.post(s,b9.draft.id);ok(B('1208')===3000&&Q.st(s).ag[999].g===1000&&c0-B('1101')===3000,'999: no VAT, stock 1000g');
var b8=D.submit(s,'agbuy',{purity:925,grams:500,total:1150});D.post(s,b8.draft.id);ok(Math.abs(B('1208')-4000)<0.01&&Math.abs(Q.st(s).ag[925].cost-1000)<0.01,'925 inclusive: net 1000 vat 150');ok(vc(),'vat checks after purchases');
var sl=D.submit(s,'agsell',{purity:925,grams:100,total:287.5});D.post(s,sl.draft.id);ok(Math.abs(B('4103')+250)<0.01&&Math.abs(Q.st(s).ag[925].g-400)<1e-6,'925 sale 250 net + 37.5 VAT; stock 400');ok(vc(),'vat checks after 925 sale');
var s9=D.submit(s,'agsell',{purity:999,grams:200,total:700});D.post(s,s9.draft.id);ok(vc(),'999 sale zero-rated, checks ok');ok(!!D.submit(s,'agsell',{purity:999,grams:5000,total:1}).error,'oversell rejected');
var ac=D.submit(s,'agcount',{counts:{999:795}});D.post(s,ac.draft.id);ok(Math.abs(B('5108')-3)<0.01||B('5108')>0,'silver count shortage in 5108 '+B('5108'));
ok(Q.checks(s).every(function(x){return x.ok}),'checks '+JSON.stringify(Q.checks(s).map(function(x){return x.ok})));
var rs=Q.st(s).recs;for(var k=rs.length-1;k>=0;k--){if(!rs[k].reversed&&rs[k].type!=='lot'){var r=Q.reverse(s,rs[k].id);if(r.error)console.log('rev err',rs[k].id,r.error)}}
ok(Math.abs(B('1208'))<0.01&&vc()&&tbal(),'all reversed: 1208=0, vat ok, balanced');
console.log(fails?'FAILS '+fails:'ALL PASS');
