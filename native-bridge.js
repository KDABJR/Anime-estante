'use strict';
(()=>{
 if(!/AnimeEstanteAndroid\/2\.16/.test(navigator.userAgent)||window.chrome?.webview)return;
 let port=null;const outbox=[],listeners=[];
 window.chrome=window.chrome||{};
 window.chrome.webview={
  postMessage(message){
   if(message?.type==='openWatch')message={...message,bindingFingerprint:typeof watchingItem!=='undefined'&&watchingItem&&typeof watchFingerprint==='function'?watchFingerprint(watchingItem):'',primarySearch:typeof watchingItem!=='undefined'&&watchingItem?watchSearchTitle(watchingItem):'',reserveSearch:typeof watchingItem!=='undefined'&&watchingItem?(watchingItem.Title||'').replace(/\s+1$/,''):''};
   const text=JSON.stringify(message);if(port)port.postMessage(text);else outbox.push(text);
  },
  addEventListener(type,callback){if(type==='message')listeners.push(callback);}
 };
 window.addEventListener('message',event=>{
  if(event.data!=='anime-estante-native-port'||!event.ports?.[0]||port)return;
  port=event.ports[0];port.onmessage=message=>{
   let data;try{data=JSON.parse(message.data);}catch{return;}
   for(const callback of listeners)callback({data});
  };port.start();for(const text of outbox.splice(0))port.postMessage(text);
 });
})();
