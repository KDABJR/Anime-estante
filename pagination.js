'use strict';
let paginationTotal=1;
function pageLinks(total,current){
 const visible=new Set();
 for(let number=1;number<=Math.min(3,total);number++)visible.add(number);
 for(let number=Math.max(1,total-2);number<=total;number++)visible.add(number);
 for(let number=Math.max(1,current-1);number<=Math.min(total,current+1);number++)visible.add(number);
 const links=[];let previous=0;
 for(const number of [...visible].sort((a,b)=>a-b)){
  if(number-previous===2)links.push(previous+1);
  else if(number-previous>2)links.push('…');
  links.push(number);previous=number;
 }
 return links;
}
function goToPage(number){
 if(!Number.isInteger(number)||number<1||number>paginationTotal)return false;
 page=number-1;render();window.scrollTo(0,0);return true;
}
function renderPagination(total){
 paginationTotal=total;
 const container=el('pageLinks');container.replaceChildren();
 for(const value of pageLinks(total,page+1)){
  const button=document.createElement('button');button.type='button';button.textContent=String(value);
  if(value==='…'){
   button.className='page-gap';button.setAttribute('aria-label','Digitar o número da página');
   button.setAttribute('aria-haspopup','dialog');button.addEventListener('click',openPageJump);
  }else{
   button.setAttribute('aria-label','Página '+value);
   if(value===page+1)button.setAttribute('aria-current','page');
   button.addEventListener('click',()=>goToPage(value));
  }
  container.append(button);
 }
 el('pageNumber').textContent='Página '+(page+1)+' de '+total;
 el('pageJumpInput').max=String(total);
 el('pageJumpRange').textContent='Digite uma página de 1 a '+total+'.';
}
function openPageJump(){
 el('pageJumpInput').value=String(page+1);el('pageJumpError').textContent='';
 el('pageJumpDialog').showModal();el('pageJumpInput').focus();el('pageJumpInput').select();
}
el('pageJumpForm').addEventListener('submit',event=>{
 event.preventDefault();const value=el('pageJumpInput').value.trim();
 const number=/^\d+$/.test(value)?Number(value):NaN;
 if(!goToPage(number)){
  el('pageJumpError').textContent='Escolha uma página inteira entre 1 e '+paginationTotal+'.';
  el('pageJumpInput').focus();return;
 }
 el('pageJumpDialog').close();
});
el('pageJumpCancel').addEventListener('click',()=>el('pageJumpDialog').close());
