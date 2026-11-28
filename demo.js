(function () {
var S = window.Sim;
// سيناريو تجريبي شامل: يُنفَّذ على بيانات المحاكي بالعمليات نفسها التي تستخدمها الشاشات. كل الأسماء والأرقام مختلقة.
S.demo = { run: function (s, m) {
var acc = S.acc, D = S.ops.dr, DM = S.ops.dm, ad = m.invAdapter, V = S.ops.v, PO = S.po, SS = S.ops.ss, SC = S.ops.scr, MK = S.ops.mk, CU = S.ops.cu, PT = S.ops.pt, TR = S.ops.tr;
var oldMode = s.settings.draftMode; s.settings.draftMode = 'direct';
var steps=[],bugs=[];var names={};(acc.COA||[]).forEach(function(a){names[a.id]=a.name});
var TB0=acc.trialBalance(s.book);TB0.rows.forEach(function(r){names[r.a.id]=r.a.name});
function run(op,doc,fn){var j0=s.book.je.length,res,err='';try{res=fn()}catch(e){err='EXC '+e.message}
 if(res&&res.error)err=res.error;var lines=[];for(var j=j0;j<s.book.je.length;j++){var e=s.book.je[j];e.lines.forEach(function(l){lines.push({n:e.n,date:e.date,desc:e.desc,a:l.a,name:names[l.a]||'',dr:l.s>0?l.s:0,cr:l.s<0?-l.s:0,w:l.w})})}
 steps.push({op:op,doc:doc,err:err,lines:lines,njes:s.book.je.length-j0});if(err)bugs.push(op+': '+err);return res}
function B(a){return acc.bal(s.book,a).s}
var cust=function(id,name,vat){if(s.inv.customers.some(function(c){return c.id===id}))return;s.inv.customers.push({id:id,name:name,vat:vat||'',addr:'جدة'})};
// 0 prices
run('0. ضبط أسعار السوق','سعر 24 = 455، فضة 7.1، ألماس 5000/قيراط',function(){return MK.set(s,{p24:455,ag:7.1,by:'المحاسب',rates:{},stones:[{type:'ألماس',price:5000}],note:'سيناريو الاختبار'})});
// 1 gold local cash
var po1=run('1. شراء ذهب محلي من مورد (القنديرة)','أمر شراء عيار 21 بكمية 500 جم بسعر 430 للجرام الخالص ثم استلام وفاتورة المورد',function(){var c=PO.create(s,{supplier:'القنديرة للذهب',kind:'gold',lines:[{karat:'21',qty:500,price:430}],terms:'cod'});if(c.error)return c;var p=PO.post(s,m,{po:c.po.id,invNo:'KND-2201'});p.po=c.po;return p});
var poId=po1&&po1.po?po1.po.id:null;
run('1ب. دفع القنديرة نقدا','سند صرف نقدي لفاتورة المورد كاملة',function(){return D.submit(s,'pv',{kind:'supplier',supplier:'القنديرة للذهب',mode:'invoice',po:poId,amount:0})});
// 2 foreign stones credit
var po2=run('2. شراء أحجار من الخارج (على حساب المورد)','أمر شراء ألماس 10 قيراط بسعر 300 دولار للقيراط، سعر الصرف 3.75، آجل 30 يوما',function(){var c=PO.create(s,{supplier:'Antwerp Diamonds',kind:'stones',lines:[{desc:'ألماس VS',qty:10,price:300}],currency:'USD',rate:3.75,terms:'n30'});if(c.error)return c;var p=PO.post(s,m,{po:c.po.id,invNo:'AD-77'});p.po=c.po;return p});
// 3 scrap
run('3. شراء كسر ذهب من فرد','البائع محمد أحمد هوية 1087654321، كسر عيار 21 وزن 50 جم بسعر 380',function(){return D.submit(s,'scbuy',{name:'محمد أحمد',idNo:'1087654321',pay:'cash',lines:[{karat:21,gross:50,price:380}]})});
// 4 silver
run('4. شراء فضة 999 نقدا','1000 جم بمبلغ 6,500',function(){return D.submit(s,'agbuy',{purity:999,grams:1000,total:6500})});
run('4ب. شراء فضة 925 نقدا (شامل ضريبة)','200 جم بمبلغ 1,150',function(){return D.submit(s,'agbuy',{purity:925,grams:200,total:1150})});
var ag=run('4ج. شراء فضة 999 من مورد أجنبي (الافتراضي بالآجل)','500 جم بمبلغ 3,000 من Dubai Silver',function(){return D.submit(s,'agbuy',{purity:999,grams:500,total:3000,origin:'foreign',supplier:'Dubai Silver'})});
// 5 receipts of pieces & dismantle
var pc=run('5. استلام قطعة من فرع عبر الخزنة (وصف عام وتكلفة)','قطعة RG-501 من المنار - جدة بتكلفة 4,000 بلا وزن (بيانات ناقصة)',function(){return D.submit(s,'dmrecv',{ptype:'dis',via:'treasury',barcode:'RG-501',branch:'المنار - جدة',desc:'طقم ذهب',cost:4000,force:true})});
var pc2=run('5ب. استلام قطعة كاملة البيانات','RG-502 عيار 18 وزن 10 جم، ألماس 1 قيراط، تكلفة 5,500',function(){return D.submit(s,'dmrecv',{ptype:'dis',via:'treasury',barcode:'RG-502',branch:'حراء - جدة',desc:'خاتم سوليتير',karat:18,weight:10,cost:5500,stones:[{type:'ألماس',carats:1,value:3000}]})});
function piece(r){return r&&r.result&&r.result.piece?r.result.piece:(r&&r.piece)}
var p1=piece(pc),p2=piece(pc2);
if(p1)run('5ج. تفكيك القطعة الناقصة (توزيع التكلفة على الناتج)','RG-501 ينتج ذهب 18 وزن 9 جم وألماس 0.6 قيراط',function(){return D.submit(s,'dmdis',{piece:p1.id,outs:[{kind:'gold',karat:18,grams:9,tray:'صينية 1'},{kind:'stone',carats:0.6,tray:'رف 2',stype:'ألماس'}]})});
if(p2)run('5د. تفكيك القطعة الكاملة','RG-502 ينتج ذهب 18 وزن 8.5 جم وألماس 0.95 قيراط',function(){return D.submit(s,'dmdis',{piece:p2.id,outs:[{kind:'gold',karat:18,grams:8.5,tray:'صينية 3'},{kind:'stone',carats:0.95,tray:'رف 4'}]})});
// modification
var mc=run('6. استلام قطعة للتعديل','MD-601 من العليا - الرياض عبر السليمانية، عيار 18 وزن 20 جم بتكلفة 6,000',function(){return D.submit(s,'dmrecv',{ptype:'mod',via:'treasury',barcode:'MD-601',branch:'العليا - الرياض',desc:'سوار',karat:18,weight:20,cost:6000})});
var q=piece(mc);
if(q){run('6ب. أمر تعديل: إضافة ذهب وأجرة','إضافة 5 جم عيار 18 وسحب 1 جم، أجرة 100',function(){return D.submit(s,'dmmod',{piece:q.id,work:'إضافة ذهب',addGold:[{karat:18,grams:5}],remGold:[{karat:18,grams:1,tray:'صينية 9',detail:'قفل قديم'}],lossG:0.05,labor:100,weightAfter:'',parts:['حلقة']})});
run('6ج. إرجاع القطعة المعدلة للفرع','إرجاع MD-601 من المصنع إلى السليمانية (وسيط) ثم الفرع',function(){return D.submit(s,'dmret',{piece:q.id,via:'treasury'})})}
// earring -> pendant
var er=run('6د. استلام فردة حلق من السليمانية','فردة حلق ER-701 عيار 18 وزن 3 جم بتكلفة 1,500 عبر السليمانية',function(){return D.submit(s,'dmrecv',{ptype:'mod',via:'treasury',barcode:'ER-701',branch:'المنار - جدة',desc:'فردة حلق ذهب',karat:18,weight:3,cost:1500,stones:[]})});
var ep=piece(er);
if(ep){run('6هـ. أمر تعديل: تحويل فردة الحلق إلى تعليقة بكود جديد','إضافة 1 جم عيار 18، أجرة 150 (تُضاف للتكلفة)، الوصف الجديد تعليقة ذهب والكود الجديد PN-701',function(){return D.submit(s,'dmmod',{piece:ep.id,work:'تحويل نوع القطعة (مثل فردة حلق إلى تعليقة)',addGold:[{karat:18,grams:1}],lossG:0,labor:150,newDesc:'تعليقة ذهب (محوّلة من فردة حلق ER-701)',newBarcode:'PN-701'})});
run('6و. إرجاع التعليقة PN-701 إلى الفرع عبر السليمانية','إرجاع القطعة المعدلة بتكلفتها الجديدة',function(){return D.submit(s,'dmret',{piece:ep.id,via:'treasury'})});steps[steps.length-1].lines.forEach(function(l){l.desc+=' · كود PN-701'})}
// branch orders
function BO(lbl,via,br,code,desc,SC_){SC_=SC_||0.5;var bo=run(lbl+': إنشاء طلبية فرع جديدة','الفرع '+br+' ('+(via==='direct'?'مباشر':'عبر السليمانية')+'): '+desc+' عيار 18 وزن 8 جم',function(){return DM.boCreate(s,{via:via,branch:br,cust:'CUST-77',desc:desc,specs:'مقاس 7',karat:18,weight:8,pieces:1})});var bord=bo&&bo.order;
 if(!bord)return;run(lbl+'ب: بدء التصنيع','أمر تصنيع بفاقد 1%',function(){return DM.boStart(s,{id:bord.id,lossPct:1,labor:0})});
 var mp=S.ops.mp.list(s).filter(function(z){return z.id===bord.mp})[0];if(!mp)return;
 var bl=SS.st(s).lots.slice().sort(function(x,y){return y.rCar-x.rCar})[0];if(bl)SC_=Math.min(SC_,Math.floor(bl.rCar*100)/100);if(bl)run(lbl+'ب2. صرف أحجار لأمر التصنيع','صرف '+SC_+' قيراط ألماس من دفعة الأحجار إلى أمر التصنيع (تدخل في تكلفة القطعة)',function(){return D.submit(s,'stissue',{lot:bl.id,wo:mp.wo,carats:SC_})});
 run(lbl+'ج: مراحل التصنيع حتى الجاهز','4 مراحل بفاقد تدريجي',function(){var g=mp.gross,w,i,e;for(i=0;i<4;i++){w=g*(1-0.002*(i+1));e=m.recordStage(s,mp.wo,w,0,100);if(e&&e.error&&/الاستلام/.test(e.error))e=m.recordStage(s,mp.wo,w,0,w);if(e&&e.error)return e}return {}});
 run(lbl+'د: تعيين الكود والأحجار','كود '+code+' مع ألماس 0.5 قيراط',function(){return DM.boAssign(s,{id:bord.id,code:code,stones:[{type:'ألماس',carats:SC_,value:0}]})});
 run(lbl+'هـ: تسليم الطلبية للفرع بالتكلفة (من المصنع)','تحويل بسعر التكلفة بلا هامش'+(via==='direct'?'':' عبر السليمانية'),function(){return D.submit(s,'bodel',{id:bord.id,via:via,force:true})});steps[steps.length-1].lines.forEach(function(l){l.desc+=' · كود الصنف '+code});steps[steps.length-1].doc+=' · كود '+code;}
BO('7','direct','التحلية - الرياض','SN-9001','خاتم ألماس');
BO('7ب3','direct','السليمانية','SN-9003','سوار ذهب مرصع',0.8);
BO('7ب4','direct','السليمانية','SN-9004','حلق ألماس',0.3);
BO('7و','treasury','الظهران - الدمام','SN-9002','دبلة ذهب');
// stone issue, counts, fixed assets, expense
var lotsAll=SS.st(s).lots;var lot=lotsAll.slice().sort(function(x,y){return y.rCar-x.rCar})[0];var wo1=null;
if(false)run('7ز. صرف أحجار لأمر تصنيع','صرف 1 قيراط من دفعة '+lot.id+' إلى أمر التصنيع',function(){return D.submit(s,'stissue',{lot:lot.id,wo:wo1.wo,carats:1})});
if(lot&&lot.rCar>0.15)run('7ح. جرد أحجار','جرد دفعة '+lot.id+' بنقص 0.1 قيراط',function(){var o={};o[lot.id]=Math.round((lot.carats-lot.rCar+lot.rCar-0.1)*100)/100;var cur=lot.carats-(lot.rCar<lot.carats?0:0);return D.submit(s,'stcount',{counts:(function(){var x={};x[lot.id]=r4c(lot);return x})()})});
function r4c(l){return Math.round((l.rCar-0.1)*10000)/10000}
run('7ط. جرد فعلي لمخزون الذهب عيار 21','جرد بنقص 0.5 جم',function(){var o={};o[21]=ad.stock(s,21).grams-0.5;o['21']=o[21];return D.submit(s,'sc',{counts:o,date:s.inv.date,note:'جرد نهاية اليوم'})});
var fa=run('7ي. شراء أصل ثابت','آلة سبك 12,000 عمر 60 شهرا',function(){return D.submit(s,'fabuy',{name:'آلة سبك',cat:'آلات',cost:12000,salvage:0,life:60,date:s.inv.date})});
run('7ك. إهلاك شهري','إهلاك شهر 2026-11',function(){return D.submit(s,'fadep',{period:'2026-11'})});
run('7ل. سند صرف مصروف','إيجار المعرض 3,000 (بلا ضريبة مدخلات في هذا السند)',function(){return D.submit(s,'pv',{kind:'expense',desc:'إيجار',amount:3000})});
run('7م. سداد مصنعية مستحقة للصنايعية','سند صرف مصنعية',function(){return D.submit(s,'pv',{kind:'labor',amount:100})});
// foreign gold PO
run('7ن. شراء ذهب مستورد (أجنبي) على حساب المورد','عيار 24 كمية 100 جم بسعر 450 للجرام',function(){var c=PO.create(s,{supplier:'Dubai Gold LLC',kind:'gold',origin:'foreign',lines:[{karat:'24',qty:100,price:450}],terms:'n30'});if(c.error)return c;var p=PO.post(s,m,{po:c.po.id,invNo:'DG-11'});return p});
// khiyas customer gold
cust('C3','سارة الغامدي (فرد جديد)');var kh=run('7س. استلام ذهب عميل أمانة للتصنيع (2301)','سارة تسلّم 100 جم عيار 21',function(){return S.cg.receive(s,ad,{cust:'C3',karat:'21',grams:100})});
var job=kh&&kh.job;if(job)run('7ع. تسليم قطع مصنّعة من ذهب العميل','10 قطع وزن 9.5 جم للقطعة',function(){return S.cg.deliver(s,ad,{job:job.id,rows:[{n:10,u:9.5}],mode:'customer',lost:2,bearer:'customer',labor:0})});
// custody
run('8. تحويل كسر أمانة من السليمانية','100 جم عيار 21 أمانة بلا قيد',function(){return D.submit(s,'scxfer',{owner:'السليمانية',mode:'custody',lines:[{karat:21,gross:100,pure:''}]})});
run('8ب. تحويل جزء من الأمانة إلى نهائي بالتكلفة التاريخية','40 جم عيار 21 بتكلفة 12,000',function(){return D.submit(s,'scxfer',{owner:'السليمانية',mode:'final',src:'custody',cost:12000,lines:[{karat:21,gross:40}]})});
run('8ج. إرجاع جزء من الأمانة للمالك','30 جم عيار 21 (بلا قيد)',function(){return D.submit(s,'cuout',{owner:'السليمانية',lines:[{kind:'gold',karat:21,gross:30}]})});
run('8د. تحويل كسر نهائي مباشر من فرع','فرع المنار - جدة 25 جم عيار 18 بتكلفة 8,000',function(){return D.submit(s,'scxfer',{owner:'المنار - جدة',mode:'final',cost:8000,lines:[{karat:18,gross:25}]})});
// customers
cust('C3','سارة الغامدي (فرد جديد)');cust('C4','خالد العتيبي (فرد جديد)');
var inv=function(c,type,pay,cat,t){return S.inv.create(s,ad,{cust:c,type:type,pay:pay,date:s.inv.date,time:t||'11:00:00',lines:[],cat:cat})};
var i1=run('9. بيع لفرد جديد نقدا (فاتورة مبسطة)','سارة: 10 جم ذهب عيار 21 بسعر 400 للجرام',function(){return inv('C3','simp','cash',[{no:'99000021',qty:10,price:400}])});
var i2=run('9ب. بيع لفرد جديد آجل','خالد: 20 جم عيار 18 بسعر 345',function(){return inv('C4','simp','credit',[{no:'99000018',qty:20,price:345}],'11:05:00')});
var i3=run('9ج. بيع لمؤسسة (فاتورة ضريبية) آجل','مؤسسة الندى: 50 جم عيار 21 بسعر 398',function(){return inv('C2','std','credit',[{no:'99000021',qty:50,price:398}],'11:10:00')});
var i4=run('9د. بيع لشركة (فاتورة ضريبية) نقدا','مجوهرات الأفق: 30 جم عيار 18 بسعر 344',function(){return inv('C1','std','cash',[{no:'99000018',qty:30,price:344}],'11:15:00')});
var i5=run('9هـ. بيع فضة 999 نقدا (بدون ضريبة)','100 جم بسعر 7.4',function(){return inv('C0','simp','cash',[{no:'99000025',qty:100,price:7.4}],'11:20:00')});
// receipts, advances
var c3=i2&&i2.invoice;
run('10. سند قبض: تحصيل جزئي من فاتورة آجلة','خالد يدفع 2,000 على فاتورته',function(){return D.submit(s,'rv',{cust:'C4',mode:'invoice',inv:c3&&c3.id,amount:2000})});
var adv1=run('11. دفعة مقدمة من عميل (الضريبة مغلقة)','سارة تدفع 3,000 على الحساب',function(){return D.submit(s,'rv',{cust:'C3',mode:'account',alloc:'keep',amount:3000})});
s.settings.advVat='incl';
var adv2=run('11ب. دفعة مقدمة مع ضريبة (مفتاح الإعدادات شامل)','مؤسسة الندى تدفع 11,500 شاملة 1,500 ضريبة',function(){return D.submit(s,'rv',{cust:'C2',mode:'account',alloc:'keep',amount:11500})});
var rv2=adv2&&adv2.result&&adv2.result.rv;
var i3o=i3&&i3.invoice;
if(rv2&&i3o)run('11ج. تسوية الدفعة المقدمة على فاتورة المؤسسة','تسوية 11,500 على فاتورة المؤسسة',function(){return V.applyAdvance(s,{rv:rv2.id,inv:i3o.id,amt:0})});
s.settings.advVat='off';
run('11د. فاتورة تستخدم رصيد الدفعة المقدمة وقت الإصدار','سارة تشتري 5 جم عيار 21 بسعر 400 وتسدد من رصيدها',function(){return S.inv.create(s,ad,{cust:'C3',type:'simp',pay:'cash',advAuto:true,date:s.inv.date,time:'12:00:00',lines:[],cat:[{no:'99000021',qty:5,price:400}]})});
// credit note
var i4o=i4&&i4.invoice;
if(i4o)run('12. إشعار دائن (مرتجع) على فاتورة الشركة','إرجاع السطر الأول من فاتورة الأفق',function(){return S.inv.createCreditNote(s,ad,{inv:i4o.id,reason:S.inv.REASONS[0],date:s.inv.date,time:'14:00:00',lines:[0]})});
// payments
run('13. سداد مورد أجنبي (دولار)','سداد فاتورة Antwerp Diamonds كاملة',function(){var p=PO.st(s).list.filter(function(x){return x.supplier==='Antwerp Diamonds'})[0];return D.submit(s,'pv',{kind:'supplier',supplier:'Antwerp Diamonds',mode:'invoice',po:p&&p.id,cur:'USD',amount:0})});
run('13ب. سداد مورد الفضة الأجنبي','Dubai Silver كامل',function(){var p=PO.st(s).list.filter(function(x){return x.supplier==='Dubai Silver'})[0];return D.submit(s,'pv',{kind:'supplier',supplier:'Dubai Silver',mode:'invoice',po:p&&p.id,amount:0})});// ===== R22: عملاء وموردون وحسابات بنكية وقطع من الأسماء المختلقة =====
s.inv.custSeq = Math.max(s.inv.custSeq || 0, 4);
function addS(n, o) { if (PT.sync(s).some(function (x) { return x.name === n; })) return; var r = PT.addSup(s, Object.assign({ name: n }, o)); if (r.error) bugs.push('مورد ' + n + ': ' + r.error); }
function addC(n, o) { if (s.inv.customers.some(function (x) { return x.name === n; })) return; var r = PT.addCust(s, Object.assign({ name: n }, o)); if (r.error) bugs.push('عميل ' + n + ': ' + r.error); return r.rec; }
run('14. إضافة موردين (تجريبيين)', 'موردون محليون وأجانب بأرقام جوال ودولة', function () {
  addS('مؤسسة الحرمين لسبائك الذهب', { phone: '0126001001', country: 'السعودية', vat: '300111222200003', addr: 'جدة - حي البلد' });
  addS('ورشة النور لسبك الذهب', { phone: '0126002002', country: 'السعودية', addr: 'جدة - الكيلو 7' });
  addS('Istanbul Gold Trading', { phone: '+902125550101', country: 'تركيا' });
  addS('HK Diamonds Ltd', { phone: '+85225550123', country: 'هونغ كونغ' });
  return {};
});
var cNora = null, cKhaled = null;
run('15. إضافة عملاء (تجريبيين)', 'أفراد ومؤسسات بحد ائتمان', function () {
  addC('مجوهرات الأصالة', { phone: '0125551001', vat: '300222333300003', addr: 'جدة - شارع التحلية', limit: 200000 });
  addC('مؤسسة بيت الذهب التجارية', { phone: '0125551002', vat: '300333444400003', addr: 'مكة المكرمة', limit: 150000 });
  cNora = addC('نورة المطيري', { phone: '0555551003' }); cKhaled = addC('عبدالله القحطاني', { phone: '0555551004' });
  return {};
});
run('16. حسابات الخزينة والبنوك', 'بنك الأهلي (مشتريات) وصندوق المعرض برصيد افتتاحي', function () {
  var a = D.submit(s, 'tracct', { name: 'البنك الأهلي: حساب المشتريات', type: 'bank', iban: 'SA0310000000000000000001', opening: 300000, date: s.inv.date }); if (a.error) return a;
  return D.submit(s, 'tracct', { name: 'صندوق معرض الحمراء', type: 'cash', iban: '', opening: 25000, date: s.inv.date });
});
var tAcc = TR.accOpts(s).map(function (o) { return o[0]; }); var BK = tAcc.filter(function (x) { return /^B/.test(x); }), CASH = tAcc.filter(function (x) { return /^T/.test(x); });
run('17. تحويل من الصندوق إلى البنك', 'تحويل 20,000 من الصندوق الرئيسي إلى بنك الراجحي', function () { return D.submit(s, 'trxf', { acct: CASH[0], to: BK[0], amount: 20000, note: 'إيداع نقدي' }); });
run('17ب. تحويل بين البنكين', 'تحويل 50,000 من الأهلي (مشتريات) إلى الراجحي', function () { return D.submit(s, 'trxf', { acct: BK[BK.length - 1], to: BK[0], amount: 50000, note: 'تغذية الحساب الجاري' }); });
run('17ج. سند صرف خزينة (مصروف بضريبة)', 'كهرباء المعرض 1,150 شاملة 15% من بنك الراجحي', function () { return D.submit(s, 'trpv', { acct: BK[0], counter: '5201', amount: 1150, vat: true, party: 'شركة الكهرباء', note: 'فاتورة الشهر' }); });
run('17د. سند قبض خزينة', 'استلام 2,000 في صندوق المعرض مقابل حساب 3101', function () { return D.submit(s, 'trrv', { acct: CASH[CASH.length - 1], counter: '3101', amount: 2000, party: 'مالك المنشأة', note: 'إيداع من المالك' }); });
// أمر شراء ذهب محلي بشرط آجل ودفع من بنك
var poC = run('18. أمر شراء ذهب محلي بشرط آجل (بدون مدة)', 'من مؤسسة الحرمين، عيار 21، 200 جم بسعر 432، اختيار بنك الأهلي', function () { return PO.create(s, { supplier: 'مؤسسة الحرمين لسبائك الذهب', kind: 'gold', origin: 'local', terms: 'credit', bank: BK[BK.length - 1], lines: [{ karat: '21', qty: 200, price: 432 }] }); });
var poCid = poC && poC.po ? poC.po.id : null;
if (poCid) run('18ب. استلام وفاتورة الأمر الآجل', 'ترحيل الأمر', function () { return PO.post(s, m, { po: poCid, invNo: 'HR-1001' }); });
if (poCid) run('18ج. سداد جزئي للمورد من بنك الأهلي', 'سداد 50,000 بسند SP من حساب مختار', function () { return D.submit(s, 'sp', { supplier: 'مؤسسة الحرمين لسبائك الذهب', mode: 'invoice', po: poCid, amount: 50000, bank: BK[BK.length - 1] }); });
if (poCid) run('18د. سداد دفعة على الحساب للمورد', 'دفعة مقطوعة 20,000 توزّع على الأقدم', function () { return D.submit(s, 'sp', { supplier: 'مؤسسة الحرمين لسبائك الذهب', mode: 'account', method: 'oldest', amount: 20000, bank: BK[0] }); });
// أمر شراء أجنبي مع دفعة مقدمة وتكلفة واصلة بضريبة اختيارية
var poF = run('19. أمر شراء ذهب أجنبي بالدولار', 'من Istanbul Gold Trading: عيار 24، 150 جم بسعر 80 دولار للجرام (3.75)', function () { return PO.create(s, { supplier: 'Istanbul Gold Trading', kind: 'gold', origin: 'foreign', currency: 'USD', rate: 3.75, terms: 'credit', lines: [{ karat: '24', qty: 150, price: 80 }] }); });
var poFid = poF && poF.po ? poF.po.id : null;
if (poFid) run('19ب. دفعة مقدمة بالدولار', '3,000 دولار بسعر 3.76 من بنك الراجحي', function () { return D.submit(s, 'poadv', { po: poFid, fc: 3000, rate: 3.76, bank: BK[0] }); });
if (poFid) run('19ج. استلام وفاتورة بسعر الصرف 3.74', 'ترحيل الأمر الأجنبي (تسوية الدفعة المقدمة)', function () { return PO.post(s, m, { po: poFid, invNo: 'IST-77', rate: 3.74 }); });
var shp = null; try { shp = S.lc.shipments(s).filter(function (x) { return x.po.id === poFid; })[0]; } catch (e) {}
if (shp) run('19د. تكلفة واصلة: جمارك وتخليص بضريبة مدخلات اختيارية', 'جمارك 600، تخليص 900 + ضريبة 135، أخرى 300 + ضريبة 45، من بنك الأهلي', function () { return S.lc.post(s, { pi: shp.id, duty: 600, broker: 900, brokerVat: 135, other: 300, otherVat: 45, pay: 'cash', bank: BK[BK.length - 1] }); });
if (poFid) run('19هـ. سداد جزئي للمورد الأجنبي بالدولار', '4,000 دولار بسعر 3.80 (فرق عملة)', function () { return D.submit(s, 'sp', { supplier: 'Istanbul Gold Trading', mode: 'invoice', po: poFid, amount: 4000, rate: 3.8, bank: BK[0] }); });
// أمر آجل للأحجار من هونغ كونغ
run('20. أحجار من HK Diamonds', 'ألماس 6 قيراط بسعر 280 دولار للقيراط، آجل', function () { return PO.create(s, { supplier: 'HK Diamonds Ltd', kind: 'stones', origin: 'foreign', currency: 'USD', rate: 3.75, terms: 'credit', lines: [{ desc: 'ألماس VS', karat: '', qty: 6, price: 280, stoneType: 'ألماس' }] }); });
// مصروف بضريبة اختيارية
run('21. مصروف بضريبة مدخلات اختيارية', 'صيانة آلات 800 + ضريبة 120 من بنك الراجحي', function () { return D.submit(s, 'pv', { kind: 'expense', desc: 'صيانة آلات السبك', amount: 800, vat: 120, bank: BK[0] }); });
// مبيعات لعملاء جدد وتحصيل في بنك
var invN = run('22. بيع آجل لمجوهرات الأصالة', '40 جم عيار 21 بسعر 405', function () { var cc = s.inv.customers.filter(function (x) { return x.name === 'مجوهرات الأصالة'; })[0]; return S.inv.create(s, ad, { cust: cc.id, type: 'std', pay: 'credit', date: s.inv.date, time: '12:00:00', lines: [], cat: [{ no: '99000021', qty: 40, price: 405 }] }); });
if (invN && invN.invoice) run('22ب. تحصيل جزئي في البنك', 'تحصيل 8,000 من بنك الراجحي', function () { var cc = s.inv.customers.filter(function (x) { return x.name === 'مجوهرات الأصالة'; })[0]; return D.submit(s, 'rv', { cust: cc.id, mode: 'invoice', inv: invN.invoice.id, amount: 8000, bank: BK[0] }); });
run('22ج. بيع نقدي لنورة المطيري', '12 جم عيار 18 بسعر 346 (مبسطة)', function () { return S.inv.create(s, ad, { cust: cNora ? cNora.id : 'C3', type: 'simp', pay: 'cash', date: s.inv.date, time: '12:30:00', lines: [], cat: [{ no: '99000018', qty: 12, price: 346 }], bank: CASH[CASH.length - 1] }); });
// قطع جديدة
var pcs = [['RG-801', 'خاتم سوليتير ألماس', 18, 6.2, 0.45, 4200], ['RG-802', 'سوار ذهب إيطالي', 21, 14.5, 0, 6900], ['RG-803', 'طقم زفاف (عقد وحلق)', 18, 22, 1.1, 15800]];
pcs.forEach(function (p) { var r = run('23. استلام قطعة ' + p[0], p[1] + ' عيار ' + p[2] + ' وزن ' + p[3] + ' جم', function () { return D.submit(s, 'dmrecv', { ptype: 'dis', via: 'treasury', barcode: p[0], desc: p[1], branch: 'المنار - جدة', karat: p[2], weight: p[3], stones: p[4] > 0 ? [{ type: 'ألماس', carats: p[4], value: Math.round(p[5] * 0.4) }] : [{ type: 'بلا أحجار', carats: 0, value: 0 }], cost: p[5] }); }); });
run('23ب. صب 100 جم عيار 24 إلى عيار 18', 'سبيكة نحاس مضافة 33.333 جم، الناتج الفعلي 133.20 جم (فاقد ضمن السماح)', function () { return D.submit(s, 'cast', { lines: [{ karat: 24, grams: 100 }], target: 18, actual: 133.2, alloyKind: 'cu', branch: 'المنار - جدة', note: 'صب تجريبي' }); });
run('23ج. صب خامات 24 و21 إلى عيار 18', '50 جم عيار 24 + 40 جم عيار 21، فاقد أعلى من السماح', function () { return D.submit(s, 'cast', { lines: [{ karat: 24, grams: 50 }, { karat: 21, grams: 40 }], target: 18, actual: 108.6, alloyKind: 'mix', branch: '', note: 'فاقد مرتفع' }); });
run('24. جرد مخزون الذهب عيار 18', 'جرد بنقص 0.3 جم', function () { var o = {}; o[18] = ad.stock(s, 18).grams - 0.3; o['18'] = o[18]; return D.submit(s, 'sc', { counts: o, date: s.inv.date, note: 'جرد تجريبي' }); });
// عكس عملية
run('25. عكس سند صرف الخزينة (كهرباء)', 'عكس بقيد عكسي', function () { var r = TR.st(s).recs.filter(function (x) { return x.kind === 'P' && !x.reversed; })[0]; return r ? TR.reverse(s, r.id) : { error: 'لا يوجد سند للعكس' }; });
// مراجعة التقارير: كشوف وتقارير تُحسب بلا أخطاء
run('26. فحص كشف حساب المورد بالريال والدولار', 'Istanbul Gold Trading', function () { var q = PO.statementFx(s, 'Istanbul Gold Trading', 'USD', '', ''); return q.rows.length ? {} : { error: 'كشف بلا حركات' }; });
s.settings.draftMode = oldMode || 'direct';
var TB = acc.trialBalance(s.book);
return { steps: steps.map(function (x) { return { op: x.op, doc: x.doc, err: x.err, njes: x.njes }; }), bugs: bugs, tb: { d: TB.totD, c: TB.totC } };
} };
})();
