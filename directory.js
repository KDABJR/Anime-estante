'use strict';
let directoryAccounts=[],directoryPage=0,directoryTotal=0,directoryBusy=false,directoryLoaded=false,directoryTicket=0,directoryTimer;
const directorySize=24;
function renderAccountDirectory(){
 const list=el('accountDirectoryList');list.replaceChildren();
 for(const person of directoryAccounts){
  const card=document.createElement('article');card.className='directory-card';
  const name=document.createElement('strong');name.textContent=accountName(person.username);
  const status=document.createElement('span');status.className='small';
  const actions=document.createElement('div');actions.className='actions';
  const friend=friendsData.friends.some(item=>item.user_id===person.user_id);
  const incoming=friendsData.incoming.some(item=>item.user_id===person.user_id);
  const outgoing=friendsData.outgoing.some(item=>item.user_id===person.user_id);
  const button=(label,action,primary=false)=>{const node=friendsButton(label,action);if(primary)node.className='primary';node.disabled=importing||pending;actions.append(node);};
  if(friend){status.textContent='Vocês já são amigos';button('Ver coleção',()=>openFriendCollection(person.user_id));}
  else if(incoming){status.textContent='Enviou um pedido para você';button('Aceitar',()=>friendAction('answer',{p_user:person.user_id,p_accept:true}),true);button('Recusar',()=>friendAction('answer',{p_user:person.user_id,p_accept:false}));}
  else if(outgoing){status.textContent='Aguardando resposta';button('Cancelar pedido',()=>friendAction('cancel',{p_user:person.user_id}));}
  else{status.textContent='Adicionar à sua lista de amigos';button('Adicionar amigo',()=>friendAction('request',{p_username:person.username}),true);}
  card.append(name,status,actions);list.append(card);
 }
 const totalPages=Math.max(1,Math.ceil(directoryTotal/directorySize));
 el('accountDirectoryCount').textContent=directoryLoaded?directoryTotal+' conta(s) encontrada(s)':'';
 el('accountDirectoryEmpty').hidden=directoryBusy||!directoryLoaded||directoryAccounts.length>0;
 el('directoryPages').hidden=totalPages<=1;
 el('directoryPageNumber').textContent='Página '+(directoryPage+1)+' de '+totalPages;
 el('directoryPrevious').disabled=directoryBusy||directoryPage===0;
 el('directoryNext').disabled=directoryBusy||directoryPage>=totalPages-1;
 el('directoryRefresh').disabled=directoryBusy;
}
async function loadAccountDirectory(){
 const ticket=++directoryTicket,userId=session?.user?.id;
 if(!session)return;
 directoryBusy=true;el('accountDirectoryInfo').textContent='Carregando contas…';renderAccountDirectory();
 try{
  const result=await shelfRPC('anime_account_directory',{p_search:el('accountDirectorySearch').value.trim(),p_offset:directoryPage*directorySize});
  if(ticket!==directoryTicket||session?.user?.id!==userId)return;
  directoryAccounts=result.accounts;directoryTotal=result.total;directoryLoaded=true;
  const lastPage=Math.max(0,Math.ceil(directoryTotal/directorySize)-1);
  if(directoryPage>lastPage){directoryPage=lastPage;await loadAccountDirectory();return;}
  el('accountDirectoryInfo').textContent='';
 }catch(error){
  if(ticket!==directoryTicket||session?.user?.id!==userId)return;
  el('accountDirectoryInfo').textContent=/Could not find.*anime_account_directory|anime_account_directory.*(schema cache|does not exist)/i.test(error.message)?'Execute Contas-e-Amigos-2.12.sql no Supabase para ativar a lista de contas.':error.message;
 }finally{if(ticket===directoryTicket){directoryBusy=false;renderAccountDirectory();}}
}
function resetAccountDirectory(){
 directoryTicket++;clearTimeout(directoryTimer);directoryAccounts=[];directoryPage=0;directoryTotal=0;directoryLoaded=false;directoryBusy=false;
 el('accountDirectorySearch').value='';el('accountDirectoryInfo').textContent='';renderAccountDirectory();
}
el('accountDirectorySearch').addEventListener('input',()=>{
 directoryTicket++;clearTimeout(directoryTimer);directoryPage=0;directoryAccounts=[];directoryLoaded=false;directoryBusy=true;
 el('accountDirectoryInfo').textContent='Buscando contas…';renderAccountDirectory();
 directoryTimer=setTimeout(()=>loadAccountDirectory(),300);
});
el('directoryRefresh').addEventListener('click',()=>{clearTimeout(directoryTimer);loadAccountDirectory();});
el('directoryPrevious').addEventListener('click',()=>{if(directoryBusy||directoryPage===0)return;directoryPage--;loadAccountDirectory();});
el('directoryNext').addEventListener('click',()=>{if(directoryBusy||(directoryPage+1)*directorySize>=directoryTotal)return;directoryPage++;loadAccountDirectory();});
setInterval(()=>{if(session&&!document.hidden&&friendsTabActive==='friends'&&!directoryBusy&&!pending&&!importing)loadAccountDirectory();},30000);
