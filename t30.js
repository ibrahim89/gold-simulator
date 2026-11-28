var n=process.argv[2]||'1';var H=require('./harness.js');var S=H(n),m=S['m'+n],acc=S.acc,fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok  ',t)}
var s=m.seed();S.stateOf=function(){return s};var DM=S.ops.dm;s.settings.draftMode='direct';
var br=DM.st(s).branches.filter(function(b){return b.type!=='treasury'})[0].name;
var r=DM.receive(s,{ptype:'dis',barcode:'G1',branch:br,desc:'خاتم سوليتير',cost:3000});ok(r.error&&r.warn&&r.warnings.length,'blank data warns and blocks');
var j0=s.book.je.length;r=DM.receive(s,{ptype:'dis',barcode:'G1',branch:br,desc:'خاتم سوليتير',cost:3000,force:true});ok(r.piece&&r.piece.incomplete&&r.piece.forced,'override receives, flagged incomplete');
ok(s.book.je.length===j0+1&&Math.abs(acc.bal(s.book,'1209').s-3000)<.01&&Math.abs(acc.bal(s.book,'1209').w)<1e-6,'cost-only entry Dr 1209 3000, no weight');
r=DM.receive(s,{ptype:'dis',barcode:'G2',branch:br,desc:'x',force:true});ok(r.piece&&r.piece.cost===0,'zero cost allowed with flag');
ok(DM.receive(s,{ptype:'dis',barcode:'G3',branch:'مجهول',desc:'x',force:true}).error,'unknown branch hard error');
ok(DM.receive(s,{ptype:'dis',barcode:'G4',branch:br,desc:'x',karat:'abc',force:true}).error,'bad karat hard error');
var p=r.piece; var p1=DM.st(s).pcs[0];
var d=DM.dismantle(s,{piece:p1.id,outs:[{kind:'gold',karat:18,grams:5,tray:'T1'},{kind:'stone',carats:0.5,tray:'T2',value:1000,stype:'ألماس'}]});
ok(d.order&&d.plan.incompleteBasis,'dismantle incomplete piece '+(d.error||''));
var tot=d.plan.goldRecVal+d.plan.stRecVal;ok(Math.abs(tot-3000)<.01&&Math.abs(d.plan.stRecVal-1000)<.01,'cost 3000 allocated over outputs: stones 1000, gold 2000');
ok(Math.abs(acc.bal(s.book,'1209').s-0)<.01+0,'1209 cleared for piece (G2 zero)');ok(!p1.incomplete,'flag cleared after dismantle');
var rv=DM.reverseOrder(s,d.order.id);ok(!rv.error&&p1.incomplete,'reverse restores incomplete flag '+(rv.error||''));
console.log(fails?'FAILS '+fails:'ALL PASS');
