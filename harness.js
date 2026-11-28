var fs=require('fs'),vm=require('vm');
module.exports=function(n){var d=__dirname+'/';var win={};win.window=win;win.btoa=btoa;win.atob=atob;win.TextEncoder=TextEncoder;win.TextDecoder=TextDecoder;win.console=console;win.Blob=Blob;win.Response=Response;win.DecompressionStream=DecompressionStream;win.Uint8Array=Uint8Array;win.crypto=require('crypto').webcrypto;
win.document={createElement:function(){return {style:{},appendChild(){},setAttribute(){},addEventListener(){},classList:{add(){}},children:[],childNodes:[]}},createTextNode:function(t){return {nodeType:3,textContent:t}}};
var ctx=vm.createContext(win);var html=fs.readFileSync(d+'index.html','utf8');var re=/<script src="([^"]+)"/g,mm;
while((mm=re.exec(html))){try{vm.runInContext(fs.readFileSync(d+mm[1],'utf8'),ctx,mm[1])}catch(e){console.log('load',mm[1],e.message)}}
win.Sim.__win=win;return win.Sim};
