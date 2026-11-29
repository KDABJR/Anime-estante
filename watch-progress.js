'use strict';
let watchProgressViewer=null,watchProgressBusy=false;
function watchProgressState(){
 const row=watchingItem&&cloudRows.find(row=>row.id===watchingItem.Id&&!row.deleted_at);
 const allowed=!!session?.user?.id&&watchProgressViewer===session.user.id&&!sharingReadonly&&row?.user_id===session.user.id;
 const episode=watchingItem?.Status==='Assistido'&&watchingItem.Total>0?watchingItem.Total:watchingItem?.Episode||0;
 el('watchEpisode').value=episode;el('watchEpisode').max=watchingItem?.Total||100000;el('watchEpisode').disabled=!allowed;
 el('watchProgressSave').disabled=!allowed||watchProgressBusy;el('watchProgressInfo').textContent=allowed?'Ao salvar, o anime fica como Assistindo apenas na sua conta.':'Abra o anime na sua coleção para salvar o próprio progresso.';
 return {episode,total:watchingItem?.Total||0,progressAllowed:allowed};
}
async function saveWatchProgress(episode){
 const user=session?.user?.id,item=watchingItem&&{...watchingItem};
 if(!user||watchProgressViewer!==user||!item||sharingReadonly)throw new Error('Abra o anime na sua coleção para salvar o próprio progresso.');
 if(watchProgressBusy||pending||importing)throw new Error('Aguarde a gravação atual terminar.');
 if(!Number.isInteger(episode)||episode<0||episode>100000||(item.Total>0&&episode>item.Total))throw new Error('Informe um episódio inteiro entre 0 e '+(item.Total||100000)+'.');
 const original=cloudRows.find(row=>row.id===item.Id);
 if(!original||original.user_id!==user||original.deleted_at||original.updated_at!==item.Revision)throw new Error('Este anime mudou. Volte à estante, atualize e abra-o novamente.');
 const id=uuid(item.Id),existing=!original._virtual,revision=original.updated_at;
 const body=existing?{status:'Assistindo',episode}:personalSharedRow(original,{status:'Assistindo',episode});
 const path='/rest/v1/animes'+(existing?'?user_id=eq.'+user+'&id=eq.'+id+'&updated_at=eq.'+encodeURIComponent(revision):'');
 watchProgressBusy=true;pending=true;el('watchProgressSave').disabled=true;
 try{
  const response=await send(path,{method:existing?'PATCH':'POST',headers:{'Content-Type':'application/json',Prefer:'return=representation'},body:JSON.stringify(body)});
  const rows=await response.json();if(!rows.length)throw new Error('Este anime mudou em outro aparelho. Atualize a coleção antes de tentar novamente.');
  if(session?.user?.id!==user)throw new Error('A conta mudou. Consulte o progresso na conta usada para salvar.');
  const fresh={...original,...rows[0],_virtual:false};collectionMutationVersion++;
  const index=cloudRows.findIndex(row=>row.id===id);if(index<0)cloudRows.push(fresh);else cloudRows[index]=fresh;
  const saved=collectionItem(fresh),position=items.findIndex(row=>row.Id===id);if(position<0)items.push(saved);else items[position]=saved;
  if(watchingItem?.Id===id)watchingItem=saved;if(active?.Id===id)active=saved;
  lastData='';render();el('connection').textContent='Progresso salvo na sua conta · Assistindo · episódio '+saved.Episode+'.';
  return saved;
 }finally{watchProgressBusy=false;pending=false;el('watchProgressSave').disabled=false;}
}
el('watchProgressForm').addEventListener('submit',async event=>{
 event.preventDefault();el('watchProgressInfo').textContent='Salvando…';
 try{if(!el('watchEpisode').value.trim())throw new Error('Informe o último episódio assistido.');const saved=await saveWatchProgress(Number(el('watchEpisode').value));el('watchProgressInfo').textContent='Salvo · Assistindo · episódio '+saved.Episode+'.';}
 catch(error){el('watchProgressInfo').textContent=error.message;}
});
window.chrome?.webview?.addEventListener('message',async event=>{
 const message=event.data;if(message?.type!=='watchProgressSave')return;
 const result={type:'watchProgressResult',requestId:message.requestId,animeId:message.animeId,ok:false};
 try{
  if(!watchingItem||message.animeId!==watchingItem.Id)throw new Error('A reprodução mudou. Abra novamente o anime.');
  const episode=Number(message.episode);if(String(message.episode).trim()==='')throw new Error('Informe o último episódio assistido.');
  const saved=await saveWatchProgress(episode);Object.assign(result,{ok:true,episode:saved.Episode,status:saved.Status});
 }catch(error){result.error=error.message;}
 window.chrome?.webview?.postMessage(result);
});
