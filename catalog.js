/*
 * catalog.js: كتالوج الأصناف (Item Master) المحمّل من ملف المستخدم.
 * كل صنف: no رقم الصنف، en/ar الوصف، type (labor أجور تصنيع | gold ذهب | silver فضة)، karat العيار،
 * basis (piece بالقطعة | gram بالجرام)، w وزن القطعة بالجرام، priced طريقة التسعير (rate = الوزن × سعر الجرام الحالي، fixed = سعر ثابت للقطعة)، rateKey مفتاح سعر الجرام، price السعر الثابت (قبل الضريبة)، vatIncl السعر شامل الضريبة،
 * vat (std 15% دائما | karat حسب العيار: 24 صفر وغيره 15% | none بدون ضريبة)، rev حساب الإيراد، flag ملاحظة بانتظار تأكيد.
 * أسعار الذهب والفضة لا تُكتب هنا: تُحسب من سعر الجرام الحالي (rates) وتُعدَّل من الشاشة. كود مفتوح المصدر وحر الاستخدام والتعديل.
 */
(function () {
    'use strict';
    window.Sim = window.Sim || {};
    // أسعار الجرام الافتراضية (تُعدَّل من الشاشة): أسعار السوق السعودي للمعدن الخام بتاريخ 28/11/2026 (المرجع alkhaleejlive.com): عيار 24 = 440.02، 22 = 403.39، 21 = 385.06، 18 = 330.05 ريال. فضة 999 = 6.5 (1 كجم = 6,500)
    window.Sim.catalog = { RATES: { '24': 440.02, '22': 403.39, '21': 385.06, '18': 330.05, ag: 6.5 }, ITEMS: [
        {"no":"99000018","en":"18 Carat Gold","ar":"مشغولات ذهبية عيار 18","cls":1010,"price":0,"uom":"GRM","type":"gold","vat":"karat","karat":18,"basis":"gram","w":0,"rev":"4102","priced":"rate","rateKey":"18","flag":"سعر جرام عيار 18 غير موجود في الملف: افتراضيا 530، عدّله من لوحة أسعار الجرام"},
        {"no":"99000021","en":"21 Carat Gold","ar":"مشغولات ذهبية عيار 21","cls":1010,"price":0,"uom":"GRM","type":"gold","vat":"karat","karat":21,"basis":"gram","w":0,"rev":"4102","priced":"rate","rateKey":"21"},
        {"no":"99000022","en":"22 Carat Gold","ar":"مشغولات ذهبية عيار 22","cls":1010,"price":0,"uom":"GRM","type":"gold","vat":"karat","karat":22,"basis":"gram","w":0,"rev":"4102","priced":"rate","rateKey":"22"},
        {"no":"99000024","en":"24 Carat Gold Bullion","ar":"سبائك ذهب عيار 24","cls":1024,"price":0,"uom":"GRM","type":"gold","vat":"karat","karat":24,"basis":"gram","w":0,"rev":"4101","priced":"rate","rateKey":"24"},
        {"no":"99000015","en":"Gold Manufactring & Casting fees","ar":"أجور تصنيع وصب ذهب للعملاء","cls":97001,"price":0.0001,"uom":"PCS","type":"labor","vat":"std","karat":0,"w":0,"basis":"piece","rev":"4102","priced":"fixed","flag":"سعر مؤقت في الملف (0.0001)، عدّله قبل الاستخدام"},
        {"no":"99000025","en":"999 Silver Alloy","ar":"سبائك فضة عيار 999","cls":999,"price":0,"uom":"GRM","type":"silver","basis":"gram","karat":0,"w":0,"rev":"4102","vat":"none","purity":999,"priced":"rate","rateKey":"ag"},
        {"no":"150250","en":"Gold Manufactring & Casting fees","ar":"أجور تصنيع سبيكة 250 جرام عيار 24","cls":97001,"price":65,"uom":"PCS","type":"labor","vat":"std","karat":24,"w":250,"basis":"piece","rev":"4101","priced":"fixed"},
        {"no":"150116","en":"Gold Manufactring & Casting fees","ar":"أجور تصنيع سبيكة 116.6 جرام عيار 24","cls":97001,"price":30,"uom":"PCS","type":"labor","vat":"std","karat":24,"w":116.6,"basis":"piece","rev":"4101","priced":"fixed"},
        {"no":"150100","en":"Gold Manufactring & Casting fees","ar":"أجور تصنيع سبيكة 100 جرام عيار 24","cls":97001,"price":30,"uom":"PCS","type":"labor","vat":"std","karat":24,"w":100,"basis":"piece","rev":"4101","priced":"fixed"},
        {"no":"15058","en":"Gold Manufactring & Casting fees","ar":"أجور تصنيع سبيكة 58.3 جرام عيار 24","cls":97001,"price":25,"uom":"PCS","type":"labor","vat":"std","karat":24,"w":58.3,"basis":"piece","rev":"4101","priced":"fixed"},
        {"no":"15050","en":"Gold Manufactring & Casting fees","ar":"أجور تصنيع سبيكة 50 جرام عيار 24","cls":97001,"price":25,"uom":"PCS","type":"labor","vat":"std","karat":24,"w":50,"basis":"piece","rev":"4101","priced":"fixed"},
        {"no":"15031","en":"Gold Manufactring & Casting fees","ar":"أجور تصنيع سبيكة 31.1 جرام عيار 24","cls":97001,"price":25,"uom":"PCS","type":"labor","vat":"std","karat":24,"w":31.1,"basis":"piece","rev":"4101","priced":"fixed"},
        {"no":"15023","en":"Gold Manufactring & Casting fees","ar":"أجور تصنيع سبيكة 23.32 جرام عيار 24","cls":97001,"price":20,"uom":"PCS","type":"labor","vat":"std","karat":24,"w":23.32,"basis":"piece","rev":"4101","priced":"fixed"},
        {"no":"15020","en":"Gold Manufactring & Casting fees","ar":"أجور تصنيع سبيكة 20 جرام عيار 24","cls":97001,"price":20,"uom":"PCS","type":"labor","vat":"std","karat":24,"w":20,"basis":"piece","rev":"4101","priced":"fixed"},
        {"no":"15015","en":"Gold Manufactring & Casting fees","ar":"أجور تصنيع سبيكة 15.55 جرام عيار 24","cls":97001,"price":20,"uom":"PCS","type":"labor","vat":"std","karat":24,"w":15.55,"basis":"piece","rev":"4101","priced":"fixed"},
        {"no":"15011","en":"Gold Manufactring & Casting fees","ar":"أجور تصنيع سبيكة 11.66 جرام عيار 24","cls":97001,"price":15,"uom":"PCS","type":"labor","vat":"std","karat":24,"w":11.66,"basis":"piece","rev":"4101","priced":"fixed"},
        {"no":"15010","en":"Gold Manufactring & Casting fees","ar":"أجور تصنيع سبيكة 10 جرام عيار 24","cls":97001,"price":15,"uom":"PCS","type":"labor","vat":"std","karat":24,"w":10,"basis":"piece","rev":"4101","priced":"fixed"},
        {"no":"1505","en":"Gold Manufactring & Casting fees","ar":"أجور تصنيع سبيكة 5 جرام عيار 24","cls":97001,"price":10,"uom":"PCS","type":"labor","vat":"std","karat":24,"w":5,"basis":"piece","rev":"4101","priced":"fixed"},
        {"no":"1502","en":"Gold Manufactring & Casting fees","ar":"أجور تصنيع سبيكة 2.5 جرام عيار 24","cls":97001,"price":5,"uom":"PCS","type":"labor","vat":"std","karat":24,"w":2.5,"basis":"piece","rev":"4101","priced":"fixed"},
        {"no":"1501","en":"Gold Manufactring & Casting fees","ar":"أجور تصنيع سبيكة 1 جرام عيار 24","cls":97001,"price":5,"uom":"PCS","type":"labor","vat":"std","karat":24,"w":1,"basis":"piece","rev":"4101","priced":"fixed"},
        {"no":"1502208","en":"Gold Manufactring & Casting fees","ar":"أجور تصنيع سعودى 8 جرام عيار 22","cls":97001,"price":5,"uom":"PCS","type":"labor","vat":"std","karat":22,"w":8,"basis":"piece","rev":"4101","priced":"fixed"},
        {"no":"1502204","en":"Gold Manufactring & Casting fees","ar":"أجور تصنيع نصف سعودى 4 جرام عيار 22","cls":97001,"price":5,"uom":"PCS","type":"labor","vat":"std","karat":22,"w":4,"basis":"piece","rev":"4101","priced":"fixed"},
        {"no":"1502202","en":"Gold Manufactring & Casting fees","ar":"أجور تصنيع ربع سعودى 2جرام جورج22","cls":97001,"price":5,"uom":"PCS","type":"labor","vat":"std","karat":22,"w":2,"basis":"piece","rev":"4101","priced":"fixed"},
        {"no":"1502108","en":"Gold Manufactring & Casting fees","ar":"أجور تصنيع جورج 8 جرام عيار 21","cls":97001,"price":5,"uom":"PCS","type":"labor","vat":"std","karat":21,"w":8,"basis":"piece","rev":"4101","priced":"fixed"},
        {"no":"1502104","en":"Gold Manufactring & Casting fees","ar":"أجور تصنيع نصف جورج 4جرام عيار 21","cls":97001,"price":5,"uom":"PCS","type":"labor","vat":"std","karat":21,"w":4,"basis":"piece","rev":"4101","priced":"fixed"},
        {"no":"1502102","en":"Gold Manufactring & Casting fees","ar":"أجور تصنيع ربع جورج 2 جرام عيار 21","cls":97001,"price":5,"uom":"PCS","type":"labor","vat":"std","karat":21,"w":2,"basis":"piece","rev":"4101","priced":"fixed"},
        {"no":"1500000","en":"Gold Manufactring & Casting fees","ar":"أجور تصنيع ميداليات ومدة و عثمانلى","cls":97001,"price":5,"uom":"PCS","type":"labor","vat":"std","karat":0,"w":0,"basis":"piece","rev":"4102","priced":"fixed"},
        {"no":"2401000","en":"24 Carat Gold Bullion","ar":"سبيكة 1 كيلو عيار 24","cls":1024,"price":0,"uom":"PCS","type":"gold","vat":"karat","karat":24,"basis":"piece","w":1000,"rev":"4101","priced":"rate","rateKey":"24"},
        {"no":"240250","en":"24 Carat Gold Bullion","ar":"سبيكة 250 جرام عيار 24","cls":1024,"price":0,"uom":"PCS","type":"gold","vat":"karat","karat":24,"basis":"piece","w":250,"rev":"4101","priced":"rate","rateKey":"24"},
        {"no":"240116","en":"24 Carat Gold Bullion","ar":"سبيكة 116.6 جرام عيار 24","cls":1024,"price":0,"uom":"PCS","type":"gold","vat":"karat","karat":24,"basis":"piece","w":116.6,"rev":"4101","priced":"rate","rateKey":"24"},
        {"no":"240100","en":"24 Carat Gold Bullion","ar":"سبيكة 100 جرام عيار 24","cls":1024,"price":0,"uom":"PCS","type":"gold","vat":"karat","karat":24,"basis":"piece","w":100,"rev":"4101","priced":"rate","rateKey":"24"},
        {"no":"24058","en":"24 Carat Gold Bullion","ar":"سبيكة 58.3 جرام عيار 24","cls":1024,"price":0,"uom":"PCS","type":"gold","vat":"karat","karat":24,"basis":"piece","w":58.3,"rev":"4101","priced":"rate","rateKey":"24"},
        {"no":"24050","en":"24 Carat Gold Bullion","ar":"سبيكة 50 جرام عيار 24","cls":1024,"price":0,"uom":"PCS","type":"gold","vat":"karat","karat":24,"basis":"piece","w":50,"rev":"4101","priced":"rate","rateKey":"24"},
        {"no":"24031","en":"24 Carat Gold Bullion","ar":"سبيكة 31.1 جرام عيار 24","cls":1024,"price":0,"uom":"PCS","type":"gold","vat":"karat","karat":24,"basis":"piece","w":31.1,"rev":"4101","priced":"rate","rateKey":"24"},
        {"no":"24023","en":"24 Carat Gold Bullion","ar":"سبيكة 23.32 جرام عيار 24","cls":1024,"price":0,"uom":"PCS","type":"gold","vat":"karat","karat":24,"basis":"piece","w":23.32,"rev":"4101","priced":"rate","rateKey":"24"},
        {"no":"24020","en":"24 Carat Gold Bullion","ar":"سبيكة 20 جرام عيار 24","cls":1024,"price":0,"uom":"PCS","type":"gold","vat":"karat","karat":24,"basis":"piece","w":20,"rev":"4101","priced":"rate","rateKey":"24"},
        {"no":"24015","en":"24 Carat Gold Bullion","ar":"سبيكة 15.55 جرام عيار 24","cls":1024,"price":0,"uom":"PCS","type":"gold","vat":"karat","karat":24,"basis":"piece","w":15.55,"rev":"4101","priced":"rate","rateKey":"24"},
        {"no":"24011","en":"24 Carat Gold Bullion","ar":"سبيكة 11.66 جرام عيار 24","cls":1024,"price":0,"uom":"PCS","type":"gold","vat":"karat","karat":24,"basis":"piece","w":11.66,"rev":"4101","priced":"rate","rateKey":"24"},
        {"no":"24010","en":"24 Carat Gold Bullion","ar":"سبيكة 10 جرام عيار 24","cls":1024,"price":0,"uom":"PCS","type":"gold","vat":"karat","karat":24,"basis":"piece","w":10,"rev":"4101","priced":"rate","rateKey":"24"},
        {"no":"2405","en":"24 Carat Gold Bullion","ar":"سبيكة 5 جرام عيار 24","cls":1024,"price":0,"uom":"PCS","type":"gold","vat":"karat","karat":24,"basis":"piece","w":5,"rev":"4101","priced":"rate","rateKey":"24"},
        {"no":"2402","en":"24 Carat Gold Bullion","ar":"سبيكة 2.5 جرام عيار 24","cls":1024,"price":0,"uom":"PCS","type":"gold","vat":"karat","karat":24,"basis":"piece","w":2.5,"rev":"4101","priced":"rate","rateKey":"24"},
        {"no":"2401","en":"24 Carat Gold Bullion","ar":"سبيكة 1 جرام عيار 24","cls":1024,"price":0,"uom":"PCS","type":"gold","vat":"karat","karat":24,"basis":"piece","w":1,"rev":"4101","priced":"rate","rateKey":"24"},
        {"no":"2208","en":"22 Carat Gold","ar":"سعودى 8 جرام عيار 22","cls":1010,"price":0,"uom":"PCS","type":"gold","vat":"karat","karat":22,"basis":"piece","w":8,"rev":"4101","priced":"rate","rateKey":"22"},
        {"no":"2204","en":"22 Carat Gold","ar":"نصف سعودى 4 جرام عيار 22","cls":1010,"price":0,"uom":"PCS","type":"gold","vat":"karat","karat":22,"basis":"piece","w":4,"rev":"4101","priced":"rate","rateKey":"22"},
        {"no":"2202","en":"22 Carat Gold","ar":"ربع سعودى 2جرام جورج22","cls":1010,"price":0,"uom":"PCS","type":"gold","vat":"karat","karat":22,"basis":"piece","w":2,"rev":"4101","priced":"rate","rateKey":"22"},
        {"no":"2108","en":"21 Carat Gold","ar":"جورج 8 جرام عيار 21","cls":1010,"price":0,"uom":"PCS","type":"gold","vat":"karat","karat":21,"basis":"piece","w":8,"rev":"4101","priced":"rate","rateKey":"21"},
        {"no":"2104","en":"21 Carat Gold","ar":"نصف جورج 4جرام عيار 21","cls":1010,"price":0,"uom":"PCS","type":"gold","vat":"karat","karat":21,"basis":"piece","w":4,"rev":"4101","priced":"rate","rateKey":"21"},
        {"no":"2102","en":"21 Carat Gold","ar":"ربع جورج 2 جرام عيار 21","cls":1010,"price":0,"uom":"PCS","type":"gold","vat":"karat","karat":21,"basis":"piece","w":2,"rev":"4101","priced":"rate","rateKey":"21"},
        {"no":"2501000","en":"1 KG Silver Bar 999","ar":"واحد كيلو فضه عيار 999","cls":1024,"price":0,"uom":"PCS","type":"silver","basis":"piece","karat":0,"w":1000,"rev":"4102","vat":"none","cost":6500,"purity":999,"priced":"rate","rateKey":"ag","ovr":6800},
        {"no":"25011","en":"Riyal Silver Saudi 11.6 Grm 925","ar":"ريال فضة سعودي 11.6 جرام عيار 925","cls":999,"price":116,"uom":"PCS","type":"silver","basis":"piece","karat":0,"w":11.6,"rev":"4102","vat":"std","purity":925,"priced":"fixed","vatIncl":true}
    ] };
})();
