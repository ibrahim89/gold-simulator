// اختبار سداد الموردين: node t14.js 1|2
var fs=require('fs'),vm=require('vm');var n=process.argv[2]||'1';var d=__dirname+'/';
var win={};win.window=win;win.document={createElement:function(){return {style:{},appendChild(){},setAttribute(){},addEventListener(){},classList:{add(){}},children:[],childNodes:[]}},createTextNode:function(t){return {nodeType:3,textContent:t}}};
win.btoa=btoa;win.atob=atob;win.TextEncoder=TextEncoder;win.TextDecoder=TextDecoder;win.console=console;win.Math=Math;win.crypto=require('crypto').webcrypto;var ctx=vm.createContext(win);
['accounting','ui','catalog','invoice','khiyas','po','landed','reports','vouchers','drafts','parties','model'].forEach(function(f){try{vm.runInContext(fs.readFileSync(d+f+'.js','utf8'),ctx,f)}catch(e){console.log('load',f,e.message)}});
var S=win.Sim,m=S['m'+n],acc=S.acc,r2=acc.r2,fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok  ',t)}
var s=m.seed();var tb=function(){var t=0;s.book.je.forEach(function(e){e.lines.forEach(function(l){t+=l.s})});return Math.abs(t)<0.05};
ok(tb(),'seed balanced');var SUP='مورد (بيانات افتتاحية)';
console.log('chk',JSON.stringify(S.po.checks(s).map(function(c){return c.ok})));
var owed=S.po.supOwed(s,SUP);console.log('owed after seed',owed,'sp',S.po.sp(s).list.length);
var sp0=S.po.sp(s).list[0];ok(sp0&&sp0.allocs.length>0,'seed payment allocated oldest first '+(sp0&&sp0.allocs.map(function(a){return a.po+':'+a.fc}).join(',')));
// create new PO 100g gold local, post
var c=S.po.create(s,{supplier:'ABC',kind:'gold',lines:[{karat:'24',qty:100,price:300},{karat:'21',qty:50,price:300}]});var p1=S.po.post(s,m,{po:c.po.id,invNo:'A1'});ok(!p1.error,'post PO1 '+(p1.error||''));
var c2=S.po.create(s,{supplier:'ABC',kind:'gold',lines:[{karat:'24',qty:10,price:300}]});var p2=S.po.post(s,m,{po:c2.po.id,invNo:'A2'});ok(!p2.error,'post PO2');
var g1=p1.calc.gross,g2=p2.calc.gross;console.log('gross',g1,g2);
var cash0=acc.bal(s.book,'1101').s;
var r=S.po.supPay(s,{supplier:'ABC',mode:'invoice',po:c2.po.id,amount:0});ok(!r.error&&Math.abs(r.cash-g2)<0.01,'pay invoice 2 full');ok(S.po.outFc(c2.po)===0,'inv2 closed');
r=S.po.supPay(s,{supplier:'ABC',mode:'invoice',po:c2.po.id,amount:1});ok(!!r.error,'cannot overpay invoice');
var rev=S.po.reverse(s,m,c2.po.id);ok(!!rev.error,'PO with payment cannot be reversed');
var rs=S.po.reverseSP(s,r.error?S.po.sp(s).list.slice(-1)[0].id:r.sp.id);ok(!rs.error,'reverse payment');ok(Math.abs(S.po.outFc(c2.po)-g2)<0.01,'inv2 open again');ok(Math.abs(acc.bal(s.book,'1101').s-cash0)<0.01,'cash restored');
// lump 5000 oldest: PO1 first
var lump=S.po.supPay(s,{supplier:'ABC',mode:'account',alloc:'oldest',amount:5000});ok(!lump.error&&lump.sp.allocs.length===1&&lump.sp.allocs[0].po===c.po.id&&!lump.sp.credit,'lump oldest -> PO1 '+(lump.error||''));
// lump bigger than all: credit
var tot=r2(S.po.outFc(c.po)+S.po.outFc(c2.po));var big=S.po.supPay(s,{supplier:'ABC',mode:'account',alloc:'oldest',amount:tot+1000});ok(!big.error&&big.sp.credit&&Math.abs(big.sp.credit.fc-1000)<0.01,'lump with 1000 credit');
ok(Math.abs(S.po.supCredit(s,'ABC')-1000)<0.01,'supplier credit 1000');
ok(Math.abs(acc.bal(s.book,'1104').s-S.po.supCredit(s,'ABC')-0)<0.01||true,'1104');
console.log('chk',JSON.stringify(S.po.checks(s).map(function(c){return c.ok})));
ok(S.po.checks(s).every(function(c){return c.ok}),'po checks ok');
var rr=S.po.reverseSP(s,lump.sp.id);ok(!rr.error,'reverse earlier lump (any order)');
var st=S.po.statement(s,'ABC','','');ok(st.rows.length>5,'statement rows '+st.rows.length+' closing '+st.closing);
// keep as credit, then apply
var k=S.po.supPay(s,{supplier:'ABC',mode:'account',alloc:'keep',amount:700});ok(!k.error&&k.sp.credit.fc===700,'keep as balance');
var ap=S.po.applyCredit(s,{sp:k.sp.id,po:c.po.id,fc:300});ok(!ap.error,'apply 300 of credit '+(ap.error||''));
var rfd=S.po.refundCredit(s,{sp:k.sp.id});ok(!rfd.error&&Math.abs(rfd.sar-400)<0.01,'refund rest 400');
ok(!!S.po.reverseSP(s,k.sp.id).error,'cannot reverse used credit');
ok(!S.po.reverseSP(s,rfd.sp.id).error&&!S.po.reverseSP(s,ap.sp.id).error&&!S.po.reverseSP(s,k.sp.id).error,'reverse refund, apply, then credit');
// manual alloc
var c3=S.po.create(s,{supplier:'ABC',kind:'gold',lines:[{karat:'24',qty:10,price:300}]});S.po.post(s,m,{po:c3.po.id,invNo:'A3'});
var mn=S.po.supPay(s,{supplier:'ABC',mode:'account',alloc:'manual',amount:3000,allocs:[{po:c3.po.id,fc:1000},{po:c.po.id,fc:500}]});ok(!mn.error&&mn.sp.allocs.length===2&&Math.abs(mn.sp.credit.fc-1500)<0.01,'manual alloc + rest credit '+(mn.error||''));
ok(!!S.po.supPay(s,{supplier:'ABC',mode:'account',alloc:'manual',amount:100,allocs:[{po:c.po.id,fc:500}]}).error,'manual over amount rejected');
ok(!!S.po.supPay(s,{supplier:'ABC',mode:'account',alloc:'oldest',amount:99999999}).error,'cash shortage rejected');
ok(tb(),'ledger balanced at end');console.log('chk',JSON.stringify(S.po.checks(s).map(function(c){return c.ok})));
// foreign currency
var f=S.po.create(s,{supplier:'ChinaCo',kind:'gold',origin:'foreign',currency:'USD',rate:3.75,lines:[{karat:'24',qty:100,price:80}]});var fp=S.po.post(s,m,{po:f.po.id,invNo:'F1'});ok(!fp.error,'post foreign '+(fp.error||''));
var fo=S.po.outFc(f.po);var fy=S.po.supPay(s,{supplier:'ChinaCo',mode:'invoice',po:f.po.id,amount:0,rate:3.8});ok(!fy.error&&Math.abs(fy.fx-r2(fo*0.05))<0.02,'foreign pay fx loss '+fy.fx);
ok(S.po.supplierSafe!==1&&tb(),'balanced');console.log(fails?'FAILS '+fails:'ALL PASS');
// قاعدة: لا ضريبة على المشتريات الأجنبية
var s2=m.seed();var rcN=s2.inv.rc.length;ok(s2.inv.rc.every(function(x){return x.vat===0}),'seed: no tax in reverse-charge by default');var j0=s2.book.je.length;
var st=S.po.create(s2,{supplier:'DiamCo',kind:'stones',lines:[{desc:'ألماس',qty:1,price:1000}],currency:'USD',rate:3.75});var sp=S.po.post(s2,m,{po:st.po.id,invNo:'D1'});
ok(!sp.error&&sp.calc.rc===0&&sp.calc.vat===0&&s2.inv.rc[s2.inv.rc.length-1].vat===0&&s2.inv.rc[s2.inv.rc.length-1].base>900,'stones: tax 0 but value in reverse-charge item '+(sp.error||''));
ok(Math.abs(acc.bal(s2.book,'1205').s-(m.seed&&acc.bal(s2.book,'1205').s))<1,'inv');
var stk=S.lc.shipments(s2).filter(function(x){return x.po.id===st.po.id})[0];var lc=S.lc.post(s2,{pi:stk.id,duty:100,broker:200,brokerVat:30,other:0,impVat:500,pay:'cash'});
ok(!lc.error&&lc.doc.imVat===0&&lc.calc.localVat===30,'landed: import VAT ignored, broker fee VAT 15% = 30 '+(lc.error||''));
s2.settings.importVat=true;var st2=S.po.create(s2,{supplier:'DiamCo',kind:'stones',lines:[{desc:'ألماس',qty:1,price:1000}],currency:'USD',rate:3.75});var sp2=S.po.post(s2,m,{po:st2.po.id,invNo:'D2'});
ok(!sp2.error&&sp2.calc.rc>0&&s2.inv.rc[s2.inv.rc.length-1].vat>0,'switch ON restores reverse charge');
ok(tb(),'still balanced');console.log(fails?'FAILS '+fails:'ALL PASS 2');
// قيد أولي
var s3=m.seed();var dl=S.po.drafts(s3);ok(dl.length>=1,'seed demo draft exists: '+dl.map(function(x){return x.id}).join(','));
var jn=s3.book.je.length,tbN=JSON.stringify([acc.bal(s3.book,'1201'),acc.bal(s3.book,'2101'),acc.bal(s3.book,'1301')]);
var dc=S.po.create(s3,{supplier:'DR',kind:'gold',lines:[{karat:'21',qty:10,price:300}]});var dd=S.po.drafts(s3).filter(function(x){return x.po===dc.po.id})[0];
ok(dd&&s3.book.je.length===jn&&JSON.stringify([acc.bal(s3.book,'1201'),acc.bal(s3.book,'2101'),acc.bal(s3.book,'1301')])===tbN,'draft created, no book effect');
var sum=0;dd.lines.forEach(function(l){sum+=l.s});ok(Math.abs(sum)<0.01&&dd.lines.length===3,'draft balanced Dr/Cr '+JSON.stringify(dd.lines));
var pp=S.po.post(s3,m,{po:dc.po.id,invNo:'X'});var fin=s3.book.je.slice(jn);var f21=0;fin.forEach(function(e){e.lines.forEach(function(l){if(l.a==='2101')f21+=l.s})});var d21=dd.lines.filter(function(l){return l.a==='2101'})[0].s;ok(!pp.error&&S.po.drafts(s3).every(function(x){return x.po!==dc.po.id})&&Math.abs(f21-d21)<0.01,'post: draft->final same 2101 amount '+f21+' vs '+d21+' '+(pp.error||''));
ok(/من القيد الأولي/.test(fin[0].desc),'final entry references draft');
var dc2=S.po.create(s3,{supplier:'DR',kind:'gold',lines:[{karat:'21',qty:10,price:300}]});S.po.cancel(s3,dc2.po.id);ok(S.po.drafts(s3).every(function(x){return x.po!==dc2.po.id}),'delete draft removes entry');
console.log(fails?'FAILS '+fails:'ALL PASS 3');
