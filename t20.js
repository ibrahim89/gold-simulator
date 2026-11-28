var n=process.argv[2]||'1';var S=require('./harness.js')(n),m=S['m'+n],acc=S.acc,r2=acc.r2,fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok  ',t)}
var s=m.seed(),F=S.ops.fa,D=S.ops.dr;function B(a){return acc.bal(s.book,a).s}
var tbal=function(){var t=0;s.book.je.forEach(function(e){e.lines.forEach(function(l){t+=l.s})});return Math.abs(t)<0.05};
function vc(){return S.inv.vatChecks(s).every(function(c){return c.ok})}
ok(vc(),'vat checks before');
var c0=B('1101');var r=D.submit(s,'fabuy',{name:'آلة سبك',cat:'آلات',cost:12000,salvage:0,life:60,date:'2026-11-05'});ok(r.draft&&B('1101')===c0&&F.st(s).assets.length===0,'buy staged no effect '+(r.error||''));
ok(D.post(s,r.draft.id).ok,'buy posted');var a=F.st(s).assets[0];ok(B('1401')===12000&&Math.abs(c0-B('1101')-13800)<0.01&&a.vat===1800,'Dr1401 12000 + VAT 1800, cash -13800');ok(vc(),'vat checks after buy (input VAT in return)');
ok(!!D.submit(s,'fabuy',{name:'x',cost:100,salvage:100,life:12}).error,'salvage>=cost rejected');ok(!!D.submit(s,'fabuy',{name:'x',cost:1e12,life:12}).error,'cash check');
var pl=F.planRun(s,'2026-11');ok(pl.total===200,'monthly 200 '+pl.total);ok(F.planRun(s,'2026-10').rows.length===0,'no dep before purchase month');
var d=D.submit(s,'fadep',{period:'2026-11'});ok(d.draft&&B('5202')===0,'dep staged');ok(D.post(s,d.draft.id).ok&&B('5202')===200&&B('1402')===-200&&a.accum===200,'dep posted Dr5202/Cr1402');
ok(!!F.run(s,{period:'2026-11'}).error,'no double run');ok(F.run(s,{period:'2026-12'}).run&&a.accum===400,'next month');
ok(!!F.reverseBuy(s,a.id).error,'cannot reverse buy with dep');
ok(!F.reverseRun(s,'DEP-2026-12').error&&a.accum===200,'reverse run');
ok(F.checks(s).every(function(c){return c.ok}),'asset checks');
var vat0=S.inv.vatReturn(s).box[6][1];var ds=D.submit(s,'fadisp',{id:a.id,price:11000});ok(ds.draft,'disposal staged');ok(D.post(s,ds.draft.id).ok,'disposed');
ok(a.disp.nbv===11800&&a.disp.gl===800&&B('5203')===800&&B('1401')===0&&B('1402')===0,'loss 800 = NBV 11800 - 11000, 1401/1402 cleared');
ok(Math.abs(S.inv.vatReturn(s).box[6][1]-vat0-1650)<0.01&&vc(),'sale VAT 1650 in return, checks ok');
ok(!F.reverseDispose(s,a.id).error&&a.status==='active'&&B('1401')===12000&&vc(),'reverse disposal');
ok(!F.reverseRun(s,'DEP-2026-11').error&&!F.reverseBuy(s,a.id).error&&B('1401')===0&&vc(),'unwind all');
ok(F.checks(s).every(function(c){return c.ok})&&tbal(),'balanced, checks');
console.log(fails?'FAILS '+fails:'ALL PASS');
