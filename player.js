'use strict';
const SAMPLE_WATCH='https://hianimes.se/watch/kurokos-basketball-episode-1-1dfi3o';
const SAMPLE_RESERVE='https://animesdigital.org/video/a/15689/';
let watchingItem=null,watchOpenVersion=0,watchingProvider='hianime';
function watchProvider(value){
 try{const url=new URL(value);if(url.protocol!=='https:'||url.username||url.password||(url.port&&url.port!=='443'))return null;
  if(url.hostname==='hianimes.se'&&/^\/(?:$|home$|watch\/|details\/|filter$)/.test(url.pathname))return 'hianime';
  if(url.hostname==='animesdigital.org'&&/^\/(?:$|index$|pesquisa\/|anime\/|video\/|filme\/)/.test(url.pathname))return 'animesdigital';
 }catch{}return null;
}
function validWatchUrl(value){
 try{return watchProvider(value)?new URL(value).href:null;}catch{return null;}
}
function bindableWatchUrl(value){const valid=validWatchUrl(value);return valid&&/^\/(watch|details|anime|video|filme)\//.test(new URL(valid).pathname)?valid:null;}
function watchSearchUrl(item,provider){const title=provider==='animesdigital'?(item.Title||'').replace(/\s+1$/,''):watchSearchTitle(item);return provider==='animesdigital'?'https://animesdigital.org/pesquisa/'+encodeURIComponent(title)+'/':'https://hianimes.se/filter?keyword='+encodeURIComponent(title);}
function watchSearchTitle(item){return (item.AlternateTitle||item.Title||'').replace(/\s+1$/,'').trim();}
function loadWatchUrl(value){
 const url=validWatchUrl(value);if(!url){el('watchInfo').textContent='Use uma página https://hianimes.se/watch/… ou a busca do site.';return false;}
 el('watchLink').value=url;const progress=watchProgressState();
 if(!window.chrome?.webview?.postMessage){watchingProvider=watchProvider(url);el('browserWatchProvider').value=watchingProvider;el('browserWatchOpen').href=url;el('watchInfo').textContent='Abra os episódios no site escolhido ou use o app atualizado para assistir aqui dentro.';if(!el('watchDialog').open)el('watchDialog').showModal();return true;}
 watchingProvider=watchProvider(url);
 const sample=watchingItem?.Id==='demo-kuroko-1';
 window.chrome.webview.postMessage({type:'openWatch',url,title:watchingItem?.Title||'Assistir',search:watchingProvider==='animesdigital'?watchingItem?.Title||'':watchSearchTitle(watchingItem||{}),animeId:watchingItem?.Id||'',primaryUrl:sample?SAMPLE_WATCH:watchingItem?watchLinkEntry(watchingItem,'hianime')?.url||'':'',reserveUrl:sample?SAMPLE_RESERVE:watchingItem?watchLinkEntry(watchingItem,'animesdigital')?.url||'':'',...progress});
 el('watchInfo').textContent='Abrindo no visualizador do aplicativo.';return true;
}
async function openWatch(item,sample=false,forceSearch=false,provider='hianime'){
 const version=++watchOpenVersion;watchingItem=item;watchingProvider=provider;watchProgressViewer=session?.user?.id;await loadWatchCloudLinks([item]);if(version!==watchOpenVersion)return;
 if(importing&&!watchLinkEntry(item,provider))forceSearch=true;
 el('watchTitle').textContent=item.Title;el('watchSearch').value=watchSearchTitle(item);
 if(sample||forceSearch||provider==='animesdigital'){if(editor.open)editor.close();loadWatchUrl(sample?(provider==='animesdigital'?SAMPLE_RESERVE:SAMPLE_WATCH):watchLinkEntry(item,provider)?.url||watchSearchUrl(item,provider));return;}
 el('watchAnime').disabled=true;el('animeWatchLinkInfo').textContent='Buscando o link deste anime…';
 try{
  const result=await resolveAnimeWatchLink(item);if(version!==watchOpenVersion)return;
  if(editor.open)editor.close();loadWatchUrl(result.entry?.url||'https://hianimes.se/filter?keyword='+encodeURIComponent(watchSearchTitle(item)));
 }catch(error){if(version===watchOpenVersion){if(editor.open)editor.close();loadWatchUrl('https://hianimes.se/filter?keyword='+encodeURIComponent(watchSearchTitle(item)));el('watchLinksInfo').textContent=error.message+' Você pode escolher o anime no site e confirmar o vínculo.';}}
 finally{el('watchAnime').disabled=false;}
}
function closeWatch(){
 watchOpenVersion++;window.chrome?.webview?.postMessage({type:'closeWatch'});watchingItem=null;
 if(el('watchDialog').open)el('watchDialog').close();
}
el('watchAnime').addEventListener('click',()=>{if(active)openWatch(active,false,false,el('animeWatchProvider').value||'hianime');});

el('watchClose').addEventListener('click',closeWatch);
el('watchDialog').addEventListener('cancel',event=>{event.preventDefault();closeWatch();});
el('watchSearchForm').addEventListener('submit',event=>{event.preventDefault();const title=el('watchSearch').value.trim();if(title)loadWatchUrl(watchSearchUrl({Title:title,AlternateTitle:title},watchingProvider));});
el('watchLinkForm').addEventListener('submit',event=>{
 event.preventDefault();const url=bindableWatchUrl(el('watchLink').value.trim());
 if(!url||!watchingItem){el('watchInfo').textContent='Cole a página do anime ou episódio em um dos dois sites.';return;}
 rememberAnimeLink(watchingItem,url,'manual');loadWatchUrl(url);
});
window.chrome?.webview?.addEventListener('message',event=>{
 if(event.data?.type==='watchClosed'){watchOpenVersion++;watchingItem=null;if(el('watchDialog').open)el('watchDialog').close();if(!watchLinkJob)render();}
 if(event.data?.type==='watchSwitchSource'&&watchingItem&&event.data.animeId===watchingItem.Id&&['hianime','animesdigital'].includes(event.data.provider))openWatch(watchingItem,watchingItem.Id==='demo-kuroko-1',false,event.data.provider);
 if(event.data?.type==='watchLinkConfirmed' && watchingItem && (!event.data.animeId||event.data.animeId===watchingItem.Id)){
  const url=bindableWatchUrl(event.data.url);if(!url)return;
  rememberAnimeLink(watchingItem,url,'manual');
 }
});

el('browserWatchProvider').addEventListener('change',()=>{if(watchingItem)loadWatchUrl(watchLinkEntry(watchingItem,el('browserWatchProvider').value)?.url||watchSearchUrl(watchingItem,el('browserWatchProvider').value));});
const mainOriginalEdit=edit;edit=function(item){mainOriginalEdit(item);el('watchAnime').hidden=!item;if(item){el('animeWatchProvider').disabled=false;el('animeWatchUrl').disabled=false;updateWatchLinkEditor(item);}};
