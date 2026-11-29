'use strict';
// Public discovery only. Insertion and permissions belong to the unified importer.
const hiImportRequests=new Map(),hiImportPrefix='hi_'+crypto.randomUUID()+'_';let hiImportSequence=0;
function hiNativeRequest(type,values={}){
 if(!window.chrome?.webview?.postMessage)return Promise.reject(new Error('A consulta ao HiAnime requer o APK ou aplicativo de PC. A importação do catálogo continua disponível.'));
 const requestId=hiImportPrefix+(++hiImportSequence);
 return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{hiImportRequests.delete(requestId);reject(new Error('O HiAnime demorou a responder.'));},45000);hiImportRequests.set(requestId,{resolve,reject,timer});try{window.chrome.webview.postMessage({type,requestId,...values});}catch(error){clearTimeout(timer);hiImportRequests.delete(requestId);reject(error);}});
}
window.chrome?.webview?.addEventListener('message',event=>{
 const message=event.data;if(!['hiAnimeCatalogPage','hiAnimeImportReady'].includes(message?.type))return;
 const waiting=hiImportRequests.get(message.requestId);if(!waiting)return;clearTimeout(waiting.timer);hiImportRequests.delete(message.requestId);
 if(message.error)waiting.reject(new Error(message.error));else waiting.resolve(message.data||true);
});
function hiProviderAllowed(item){return Number.isInteger(item.malId)&&item.malId>0&&['TV','TV SHORT','TV_SHORT','ONA','MOVIE'].includes(String(item.format).toUpperCase())&&!String(item.rating||'').toLowerCase().includes('hentai')&&!(item.genres||[]).some(genre=>String(genre).toLowerCase()==='hentai');}
function endHiImport(){window.chrome?.webview?.postMessage({type:'endHiAnimeImport'});}
