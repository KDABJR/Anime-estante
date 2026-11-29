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
async function organizeMediaFormats(){return runFormatVerification();}
el('organizeFormats').addEventListener('click',organizeMediaFormats);

