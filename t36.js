var n=process.argv[2]||'1';var H=require('./harness.js');var S=H(n),m=S['m'+n],acc=S.acc,fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok  ',t)}
var s=m.seed();S.stateOf=function(){return s};var D=S.ops.dr,DM=S.ops.dm;s.settings.draftMode='direct';
var ad=m.invAdapter;try{ad.adjustStock(s,18,50,'T','x')}catch(e){}
var r=DM.receive(s,{ptype:'mod',via:'treasury',barcode:'ER-1',branch:DM.st(s).branches[1].name,desc:'فردة حلق',karat:18,weight:3,cost:1500,stones:[]});ok(r.piece,'received '+(r.error||''));var p=r.piece;
var r1=DM.receive(s,{ptype:'mod',via:'treasury',barcode:'PN-1',branch:DM.st(s).branches[1].name,desc:'x',karat:18,weight:1,cost:100,stones:[]});
var bad=DM.modify(s,{piece:p.id,work:'تحويل نوع القطعة (مثل فردة حلق إلى تعليقة)',labor:10,newBarcode:'PN-1',addGold:[],remGold:[]});ok(bad.error,'duplicate new code rejected');
var m1=DM.modify(s,{piece:p.id,work:'تحويل نوع القطعة (مثل فردة حلق إلى تعليقة)',labor:150,addGold:[{karat:18,grams:1}],remGold:[],newDesc:'تعليقة',newBarcode:'PN-9'});ok(m1.order,'modified '+(m1.error||''));
ok(p.desc==='تعليقة'&&p.barcode==='PN-9','new desc and code applied');
var rv=DM.reverseMod(s,m1.order.id);ok(!rv.error,'reversed '+(rv.error||''));ok(p.desc==='فردة حلق'&&p.barcode==='ER-1','old desc and code restored');
var m2=DM.modify(s,{piece:p.id,work:'تلميع',labor:20,addGold:[],remGold:[]});ok(m2.order&&p.barcode==='ER-1'&&p.desc==='فردة حلق','plain modification keeps desc/code');
console.log(fails?'FAILED':'ALL PASS');
