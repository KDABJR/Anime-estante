'use strict';
function ownCatalogRows(){return cloudRows.filter(row=>!row.deleted_at&&!row._virtual&&row.user_id===session?.user?.id);}
async function runFormatVerification(){return runMaintenance('formats',async job=>{
 const all=ownCatalogRows(),rows=all.filter(row=>!rowMediaFormat(row));let classified=0,removed=0,movies=0;
 await walkCatalogRows(rows,job,async(row,media)=>{if(!MEDIA_FORMATS.includes(media.format))throw Error('Formato não confirmado.');job.check();const result=await shelfRPC('anime_classify_format',{p_anime:row.id,p_revision:row.updated_at,p_format:media.format});job.check();classified++;if(media.format==='MOVIE')movies++;if(result.removed){removed++;row.deleted_at=new Date().toISOString();row.media_format='OVA';}else{Object.assign(row,result.item);if(!media._confirmed)await saveCatalogDetails(row,media);}rememberFormatRow(row);collectionMutationVersion++;});
 return classified+' classificados · '+(all.length-rows.length)+' já confirmados, sem nova consulta · '+removed+' OVA(s) removido(s) · '+movies+' filme(s).';
});}
async function runTitleVerification(){if(typeof runIncrementalCatalog==='function')return runIncrementalCatalog('titles');return runMaintenance('titles',async job=>{
 const rows=ownCatalogRows().filter(row=>!row.alternate_title?.trim()||!readableTitle(row.title)||!readableTitle(row.alternate_title));let count=0;
 await walkCatalogRows(rows,job,async(row,media)=>{
  const primary=readableTitle(row.title)?row.title:primaryTitle(media);if(!primary)throw Error('Título romanizado não encontrado.');const alternate=secondaryTitle(media,primary),fields={};if(primary!==row.title)fields.title=primary;if(alternate||!readableTitle(row.alternate_title))fields.alternate_title=alternate;
  const originals=[row.title,row.alternate_title].filter(value=>value&&!readableTitle(value));let notes=row.notes||'';for(const name of originals)if(!notes.includes(name))notes+=(notes?'\n':'')+'Título original: '+name;if(notes!==(row.notes||''))fields.notes=notes;
  if(Object.keys(fields).length){job.check();await patchMetadata(row,fields);count++;collectionMutationVersion++;}else job.warn(row.title+' — outro título legível ainda não disponível.');
  job.check();await saveCatalogDetails(row,media);
 },{fresh:true});return count+' nomes corrigidos ou completados.';
});}
async function runCoverVerification(){if(typeof runIncrementalCatalog==='function')return runIncrementalCatalog('covers');return runMaintenance('covers',async job=>{
 const rows=ownCatalogRows().filter(row=>!row.cover_path);let added=0;
 await walkCatalogRows(rows,job,async(row,media)=>{
  if(row.cover_path)return;job.check();const cover=await catalogCover(row.id,media.coverImage?.large);job.check();if(row.cover_path)return;await patchMetadata(row,{cover_path:cover});added++;collectionMutationVersion++;await saveCatalogDetails(row,media);
 },{fresh:true});return added+' capa(s) adicionada(s) · '+job.warnings.length+' título(s) para revisar ou tentar novamente.';
});}
async function runCategoryVerification(){if(typeof runIncrementalCatalog==='function')return runIncrementalCatalog('categories');return runMaintenance('categories',async job=>{
 if(!metadataAvailable)throw Error('Execute Atualizar-2.17.sql no Supabase para ativar as categorias.');
 const all=ownCatalogRows(),rows=all.filter(row=>!detailsForRow(row));let updated=0;await walkCatalogRows(rows,job,async(row,media)=>{job.check();await saveCatalogDetails(row,media);updated++;});return updated+' título(s) com categorias verificadas · '+(all.length-rows.length)+' já preenchidos.';
});}
function duplicateMetadataIdentity(row){const data=detailsForRow(row),source=sourceIdentity(row);return data?.anilist_id?'anilist:'+data.anilist_id:source?(source.kind==='id'?'anilist:':'mal:')+source.id:'';}
function duplicateCandidateNames(row){return [...new Set([row.title,row.alternate_title,...(detailsForRow(row)?.names||[])].filter(Boolean))];}
function duplicateResolvedReason(a,b){
 const left=rowRelease(a),right=rowRelease(b);if(left.explicit&&right.explicit&&!sameDuplicateNumber(a,b))return null;
 const one=duplicateMetadataIdentity(a),two=duplicateMetadataIdentity(b);if(one&&one===two)return 'Mesmo lançamento confirmado no catálogo; nomes diferentes';
 if(detailsForRow(a)&&detailsForRow(b)&&one!==two)return null;
 return duplicatePairReason(a,b);
}
async function runDuplicateVerification(){return runMaintenance('duplicates',async job=>{
 await Promise.all([loadImportAliases(),loadIgnoredDuplicates()]);job.check();const rows=duplicateRows();
 // Persist confirmed identities, so future scans need only compare local data.
 const unknown=rows.filter(row=>!detailsForRow(row));if(unknown.length&&metadataAvailable){job.phase='Etapa 1/2: identificar';await walkCatalogRows(unknown,job,async(row,media)=>{job.check();await saveCatalogDetails(row,media);});if(job.stopped()){renderDuplicates();return 'Identificações salvas; repita a varredura para comparar os títulos.';}}
 const groups=new Map();job.label('Preparando comparação de '+rows.length+' títulos…');
 for(let i=0;i<rows.length;i++){
  if(job.stopped())break;const row=rows[i],keys=new Set();for(const name of duplicateCandidateNames(row)){keys.add('name:'+nameKey(name));keys.add('family:'+franchiseKey(name));}const id=duplicateMetadataIdentity(row);if(id)keys.add('identity:'+id);if(row.cover_path&&/^[a-f0-9]{64}\./i.test(row.cover_path.split('/').pop()))keys.add('cover:'+row.cover_path.split('/').pop());for(const key of keys){if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row);}if(i%100===0)await pause(0);
 }
 if(job.stopped())return 'Preparação pausada.';
 // Count unique candidate pairs first, then report only completed comparisons.
 const pairs=new Map();for(const group of groups.values())for(let i=0;i<group.length;i++)for(let j=i+1;j<group.length;j++){const key=duplicatePairKey(group[i].id,group[j].id);pairs.set(key,[group[i],group[j]]);if(pairs.size%500===0){await pause(0);if(job.stopped())return 'Preparação das comparações pausada.';}}
 const results=[];let done=0;job.phase='Etapa 2/2: comparar';job.step(0,pairs.size,'Comparando possíveis duplicados…');
 for(const [a,b] of pairs.values()){
  if(job.stopped())break;const reason=duplicateResolvedReason(a,b);if(reason){const [left,right]=[a,b].sort((x,y)=>x.added_at&&y.added_at?Date.parse(x.added_at)-Date.parse(y.added_at):x.id.localeCompare(y.id));results.push({left:left.id,right:right.id,reason});}done++;job.step(done,pairs.size,'Analisando '+rows.length+' títulos · '+results.length+' possível(is) duplicata(s)');if(done%100===0)await pause(0);
 }
 duplicateScanResults=results;duplicateScanReady=true;renderDuplicates();return results.length+' possível(is) duplicata(s) para revisar. Nenhum registro foi unido automaticamente.';
});}
el('findMissingCovers').addEventListener('click',runCoverVerification);
el('fillCategories').addEventListener('click',runCategoryVerification);
