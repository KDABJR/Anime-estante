'use strict';
let recommendationExtraUrls=[],recommendationExtraButtons=[],recommendationLimitUser=null;
let recommendationData=null,recommendationBusy=false,recommendationLast='',recommendationCover=null,recommendationTicket=0;
function resetRecommendations(){clearExtraRecommendations();recommendationLimitUser=null;recommendationTicket++;recommendationData=null;recommendationLast='';recommendationBusy=false;if(recommendationCover)URL.revokeObjectURL(recommendationCover);recommendationCover=null;el('recommendationCard').hidden=true;el('recommendationEmpty').hidden=true;el('recommendationInfo').textContent='';el('recommendationRefresh').textContent='';for(const id of ['recommendationTitle','recommendationAlternate','recommendationPeople','recommendationScore','recommendationEpisodes'])el(id).textContent='';el('recommendationArt').replaceChildren();}
function watcherNames(watchers){const names=watchers.map(person=>accountName(person.username,person.label));return names.length<2?(names[0]||'Uma pessoa'):names.slice(0,-1).join(', ')+' e '+names.at(-1);}
async function refreshRecommendations(force=false){
 if(!session || document.hidden || friendsTabActive!=='recommended' || pending || importing || loading || recommendationBusy)return;
 recommendationBusy=true;const ticket=++recommendationTicket,viewer=session.user?.id;
 try{
  const requested=recommendationAmount();const data=await shelfRPC('anime_recommendations',{p_limit:requested});data.recommendations=(data.recommendations||[]).filter(item=>Number(item.average)>7).slice(0,requested);data.recommendation=data.recommendations[0]||null;
  if(ticket!==recommendationTicket || session?.user?.id!==viewer)return;
  const signature=JSON.stringify(data);if(!force && signature===recommendationLast)return;
  recommendationData=data;recommendationLast=signature;
  clearExtraRecommendations();renderExtraRecommendations(data.recommendations.slice(1),ticket,viewer);el('recommendationInfo').textContent=data.recommendations.length+' de '+data.eligible_count+' recomendação(ões) elegíveis · média acima de 7,0';el('recommendationEmpty').hidden=!!data.recommendation;el('recommendationCard').hidden=!data.recommendation;
  if(data.next_refresh_at){const time=new Date(data.next_refresh_at);el('recommendationRefresh').textContent='Próxima troca às '+time.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})+(data.eligible_count?' · '+data.eligible_count+' opção(ões) para você':'');}
  if(recommendationCover)URL.revokeObjectURL(recommendationCover);recommendationCover=null;
  const rec=data.recommendation;if(!rec)return;
  el('recommendationTitle').textContent=rec.title;el('recommendationAlternate').textContent=rec.alternate_title||'';
  el('recommendationAlternate').hidden=!rec.alternate_title;
  el('recommendationWant').textContent=rec.own_status==='Quero assistir'?'Na sua lista de Quero assistir':'Quero assistir';el('recommendationWant').disabled=rec.own_status==='Quero assistir';
  const names=watcherNames(rec.watchers);
  el('recommendationPeople').textContent=names+(rec.watcher_count===1?' já assistiu a este anime.':' já assistiram a este anime.');
  el('recommendationScore').textContent=rec.rating_count?'Média de quem avaliou: '+formatRating(rec.average)+'/10 · '+rec.rating_count+' avaliação(ões)':'Essas pessoas ainda não deram uma nota.';
  el('recommendationEpisodes').textContent=rec.total?rec.total+' episódios':'Total de episódios ainda não informado';
  const art=el('recommendationArt');art.replaceChildren();art.textContent=rec.cover_path?'Carregando capa…':'Sem capa';
  if(rec.cover_path){
   try{
    const response=await send('/storage/v1/object/authenticated/anime-covers/'+rec.cover_path.split('/').map(encodeURIComponent).join('/'));
    const blob=await response.blob();if(ticket!==recommendationTicket)return;
    const image=new Image();image.alt='Capa de '+rec.title;recommendationCover=URL.createObjectURL(blob);image.src=recommendationCover;art.replaceChildren(image);
   }catch{if(ticket===recommendationTicket)art.textContent='Capa indisponível';}
  }
 }catch(error){
  if(ticket===recommendationTicket){recommendationData=null;recommendationLast='';el('recommendationCard').hidden=true;el('recommendationEmpty').hidden=true;
   clearExtraRecommendations();el('recommendationInfo').textContent=/Could not find.*anime_recommendation|function.*anime_recommendation.*does not exist/i.test(error.message)?(isAppOwner()?'Execute Atualizar-2.15.sql no Supabase para ativar estas recomendações.':'As novas recomendações precisam ser ativadas pela @KDAB.'):error.message;}
 }finally{if(ticket===recommendationTicket)recommendationBusy=false;}
}
async function markRecommendationSeen(status='Assistido',rec=recommendationData?.recommendation){
 if(!rec || !session || importing || pending || loading || recommendationBusy)return;
 let failure=null;importing=true;for(const button of recommendationExtraButtons)button.disabled=true;el('recommendationSeen').disabled=el('recommendationWant').disabled=true;el('recommendationInfo').textContent='Atualizando apenas o seu progresso…';
 try{
  const result=await shelfRPC('anime_recommendation_status',{p_source_user:rec.source_user,p_source_anime:rec.source_anime,p_status:status});if(result.kept_finished)failure='Esse anime já foi marcado como Assistido em sua conta. O status foi preservado.';
  sharingTarget='';sharingReadonly=false;lastData='';page=0;
  el('filter').value='';el('search').value='';el('onlyFavorites').checked=false;
  el('recommendationInfo').textContent='Marcado como Assistido na sua conta.';
 }catch(error){failure=error.message;el('recommendationInfo').textContent=error.message;}
 finally{importing=false;el('recommendationSeen').disabled=el('recommendationWant').disabled=false;await load();await refreshRecommendations(true);el('recommendationInfo').textContent=failure||(status==='Quero assistir'?'Adicionado a Quero assistir apenas na sua conta.':'Marcado como Assistido apenas na sua conta.');}
}
function viewRecommendation(rec=recommendationData?.recommendation){
 if(!rec)return;
 if(importing||pending||loading||recommendationBusy||editor.open){el('recommendationInfo').textContent='Aguarde a atualização terminar.';return;}
 sharingTarget=rec.source_user;sharingReadonly=true;lastData='';page=0;el('filter').value='';el('onlyFavorites').checked=false;el('search').value=rec.title;
 selectAppTab('collection');applySharingAccess();load();
}
el('recommendedTabButton').addEventListener('click',()=>selectAppTab('recommended'));
el('recommendationSeen').addEventListener('click',()=>markRecommendationSeen());
el('recommendationView').addEventListener('click',()=>viewRecommendation());
setInterval(()=>{refreshRecommendations().catch(()=>{});},15000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshRecommendations().catch(()=>{});});

el('recommendationWant').addEventListener('click',()=>markRecommendationSeen('Quero assistir'));

function recommendationAmount(){const user=session?.user?.id;if(recommendationLimitUser!==user){recommendationLimitUser=user;let amount=10;try{amount=Number(localStorage.getItem('anime-estante-recommendation-amount:'+user))||10;}catch{}el('recommendationAmount').value=String(Math.max(1,Math.min(10,amount)));}return Math.max(1,Math.min(10,Number(el('recommendationAmount').value)||10));}
function clearExtraRecommendations(){for(const url of recommendationExtraUrls)URL.revokeObjectURL(url);recommendationExtraUrls=[];recommendationExtraButtons=[];el('recommendationExtraList').replaceChildren();}
function renderExtraRecommendations(list,ticket,user){for(const rec of list){const card=document.createElement('article');card.className='recommendation-card';const art=textNode('div',rec.cover_path?'Carregando capa…':'Sem capa','recommendation-art'),body=textNode('div','','recommendation-body');body.append(textNode('span','PARA A SUA PRÓXIMA MARATONA','recommendation-kicker'),textNode('h3',rec.title));if(rec.alternate_title)body.append(textNode('p',rec.alternate_title,'small'));body.append(textNode('p',watcherNames(rec.watchers)+(rec.watcher_count===1?' já assistiu a este anime.':' já assistiram a este anime.')),textNode('p','Média de quem avaliou: '+formatRating(rec.average)+'/10 · '+rec.rating_count+' avaliação(ões)','recommendation-score'),textNode('p',rec.total?rec.total+' episódios':'Total de episódios ainda não informado','small'));const actions=textNode('div','','actions');for(const [label,action] of [[rec.own_status==='Quero assistir'?'Na sua lista de Quero assistir':'Quero assistir',()=>markRecommendationSeen('Quero assistir',rec)],['Já assisti',()=>markRecommendationSeen('Assistido',rec)],['Ver na coleção de quem assistiu',()=>viewRecommendation(rec)]]){const button=document.createElement('button');button.type='button';button.textContent=label;button.disabled=label==='Na sua lista de Quero assistir';button.addEventListener('click',action);actions.append(button);recommendationExtraButtons.push(button);}body.append(actions);card.append(art,body);el('recommendationExtraList').append(card);if(rec.cover_path)loadExtraRecommendationCover(rec,art,ticket,user);}}
async function loadExtraRecommendationCover(rec,art,ticket,user){try{const response=await send('/storage/v1/object/authenticated/anime-covers/'+rec.cover_path.split('/').map(encodeURIComponent).join('/'));const blob=await response.blob();if(ticket!==recommendationTicket||session?.user?.id!==user)return;const image=new Image();image.alt='Capa de '+rec.title;const url=URL.createObjectURL(blob);recommendationExtraUrls.push(url);image.src=url;art.replaceChildren(image);}catch{if(ticket===recommendationTicket)art.textContent='Capa indisponível';}}
for(let amount=1;amount<=10;amount++)el('recommendationAmount').add(new Option(String(amount),String(amount)));el('recommendationAmount').value='10';
el('recommendationAmount').addEventListener('change',()=>{if(!session||importing||pending)return;try{localStorage.setItem('anime-estante-recommendation-amount:'+session.user.id,el('recommendationAmount').value);}catch{}recommendationLimitUser=session.user.id;recommendationTicket++;recommendationBusy=false;refreshRecommendations(true).catch(()=>{});});
