var n=process.argv[2]||'1';var H=require('./harness.js');var S=H(n),m=S['m'+n],acc=S.acc,fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok  ',t)}
var s=m.seed();S.stateOf=function(){return s};var MK=S.ops.mk,DM=S.ops.dm,SC=S.ops.scr;s.settings.draftMode='direct';
ok(MK.set(s,{p24:450,ag:7,by:'',rates:{}}).error,'setter required');ok(MK.set(s,{p24:0,ag:7,by:'ع'}).error,'24k required');
var r=MK.set(s,{p24:450,ag:7.1,by:'المالك',rates:{'22':'','21':'','18':'330','14':'','9':''},stones:[{type:'ألماس VS',price:5000}],note:'اختبار'});ok(r.entry,'set '+(r.error||''));
ok(s.inv.rates['24']===450&&Math.abs(s.inv.rates['21']-393.75)<.01&&Math.abs(s.inv.rates['22']-412.5)<.01,'karats derived from 24');ok(s.inv.rates['18']===330&&r.entry.ovr['18']===true,'18k manual override');ok(Math.abs(s.inv.rates['14']-262.5)<.01&&Math.abs(s.inv.rates['9']-168.75)<.01,'14k/9k derived');ok(s.inv.rates.ag===7.1,'silver market rate');
ok(MK.st(s).log.length===1&&MK.st(s).log[0].by==='المالك'&&MK.st(s).log[0].date,'history log with date and who');
var sp=SC.plan(s,{name:'أ',idNo:'1',lines:[{karat:14,gross:10,price:''}]});ok(sp.lines&&Math.abs(sp.lines[0].price-262.5)<.01,'scrap uses market rate for 14k');
var rc=DM.receive(s,{via:'direct',ptype:'dis',barcode:'MK-1',branch:'المنار - جدة',desc:'خ',karat:18,weight:6,cost:4000,stones:[{type:'ألماس VS',carats:0.5,value:''}]});ok(rc.piece&&Math.abs(rc.piece.stonesValue-2500)<.01,'stone value default from market per carat '+(rc.piece&&rc.piece.stonesValue));
MK.set(s,{p24:460,ag:7.1,by:'ثاني',rates:{}});ok(MK.st(s).log.length===2&&s.inv.rates['24']===460&&MK.stonePrice(s,'ألماس VS')===5000,'second change logged, stone price kept');
console.log(fails?'FAILS '+fails:'ALL PASS');
