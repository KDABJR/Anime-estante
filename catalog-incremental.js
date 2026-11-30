'use strict';
let catalogChecks=new Map(),checksUser=null,checksAt=0,checksAvailable=true;
async function loadCatalogChecks(force=false){
 const user=session?.user?.id;if(checksUser!==user){catalogChecks=new Map();checksUser=user;checksAt=0;}
 if(!user||!isAppOwner()||(!force&&Date.now()-checksAt<60000))return;
 try{const next=new Map();for(let offset=0;;offset+=500){const rows=await shelfRPC('catalog_checks_list',{p_offset:offset});for(const row of rows)next.set(row.id,row.fields);if(rows.length<500)break;}if(session?.user?.id===user){catalogChecks=next;checksAt=Date.now();checksAvailable=true;}}
 catch(error){if(/catalog_checks_list.*(schema cache|does not exist)|Could not find.*catalog_checks_list/i.test(error.message)){checksAvailable=false;checksAt=Date.now();}else throw error;}
}
function catalogFieldResolved(row,kind){
 const check=catalogChecks.get(row.id)?.[kind],known=check?.resolved===true;
 if(kind==='episodes')return known&&check.total===row.total&&check.title===row.title&&check.alternate===(row.alternate_title||'')&&check.origin===(row.seasonal_source||'')&&Number.isInteger(row.total)&&row.total>0;
 if(kind==='titles')return readableTitle(row.title)&&readableTitle(row.alternate_title)&&nameKey(row.title)!==nameKey(row.alternate_title);
 if(kind==='covers')return !!row.cover_path;
 if(kind==='categories')return (detailsForRow(row)?.categories||[]).length>0;
 if(kind==='releases'){const date=releaseForRow(row);return !!date.year&&!!date.month&&date.year*12+date.month<=new Date().getFullYear()*12+new Date().getMonth()+1;}
 return known;
}
async function confirmCatalogField(row,media,kind){
 const result=await shelfRPC('catalog_check_set',{p_anime:row.id,p_kind:kind,p_media:{id:media.id,status:media.status||null,episodes:media.episodes??null}});
 catalogChecks.set(result.id,result.fields);return result.fields?.[kind]?.resolved===true;
}
async function runIncrementalCatalog(kind){return runMaintenance(kind,async job=>{
 if(!checksAvailable)throw Error('Execute Atualizar-2.20.sql no Supabase antes de verificar os dados.');
 const all=ownCatalogRows(),rows=all.filter(row=>!catalogFieldResolved(row,kind)),skipped=all.length-rows.length;let changed=0;
 if(!rows.length){job.step(0,0,'Nenhuma pendência.');return 'Nenhuma pendência · '+skipped+' já completos, sem consultar o catálogo.';}
 job.label(rows.length+' pendentes · '+skipped+' já completos, sem nova consulta.');
 await walkCatalogRows(rows,job,async(row,media)=>{
  job.check();
  if(kind==='titles'){
   const primary=readableTitle(row.title)?row.title:primaryTitle(media),alternate=secondaryTitle(media,primary),fields={};
   if(!primary)throw Error('Título romanizado não encontrado.');
   if(primary!==row.title)fields.title=primary;if(alternate&&nameKey(alternate)!==nameKey(primary))fields.alternate_title=alternate;
   const originals=[row.title,row.alternate_title].filter(value=>value&&!readableTitle(value));let notes=row.notes||'';
   for(const value of originals)if(!notes.includes(value))notes+=(notes?'\n':'')+'Título original: '+value;
   if(notes!==(row.notes||''))fields.notes=notes;
   if(Object.keys(fields).length){await patchMetadata(row,fields);changed++;collectionMutationVersion++;}
  }
  await saveCatalogDetails(row,media);job.check();
  if(kind==='episodes'){
   const total=media.episodes;
   if(!Number.isInteger(total)||total<1){await confirmCatalogField(row,media,kind);throw Error('Total ainda não informado; continua pendente.');}
   if(row.total!==total){const result=await shelfRPC('anime_update_episode_total',{p_anime:row.id,p_revision:row.updated_at,p_total:total});row.total=total;changed++;collectionMutationVersion++;if(result.preserved_for_review)job.warn(row.title+' — progresso acima do novo total preservado para revisão.');}
  }else if(kind==='covers'){
   if(!row.cover_path){const cover=await catalogCover(row.id,media.coverImage?.large);job.check();if(!row.cover_path){await patchMetadata(row,{cover_path:cover});changed++;collectionMutationVersion++;}}
  }else if(kind==='releases'){await saveReleaseDate(row,media);changed++;}
  else if(kind==='categories'&&mediaCategories(media).length)changed++;
  const resolved=await confirmCatalogField(row,media,kind);
  if(!resolved)job.warn(row.title+' — informação incompleta ou lançamento em andamento; permanece pendente.');
 },{fresh:true});
 return changed+' atualizados · '+skipped+' já completos, sem nova consulta · '+job.warnings.length+' pendências/avisos.';
});}
function runEpisodeVerification(){return runIncrementalCatalog('episodes');}
