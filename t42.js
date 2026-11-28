var n=process.argv[2]||'1';var S=require('./harness.js')(n),m=S['m'+n],acc=S.acc,fails=0;function ok(c,t){if(!c){fails++;console.log('FAIL',t)}else console.log('ok',t)}
var s=m.seed();S.stateOf=function(){return s};s.settings.draftMode='direct';
var f=S.po.create(s,{supplier:'ChinaCo',kind:'gold',origin:'foreign',currency:'USD',rate:3.75,lines:[{karat:'24',qty:100,price:80}]});
ok(!f.error,'po created');
var q=S.po.statementFx(s,'ChinaCo','USD','','');ok(Array.isArray(q.rows)&&q.openS===0,'statement runs');
ok(S.po.supCurrencies(s,'ChinaCo').indexOf('USD')>=0,'currencies');
var q2=S.po.statementFx(s,'ChinaCo','USD','2099-01-01','');ok(q2.rows.length===0,'date filter');
process.exit(fails?1:0);
