'use strict';
(()=>{
 const sourceCollection=cloudCollection,sourceRequest=request,sourceSession=keepSession;
 const interval=30000,fallback=300000,prefix='anime-estante-covers-v1-',cacheBase='https://kdabjr.github.io/Anime-estante/.cover-store/';
 let context='',version=null,permissions=null,readAt=0,fullAt=0,epoch=-1,flight=null,missing=false,canCache=false,generation=0,bucketPromise=null,queue=Promise.resolve();
 const contextKey=()=>session?.user?.id?session.user.id+':'+(typeof sharingTarget==='string'?sharingTarget:''):'';
 const missingRPC=error=>/Could not find.*anime_sync_version|anime_sync_version.*(schema cache|does not exist)/i.test(error.message);
 function invalidateMetadata(){if(typeof metadataLoadedAt!=='undefined')metadataLoadedAt=0;if(typeof formatCacheAt!=='undefined')formatCacheAt=0;}
 function emptyView(){cloudRows=[];lastData='';clearCoverCache();if(typeof render==='function')render();}
 function serial(task){const result=queue.then(task);queue=result.catch(()=>{});return result;}
 async function purge(user){generation++;bucketPromise=null;if(!user)return;await serial(async()=>{try{await window.caches?.delete(prefix+user);}catch{}});}
 keepSession=function(value){const previous=session?.user?.id;sourceSession(value);if(previous!==session?.user?.id||!value){context='';version=null;permissions=null;readAt=0;canCache=false;void purge(previous);}};
 cloudCollection=async function(){
  const key=contextKey();if(!key)return sourceCollection();
  if(context!==key){context=key;version=null;permissions=null;readAt=0;fullAt=0;epoch=-1;canCache=false;bucketPromise=null;generation++;}
  if(flight){if(flight.key===key)return flight.promise;try{await flight.promise;}catch{}return cloudCollection();}
  const now=Date.now(),mutation=collectionMutationVersion;
  if(epoch===mutation&&readAt&&now-readAt<(missing?fallback:interval))return collectionSnapshot();
  const task=(async()=>{
   let next=null;
   if(!missing){
    try{next=await shelfRPC('anime_sync_version',{p_target:typeof sharingTarget==='string'&&sharingTarget?sharingTarget:null});}
    catch(error){if(missingRPC(error)){missing=true;canCache=false;}else{
     if(/revogado|compartilhada|permission denied|Entre na sua conta|sessão expirou/i.test(error.message)){const user=session?.user?.id;emptyView();canCache=false;void purge(user);if(typeof sharingTarget!=='undefined'){sharingTarget='';sharingReadonly=false;}}
     throw error;
    }}
   }
   if(contextKey()!==key)throw Error('Conta ou coleção alterada; atualize a tela.');
   const stamp=next?JSON.stringify(next):null;
   if(next){
    canCache=true;
    if(permissions!==null&&permissions!==next.access){clearCoverCache();await purge(session.user.id);}
    permissions=next.access;
    if(version===stamp&&epoch===mutation){readAt=Date.now();return collectionSnapshot();}
   }else if(epoch===mutation&&fullAt&&Date.now()-fullAt<fallback){readAt=Date.now();return collectionSnapshot();}
   invalidateMetadata();const snapshot=await sourceCollection();
   if(contextKey()!==key){emptyView();throw Error('Conta ou coleção alterada; atualize a tela.');}
   if(mutation===collectionMutationVersion){version=stamp;epoch=mutation;readAt=Date.now();fullAt=readAt;}else{version=null;readAt=0;}
   return snapshot;
  })();flight={key,promise:task};
  try{return await task;}finally{if(flight?.promise===task)flight=null;}
 };
 async function bucket(user){
  if(!window.caches)return null;
  if(!bucketPromise)bucketPromise=(async()=>{const cache=await window.caches.open(prefix+user);const response=await cache.match(cacheBase+'index');let entries=[];if(response){try{entries=await response.json();}catch{}}
   const index=new Map(entries.filter(entry=>Array.isArray(entry)&&typeof entry[0]==='string'&&Number.isFinite(entry[1]?.size)&&entry[1].size>=0));return {cache,index};})().catch(()=>null);
  return bucketPromise;
 }
 async function coverKey(path){const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(path)));return cacheBase+[...bytes].map(value=>value.toString(16).padStart(2,'0')).join('');}
 async function persist(store,url,response,blob,user,access,guard){
  if(blob.size>3*1024*1024)return;
  await serial(async()=>{
   if(generation!==guard||session?.user?.id!==user||permissions!==access||!canCache)return;
   try{
    await store.cache.put(url,new Response(blob,{headers:{'Content-Type':blob.type||response.headers.get('Content-Type')||'image/jpeg','X-Anime-Access':String(access)}}));
    store.index.delete(url);store.index.set(url,{size:blob.size,at:Date.now()});let size=[...store.index.values()].reduce((sum,item)=>sum+item.size,0);
    while(store.index.size>2048||size>96*1024*1024){const [old,entry]=store.index.entries().next().value;await store.cache.delete(old);store.index.delete(old);size-=entry.size;}
    await store.cache.put(cacheBase+'index',Response.json([...store.index]));
   }catch{}
  });
 }
 request=async function(path,options={}){
  if(!path.startsWith('/api/cover/')||!canCache)return sourceRequest(path,options);
  const row=cloudRows.find(row=>row.id===decodeURIComponent(path.slice('/api/cover/'.length))),user=session?.user?.id;if(!row?.cover_path||!user)return sourceRequest(path,options);
  const access=permissions,guard=generation,url=await coverKey(row.cover_path),store=await bucket(user);
  if(store){try{const entry=store.index.get(url);if(entry&&Date.now()-entry.at<14*86400000){const cached=await store.cache.match(url);if(cached?.ok&&cached.headers.get('X-Anime-Access')===String(access)&&generation===guard&&session?.user?.id===user)return cached;}}catch{}}
  if(session?.user?.id!==user||generation!==guard)throw Error('Conta ou permissões alteradas.');
  const response=await sourceRequest(path,options);
  if(session?.user?.id!==user||generation!==guard)throw Error('Conta ou permissões alteradas.');
  if(store&&response.ok){const copy=response.clone();void copy.blob().then(blob=>persist(store,url,response,blob,user,access,guard)).catch(()=>{});}
  return response;
 };
 // Disponível para conferências locais; não contém credenciais ou dados privados.
 window.animeEconomy={reset(){readAt=0;version=null;},flush:()=>queue,interval,fallback};
})();
