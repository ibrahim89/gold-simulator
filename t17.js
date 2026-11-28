var n=process.argv[2]||'1';var S=require('./harness.js')(n),m=S['m'+n],acc=S.acc,r2=acc.r2,fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok  ',t)}
var s=m.seed(),SC=S.ops.sc,D=S.ops.dr,ad=m.invAdapter;
function tb(){var t=0;s.book.je.forEach(function(e){e.lines.forEach(function(l){t+=l.s})});return Math.abs(t)<0.05}
var ks=SC.karats(s).filter(function(k){return ad.stock(s,k).grams>1});console.log('karats with stock',ks.join(','));
var k=ks[0],b0=ad.stock(s,k).grams,w1201=acc.bal(s.book,'1201');
var c=SC.calc(s,{counts:(function(){var o={};o[k]=b0-2;return o})()});ok(c.rows.length===1&&Math.abs(c.rows[0].diff+2)<1e-6&&c.total<0,'shortage calc '+JSON.stringify(c.rows[0]));
var r=D.submit(s,'sc',{counts:(function(){var o={};o[k]=b0-2;return o})(),date:s.inv.date,note:'t'});ok(r.draft,'staged '+(r.error||''));ok(Math.abs(ad.stock(s,k).grams-b0)<1e-6&&acc.bal(s.book,'1201').s===w1201.s,'draft no effect on stock/ledger');
var p=D.post(s,r.draft.id);ok(p.ok,'posted '+(p.error||''));
ok(Math.abs(ad.stock(s,k).grams-(b0-2))<1e-6,'stock reduced by 2g');
var b=acc.bal(s.book,'5106');ok(b.s>0&&b.w>0,'Dr 5106 '+b.s+' w '+b.w);var a1=acc.bal(s.book,'1201');ok(Math.abs((w1201.s-a1.s)-b.s)<0.02&&Math.abs((w1201.w-a1.w)-b.w)<1e-3,'Cr 1201 same value and pure weight');
var rc=m.reconcile?m.reconcile(s):null;if(rc){var bad=(rc.items||rc).filter&&(rc.items||rc).filter(function(x){return x.ok===false});ok(!bad||!bad.length,'reconcile ok after count')}
var id=SC.list(s)[0].id;var rv=SC.reverse(s,id);ok(!rv.error&&Math.abs(ad.stock(s,k).grams-b0)<1e-6&&Math.abs(acc.bal(s.book,'5106').s)<0.01,'reverse restores stock and 5106');
ok(!!SC.reverse(s,id).error,'no double reverse');
var sur={};sur[k]=b0+1.5;var r2_=SC.count(s,{counts:sur,date:s.inv.date});ok(!r2_.error&&acc.bal(s.book,'5106').s<0&&Math.abs(ad.stock(s,k).grams-(b0+1.5))<1e-6,'surplus: Cr 5106, stock up');
ok(!!SC.count(s,{counts:{}}).error,'empty rejected');ok(tb(),'balanced');
console.log(fails?'FAILS '+fails:'ALL PASS');
