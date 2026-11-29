'use strict';
const bulkQuery=`query($page:Int){Page(page:$page,perPage:50){pageInfo{hasNextPage} media(type:ANIME,isAdult:false,format_in:[TV,TV_SHORT,ONA,MOVIE],genre_not_in:["Hentai"],sort:POPULARITY_DESC){id idMal format isAdult genres tags{name isAdult rank} title{romaji english native} synonyms episodes coverImage{large}}}}`;
const bulkHiMetadataQuery=`query($ids:[Int]){Page(page:1,perPage:50){media(type:ANIME,idMal_in:$ids){id idMal format isAdult genres countryOfOrigin tags{name isAdult rank} title{romaji english native} synonyms episodes coverImage{large}}}}`;
let bulkStopRequested=false,bulkRunning=false;
function bulkAllowed(media){return importFormatAllowed(media)&&media.isAdult!==true&&!(media.genres||[]).some(genre=>String(genre).toLowerCase()==='hentai');}
function bulkAccount(user){if(!user||session?.user?.id!==user||!isAppOwner()||sharingReadonly)throw new Error('A conta ou coleção mudou. A importação foi interrompida.');}
async function bulkCatalog(query,variables,onProgress){
 try{return await catalog(query,variables);}catch(error){
  if(bulkStopRequested||!/limite|\(429\)|\(503\)/i.test(error.message))throw error;
  onProgress('O catálogo pediu uma pausa. Aguardando 10 segundos antes de tentar novamente…');await pause(10000);
  if(bulkStopRequested)throw error;return catalog(query,variables);
 }
}
async function importBulk(target,onProgress,includeHi=true){
 if(!Number.isInteger(target)||target<1||target>500)throw new Error('Escolha de 1 a 500 animes por lote.');
 const user=session?.user?.id;bulkAccount(user);
 const stats={added:0,existing:0,blocked:0,unverified:0,catalogAdded:0,hiAdded:0,failures:[]},seen=new Set(),metadata=new Map();
 const main={page:1,done:false},hi={section:0,page:1,done:!includeHi},sections=['airing','completed'];let gateOpen=false,writeErrors=0;
 const warn=text=>{stats.failures.push(text);};
 const progress=text=>onProgress(stats.added+'/'+target+' adicionados · '+stats.existing+' existentes · '+text);
 if(includeHi){
  try{progress('preparando consulta também ao HiAnime…');await hiNativeRequest('beginHiAnimeImport',{amount:String(target),userId:user});gateOpen=true;}
  catch(error){hi.done=true;warn('HiAnime: '+error.message+' O lote continua pelo catálogo.');}
 }
 async function readMain(){
  if(main.done||bulkStopRequested)return [];
  try{const batch=await bulkCatalog(bulkQuery,{page:main.page},progress);if(!Array.isArray(batch.media)||!batch.pageInfo)throw new Error('Lista de catálogo inválida.');main.page++;main.done=!batch.pageInfo.hasNextPage||main.page>1000;return batch.media;}
  catch(error){if(!bulkStopRequested)warn('Catálogo: '+error.message);main.done=true;return [];}
 }
 async function readHi(){
  if(hi.done||bulkStopRequested)return [];
  try{
   const page=hi.page,section=sections[hi.section],batch=await hiNativeRequest('lookupHiAnimePage',{page:String(page),section});
   if(!Array.isArray(batch.items)||!Number.isInteger(batch.totalPages)||batch.totalPages<1||Number(batch.page)!==page)throw new Error('Página do HiAnime não confirmada.');
   if(page>=batch.totalPages||page>=1000){hi.section++;hi.page=1;hi.done=hi.section>=sections.length;}else hi.page++;
   return batch.items;
  }catch(error){if(!bulkStopRequested)warn('HiAnime: '+error.message+' O lote continua pelo catálogo.');hi.done=true;return [];}
 }
 async function resolveHi(raw){
  const unique=new Map();
  for(const candidate of raw){
   if(!hiProviderAllowed(candidate)){if(candidate.malId>0)stats.blocked++;else stats.unverified++;continue;}
   if(!bindableWatchUrl(candidate.url)||watchProvider(candidate.url)!=='hianime'){stats.unverified++;continue;}unique.set(candidate.malId,candidate);
  }
  const ids=[...unique.keys()].filter(id=>!metadata.has(id));
  if(ids.length&&!bulkStopRequested){
   try{progress('confirmando títulos e capas encontrados no HiAnime…');const result=await bulkCatalog(bulkHiMetadataQuery,{ids},progress);if(!Array.isArray(result.media))throw new Error('Identificação do catálogo não retornou uma lista.');for(const media of result.media)metadata.set(Number(media.idMal),media);for(const id of ids)if(!metadata.has(id)){metadata.set(id,null);stats.unverified++;warn(unique.get(id).title+' — identificação não confirmada; não foi cadastrado.');}}
   catch(error){if(!bulkStopRequested)warn('HiAnime: não foi possível confirmar os títulos no catálogo. '+error.message);return [];}
  }
  return [...unique].map(([id,provider])=>({media:metadata.get(id),provider,origin:'HiAnime'})).filter(entry=>entry.media);
 }
 try{
  while(stats.added<target&&!bulkStopRequested&&(!main.done||!hi.done)){
   bulkAccount(user);progress('consultando catálogo (página '+main.page+') e '+(hi.done?'comparando títulos':'HiAnime ('+sections[hi.section]+', página '+hi.page+')')+'…');
   const [catalogue,rawHi]=await Promise.all([readMain(),readHi()]);bulkAccount(user);if(bulkStopRequested)break;
   const fromHi=await resolveHi(rawHi),byId=new Map(fromHi.map(entry=>[entry.media.id,entry]));bulkAccount(user);
   const fromMain=catalogue.map(media=>({media,provider:byId.get(media.id)?.provider,origin:'Catálogo'})),entries=[];
   for(let index=0;index<Math.max(fromMain.length,fromHi.length);index++){if(fromMain[index])entries.push(fromMain[index]);if(fromHi[index])entries.push(fromHi[index]);}
   for(const entry of entries){
    if(bulkStopRequested||stats.added>=target)break;bulkAccount(user);const media=entry.media;
    if(seen.has(media.id))continue;seen.add(media.id);
    if(!bulkAllowed(media)){stats.blocked++;continue;}
    if(matchingRow(media,cloudRows)){stats.existing++;continue;}
    if(typeof manualDuplicateCandidates==='function'){const possible=manualDuplicateCandidates(media,cloudRows);if(possible.length){warn((primaryTitle(media)||'Anime')+' — possível cadastro manual: '+possible.map(row=>row.title).join(', ')+'. Revise em Duplicados.');continue;}}
    progress(entry.origin+' · '+(primaryTitle(media)||'conferindo título'));
    const result=await importMediaList([media],()=>{},entry.origin,true);bulkAccount(user);
    stats.added+=result.added;stats.existing+=result.existing;stats.failures.push(...result.failures);
    if(result.added){
     writeErrors=0;collectionMutationVersion++;if(entry.origin==='HiAnime')stats.hiAdded+=result.added;else stats.catalogAdded+=result.added;
     if(entry.provider){const row=matchingRow(media,cloudRows);if(row){const item=collectionItem(row),match=chooseWatchCandidate(item,{malId:Number(media.idMal),names:mediaNames(media)},[entry.provider]);if(match.candidate&&!watchLinkEntry(item,'hianime'))rememberAnimeLink(item,match.candidate.url,'id',match.candidate.title);else if(!match.candidate)warn(item.Title+' — anime cadastrado; revise o link do HiAnime antes de assistir.');}}
    }else if(!result.existing&&result.failures.length&&++writeErrors>=3)throw new Error('Três títulos seguidos não puderam ser salvos. Confira os avisos; '+stats.added+' já foram adicionados.');
   }
  }
  stats.message=stats.added+' adicionados como Pendente (catálogo: '+stats.catalogAdded+' · HiAnime: '+stats.hiAdded+') · '+stats.existing+' existentes preservados · '+stats.blocked+' OVAs/especiais/outros formatos/adultos/hentai ignorados.'+(stats.unverified?' '+stats.unverified+' sem identificação confirmada.':'')+(bulkStopRequested?' Importação pausada; os já adicionados foram mantidos.':'');
  return stats;
 }catch(error){error.importSummary=stats;throw error;}
 finally{if(gateOpen)endHiImport();}
}
async function startBulkImport(){
 const info=el('bulkInfo');
 if(!isAppOwner()){info.textContent='Somente @KDAB pode importar animes.';return;}
 if(sharingReadonly){info.textContent='Volte à sua coleção para importar animes.';return;}
 if(bulkRunning)return;
 if(importing||pending||editor.open||watchLinkJob){info.textContent='Aguarde a gravação atual, feche a edição ou pause a busca de links antes de importar.';return;}
 const target=Number(el('bulkAmount').value);if(!Number.isInteger(target)||target<1||target>500){info.textContent='Escolha de 1 a 500 animes.';return;}
 const user=session?.user?.id;bulkRunning=true;importing=true;bulkStopRequested=false;
 const ids=['bulkImport','bulkAmount','bulkIncludeHiAnime','seasonImport','completeTitles','add','seasonAuto'];ids.forEach(id=>el(id).disabled=true);el('bulkStop').hidden=false;el('bulkWarnings').replaceChildren();
 info.textContent=loading?'Aguardando a coleção terminar de carregar. A importação já está na fila; você pode pausar.':'Preparando a comparação com a coleção online…';
 let warnings=[];
 try{
  while(loading&&!bulkStopRequested){bulkAccount(user);await pause(120);}
  if(bulkStopRequested){info.textContent='Importação pausada antes de cadastrar novos títulos.';return;}
  bulkAccount(user);info.textContent='Comparando com os animes já cadastrados…';await cloudCollection();bulkAccount(user);if(bulkStopRequested){info.textContent='Importação pausada antes de cadastrar novos títulos.';return;}
  if(typeof loadImportAliases==='function')await loadImportAliases();bulkAccount(user);
  const result=await importBulk(target,text=>info.textContent=text,el('bulkIncludeHiAnime').checked);warnings=result.failures;info.textContent=result.message+(warnings.length?' Há '+warnings.length+' aviso(s) abaixo.':'');
 }catch(error){warnings=error.importSummary?.failures||[];info.textContent=error.message+' Os títulos já salvos serão preservados ao repetir.';}
 finally{
  for(const warning of warnings.slice(0,100)){const li=document.createElement('li');li.textContent=warning;el('bulkWarnings').append(li);}if(warnings.length>100){const li=document.createElement('li');li.textContent='Mais '+(warnings.length-100)+' aviso(s).';el('bulkWarnings').append(li);}
  bulkRunning=false;importing=false;ids.forEach(id=>el(id).disabled=false);el('bulkStop').hidden=true;formatCacheAt=0;lastData='';applySharingAccess();await load();
 }
}
el('bulkImport').addEventListener('click',startBulkImport);
el('bulkStop').addEventListener('click',()=>{bulkStopRequested=true;el('bulkInfo').textContent='Concluindo a consulta ou título atual e pausando…';});
