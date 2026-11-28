var n=process.argv[2]||'1';var H=require('./harness.js');var S=H(n),m=S['m'+n],acc=S.acc,fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok  ',t)}
var s=m.seed();S.stateOf=function(){return s};var D=S.ops.dr,DM=S.ops.dm,IC=S.ops.ic;s.settings.draftMode='direct';
var ad=m.invAdapter;try{ad.adjustStock(s,18,50,'T','x')}catch(e){}
var br=DM.st(s).branches[1].name;
var r=DM.receive(s,{ptype:'mod',via:'treasury',barcode:'IC-1',branch:br,desc:'فردة حلق',karat:18,weight:3,cost:1500,stones:[]});ok(r.piece,'received');
var q=IC.find(s,'IC-1');ok(q.length===1&&q[0].loc==='المصنع'&&q[0].cost===1500&&q[0].ev.length===1&&q[0].jes.length===1,'card found: factory, cost 1500, 1 movement, 1 entry');
var m1=DM.modify(s,{piece:r.piece.id,work:'تحويل نوع القطعة (مثل فردة حلق إلى تعليقة)',labor:150,addGold:[{karat:18,grams:1}],remGold:[],newDesc:'تعليقة',newBarcode:'IC-2'});
ok(IC.find(s,'IC-2').length===1&&IC.find(s,'IC-1').length===0,'search follows new code');
var c=IC.find(s,'IC-2')[0];ok(c.ev.length===2&&c.labor===150&&Math.abs(c.gold+c.stonesV+c.labor-c.cost)<0.01,'breakdown adds up: '+c.gold+'+'+c.labor+'='+c.cost);
var rt=DM.returnPiece?DM.returnPiece(s,{piece:r.piece.id,via:'treasury'}):D.submit(s,'dmret',{piece:r.piece.id,via:'treasury'});
c=IC.find(s,'IC-2')[0];ok(c.loc===br&&c.ev.length===3,'after return: location is branch, 3 movements');
ok(c.sp.total>0&&c.sold===null,'estimated price present, not sold');
console.log(fails?'FAILED':'ALL PASS');
