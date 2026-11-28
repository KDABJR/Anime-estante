'use strict';
const MEDIA_FORMATS=['TV','TV_SHORT','MOVIE','SPECIAL','OVA','ONA','MUSIC'];
let formatCacheAt=0,formatIndex=new Map(),formatRequest=null;
function formatKeys(row){return [row.id,row.shared_title_id,row._base_anime,row.recommended_from_anime,(row.seasonal_source||'').replace(/\/$/,'')].filter(Boolean);}
function rememberFormatRow(row){if(MEDIA_FORMATS.includes(row.media_format))for(const key of formatKeys(row))formatIndex.set(key,row.media_format);}
function rowMediaFormat(row){for(const key of formatKeys(row))if(formatIndex.has(key))return formatIndex.get(key);return row.media_format||null;}
async function loadMediaFormats(force=false){
 if(!force && Date.now()-formatCacheAt<60000)return;
 if(formatRequest)return formatRequest;
 formatRequest=(async()=>{
  const next=new Map();
  for(let offset=0;;offset+=500){const batch=await shelfRPC('anime_media_formats',{p_offset:offset});
   for(const row of batch)if(MEDIA_FORMATS.includes(row.media_format))for(const key of formatKeys(row))next.set(key,row.media_format);
   if(batch.length<500)break;
  }
  formatIndex=next;formatCacheAt=Date.now();
 })();
 try{await formatRequest;}catch(error){
  if(/anime_media_formats.*(schema cache|does not exist)|Could not find.*anime_media_formats/i.test(error.message))throw new Error('Execute OVAs-e-Filmes-2.10.sql no Supabase para concluir esta atualização.');
  throw error;
 }finally{formatRequest=null;}
}
function movieTabActive(){return typeof friendsTabActive!=='undefined' && friendsTabActive==='movies';}
function collectionCategoryItems(){return items.filter(item=>item.Format!=='OVA' && (movieTabActive()?item.Format==='MOVIE':item.Format!=='MOVIE'));}
function updateCollectionHeading(){
 const category=movieTabActive()?'Filmes':'Coleção';
 el('collectionHeading').textContent=sharingReadonly?category+' de '+collectionPersonName(sharingTarget):(movieTabActive()?'Meus filmes':'Minha coleção');
}
const formatFields='id idMal format title{romaji english native} synonyms';
function sourceIdentity(row){const match=(row.seasonal_source||'').match(/^https:\/\/(anilist\.co|myanimelist\.net)\/anime\/(\d+)\/?$/);return match?{kind:match[1]==='anilist.co'?'id':'idMal',id:Number(match[2])}:null;}
function exactFormatMatch(row,candidates){
 const keys=new Set([row.title,row.alternate_title].filter(Boolean).map(nameKey));
 const matches=candidates.filter(media=>MEDIA_FORMATS.includes(media.format) && mediaNames(media).some(name=>keys.has(nameKey(name))));
 return matches.length===1?matches[0]:null;
}
async function organizeMediaFormats(){
 if(!isAppOwner()||sharingReadonly||importing||pending||editor.open)return;
 importing=true;el('organizeFormats').disabled=true;el('formatWarnings').replaceChildren();
 let classified=0,removed=0,movies=0;const warnings=[];
 try{
  await cloudCollection();
  const rows=cloudRows.filter(row=>!row.deleted_at && !rowMediaFormat(row));
  const groups={id:[],idMal:[],search:[]};
  for(const row of rows){const source=sourceIdentity(row);groups[source?.kind||'search'].push({row,source});}
  async function apply(row,media){
   if(!media||!MEDIA_FORMATS.includes(media.format)){warnings.push(row.title+' — formato não confirmado; cadastro preservado.');return;}
   try{
    if(row._virtual)await saveVirtualMetadata(row,{});
    const result=await shelfRPC('anime_classify_format',{p_anime:row.id,p_revision:row.updated_at,p_format:media.format});
    classified++;if(media.format==='MOVIE')movies++;
    if(result.removed){removed++;row.deleted_at=new Date().toISOString();row.media_format='OVA';}
    else Object.assign(row,result.item);
    rememberFormatRow(row);collectionMutationVersion++;
   }catch(error){warnings.push(row.title+' — '+error.message);}
  }
  for(const kind of ['id','idMal'])for(let start=0;start<groups[kind].length;start+=50){
   el('formatInfo').textContent='Consultando formatos · '+classified+'/'+rows.length+' · '+removed+' OVA(s) removido(s)';
   const batch=groups[kind].slice(start,start+50),ids=[...new Set(batch.map(entry=>entry.source.id))];
   const data=await catalog(`query($ids:[Int]){Page(page:1,perPage:50){media(type:ANIME,${kind}_in:$ids){${formatFields}}}}`,{ids});
   for(const entry of batch)await apply(entry.row,data.media.find(media=>media[kind]===entry.source.id));
  }
  for(const {row} of groups.search){
   el('formatInfo').textContent='Verificando cadastro antigo · '+row.title;
   const data=await catalog(`query($search:String){Page(page:1,perPage:10){media(type:ANIME,search:$search){${formatFields}}}}`,{search:row.title});
   await apply(row,exactFormatMatch(row,data.media));
  }
  el('formatInfo').textContent=classified+' classificados · '+removed+' OVA(s) removido(s) · '+movies+' filme(s) separado(s).'+(warnings.length?' Confira os avisos abaixo.':'');
 }catch(error){el('formatInfo').textContent=error.message+' As alterações concluídas foram salvas; você pode repetir a varredura.';}
 finally{
  for(const warning of warnings){const li=document.createElement('li');li.textContent=warning;el('formatWarnings').append(li);}
  formatCacheAt=0;importing=false;el('organizeFormats').disabled=false;lastData='';await load();
 }
}
el('organizeFormats').addEventListener('click',organizeMediaFormats);
