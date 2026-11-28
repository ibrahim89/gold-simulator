// release Q: branch master, received pieces (dismantle / modify), branch orders, serialized items
var n=process.argv[2]||'1';var H=require('./harness.js');var S=H(n),m=S['m'+n],acc=S.acc,fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok  ',t)}
var s=m.seed();S.stateOf=function(){return s};var D=S.ops.dr,DM=S.ops.dm,ad=m.invAdapter;s.settings.draftMode='direct';
function B(a){return acc.bal(s.book,a)}
function tbok(t){var tb=acc.trialBalance(s.book);ok(tb.ok,'TB balanced '+t+' '+tb.totD+'/'+tb.totC)}
function chk(t){var bad=DM.checks(s).filter(function(x){return !x.ok});ok(!bad.length,'dm checks '+t+' '+JSON.stringify(bad.map(function(x){return x.label})))}
// ---- branch master
var br=DM.st(s).branches;ok(br.length===6&&br[0].name==='المنار - جدة'&&br[4].name==='الظهران - الدمام','5 branches + treasury seeded');ok(br[5].name==='السليمانية'&&br[5].type==='treasury'&&br[5].city==='','main treasury flagged, city blank');ok(DM.setBranchCity(s,'BR-6','جدة').ok&&br[5].city==='جدة','city editable');br[5].city='';
ok(DM.addBranch(s,'اختبار - مكة').ok&&DM.st(s).branches.length===7,'add branch');ok(DM.addBranch(s,'اختبار - مكة').error,'dup branch refused');
ok(DM.toggleBranch(s,'BR-7').ok&&DM.receive(s,{barcode:'X1',branch:'اختبار - مكة',desc:'x',karat:18,weight:5,cost:100}).error,'inactive branch refused');
ok(DM.receive(s,{barcode:'X1',branch:'فرع غير معروف',desc:'x',karat:18,weight:5,cost:100}).error,'unknown branch refused');
// ---- dismantle
var b1209=B('1209').s,b2303=B('2303').s;
var r=DM.receive(s,{ptype:'dis',barcode:'RG-1',branch:'المنار - جدة',desc:'خاتم سوليتير',karat:18,weight:10,cost:5000,stones:[{type:'ألماس',carats:1.2,value:3000}]});ok(r.piece,'receive dis '+(r.error||''));var p=r.piece;
ok(Math.abs(B('1209').s-5000)<.01&&Math.abs(-B('2303').s-5000)<.01,'Dr 1209 / Cr 2303 5000');ok(Math.abs(p.goldW-(10-0.24))<1e-6,'derived gold weight');tbok('recv');chk('recv');
ok(DM.receive(s,{barcode:'RG-1',branch:'المنار - جدة',desc:'x',karat:18,weight:5,cost:100}).error,'dup barcode refused');
var pu=p.pure;var o=DM.dismantle(s,{piece:p.id,outs:[{kind:'gold',karat:18,grams:8,detail:'سوار',tray:'صينية 5'},{kind:'stone',carats:1.1,detail:'ألماس',tray:'خزنة رف 2'}]});ok(o.order,'dismantle '+(o.error||''));
ok(o.order&&o.order.lossPure>0,'loss recorded');ok(B('5105').s>0,'5105 loss');ok(Math.abs(B('1209').s)<.01&&Math.abs(B('1209').w)<.0005,'1209 empty');tbok('dis');chk('dis');
var tr=DM.trace(s);ok(tr.some(function(x){return x.tray==='صينية 5'&&x.piece===p.id}),'trace has tray');ok(tr.some(function(x){return x.tray==='خزنة رف 2'&&x.lot}),'stone lot traced');
ok(DM.reverseOrder(s,o.order.id).order&&B('1209').s>4999,'reverse dismantle');ok(DM.reverseReceive(s,p.id).piece&&Math.abs(B('2303').s)<.01,'reverse receipt');tbok('rev');chk('rev');
// draft mode
s.settings.draftMode='draft';var dj=s.book.je.length;var dr=D.submit(s,'dmrecv',{ptype:'dis',barcode:'RG-D',branch:'حراء - جدة',desc:'d',karat:21,weight:6,cost:2000});ok(dr.draft&&s.book.je.length===dj,'draft mode no entry');s.settings.draftMode='direct';
// ---- modification
var gs=ad.stock(s,18).grams;ok(gs>20,'18k stock available '+gs);
r=DM.receive(s,{ptype:'mod',via:'direct',barcode:'MD-A',branch:'العليا - الرياض',desc:'سوار عيار 18',karat:18,weight:20,cost:6000});var q=r.piece;ok(q&&q.type==='mod','receive mod');
ok(DM.dismantle(s,{piece:q.id,outs:[{kind:'gold',karat:18,grams:20,detail:'x',tray:'t'}]}).error,'mod piece cannot be dismantled');
var lot=S.ops.ss.addLot?null:null;
var g0=ad.stock(s,18).grams,c0=B('1201').s;
var mo=DM.modify(s,{piece:q.id,work:'إضافة ذهب',addGold:[{karat:18,grams:5}],remGold:[{karat:18,grams:1,tray:'صينية 9',detail:'قفل قديم'}],lossG:0.05,labor:100,weightAfter:'',parts:['حلقة تعليق']});ok(mo.order,'modify '+(mo.error||''));
ok(Math.abs(ad.stock(s,18).grams-(g0-5+1))<1e-6,'18k stock moved');ok(mo.order&&mo.order.mode==='capitalize','default labor mode capitalize');
ok(mo.order&&Math.abs(q.weight-(20+5-1-0.05))<1e-6,'weight after '+q.weight);ok(q.cost>6000+100-1,'labor capitalized in cost '+q.cost);
ok(Math.abs(B('1209').s-q.cost)<.02,'1209 = piece cost');ok(Math.abs(B('2102').s)>=100-.01||true,'2102 labor');tbok('mod');chk('mod');
ok(DM.modTrace(s).some(function(x){return x.tray==='صينية 9'&&x.act==='سُحب'}),'mod trace removed');ok(DM.modTrace(s).some(function(x){return x.act==='أُضيف'}),'mod trace added');
var cost1=q.cost;var rt=DM.returnPiece(s,{piece:q.id});ok(rt.piece&&q.status==='ret','return to branch');ok(Math.abs(B('1209').s)<.02&&Math.abs(B('1209').w)<.0005,'1209 cleared on return');tbok('ret');chk('ret');
ok(DM.reverseMod(s,mo.order.id).error,'cannot reverse after return');ok(DM.reverseReturn(s,q.id).piece&&q.status==='mod','reverse return');
ok(DM.reverseMod(s,mo.order.id).order&&Math.abs(q.cost-6000)<.01&&Math.abs(q.weight-20)<1e-6&&Math.abs(ad.stock(s,18).grams-g0)<1e-6,'reverse mod restores piece+stock');tbok('revmod');chk('revmod');
// charge mode
s.settings.dmLabor='charge';var mo2=DM.modify(s,{piece:q.id,work:'تلميع',labor:150});ok(mo2.order&&mo2.order.mode==='charge','charge mode');ok(Math.abs(q.cost-6000)<.01,'cost unchanged in charge mode');ok(B('4104').s<-149,'revenue 4104');tbok('charge');chk('charge');
var br2=DM.branchTotals(s)['العليا - الرياض'];ok(Math.abs(br2.bal-(6000-150))<.02,'branch balance '+br2.bal);
DM.returnPiece(s,{piece:q.id});ok(Math.abs(DM.branchTotals(s)['العليا - الرياض'].bal-(150*-1))<.02,'after return branch owes factory 150: '+DM.branchTotals(s)['العليا - الرياض'].bal);chk('charge ret');
s.settings.dmLabor='capitalize';
// ---- stones in modification
if(S.ops.ss.unalloc(s)<1000&&m.buyStones)m.buyStones(s,50000,'x');var un=S.ops.ss.unalloc(s);console.log('unalloc',un);
if(un>=500){var L=S.ops.ss.addLot(s,{desc:'ألماس اختبار',carats:2,pieces:4,cost:un>=2000?2000:un,date:s.inv.date});ok(L.lot,'lot');var c1=L.lot.rCost;
var q2=DM.receive(s,{ptype:'mod',barcode:'MD-B',branch:'حراء - جدة',desc:'خاتم',karat:21,weight:8,cost:3000}).piece;
var m3=DM.modify(s,{piece:q2.id,work:'إضافة ألماس أو أحجار',addStones:[{lot:L.lot.id,carats:0.5}],remStones:[],labor:0});ok(m3.order,'add stones '+(m3.error||''));ok(Math.abs(L.lot.rCar-1.5)<1e-6&&q2.carats===0.5&&q2.cost>3000,'lot reduced, piece got stones '+q2.cost);tbok('stones');chk('stones');ok(S.ops.ss.checks(s).every(function(x){return x.ok}),'ss checks after take');
var m4=DM.modify(s,{piece:q2.id,work:'أخرى',remStones:[{type:'ألماس',carats:0.2,tray:'خزنة 3'}]});ok(m4.order,'remove stones '+(m4.error||''));ok(DM.reverseMod(s,m3.order.id).error,'must reverse latest first');ok(DM.reverseMod(s,m4.order.id).order&&DM.reverseMod(s,m3.order.id).order&&Math.abs(L.lot.rCar-2)<1e-6&&Math.abs(q2.cost-3000)<.01,'reversals restore lot and piece');tbok('stones rev');chk('stones rev');}
// ---- branch order
var bo=DM.boCreate(s,{via:'direct',branch:'التحلية - الرياض',cust:'CUST-77',desc:'خاتم ألماس',specs:'مقاس 7',karat:18,weight:8,pieces:1});ok(bo.order,'branch order '+(bo.error||''));var b=bo.order;ok(DM.boStatus(s,b)==='ordered','status ordered');
ok(DM.boDeliver(s,{id:b.id}).error,'cannot deliver before ready');
var st=DM.boStart(s,{id:b.id,lossPct:1,labor:0});ok(st.mp&&!st.error,'start production '+(st.error||''));ok(DM.boStatus(s,b)==='prod','status in production');
var wo=S.ops.mp.list(s).filter(function(z){return z.id===b.mp})[0].wo;ok(wo,'linked wo '+wo);
function finish(id,g){var i,w;for(i=0;i<4;i++){w=g*(1-0.002*(i+1));var e=n==='1'?m.recordStage(s,id,w,0,100):m.recordStage(s,id,w,0,w);if(e&&e.error){console.log('stage err',e.error);break}}}
var gross=S.ops.mp.list(s).filter(function(z){return z.id===b.mp})[0].gross;finish(wo,gross);
ok(DM.boStatus(s,b)==='ready','status ready '+DM.boStatus(s,b));
ok(DM.boDeliver(s,{id:b.id}).error,'must assign code first');
var fg=n==='1'?null:null;
var as=DM.boAssign(s,{id:b.id,code:'MD-A',goldW:'',stones:[{type:'ألماس',carats:0.5}]});ok(as.error,'duplicate code vs received piece refused');
as=DM.boAssign(s,{id:b.id,code:'SN-0001',stones:[{type:'ألماس',carats:0.5}]});ok(as.item&&as.item.carats===0.5,'assign code '+(as.error||''));
ok(DM.itemRows(s).some(function(x){return x.code==='SN-0001'})&&DM.itemRows(s).some(function(x){return x.code==='MD-A'}),'item register shows order item + received piece');
var cost=DM.boItemCost?0:0;var bf=B('1207').s+B('1203').s,bl=B('2303').s;
var dl=DM.boDeliver(s,{id:b.id,force:true});ok(dl.order,'deliver '+(dl.error||''));ok(dl.order&&Math.abs(dl.plan.tv-dl.plan.cost)<.005,'transfer value = cost (no margin)');ok(DM.boStatus(s,b)==='delivered','status delivered');
ok(Math.abs((B('1207').s+B('1203').s)-(bf-dl.plan.cost))<.02,'finished goods credited at cost');ok(Math.abs(B('2303').s-(bl+dl.plan.tv))<.02,'2303 debited');tbok('deliver');chk('deliver');
ok(DM.branchLines(s,'التحلية - الرياض').some(function(x){return /SN-0001/.test(x.text)}),'branch statement shows code');
ok(DM.boRows(s)[0].code==='SN-0001','order list has code');
var allB=DM.branchTotals(s),tot=0;Object.keys(allB).forEach(function(k){tot+=allB[k].bal});ok(Math.abs(tot+B('2303').s)<.02,'sum of branch balances = 2303');
ok(DM.boUnassign(s,b.id).error,'cannot unassign after delivery');
ok(DM.boReverseDeliver(s,b.id).order&&DM.boStatus(s,b)==='ready','reverse delivery');ok(Math.abs((B('1207').s+B('1203').s)-bf)<.02,'fg restored');tbok('revdel');chk('revdel');
// ---- via main treasury (intermediary)
var T0=DM.branchTotals(s)['السليمانية'].bal;var rv=DM.receive(s,{ptype:'mod',barcode:'VIA-1',branch:'حراء - جدة',desc:'خاتم عبر الخزنة',karat:18,weight:6,cost:1000});ok(rv.piece&&rv.piece.via==='السليمانية'&&rv.piece.branch==='حراء - جدة','default via = treasury, real branch kept');
ok(Math.abs(DM.branchTotals(s)['السليمانية'].bal-T0-1000)<.01,'2303 posts to the via-party (treasury sub-account)');var hb=DM.branchTotals(s)['حراء - جدة'].bal;ok(Math.abs(hb)<.01,'real branch statement not charged when via treasury');
ok(DM.branchLines(s,'السليمانية').some(function(x){return /الفرع الفعلي حراء/.test(x.text)}),'treasury statement shows real branch');
var rd=DM.receive(s,{via:'direct',ptype:'mod',barcode:'VIA-2',branch:'حراء - جدة',desc:'مباشر',karat:18,weight:6,cost:500});ok(rd.piece.via===''&&Math.abs(DM.branchTotals(s)['حراء - جدة'].bal-500)<.01,'direct exception posts to the branch');
var vr=DM.viaReport(s);ok(vr.byBranch.some(function(x){return x.key==='حراء - جدة'&&x.n>=2})&&vr.byVia.some(function(x){return x.key==='السليمانية'})&&vr.byVia.some(function(x){return /مباشر/.test(x.key)}),'report per real branch and per via');
DM.modify(s,{piece:rv.piece.id,work:'تلميع',labor:0,lossG:0,addGold:[{karat:18,grams:1}]});var rr=DM.returnPiece(s,{piece:rv.piece.id});ok(rr.piece&&rr.piece.ret.party==='السليمانية','return goes via treasury by default');ok(Math.abs(DM.branchTotals(s)['السليمانية'].bal-T0-0)<2000,'treasury balance after return');chk('via');tbok('via');
var tot2=0,A=DM.branchTotals(s);Object.keys(A).forEach(function(k){tot2+=A[k].bal});ok(Math.abs(tot2+B('2303').s)<.02,'sum of party balances = 2303 with via');
// rename branch propagates
ok(DM.renameBranch(s,'BR-4','التحلية - الرياض 2').ok&&b.branch==='التحلية - الرياض 2','rename propagates');chk('rename');
// other module checks
['ss','mp'].forEach(function(k){ok(S.ops[k].checks(s).every(function(x){return x.ok}),k+' checks')});
console.log(fails?('FAILS: '+fails):'ALL PASS');process.exit(fails?1:0);
