'use strict';
let watchCloudUser=null,watchCloudGeneration=0;
const watchCloudTasks=new Map(),watchCloudReads=new Map();
function watchIdentity(){
 const user=session?.user?.id||null;if(user===watchCloudUser)return user;
 watchCloudUser=user;watchCloudGeneration++;watchLinkCache={};watchCloudReads.clear();watchLookups.clear();watchQueryTasks.clear();
 if(user)try{const saved=JSON.parse(localStorage.getItem(WATCH_LINK_KEY+':'+user)||'{}');if(saved&&typeof saved==='object'&&!Array.isArray(saved))watchLinkCache=saved;}catch{}
 return user;
}
function persistWatchLinks(){const user=watchIdentity();if(user)try{localStorage.setItem(WATCH_LINK_KEY+':'+user,JSON.stringify(watchLinkCache));}catch{}}
function watchSyncError(error){return /anime_watch_.*(schema cache|does not exist)|Could not find.*anime_watch_/i.test(error.message)?(isAppOwner()?'Para sincronizar os links, execute Assistir-Compartilhado-2.14.sql no Supabase uma vez. Os links locais continuam disponíveis.':'A sincronização de links precisa ser ativada pela @KDAB. Seus links ficam guardados neste aparelho.'):error.message+' O link continua salvo neste aparelho; use Sincronizar links para tentar novamente.';}
const watchOriginalEntry=watchLinkEntry;
watchLinkEntry=function(item,provider='hianime'){watchIdentity();return watchOriginalEntry(item,provider);};
async function saveWatchCloudLink(item,url){
 const user=watchIdentity(),key=item.Id+'|'+watchProvider(url),entry=watchLinkCache[key];if(!user||!entry||entry.url!==url)return;
 const identity=user+'|'+key;const previous=watchCloudTasks.get(identity)||Promise.resolve();
 const task=previous.catch(()=>{}).then(async()=>{
  if(session?.user?.id!==user||watchLinkCache[key]!==entry)return;
  try{
   const result=await shelfRPC('anime_watch_link_set',{p_anime:item.Id,p_provider:watchProvider(url),p_url:url});
   if(session?.user?.id!==user||watchLinkCache[key]!==entry)return;
   entry.shared=result?.shared===true;entry.pending=false;persistWatchLinks();updateWatchLinkEditor(item);
  }catch(error){if(session?.user?.id===user&&watchLinkCache[key]===entry){entry.pending=true;persistWatchLinks();el('watchLinksInfo').textContent=watchSyncError(error);if(active?.Id===item.Id)el('animeWatchLinkInfo').textContent=watchSyncError(error);}}
 });
 watchCloudTasks.set(identity,task);await task;if(watchCloudTasks.get(identity)===task)watchCloudTasks.delete(identity);
}
rememberAnimeLink=function(item,url,method,siteTitle=''){
 if(!watchIdentity()||!bindableWatchUrl(url))return false;
 const provider=watchProvider(url);watchLinkCache[item.Id+'|'+provider]={url:bindableWatchUrl(url),method,siteTitle,fingerprint:watchFingerprint(item),checkedAt:new Date().toISOString(),pending:true};
 persistWatchLinks();updateWatchLinkEditor(item);void saveWatchCloudLink({...item},url);return true;
};
const watchOriginalUpdateEditor=updateWatchLinkEditor;
updateWatchLinkEditor=function(item){watchOriginalUpdateEditor(item);if(active?.Id!==item.Id)return;const entry=watchLinkEntry(item,el('animeWatchProvider').value||'hianime');if(entry)el('animeWatchLinkInfo').textContent=entry.pending?'Link salvo neste aparelho · sincronização pendente.':(entry.shared?'Link disponível para todas as contas.':'Link sincronizado entre seus aparelhos.')+(entry.siteTitle?' · '+entry.siteTitle:'');};
async function loadWatchCloudLinks(list,force=false){
 const user=watchIdentity(),generation=watchCloudGeneration;if(!user)return;
 const unique=[...new Map(list.filter(item=>item?.Id&&item.Format!=='OVA').map(item=>[item.Id,item])).values()];
 const pending=unique.filter(item=>force||Date.now()-(watchCloudReads.get(item.Id)||0)>60000);
 for(let start=0;start<pending.length;start+=100){
  if(session?.user?.id!==user||generation!==watchCloudGeneration)return;const batch=pending.slice(start,start+100);
  try{
   const rows=await shelfRPC('anime_watch_links_get',{p_animes:batch.map(item=>item.Id)});
   if(session?.user?.id!==user||generation!==watchCloudGeneration)return;
   for(const item of batch){
    for(const provider of ['hianime','animesdigital']){
     const key=item.Id+'|'+provider;if(watchLinkCache[key]?.pending)continue;
     const row=rows.find(row=>row.anime_id===item.Id&&row.provider===provider&&bindableWatchUrl(row.url)&&watchProvider(row.url)===provider);
     if(row)watchLinkCache[key]={url:row.url,method:'cloud',fingerprint:watchFingerprint(item),checkedAt:row.updated_at,shared:row.shared===true,pending:false};else delete watchLinkCache[key];
    }watchCloudReads.set(item.Id,Date.now());updateWatchLinkEditor(item);
   }persistWatchLinks();
  }catch(error){if(session?.user?.id===user){el('watchLinksInfo').textContent=watchSyncError(error);for(const item of batch)watchCloudReads.set(item.Id,Date.now());}return;}
 }
}
async function syncAllWatchLinks(){
 const user=watchIdentity();if(!user)return;el('syncWatchLinks').disabled=true;
 try{for(const item of items){if(session?.user?.id!==user)break;for(const provider of ['hianime','animesdigital']){const entry=watchLinkEntry(item,provider);if(entry?.pending)await saveWatchCloudLink(item,entry.url);}}await loadWatchCloudLinks(items,true);render();}
 finally{el('syncWatchLinks').disabled=false;}
}
const watchOriginalFindAll=findAllWatchLinks;
findAllWatchLinks=async function(){await loadWatchCloudLinks(items);return watchOriginalFindAll();};
el('syncWatchLinks').addEventListener('click',syncAllWatchLinks);
el('logout').addEventListener('click',()=>{watchCloudUser=null;watchCloudGeneration++;watchLinkCache={};watchCloudReads.clear();});
