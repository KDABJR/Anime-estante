'use strict';
const catalogDetailsFields='id idMal startDate{year month} status format isAdult genres tags{name isAdult rank} title{romaji english native} synonyms episodes coverImage{large}';
const importFormats=['TV','TV_SHORT','ONA','MOVIE'];
function importFormatAllowed(media){return importFormats.includes(String(media.format||'').toUpperCase());}
const categoryLabels={Action:'Ação',Adventure:'Aventura',Comedy:'Comédia',Drama:'Drama',Ecchi:'Ecchi',Fantasy:'Fantasia',Horror:'Terror',Mahou_Shoujo:'Garotas mágicas','Mahou Shoujo':'Garotas mágicas',Mecha:'Mecha',Music:'Música',Mystery:'Mistério',Psychological:'Psicológico',Romance:'Romance','Sci-Fi':'Ficção científica','Slice of Life':'Cotidiano',Sports:'Esportes',Supernatural:'Sobrenatural',Thriller:'Suspense',Isekai:'Isekai','Martial Arts':'Artes marciais',School:'Escolar',School_Club:'Clube escolar','School Club':'Clube escolar',Shounen:'Shounen',Shoujo:'Shoujo',Seinen:'Seinen',Josei:'Josei',Historical:'Histórico',Military:'Militar',Reincarnation:'Reencarnação','Time Travel':'Viagem no tempo',Vampire:'Vampiros',Zombies:'Zumbis',Demons:'Demônios',Dragons:'Dragões',Magic:'Magia',Super_Power:'Superpoderes','Super Power':'Superpoderes',Superhero:'Super-heróis',Survival:'Sobrevivência',Detective:'Detetive',Space:'Espaço',Harem:'Harém',Cultivation:'Cultivação',Wuxia:'Wuxia'};
let catalogMetadata=new Map(),metadataLoadedAt=0,metadataLoadedUser=null,metadataLoading=null,metadataAvailable=true;
function metadataKeys(row){return [row.id,row.shared_title_id,row._base_anime,row.recommended_from_anime,(row.seasonal_source||'').replace(/\/$/,'')].filter(Boolean);}
function cachedCatalogData(row){return {...row.data,_anime:row.id,_title:row.title,_alternate:row.alternate_title||'',_origin:row.seasonal_source||''};}
function detailsForRow(row){for(const key of metadataKeys(row))if(catalogMetadata.has(key)){const data=catalogMetadata.get(key);if(data._anime===row.id&&row.user_id===session?.user?.id&&isAppOwner()&&(data._title!==row.title||data._alternate!==(row.alternate_title||'')||data._origin!==(row.seasonal_source||'')))continue;return data;}return null;}
function rememberCatalogDetails(row){const old=detailsForRow(row);if(old?.anilist_id===row.data?.anilist_id&&!Object.prototype.hasOwnProperty.call(row.data,'release_year'))row={...row,data:{...row.data,release_year:old.release_year??null,release_month:old.release_month??null,release_checked_at:old.release_checked_at||null}};for(const key of metadataKeys(row))catalogMetadata.set(key,cachedCatalogData(row));}
function categoriesForRow(row){return [...new Set((detailsForRow(row)?.categories||[]).map(value=>categoryLabels[value]||value))].sort((a,b)=>a.localeCompare(b,'pt-BR'));}
function categoriesForItem(item){return item.Categories||categoriesForRow(cloudRows.find(row=>row.id===item.Id)||{id:item.Id});}
function mediaCategories(media){return [...new Set([...(media.genres||[]).filter(value=>value!=='Hentai'),...(media.tags||[]).filter(tag=>!tag.isAdult&&categoryLabels[tag.name]&&Number(tag.rank)>=50).map(tag=>tag.name)])].slice(0,60);}
async function loadCatalogMetadata(force=false){
 const user=session?.user?.id;if(!user)return;if(metadataLoadedUser!==user){catalogMetadata=new Map();metadataLoadedAt=0;metadataLoadedUser=user;metadataLoading=null;}
 if(!force&&Date.now()-metadataLoadedAt<60000)return;if(metadataLoading)return metadataLoading;
 const task=(async()=>{const next=new Map();for(let offset=0;;offset+=500){const batch=await shelfRPC('anime_catalog_metadata',{p_offset:offset});if(!Array.isArray(batch))throw Error('Lista de categorias inválida.');for(const row of batch)for(const key of metadataKeys(row))next.set(key,cachedCatalogData(row));if(batch.length<500)break;}if(session?.user?.id===user){catalogMetadata=next;metadataLoadedAt=Date.now();metadataAvailable=true;}})();metadataLoading=task;
 try{await task;}catch(error){if(/Could not find.*anime_catalog_metadata|anime_catalog_metadata.*(does not exist|schema cache)/i.test(error.message)){metadataAvailable=false;metadataLoadedAt=Date.now();}else throw error;}finally{if(metadataLoading===task)metadataLoading=null;}
}
async function saveCatalogDetails(row,media){
 if(!metadataAvailable)throw Error('Execute Atualizar-2.17.sql no Supabase para salvar categorias e identificações.');
 const user=session?.user?.id;if(!isAppOwner()||sharingReadonly||row.user_id!==user||row._virtual)throw Error('Abra o cadastro original na conta @KDAB.');
 if(!Number.isInteger(media.id)||!MEDIA_FORMATS.includes(media.format))throw Error('Identificação não confirmada.');
 const result=await shelfRPC('anime_catalog_metadata_set',{p_anime:row.id,p_title:row.title,p_alternate:row.alternate_title||'',p_origin:row.seasonal_source||'',p_data:{anilist_id:media.id,mal_id:media.idMal||null,format:media.format,names:mediaNames(media).slice(0,60),categories:mediaCategories(media).length?mediaCategories(media):(detailsForRow(row)?.categories||[])}});
 if(session?.user?.id!==user)throw Error('Conta alterada; operação interrompida.');rememberCatalogDetails(result);return result;
}
function releaseInfo(value){
 const title=String(value||''),match=title.match(/(?:season|temporada|part|parte|cour)\s*(\d{1,2})\b/i)||title.match(/\b(\d{1,2})(?:st|nd|rd|th)\s+season\b/i)||title.match(/\s+(\d{1,2})\s*$/);
 if(match)return{number:Number(match[1]),explicit:true,base:franchiseKey(title)};
 const words={first:1,second:2,third:3,fourth:4,fifth:5,sixth:6,seventh:7,eighth:8,ninth:9,tenth:10};const word=title.match(/\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\b/i);
 if(word&&title.includes(':'))return{number:words[word[1].toLowerCase()],explicit:true,base:nameKey(title.split(':')[0])};
 const roman=title.match(/\s+(II|III|IV|V|VI|VII|VIII|IX|X)$/);if(roman)return{number:{II:2,III:3,IV:4,V:5,VI:6,VII:7,VIII:8,IX:9,X:10}[roman[1]],explicit:true,base:nameKey(title.replace(/\s+[IVX]+$/,''))};
 return{number:1,explicit:false,base:nameKey(title)};
}
function rowRelease(row){return [row.title,row.alternate_title].filter(Boolean).map(releaseInfo).find(value=>value.explicit)||releaseInfo(row.title);}
function selectCatalogMatch(row,candidates){
 const source=sourceIdentity(row);if(source)return candidates.find(media=>Number(media[source.kind])===source.id)||null;
 const known=detailsForRow(row);if(known?.anilist_id)return candidates.find(media=>media.id===known.anilist_id)||null;
 const target=rowRelease(row),keys=new Set([row.title,row.alternate_title].filter(Boolean).flatMap(name=>[nameKey(name),firstSeasonKey(name)]));
 const matches=candidates.filter(media=>{
  const names=mediaNames(media),other=names.map(releaseInfo).find(value=>value.explicit)||releaseInfo(names[0]);
  if(target.explicit&&other.explicit&&!sameDuplicateNumber(row,{title:primaryTitle(media),alternate_title:media.title?.english}))return false;
  if(rowMediaFormat(row)&&media.format!==rowMediaFormat(row))return false;
  if(names.some(name=>keys.has(nameKey(name))||keys.has(firstSeasonKey(name))))return true;
  return target.explicit&&other.explicit&&target.number===other.number&&target.base===other.base;
 });return matches.length===1?matches[0]:null;
}
async function walkCatalogRows(rows,job,handler,{fresh=false}={}){
 const groups={id:[],idMal:[],search:[]};let done=0,queryErrors=0;job.step(0,rows.length,'Preparando identificações…');
 const apply=async(row,media,error)=>{if(job.stopped())return;job.check();try{if(error)throw error;if(!media)throw Error('Correspondência não confirmada; confira a temporada/parte.');await handler(row,media);}catch(error){if(error.stopMaintenance)throw error;job.warn(row.title+' — '+error.message);}finally{done++;job.step(done,rows.length,row.title);await pause(0);}};
 for(const row of rows){if(job.stopped())break;const known=detailsForRow(row);if(known&&!fresh){await apply(row,{id:known.anilist_id,idMal:known.mal_id,format:known.format,title:{romaji:known.names?.[0]},synonyms:known.names||[],genres:[],_confirmed:true});continue;}const source=known?.anilist_id?{kind:'id',id:known.anilist_id}:sourceIdentity(row);groups[source?.kind||'search'].push({row,source});}
 for(const kind of ['id','idMal'])for(let start=0;start<groups[kind].length&&!job.stopped();start+=50){const batch=groups[kind].slice(start,start+50);let media=[],failure=null;job.label('Consultando catálogo · '+done+'/'+rows.length);try{media=(await catalog('query($ids:[Int]){Page(page:1,perPage:50){media(type:ANIME,'+kind+'_in:$ids){'+catalogDetailsFields+'}}}',{ids:[...new Set(batch.map(entry=>entry.source.id))]})).media;queryErrors=0;}catch(error){failure=error;queryErrors++;}job.check();for(const entry of batch){if(job.stopped())break;await apply(entry.row,media.find(item=>Number(item[kind])===entry.source.id),failure);}if(queryErrors>=3)throw Error('O catálogo está indisponível. Os resultados já salvos foram preservados.');}
 for(const {row} of groups.search){if(job.stopped())break;let media=null,failure=null;job.label('Buscando '+row.title+' · '+done+'/'+rows.length);try{const searches=[...new Set([row.title,row.alternate_title].filter(Boolean).map(title=>title.replace(/\s+(?:(?:season|temporada|part|parte|cour)\s*)?\d{1,2}$/i,'').trim()))];for(const search of searches){if(job.stopped())break;const result=await catalog('query($search:String){Page(page:1,perPage:20){media(type:ANIME,search:$search){'+catalogDetailsFields+'}}}',{search});job.check();media=selectCatalogMatch(row,result.media);if(media)break;}queryErrors=0;}catch(error){failure=error;queryErrors++;}await apply(row,media,failure);if(queryErrors>=3)throw Error('O catálogo está indisponível. Os resultados já salvos foram preservados.');}
 return done;
}
function renderCategoryFilter(){const select=el('categoryFilter'),chosen=select.value,values=[...new Set(items.flatMap(categoriesForItem))].sort((a,b)=>a.localeCompare(b,'pt-BR'));select.replaceChildren(new Option('Todas as categorias',''));for(const category of values)select.add(new Option(category,category));select.value=values.includes(chosen)?chosen:'';}
el('categoryFilter').addEventListener('change',()=>{page=0;render();});
const editWithCategories=edit;edit=item=>{editWithCategories(item);el('animeCategories').textContent=item?(categoriesForItem(item).join(' · ')||'Categorias ainda não verificadas.'):'Categorias serão preenchidas pelo catálogo.';};
