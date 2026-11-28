window.__e=[];window.addEventListener("error",function(e){__e.push(e.message)});
function T(n){var b=[].slice.call(document.querySelectorAll("button")).filter(function(x){return x.textContent.trim()===n})[0];if(b)b.click();return !!b}
function SEL(l,v){var ls=[].slice.call(document.querySelectorAll("label")).filter(function(x){return x.textContent.indexOf(l)>=0});var s=ls.length&&ls[0].querySelector("select");if(!s)return "NOSEL "+l;s.value=v;s.dispatchEvent(new Event("change"));return "ok"}
setTimeout(function(){var S=window.Sim,o=[];try{var s=S.stateOf();s.settings.draftMode='direct';var c=s.inv.customers[1];S.ops.v.receipt(s,{cust:c.id,mode:'account',alloc:'keep',amount:500});
o.push(T("فاتورة المبيعات"));o.push(SEL("العميل",c.id));o.push(SEL("طريقة السداد","adv"));
o.push("note "+(document.body.textContent.indexOf('رصيد الدفعة المقدمة المتاح للعميل')>=0));
o.push("opts "+[].slice.call(document.querySelectorAll("label")).filter(function(x){return x.textContent.indexOf("طريقة السداد")>=0})[0].querySelectorAll("option").length);
o.push("field "+(document.body.textContent.indexOf('المبلغ المستخدم من الدفعة المقدمة')>=0));
o.push(T("كشف حساب العميل")||T("السندات والعملاء"));
}catch(e){o.push("EXC "+e.message)}o.push("errs "+__e.join(";"));document.getElementById("res").textContent=o.join(" | ")},500);
