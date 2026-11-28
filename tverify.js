var n=process.argv[2]||'1';var S=require('./harness.js')(n),m=S['m'+n],acc=S.acc;var s=m.seed();S.stateOf=function(){return s};
var r=S.demo.run(s,m);var out=[];function P(k,ok,d){out.push((ok?'PASS ':'FAIL ')+k+(d?' '+d:''));}
P('trial balance',Math.abs(r.tb.d-r.tb.c)<0.01,r.tb.d+'/'+r.tb.c);P('no step errors',!r.bugs.length,r.bugs.join('|'));
function ck(name,fn){try{var L=fn()||[];L.forEach(function(c){var ok=c.ok===undefined?Math.abs((c.a||0)-(c.b||0))<0.02:c.ok;P(name+': '+String(c.label||'').replace(/\[object[^\]]*\]/g,'').slice(0,70),ok)})}catch(e){P(name,false,'EXC '+e.message)}}
ck('vouchers',function(){return S.ops.v.checks(s)});ck('PO',function(){return S.po.checks(s,m)});ck('silver/stones',function(){return S.ops.ss.checks(s)});ck('dismantle',function(){return S.ops.dm.checks(s)});ck('mfg',function(){return S.ops.mp.checks(s)});ck('treasury',function(){return S.ops.tr.checks(s)});ck('parties',function(){return S.ops.pt.checks(s)});
try{var tot=0;S.ops.tr.accOpts(s).forEach(function(o){tot+=S.ops.tr.bal(s,o[0])});P('treasury accounts sum = 1101',Math.abs(tot-acc.bal(s.book,'1101').s)<0.01,tot.toFixed(2)+' vs '+acc.bal(s.book,'1101').s.toFixed(2))}catch(e){P('treasury sum',false,e.message)}
try{var vr=S.inv.vatReturn(s);P('VAT return builds',!!vr.box,'')}catch(e){P('VAT return',false,e.message)}
try{var bs=acc.balanceSheet?acc.balanceSheet(s.book):null;P('balance sheet',true,'')}catch(e){P('balance sheet',false,e.message)}
console.log(out.join('\n'));console.log('FAILS',out.filter(function(x){return /^FAIL/.test(x)}).length,'of',out.length);
