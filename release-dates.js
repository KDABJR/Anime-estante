'use strict';
function catalogReleaseDate(media){
 const raw=media.startDate||{},year=raw.year??null,month=raw.month??null;
 if((year!==null&&(!Number.isInteger(year)||year<1||year>9999))||(month!==null&&(!Number.isInteger(month)||month<1||month>12))||(month!==null&&year===null))throw Error('Mês ou ano não confirmado pelo catálogo.');
 return {year,month};
}
function releaseForRow(row){const details=detailsForRow(row);return details?{year:details.release_year??null,month:details.release_month??null,checked:details.release_checked_at||null}:{year:null,month:null,checked:null};}
function formatReleaseDate(date){
 if(!date?.year)return date?.checked?'Ainda não informado pelo catálogo.':'Ainda não consultado.';
 return date.month?String(date.month).padStart(2,'0')+'/'+date.year:date.year+' (mês não informado)';
}
async function saveReleaseDate(row,media){
 const user=session?.user?.id;if(!isAppOwner()||sharingReadonly||row.user_id!==user||row._virtual)throw Error('Abra o cadastro original na conta @KDAB.');
 const date=catalogReleaseDate(media);let result;
 try{result=await shelfRPC('anime_release_date_set',{p_anime:row.id,p_catalog_id:media.id,p_year:date.year,p_month:date.month});}
 catch(error){if(/Could not find.*anime_release_date_set|anime_release_date_set.*(does not exist|schema cache)/i.test(error.message)){const unavailable=Error('Execute Atualizar-2.18.sql no Supabase para ativar as datas de lançamento.');unavailable.stopMaintenance=true;throw unavailable;}throw error;}
 if(session?.user?.id!==user)throw Error('Conta alterada; operação interrompida.');rememberCatalogDetails(result);return result;
}
async function runReleaseVerification(){if(typeof runIncrementalCatalog==='function')return runIncrementalCatalog('releases');return runMaintenance('releases',async job=>{
 if(!metadataAvailable)throw Error('Execute Atualizar-2.18.sql no Supabase para ativar as datas de lançamento.');
 const rows=ownCatalogRows();let full=0,yearOnly=0,unknown=0,preserved=0;
 await walkCatalogRows(rows,job,async(row,media)=>{
  const known=detailsForRow(row);if(!known||known.anilist_id!==media.id){job.check();await saveCatalogDetails(row,media);}
  job.check();const result=await saveReleaseDate(row,media),date=result.data;
  if(result.preserved){preserved++;job.warn(row.title+' — o catálogo não trouxe uma data mais completa; informação anterior preservada.');}
  if(date.release_year&&date.release_month)full++;else if(date.release_year)yearOnly++;else{unknown++;job.warn(row.title+' — mês e ano ainda não informados pelo catálogo.');}
 },{fresh:true});
 return full+' com mês e ano · '+yearOnly+' apenas com ano · '+unknown+' ainda sem data.'+(preserved?' '+preserved+' informação(ões) anterior(es) preservada(s).':'');
});}
const editWithReleaseDate=edit;edit=item=>{editWithReleaseDate(item);const row=item&&cloudRows.find(row=>row.id===item.Id);el('animeReleaseDate').textContent=item?formatReleaseDate(row?releaseForRow(row):item.ReleaseDate):'Consulte as datas em Configurações depois de adicionar o anime.';};
el('updateReleaseDates').addEventListener('click',runReleaseVerification);
