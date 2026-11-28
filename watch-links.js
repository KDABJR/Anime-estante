'use strict';
const WATCH_LINK_KEY='anime-estante-player-links';
let watchLinkCache={};
const watchLookups=new Map(),watchNativeRequests=new Map(),watchPublicMeta=new Map(),watchQueryTasks=new Map();
const watchRequestPrefix='links_'+crypto.randomUUID()+'_';
let watchRequestSequence=0,watchLinkJob=false,watchLinkStop=false;
function watchRawSource(item){return (cloudRows.find(row=>row.id===item.Id)?.seasonal_source||item.Source||'').replace(/\/$/,'');}
function watchFingerprint(item){return [item.Title,item.AlternateTitle,item.Format,watchRawSource(item)].map(value=>String(value||'').normalize('NFKC').trim().toLowerCase()).join('|');}
function watchLinkEntry(item,provider='hianime'){const entry=watchLinkCache[item.Id+'|'+provider]||(provider==='hianime'?watchLinkCache[item.Id]:null);return entry&&entry.fingerprint===watchFingerprint(item)&&bindableWatchUrl(entry.url)&&watchProvider(entry.url)===provider?entry:null;}
function rememberAnimeLink(item,url,method,siteTitle=''){
 url=bindableWatchUrl(url);if(!url)return false;
 watchLinkCache[item.Id+'|'+watchProvider(url)]={url,method,siteTitle,fingerprint:watchFingerprint(item),checkedAt:new Date().toISOString()};
 try{localStorage.setItem(WATCH_LINK_KEY,JSON.stringify(watchLinkCache));}catch{el('watchLinksInfo').textContent='Link disponível nesta sessão, mas não foi possível guardá-lo no aparelho.';}
 updateWatchLinkEditor(item);return true;
}
function watchTitleKey(value){return String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[×✕]/g,'x').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');}
function watchRelease(value){
 let text=String(value||'').trim(),season=text.match(/(?:season|temporada)\s*(\d{1,2})\b/i)||text.match(/\b(\d{1,2})(?:st|nd|rd|th)\s+season\b/i),part=text.match(/(?:part|parte|cour)\s*(\d{1,2})\b/i);
 const manual=!season&&!part?text.match(/\S.*\s+(\d{1,2})$/):null;
 const roman=!season&&!part&&!manual?text.match(/\s+(II|III|IV|V|VI|VII|VIII|IX|X)$/):null;
 const romans={II:2,III:3,IV:4,V:5,VI:6,VII:7,VIII:8,IX:9,X:10};
 const number=Number((season||part||manual)?.[1]|| (roman?romans[roman[1]]:1));
 text=text.replace(/\b\d{1,2}(?:st|nd|rd|th)\s+season\b/ig,'').replace(/\b(?:season|temporada|part|parte|cour)\s*\d{1,2}\b/ig,'');
 if(manual)text=text.replace(/\s+\d{1,2}$/,'');if(roman)text=text.replace(/\s+(II|III|IV|V|VI|VII|VIII|IX|X)$/,'');
 return {number,explicit:!!(season||part||manual||roman),season:season?Number(season[1]):null,part:part?Number(part[1]):null,base:watchTitleKey(text)};
}
function watchDescriptor(names){return names.map(watchRelease).find(value=>value.explicit)||watchRelease(names[0]);}
function watchFormatAllowed(item,candidate){
 if(item.Format==='OVA')return false;
 const type=String(candidate.format||'').toUpperCase().replace(/[ _-]/g,'');
 if(type==='OVA')return false;
 if(item.Format==='MOVIE')return type==='MOVIE';
 if(type==='MOVIE'&&item.Format&&item.Format!=='MOVIE')return false;
 if(item.Format==='SPECIAL')return type==='SPECIAL';
 if(['TV','TV_SHORT','ONA'].includes(item.Format)&&['SPECIAL','MUSIC'].includes(type))return false;
 return true;
}
function chooseWatchCandidate(item,meta,candidates){
 const targetNames=[item.Title,item.AlternateTitle,...(meta?.names||[])].filter(Boolean),target=watchDescriptor([item.Title,item.AlternateTitle].filter(Boolean));
 const eligible=candidates.filter(candidate=>validWatchUrl(candidate.url)&&watchFormatAllowed(item,candidate));
 const compatible=(candidate,strong)=>{
  const names=[candidate.title,candidate.alternate,candidate.english,candidate.native].filter(Boolean),other=watchDescriptor(names);
  if(target.explicit&&other.explicit&&target.number!==other.number)return false;
  if(target.part!==null&&other.part!==null&&target.part!==other.part)return false;
  if(target.season!==null&&other.season!==null&&target.season!==other.season)return false;
  return strong||target.number===other.number;
 };
 if(meta?.malId){const same=eligible.filter(candidate=>Number(candidate.malId)===meta.malId&&compatible(candidate,true));if(same.length)return {candidate:same[0],method:'id'};return {candidate:null,reason:'Não foi encontrado o mesmo identificador do catálogo.'};}
 if(watchRawSource(item).startsWith('https://anilist.co/')&&!meta)return {candidate:null,reason:'Não foi possível confirmar o identificador no catálogo.'};
 const keys=new Set(targetNames.map(watchTitleKey)),bases=new Set(targetNames.map(value=>watchRelease(value).base));
 const matches=eligible.filter(candidate=>{
  if(!compatible(candidate,false))return false;
  const names=[candidate.title,candidate.alternate,candidate.english,candidate.native].filter(Boolean);
  return names.some(value=>keys.has(watchTitleKey(value))||bases.has(watchRelease(value).base));
 });
 const identities=new Map();for(const candidate of matches)identities.set(candidate.malId?'mal:'+candidate.malId:candidate.url,candidate);
 return identities.size===1?{candidate:[...identities.values()][0],method:'title'}:{candidate:null,reason:identities.size?'Mais de um lançamento corresponde ao nome. Escolha a temporada no site.':'Nenhuma correspondência segura pelo nome.'};
}
async function preloadWatchMetadata(list){
 const groups={id:new Set(),idMal:new Set()};
 for(const item of list){const source=watchRawSource(item);if(watchPublicMeta.has(source))continue;const match=source.match(/^https:\/\/(anilist\.co|myanimelist\.net)\/anime\/(\d+)$/);if(match)groups[match[1]==='anilist.co'?'id':'idMal'].add(Number(match[2]));}
 for(const key of ['id','idMal']){
  const ids=[...groups[key]];
  for(let start=0;start<ids.length;start+=50){
   if(watchLinkJob&&watchLinkStop)return;
   const batch=ids.slice(start,start+50);
   try{
    const data=await catalog(`query($ids:[Int]){Page(page:1,perPage:50){media(type:ANIME,${key}_in:$ids){id idMal title{romaji english native}}}}`,{ids:batch});
    for(const media of data.media){const meta={malId:Number(media.idMal)||null,names:[media.title?.english,media.title?.romaji,media.title?.native].filter(Boolean)};watchPublicMeta.set('https://anilist.co/anime/'+media.id,meta);if(media.idMal)watchPublicMeta.set('https://myanimelist.net/anime/'+media.idMal,meta);}
   }catch{ /* Unverified IDs are never substituted by a guessed sequel. */ }
   for(const id of batch){const source='https://'+(key==='id'?'anilist.co':'myanimelist.net')+'/anime/'+id;if(!watchPublicMeta.has(source))watchPublicMeta.set(source,key==='idMal'?{malId:id,names:[]}:null);}
  }
 }
}
function searchWatchProvider(query){
 if(watchQueryTasks.has(query))return watchQueryTasks.get(query);
 if(!window.chrome?.webview?.postMessage)return Promise.reject(new Error('Atualize o APK ou o aplicativo de PC para localizar os links automaticamente.'));
 const requestId=watchRequestPrefix+(++watchRequestSequence);
 const task=new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>{watchNativeRequests.delete(requestId);reject(new Error('O site demorou a responder. Tente novamente.'));},30000);
  watchNativeRequests.set(requestId,{resolve,reject,timeout});
  window.chrome.webview.postMessage({type:'lookupWatchLinks',requestId,query});
 });
 watchQueryTasks.set(query,task);task.catch(()=>{watchQueryTasks.delete(query);});return task;
}
async function resolveAnimeWatchLink(item,force=false){
 const user=session?.user?.id;const old=watchLinkEntry(item);if(old&&!force)return {entry:old};
 if(watchLookups.has(item.Id))return watchLookups.get(item.Id);
 if(force)watchPublicMeta.delete(watchRawSource(item));
 const task=(async()=>{
  await preloadWatchMetadata([item]);const meta=watchPublicMeta.get(watchRawSource(item));
  const queries=[...new Set([...(meta?.names||[]).filter(readableTitle),item.AlternateTitle,item.Title].filter(Boolean).map(value=>String(value).replace(/\s+1$/,'').trim()).filter(value=>value.length<=500))].slice(0,3);
  let candidates=[];let reason='Nenhum link confirmado.';
  for(const query of queries){
   const found=await searchWatchProvider(query);if(session?.user?.id!==user)throw new Error('Conta alterada; busca cancelada.');candidates.push(...found);
   const unique=new Map(candidates.map(candidate=>[candidate.url,candidate]));candidates=[...unique.values()];
   const match=chooseWatchCandidate(item,meta,candidates);reason=match.reason||reason;
   if(match.candidate){rememberAnimeLink(item,match.candidate.url,match.method,match.candidate.title);return {entry:watchLinkEntry(item)};}
  }
  return {entry:null,reason,candidates};
 })();watchLookups.set(item.Id,task);
 try{return await task;}finally{watchLookups.delete(item.Id);}
}
function updateWatchLinkEditor(item){
 if(!active||active.Id!==item.Id)return;
 const provider=el('animeWatchProvider').value||'hianime';const entry=watchLinkEntry(item,provider);el('animeWatchUrl').value=entry?.url||'';el('copyAnimeWatchUrl').disabled=!entry;el('findAnimeWatchUrl').hidden=provider==='animesdigital';
 el('animeWatchLinkInfo').textContent=entry?'Link vinculado'+(entry.siteTitle?' · '+entry.siteTitle:'')+' · link salvo.':provider==='animesdigital'?'Escolha o anime no Animes Digital e confirme em Vincular a este anime.':'Link ainda não identificado. Você pode buscar automaticamente ou escolher a página no site.';
}
function renderWatchTile(card,item){
 const tile=document.createElement('div');tile.className='watch-tile';tile.append(card);
 const button=document.createElement('button');button.type='button';button.className='watch-card-button';button.textContent=watchLinkEntry(item)?'▶ Assistir':'▶ Encontrar e assistir';
 button.addEventListener('click',()=>openWatch(item));tile.append(button);return tile;
}
async function findCurrentWatchLink(){
 if(importing){el('animeWatchLinkInfo').textContent='Aguarde ou pause a importação antes de pesquisar um vínculo.';return;}
 if(!active)return;const item=active;el('findAnimeWatchUrl').disabled=true;el('animeWatchLinkInfo').textContent='Buscando o lançamento correspondente…';
 try{const result=await resolveAnimeWatchLink(item,true);if(active?.Id===item.Id){updateWatchLinkEditor(item);if(!result.entry)el('animeWatchLinkInfo').textContent=result.reason+' Use Escolher no site e confirme em Vincular a este anime.';}if(!watchLinkJob)render();}
 catch(error){if(active?.Id===item.Id)el('animeWatchLinkInfo').textContent=error.message;}
 finally{el('findAnimeWatchUrl').disabled=false;}
}
async function findAllWatchLinks(){
 if(watchLinkJob)return;const userId=session?.user?.id;if(!userId)return;
 if(importing){el('watchLinksInfo').textContent='Aguarde ou pause a importação antes de buscar os links.';return;}
 watchIdentity();watchLinkJob=true;watchLinkStop=false;el('findAllWatchLinks').disabled=true;el('pauseWatchLinks').hidden=false;el('watchLinkWarnings').replaceChildren();
 const list=items.filter(item=>item.Format!=='OVA'&&!watchLinkEntry(item));let linked=0,review=0,errors=0,errorStreak=0;
 try{
  el('watchLinksInfo').textContent='Preparando identificadores de '+list.length+' anime(s)…';await preloadWatchMetadata(list);
  for(let index=0;index<list.length;index++){
   if(watchLinkStop||session?.user?.id!==userId)break;const item=list[index];el('watchLinksInfo').textContent=(index+1)+'/'+list.length+' · '+item.Title+' · '+linked+' link(s) confirmado(s)';
   try{const result=await resolveAnimeWatchLink(item);errorStreak=0;if(result.entry)linked++;else{review++;addWatchWarning(item,result.reason);}}
   catch(error){errors++;errorStreak++;addWatchWarning(item,error.message);if(errorStreak>=3)throw new Error('A busca está indisponível. Tente novamente mais tarde.');}
  }
  el('watchLinksInfo').textContent=linked+' link(s) confirmado(s) · '+review+' para revisar · '+errors+' falha(s).'+(watchLinkStop?' Busca pausada; os vínculos concluídos foram guardados.':'');
 }catch(error){el('watchLinksInfo').textContent=error.message+' Os links já confirmados foram guardados.';}
 finally{watchLinkJob=false;el('findAllWatchLinks').disabled=false;el('pauseWatchLinks').hidden=true;render();}
}
function addWatchWarning(item,reason){
 if(el('watchLinkWarnings').children.length>=100)return;
 const li=document.createElement('li'),button=document.createElement('button');button.type='button';button.textContent='Revisar '+item.Title;button.addEventListener('click',()=>edit(item));li.append(button,document.createTextNode(' · '+reason));el('watchLinkWarnings').append(li);
}
window.chrome?.webview?.addEventListener('message',event=>{
 if(event.data?.type!=='watchCandidates')return;const pending=watchNativeRequests.get(event.data.requestId);if(!pending)return;
 clearTimeout(pending.timeout);watchNativeRequests.delete(event.data.requestId);
 if(event.data.error)pending.reject(new Error(event.data.error));else pending.resolve((event.data.candidates||[]).filter(candidate=>validWatchUrl(candidate.url)));
});
el('findAnimeWatchUrl').addEventListener('click',findCurrentWatchLink);
el('copyAnimeWatchUrl').addEventListener('click',async()=>{const url=active&&watchLinkEntry(active,el('animeWatchProvider').value||'hianime')?.url;if(!url)return;if(window.chrome?.webview?.postMessage)window.chrome.webview.postMessage({type:'copyWatchLink',url});else try{await navigator.clipboard.writeText(url);el('animeWatchLinkInfo').textContent='Link copiado.';}catch{el('animeWatchLinkInfo').textContent='Copie o endereço exibido no campo acima.';}});
el('chooseAnimeWatchUrl').addEventListener('click',()=>{if(active)openWatch(active,false,true,el('animeWatchProvider').value||'hianime');});
el('animeWatchProvider').addEventListener('change',()=>{if(active)updateWatchLinkEditor(active);});
el('findAllWatchLinks').addEventListener('click',()=>findAllWatchLinks());
el('pauseWatchLinks').addEventListener('click',()=>{watchLinkStop=true;el('watchLinksInfo').textContent='Concluindo a consulta atual e pausando…';});
el('logout').addEventListener('click',()=>{watchLinkStop=true;watchOpenVersion++;});
