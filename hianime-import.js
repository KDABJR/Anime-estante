'use strict';
const hiImport={running:false,active:false,userId:null,target:0,attempts:0,stop:false,sources:new Set(),pending:new Map(),sequence:0};
const hiImportPrefix='hi_'+crypto.randomUUID()+'_';
function hiNativeRequest(type,values={}){
 if(!window.chrome?.webview?.postMessage)return Promise.reject(new Error('Atualize o APK ou aplicativo de PC para importar pelo HiAnime.'));
 const requestId=hiImportPrefix+(++hiImport.sequence);
 return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{hiImport.pending.delete(requestId);reject(new Error('O catálogo demorou a responder.'));},45000);hiImport.pending.set(requestId,{resolve,reject,timer});window.chrome.webview.postMessage({type,requestId,...values});});
}
window.chrome?.webview?.addEventListener('message',event=>{
 if(!['hiAnimeCatalogPage','hiAnimeImportReady'].includes(event.data?.type))return;const waiting=hiImport.pending.get(event.data.requestId);if(!waiting)return;
 clearTimeout(waiting.timer);hiImport.pending.delete(event.data.requestId);if(event.data.error)waiting.reject(new Error(event.data.error));else waiting.resolve(event.data.data||true);
});
const hiOriginalAccess=applySharingAccess;
applySharingAccess=function(){hiOriginalAccess();el('hiAnimeImportPanel').hidden=!isAppOwner()||sharingReadonly;};
function hiProviderAllowed(item){return item.malId>0&&String(item.format).toUpperCase()!=='OVA'&&!String(item.rating||'').toLowerCase().includes('hentai')&&!(item.genres||[]).some(genre=>String(genre).toLowerCase()==='hentai');}
async function runHiAnimeImport(){
 if(!isAppOwner()||sharingReadonly||importing||pending||loading||editor.open||hiImport.running)return;
 if(watchLinkJob){el('hiAnimeImportInfo').textContent='Pause a busca de links antes de iniciar a importação.';return;}
 const target=Number(el('hiAnimeImportAmount').value);if(!Number.isInteger(target)||target<100||target>500)return;
 importing=true;hiImport.running=true;hiImport.stop=false;hiImport.target=target;hiImport.attempts=0;hiImport.sources.clear();
 el('hiAnimeImportButton').disabled=true;el('hiAnimeImportAmount').disabled=true;el('hiAnimeImportStop').hidden=false;el('hiAnimeImportWarnings').replaceChildren();
 let added=0,existing=0,blocked=0,errorStreak=0;const seen=new Set(),warnings=[];
 const progress=text=>el('hiAnimeImportInfo').textContent=text;
 try{
  progress('Comparando com a coleção online…');await cloudCollection();await loadImportAliases();hiImport.userId=(await currentUser()).id;
  await hiNativeRequest('beginHiAnimeImport',{amount:String(target),userId:hiImport.userId});hiImport.active=true;
  for(const section of ['airing','completed']){
  for(let page=1;page<=1000&&added<target&&hiImport.attempts<target&&!hiImport.stop;page++){
   progress(added+'/'+target+' novos · consultando HiAnime, '+(section==='completed'?'concluídos':'em lançamento')+', página '+page+'…');
   const batch=await hiNativeRequest('lookupHiAnimePage',{page:String(page),section}),candidates=batch.items.filter(item=>{if(seen.has(item.malId))return false;seen.add(item.malId);if(!hiProviderAllowed(item)){blocked++;return false;}return true;});
   if(candidates.length){
    const data=await catalog(`query($ids:[Int]){Page(page:1,perPage:50){media(type:ANIME,idMal_in:$ids){id idMal format isAdult genres countryOfOrigin title{romaji english native} synonyms episodes coverImage{large}}}}`,{ids:candidates.map(item=>item.malId)});
    const mediaByMal=new Map(data.media.map(media=>[media.idMal,media]));
    for(const candidate of candidates){
     if(hiImport.stop||added>=target||hiImport.attempts>=target)break;const media=mediaByMal.get(candidate.malId);
     if(!media){warnings.push(candidate.title+' — identificação no catálogo não confirmada.');continue;}
     if(media.format==='OVA'||media.isAdult||(media.genres||[]).some(genre=>genre.toLowerCase()==='hentai')){blocked++;continue;}
     if(matchingRow(media,cloudRows)){existing++;continue;}
     progress(added+'/'+target+' novos · '+primaryTitle(media));hiImport.sources.add(mediaSources(media)[0]);
     hiImport.attempts++;const result=await importMediaList([media],()=>{},'HiAnime',true);added+=result.added;existing+=result.existing;warnings.push(...result.failures);
     if(result.added){errorStreak=0;const row=matchingRow(media,cloudRows);if(row){rememberAnimeLink(collectionItem(row),candidate.url,'id',candidate.title);}collectionMutationVersion++;}
     else if(result.failures.length&&++errorStreak>=3)throw new Error('Três títulos seguidos não puderam ser importados.');
    }
   }
   if(page>=batch.totalPages)break;
  }
  }
  progress(added+' adicionados à coleção online como Pendente · '+existing+' existentes ignorados · '+blocked+' OVAs/adultos/hentai ignorados.'+(hiImport.stop?' Importação pausada; os já salvos foram mantidos.':''));
 }catch(error){progress(error.message+' '+added+' anime(s) já foram salvos. Repetir ignora os já existentes.');}
 finally{
  hiImport.active=false;hiImport.running=false;window.chrome?.webview?.postMessage({type:'endHiAnimeImport'});importing=false;
  el('hiAnimeImportButton').disabled=false;el('hiAnimeImportAmount').disabled=false;el('hiAnimeImportStop').hidden=true;
  for(const warning of warnings.slice(0,100)){const li=document.createElement('li');li.textContent=warning;el('hiAnimeImportWarnings').append(li);}
  if(warnings.length>100){const li=document.createElement('li');li.textContent='Mais '+(warnings.length-100)+' aviso(s).';el('hiAnimeImportWarnings').append(li);}
  formatCacheAt=0;lastData='';await load();
 }
}
el('hiAnimeImportButton').addEventListener('click',runHiAnimeImport);
el('hiAnimeImportStop').addEventListener('click',()=>{hiImport.stop=true;el('hiAnimeImportInfo').textContent='Concluindo o título atual e pausando…';});
