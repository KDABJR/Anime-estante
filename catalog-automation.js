'use strict';
(()=>{
 let device;try{device=localStorage.getItem('anime-catalog-device');if(!/^[0-9a-f-]{36}$/i.test(device||'')){device=crypto.randomUUID();localStorage.setItem('anime-catalog-device',device);}}catch{device=crypto.randomUUID();}
 let lastInput=Date.now(),lastSent=0,lastUser=null,busy=false,settingsAt=0;
 for(const event of ['pointerdown','keydown','wheel','touchstart'])document.addEventListener(event,()=>{lastInput=Date.now();void touch();},{passive:true});
 const unavailable=error=>/Could not find.*catalog_|catalog_.*(schema cache|does not exist)/i.test(error.message);
 async function touch(){
  const user=session?.user?.id,playback=typeof watchingItem!=='undefined'&&!!watchingItem;if(!user||(document.hidden&&!playback))return;
  if(lastUser===user&&Date.now()-lastSent<60000)return;
  if(Date.now()-lastInput>90000&&!playback&&!importing&&!pending)return;
  lastUser=user;lastSent=Date.now();try{await shelfRPC('catalog_activity_touch',{p_device:device,p_active:true,p_version:'2.20'});}catch{}
 }
 async function status(save=false){
  if(!session||!isAppOwner()||busy)return;busy=true;
  const info=el('catalogAutoInfo');
  try{const args=save?{p_enabled:el('catalogAutoEnabled').checked,p_time:el('catalogAutoTime').value||'04:00',p_idle:Number(el('catalogAutoIdle').value)}:{};
   if(save&&(!Number.isInteger(args.p_idle)||args.p_idle<5||args.p_idle>240))throw Error('Use de 5 a 240 minutos sem atividade.');
   const result=await shelfRPC('catalog_auto_settings',args);if(!isAppOwner())return;
   el('catalogAutoEnabled').checked=result.enabled;el('catalogAutoTime').value=result.start_time.slice(0,5);el('catalogAutoIdle').value=result.idle_minutes;
   const when=result.last_started?new Date(result.last_started).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'Ainda não executada';
   info.textContent=(result.enabled?'Ativada · ':'Desligada · ')+result.last_status+' · Última execução: '+when+' · '+result.processed+' verificados · '+result.updated+' com dados recebidos · '+result.unresolved+' pendentes.'+(result.last_error?' Aviso: '+result.last_error:'')+(save?' Configuração salva; a execução depende do serviço agendado instalado na nuvem.':'');
   settingsAt=Date.now();
  }catch(error){info.textContent=unavailable(error)?'Execute Atualizar-2.20.sql e configure o serviço na nuvem. A rotina permanece desligada.':error.message;}
  finally{busy=false;}
 }
 el('catalogAutoSave').addEventListener('click',()=>status(true));el('catalogAutoRefresh').addEventListener('click',()=>status());
 const access=applySharingAccess;applySharingAccess=function(){access();void touch();if(isAppOwner()&&Date.now()-settingsAt>60000)void status();};
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){lastInput=Date.now();void touch();}});
 setInterval(touch,60000);
})();
