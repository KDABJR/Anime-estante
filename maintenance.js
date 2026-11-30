'use strict';
let maintenanceJob=null;
const maintenanceUI={episodes:['updateEpisodes','seasonInfo','seasonErrors'],formats:['organizeFormats','formatInfo','formatWarnings'],duplicates:['scanDuplicates','duplicateScanInfo','duplicateWarnings'],titles:['completeTitles','seasonInfo','seasonErrors'],covers:['findMissingCovers','coversInfo','coversWarnings'],categories:['fillCategories','categoriesInfo','categoriesWarnings'],releases:['updateReleaseDates','releasesInfo','releasesWarnings']};
async function runMaintenance(kind,worker){
 const [button,info,warnings]=maintenanceUI[kind],say=text=>el(info).textContent=text;
 if(!isAppOwner()||sharingReadonly){say('Abra a sua coleção na conta @KDAB.');return;}
 if(importing||pending||editor.open||watchLinkJob){say('Aguarde a operação atual terminar ou pause-a antes de iniciar.');return;}
 const user=session?.user?.id,job={kind,stop:false,warnings:[],done:0,total:0,known:false,check(){if(session?.user?.id!==user||!isAppOwner()||sharingReadonly)throw Error('Conta ou coleção alterada; operação interrompida.');},stopped(){this.check();return this.stop;},warn(text){this.warnings.push(text);},label(text){say(text);},step(done,total,label){this.known=true;this.done=done;this.total=total;const percent=total?Math.floor(done*100/total):100;el(kind+'Progress').max=100;el(kind+'Progress').value=percent;el(kind+'ProgressText').textContent=(this.phase?this.phase+' · ':'')+percent+'% · '+done+' de '+total+' verificados';if(label)say(label);}};
 maintenanceJob=job;importing=true;el(warnings).replaceChildren();el(kind+'Progress').hidden=false;el(kind+'Progress').removeAttribute('value');el(kind+'ProgressText').textContent='Preparando…';el(kind+'Pause').hidden=false;el(kind+'Pause').disabled=false;
 const controls=['organizeFormats','scanDuplicates','completeTitles','findMissingCovers','fillCategories','updateReleaseDates','bulkImport','seasonImport','updateEpisodes','seasonAuto','add'];controls.forEach(id=>el(id).disabled=true);say(loading?'Aguardando a coleção terminar de carregar…':'Atualizando a coleção…');
 try{
  while(loading&&!job.stop){job.check();await pause(120);}job.check();if(!job.stop){await cloudCollection();job.check();await loadCatalogMetadata();job.check();if(typeof loadCatalogChecks==='function')await loadCatalogChecks(true);job.check();}
  if(!job.stop){const result=await worker(job);job.check();say(result+(job.stop?' Pausado; o que já foi concluído foi preservado.':''));}else say('Pausado antes de iniciar a verificação.');
 }catch(error){say(error.message+' Os resultados já salvos foram preservados.');}
 finally{
  if(!job.known){el(kind+'Progress').value=0;el(kind+'ProgressText').textContent=job.stop?'0% · Pausado':'Verificação não iniciada.';}
  for(const message of job.warnings.slice(0,200)){const li=document.createElement('li');li.textContent=message;el(warnings).append(li);}if(job.warnings.length>200){const li=document.createElement('li');li.textContent='Mais '+(job.warnings.length-200)+' aviso(s).';el(warnings).append(li);}
  el(kind+'Pause').hidden=true;maintenanceJob=null;importing=false;controls.forEach(id=>el(id).disabled=false);formatCacheAt=0;lastData='';applySharingAccess();await load();
 }
}
for(const kind of Object.keys(maintenanceUI))el(kind+'Pause').addEventListener('click',()=>{if(maintenanceJob?.kind!==kind)return;maintenanceJob.stop=true;el(maintenanceUI[kind][1]).textContent='Concluindo a operação atual e pausando…';el(kind+'Pause').disabled=true;});
