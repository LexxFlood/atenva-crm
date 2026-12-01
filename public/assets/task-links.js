import {taskIcon} from './task-policy.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fold=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR');
const personName=person=>person.display_name||person.name||'Contato';
const personDetail=person=>[person.email,/^(manual:|import:|instagram:|meta-lead:)/.test(person.phone||'')?'':person.phone].filter(Boolean).join(' · ');

export function taskDealPeople(deal={}){
 const primary=String(deal.contact_id||''),people=new Map();
 for(const person of deal.people||[]){const id=String(person.id||person.contact_id||'');if(id&&Number.isSafeInteger(Number(id))&&Number(id)>0)people.set(id,{...person,id,is_primary:id===primary});}
 if(primary&&!people.has(primary))people.set(primary,{id:primary,name:deal.contact_name,display_name:deal.contact_display_name,phone:deal.phone,email:deal.email,is_primary:true});
 return [...people.values()].sort((a,b)=>Number(b.is_primary)-Number(a.is_primary));
}

export function bindTaskLinks({host,form,contactName='',dealTitle='',api,isCurrent}){
 let timer,controller,searchVersion=0,dealVersion=0,disposed=false,linkedPeople=null,peopleError='';
 const document=host.ownerDocument||globalThis.document;
 const valid=()=>!disposed&&host.isConnected&&isCurrent();
 const value=key=>String(form.elements[key].value||'');
 const stopSearch=()=>{clearTimeout(timer);controller?.abort();searchVersion++;};
 const setContact=(id,name)=>{id=String(id||'');if(id!==value('contact_id'))form.elements.conversation_id.value='';form.elements.contact_id.value=id;contactName=name||'';};
 const closePickers=except=>host.querySelectorAll('[data-task-link]').forEach(picker=>{if(picker!==except)picker.open=false;});
 const resultMarkup=(items,field)=>items.map(item=>`<button type="button" data-task-link-result="${esc(item.id)}" data-task-link-kind="${field}"><strong>${esc(item.title)}</strong><small>${esc(item.subtitle||'')}</small></button>`).join('');
 function paintLinkedPeople(query=''){
  const picker=host.querySelector('[data-task-link="contact_id"] .task-link-picker');if(!picker||!value('deal_id'))return;
  const status=picker.querySelector(':scope>small'),results=picker.querySelector('[data-task-link-results]');
  if(linkedPeople===null){results.innerHTML=peopleError?'<button type="button" data-task-link-retry>Carregar pessoas novamente</button>':'';status.textContent=peopleError||'Carregando pessoas do negócio…';return;}
  const term=fold(query),items=linkedPeople.filter(person=>fold([personName(person),person.email,person.phone].join(' ')).includes(term));
  results.innerHTML=resultMarkup(items.map(person=>({id:person.id,title:personName(person),subtitle:[person.is_primary?'Pessoa principal':'Pessoa vinculada',personDetail(person)].filter(Boolean).join(' · ')})),'contact_id');
  status.textContent=items.length?'Selecione uma pessoa deste negócio.':'Nenhuma pessoa encontrada neste negócio.';
 }
 function render({preservePickers=false}={}){
  const previous=preservePickers?new Map([...host.querySelectorAll('[data-task-link]')].map(picker=>{const input=picker.querySelector?.('[data-task-link-search]');return [picker.dataset.taskLink,{open:picker.open,query:input?.value||'',focused:Boolean(input&&document?.activeElement===input),start:input?.selectionStart,end:input?.selectionEnd}];})):new Map();
  host.innerHTML=[['deal_id','Negócio',dealTitle,'flag'],['contact_id','Contato',contactName,'users']].map(([key,label,name,icon])=>`<div class="task-link-field"><span>${label}</span><details data-task-link="${key}" data-no-motion><summary>${taskIcon(icon)}<span>${esc(name||(value(key)?'Vinculado':'Sem '+label.toLowerCase()))}</span><span aria-hidden="true">⌄</span></summary><div class="task-link-picker"><input type="search" data-task-link-search="${key}" aria-label="Buscar ${label.toLowerCase()}" placeholder="${key==='contact_id'&&value('deal_id')?'Buscar pessoa deste negócio':'Buscar '+label.toLowerCase()}" autocomplete="off">${key==='contact_id'&&value('deal_id')?'':`<button type="button" data-task-link-clear="${key}">Sem ${label.toLowerCase()}</button>`}<div data-task-link-results="${key}"></div><small role="status">Digite pelo menos 2 caracteres.</small></div></details></div>`).join('');
  for(const picker of host.querySelectorAll('[data-task-link]')){const saved=previous.get(picker.dataset.taskLink);if(saved){picker.open=saved.open;const input=picker.querySelector?.('[data-task-link-search]');if(input){input.value=saved.query;if(saved.open&&saved.focused){input.focus?.({preventScroll:true});if(Number.isInteger(saved.start)&&Number.isInteger(saved.end))input.setSelectionRange?.(saved.start,saved.end);}}}}
  paintLinkedPeople(previous.get('contact_id')?.query||'');
 }
 async function loadDeal(id,{select=false}={}){
  const version=++dealVersion;peopleError='';
  try{
   const deal=await api('/api/deals/'+encodeURIComponent(id),{fresh:true});
   if(!valid()||version!==dealVersion||!select&&value('deal_id')!==String(id))return;
   if(Number(deal?.id)!==Number(id))throw new Error('Não foi possível confirmar o negócio selecionado.');
   const people=taskDealPeople(deal),person=people.find(person=>person.id===value('contact_id'))||people.find(person=>person.is_primary)||people[0];
   stopSearch();form.elements.deal_id.value=String(id);dealTitle=deal.title||dealTitle;linkedPeople=people;setContact(person?.id,person?personName(person):'');render({preservePickers:!select});
  }catch(error){if(valid()&&version===dealVersion){peopleError=error.message;if(select){const picker=host.querySelector('[data-task-link="deal_id"] .task-link-picker');picker?.querySelectorAll('button').forEach(button=>button.disabled=false);const status=picker?.querySelector(':scope>small');if(status)status.textContent=error.message;}else paintLinkedPeople();}}
 }
 host.oninput=event=>{
  const field=event.target.dataset.taskLinkSearch;if(!field||!valid())return;stopSearch();
  const query=event.target.value.trim();if(field==='contact_id'&&value('deal_id')){paintLinkedPeople(query);return;}
  const version=searchVersion,picker=event.target.closest('.task-link-picker'),status=picker.querySelector(':scope>small'),results=picker.querySelector('[data-task-link-results]');results.innerHTML='';
  if(query.length<2){status.textContent='Digite pelo menos 2 caracteres.';return;}status.textContent='Buscando…';
  timer=setTimeout(async()=>{controller=new AbortController();try{const data=await api('/api/search?'+new URLSearchParams({q:query}),{signal:controller.signal});if(!valid()||searchVersion!==version)return;const items=(data.results||[]).filter(item=>item.type===(field==='deal_id'?'deal':'contact'));results.innerHTML=resultMarkup(items.map(item=>({...item,title:item.display_name||item.title})),field);status.textContent=items.length?'Selecione um registro.':'Nenhum registro encontrado.';}catch(error){if(valid()&&searchVersion===version&&error.name!=='AbortError')status.textContent=error.message;}},200);
 };
 host.onclick=event=>{
  if(!valid())return;
  const summary=event.target.closest('summary');if(summary){closePickers(summary.closest('[data-task-link]'));return;}
  if(event.target.closest('[data-task-link-retry]')){peopleError='';paintLinkedPeople();void loadDeal(value('deal_id'));return;}
  const clear=event.target.closest('[data-task-link-clear]');
  if(clear){stopSearch();if(clear.dataset.taskLinkClear==='contact_id')setContact('','');else{dealVersion++;form.elements.deal_id.value='';dealTitle='';linkedPeople=null;peopleError='';}render();return;}
  const button=event.target.closest('[data-task-link-result]');if(!button)return;
  const id=button.dataset.taskLinkResult;
  if(button.dataset.taskLinkKind==='contact_id'){
   const person=value('deal_id')?linkedPeople?.find(person=>person.id===id):null;if(value('deal_id')&&!person)return;
   stopSearch();setContact(id,person?personName(person):button.querySelector('strong').textContent);render();return;
  }
  stopSearch();button.closest('.task-link-picker').querySelectorAll('button').forEach(node=>node.disabled=true);button.closest('.task-link-picker').querySelector(':scope>small').textContent='Carregando pessoas do negócio…';void loadDeal(id,{select:true});
 };
 const outside=event=>{for(const picker of host.querySelectorAll('[data-task-link]'))if(!picker.contains(event.target))picker.open=false;};
 const escape=event=>{if(event.key==='Escape')closePickers();};
 document?.addEventListener('pointerdown',outside,{capture:true});document?.addEventListener('click',outside,{capture:true});document?.addEventListener('keydown',escape,{capture:true});
 render();
 if(value('deal_id'))void loadDeal(value('deal_id'));
 else if(value('contact_id')&&!contactName){const id=value('contact_id');void api('/api/contacts/'+encodeURIComponent(id)).then(contact=>{if(valid()&&!value('deal_id')&&value('contact_id')===id){contactName=personName(contact);render();}}).catch(()=>{});}
 return ()=>{disposed=true;dealVersion++;stopSearch();document?.removeEventListener('pointerdown',outside,{capture:true});document?.removeEventListener('click',outside,{capture:true});document?.removeEventListener('keydown',escape,{capture:true});host.oninput=null;host.onclick=null;};
}
