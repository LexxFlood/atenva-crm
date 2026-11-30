// Search opens the same tenant-scoped records and controls as the workspaces.
// A completed read may only navigate while its originating session is current.
export function createSearchNavigator({state,document,api,navigate,openModal,closeModals,getAuthority,getNavigationToken,actions,
 openContactDetail,openDealDetail,openTaskModal,openNewDeal,openNewPipeline,openPipelineEditor,openManualConversation,openTextSizeSettings,
 preparePipeline,rememberCompany,escapeHtml:escape,dateFromUtc}){
 const authority=getAuthority(),current=()=>authority===getAuthority();
 const numeric=value=>Number.isSafeInteger(Number(value))&&Number(value)>0?Number(value):null;
 const rootFor=view=>document.querySelector(`#view-${view}`);
 const focus=node=>{if(!node)return false;node.scrollIntoView?.({block:'center',inline:'nearest',behavior:'auto'});if(!(Number.isFinite(node.tabIndex)&&node.tabIndex>=0))node.setAttribute('tabindex','-1');node.focus?.({preventScroll:true});return true;};
 async function go(view,payload={}){
  if(!current())return false;closeModals();const token=getNavigationToken()+1;
  await navigate(view,payload,{force:true});
  return current()&&token===getNavigationToken()&&state.view===view&&!rootFor(view)?.querySelector('.view-load-error');
 }
 function control(view,selector,section){
  const root=rootFor(view);if(section){const parent=root?.querySelector(section);if(parent&&parent.tagName==='DETAILS')parent.open=true;}
  const target=root?.querySelector(selector);
  if(!target||target.disabled||target.hidden)throw Error('Esta opção não está disponível no momento. Reabra a busca.');
  if(target.tagName==='DETAILS'){target.open=true;focus(target.querySelector('summary')||target);}else target.click();
 }
 async function onNavigate(view,item){
  const action=actions.find(entry=>entry.id===item?.id);
  if(!current()||!action)return;
  if(action.action==='reading'){closeModals();openTextSizeSettings();return;}
  if(action.action==='people'||action.action==='companies')state.contactView=action.action==='people'?'people':'companies';
  if(action.action==='automationTab')state.automationTab=action.tab;
  if(action.action==='pipelineMode')preparePipeline({mode:action.mode});
  const payload=action.action==='integration'?{expanded:action.expanded}:action.action==='intelligence'?{intelligence:action.intelligence}:action.action==='playbook'?{intelligence:'qualification'}:{refresh:true};
  if(!await go(action.view,payload))return;
  switch(action.action){
   case 'selector':case 'section':control(action.view,action.selector,action.section);break;
   case 'newConversation':await openManualConversation();break;
   case 'newDeal':await openNewDeal();break;
   case 'newPipeline':openNewPipeline();break;
   case 'editPipeline':await openPipelineEditor();break;
   case 'newTask':await openTaskModal();break;
   case 'taskMode':control('tasks',`[data-task-mode="${action.mode}"]`);break;
  }
 }
 async function showDeal(id,isValid=current){
  id=numeric(id);if(!id)throw Error('Negócio não encontrado.');
  const token=getNavigationToken(),record=await api(`/api/deals/${id}`,{fresh:true});if(!current()||token!==getNavigationToken()||!isValid())return;
  closeModals();state.selectedPipelineId=record.pipeline_id;await openDealDetail(record.id,record);
 }
 function contactLinks(contact,result){
  const host=document.querySelector('#detail-modal-content'),links=document.createElement('div'),token=getNavigationToken();links.className='modal-actions record-search-contact-links';
  const available=()=>current()&&token===getNavigationToken()&&links.isConnected&&!document.querySelector('#detail-modal')?.hidden;
  const add=(label,handler)=>{const button=document.createElement('button');button.type='button';button.className='ghost-button';button.textContent=label;button.onclick=async()=>{if(!available())return;button.disabled=true;try{await handler();}catch(error){if(available()){button.disabled=false;let status=links.querySelector('[role="alert"]');if(!status){status=document.createElement('p');status.setAttribute('role','alert');links.append(status);}status.textContent=error.message;}}};links.append(button);};
  const deal=Number(contact.deal_count)===1?numeric(contact.deal_id):null,conversation=numeric(contact.conversation_id);
  if(deal)add('Abrir negócio',()=>showDeal(deal,available));
  if(conversation)add('Ir para a conversa',async()=>{if(available())await go('inbox',conversation);});
  if(links.children.length)host.querySelector('.contact-popup-head')?.after(links);
 }
 async function onResult(result,isValid){
  if(!current()||!isValid())return;
  if(result.type==='contact'){
   const id=numeric(result.id);if(!id)throw Error('Contato não encontrado.');
   const token=getNavigationToken(),[contact,organizations]=await Promise.all([api(`/api/contacts/${id}`,{fresh:true}),api('/api/organizations')]);if(!current()||token!==getNavigationToken()||!isValid())return;
   state.contacts=[...new Map([...state.contacts,contact].map(item=>[item.id,item])).values()];state.organizations=organizations;
   closeModals();openContactDetail(contact.id);contactLinks(contact,result);
  }else if(result.type==='company'){
   const id=numeric(result.id);if(!id)throw Error('Empresa não encontrada.');rememberCompany(id);state.contactView='people';await go('contacts',{refresh:true});
  }else if(result.type==='deal')await showDeal(result.id,isValid);
  else if(result.type==='pipeline'||result.type==='stage'){
   const pipelineId=numeric(result.pipeline_id)||(result.type==='pipeline'?numeric(result.id):null);if(!pipelineId)throw Error('Funil não encontrado.');
   preparePipeline({pipelineId,mode:result.type==='stage'?'kanban':undefined});if(!await go('pipeline',{fresh:true}))return;
   if(result.type==='stage'){
    const stageId=numeric(result.stage_id)||numeric(result.id),stage=rootFor('pipeline')?.querySelector(`[data-stage="${stageId}"]`);
    if(stage)focus(stage);else throw Error('Esta etapa não está mais visível no funil.');
   }
  }else if(result.type==='task'){
   const id=numeric(result.id);if(!id)throw Error('Tarefa não encontrada.');const tokenBefore=getNavigationToken(),record=await api(`/api/tasks/${id}`,{fresh:true});if(!current()||tokenBefore!==getNavigationToken()||!isValid())return;
   closeModals();const host=document.querySelector('#detail-modal-content'),token=getNavigationToken();
   host.innerHTML=`<p class="overline">Tarefa</p><h2>${escape(record.title)}</h2><p>${escape(record.description||'')}</p><p>Prazo: ${record.due_at?escape(dateFromUtc(record.due_at).toLocaleString('pt-BR')):'Sem data'}</p><p>Status: ${{completed:'Concluída',cancelled:'Cancelada',pending:'Pendente'}[record.status]||'Pendente'}</p><button type="button" class="primary-button" id="search-task-calendar">Ver tarefas na agenda</button>`;
   const button=host.querySelector('button');button.onclick=()=>{if(!current()||token!==getNavigationToken()||!button.isConnected)return;const date=record.due_at?dateFromUtc(record.due_at):new Date();state.taskCalendarDate=Number.isFinite(date.getTime())?date:new Date();state.taskView=record.due_at?'day':'list';state.taskRange=null;void go('tasks',{refresh:true});};
   // This is the existing detail overlay; re-opening does not submit a task.
   openModal('detail-modal');button.focus();
  }else if(result.type==='form'){
   if(!await go('forms',{refresh:true}))return;
   const root=rootFor('forms'),tab=result.is_template?'templates':'forms';root.querySelector(`[data-tab="${tab}"]`)?.click();
   const search=root.querySelector('.forms-list-tools input[type="search"]');if(search?.value){search.value='';search.dispatchEvent(new Event('input',{bubbles:true}));}
   const button=[...root.querySelectorAll('[data-edit]')].find(node=>String(node.dataset.edit)===String(result.id));if(!button)throw Error('Formulário não encontrado.');button.click();
  }else if(result.type==='knowledge'){
   if(!await go('knowledge',{refresh:true}))return;const button=[...rootFor('knowledge').querySelectorAll('[data-edit-doc]')].find(node=>Number(node.dataset.editDoc)===numeric(result.id));if(!button)throw Error('Fonte de conhecimento não encontrada.');button.click();
  }else if(result.type==='campaign'||result.type==='cadence'){
   state.automationTab=result.type==='campaign'?'campaigns':'relationships';if(!await go('automations',{refresh:true}))return;
   if(result.type==='campaign'){const button=[...rootFor('automations').querySelectorAll('[data-campaign-id]')].find(node=>Number(node.dataset.campaignId)===numeric(result.id));if(!button)throw Error('Campanha não encontrada.');button.click();}
   else{const marker=[...rootFor('automations').querySelectorAll('[data-delete-cadence]')].find(node=>Number(node.dataset.deleteCadence)===numeric(result.id));if(!marker)throw Error('Cadência não encontrada.');focus(marker.closest('article'));}
  }
 }
 return {onNavigate,onAction:item=>onNavigate(item.view,item),onResult};
}
