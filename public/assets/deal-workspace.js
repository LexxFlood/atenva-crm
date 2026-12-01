import {dealTabsMarkup,bindDealTabs,createDealActivityPanels} from './deal-workspace-panels.js';
import {contactTypeOptions,contactType,contactAllowsPipeline} from './contact-type-policy.js';
import {contactName} from './contact-name.js';
import {activeOrganizationOwners,organizationOwnerOptions} from './organization-owner-options.js';
import {leadSourceOptions,temperatureOptions} from './deal-lead-fields.js';
import {dealOriginDetails} from './deal-origin.js';
import {personFieldsMarkup,readPersonFields,companyFieldsMarkup,readCompanyFields} from './contact-record-fields.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const parse=value=>{try{return JSON.parse(value||'{}');}catch{return {};}};
const etag=deal=>`${deal.workflow_uuid}:${deal.workflow_version}`;
function completeDealRecord(value){return Boolean(value&&typeof value==='object'&&!Array.isArray(value)&&['id','contact_id','title','status','stage_id','stage_name','pipeline_id','pipeline_name','pipeline_kind','pipeline_archived_at','workflow_uuid','workflow_version','updated_at','created_at','commercial_type','commercial_excluded','custom_fields','location','organization_id','conversation_id','contact_name','whatsapp_profile_name','phone','email','company','source','segment','sdr_notes','value_cents','currency','score','expected_close_at','owner_id','owner_name','owner_avatar','lead_source_id','lead_temperature','lead_source_manual','lead_source','origin_attribution','task_activity'].every(key=>Object.hasOwn(value,key)));}
const date=value=>{const raw=String(value||''),stamp=new Date(raw.includes('T')?raw:raw.replace(' ','T')+'Z');return Number.isFinite(stamp.getTime())?stamp.toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}):'—';};
function styles(){if(document.querySelector('#deal-workspace-style'))return;const link=document.createElement('link');link.id='deal-workspace-style';link.rel='stylesheet';link.href='/assets/deal-workspace.css?v=20261130-activity-workspace';document.head.append(link);}
export async function renderDealWorkspace(root,{dealId,api,isCurrent=()=>true,canEdit=false,canDelete=false,icon=()=>'',prepareMutation=async(_deal,body)=>body,onBack=()=>{},onConversation=()=>{},onTasks=()=>{},loadTaskTypes=async()=>[],onNewTask=()=>{},onEditTask=()=>{},onTaskMutation=()=>{},taskPermissions={},canViewTasks=true,canSendEmail=true,onWorkflow=()=>{},onIntegrations=()=>{},onSaved=()=>{},onDeleted=()=>{},notify=()=>{}}){
 styles();let destroyed=false,dirty=false,busy=false,record,resources,noteKey=null,deleteKey=null,emailDirty=false,emailDraft=null,emailOpen=false,emailBusy=false,noteDraft='',noteBusy=false,loadEpoch=0,movementRefreshLoading=false,movementRefreshPending=false,externalRefreshPending=false,immediateRunning=false,immediateActive=null,immediatePromise=null;let activeTab='notes',tabsController=null,activityPanels=null;const immediatePending=new Map(),peopleDrafts=new Map(),noteWriteKeys=new Map();let companyDraft=null,companyDraftId=null,companyDraftUpdatedAt=null,noteEditing=null,personDialogDraft=null;const emailResource={status:'idle',value:null};const valid=()=>!destroyed&&root.isConnected&&isCurrent();
 const status=(message,error=false)=>{const node=root.querySelector('[data-deal-feedback]');if(node){node.textContent=message;node.classList.toggle('error',error);}};
 const apiError=error=>{if(!valid())return;status(error.message,true);if(error.status===409||error.statusCode===409)root.querySelector('[data-reload-deal]')?.removeAttribute('hidden');};
 const load=async()=>{
  const epoch=++loadEpoch,ticket=crypto.randomUUID(),retained=Boolean(record&&root.querySelector('[data-deal-form]'));root.dataset.dealLoading=ticket;root.inert=retained;root.setAttribute('aria-busy','true');if(!retained)root.innerHTML='<div class="deal-page-loading" role="status">Carregando negócio…</div>';else status('Atualizando dados do negócio…');
  try{
   const [deal,...catalogs]=await Promise.allSettled([api(`/api/deals/${dealId}`,{fresh:true}),api('/api/pipeline-stages'),api('/api/users?scope=owners',{fresh:true}),api('/api/lead-sources?catalog=1'),api('/api/pipelines')]);
   if(!valid()||epoch!==loadEpoch)return;if(deal.status==='rejected'){const retry=root.querySelector('[data-reload-deal]');if(retry)retry.hidden=false;throw deal.reason;}record=deal.value;
   resources={stages:catalogs[0].status==='fulfilled'?catalogs[0].value:[],users:catalogs[1].status==='fulfilled'?activeOrganizationOwners(catalogs[1].value):[],sources:catalogs[2].status==='fulfilled'?catalogs[2].value:[],catalogsReady:catalogs.slice(0,3).every(result=>result.status==='fulfilled'),pipelines:catalogs[3].status==='fulfilled'?catalogs[3].value:[],pipelineCatalogReady:catalogs[3].status==='fulfilled',notes:null,notesStatus:'loading'};
   dirty=false;paint();if(!resources.catalogsReady){status('Não foi possível carregar todas as opções de edição. Atualize os dados para tentar novamente.',true);root.querySelector('[data-reload-deal]').hidden=false;}void loadNotes(epoch);
  }finally{if(root.dataset.dealLoading===ticket){root.inert=false;root.removeAttribute('aria-busy');delete root.dataset.dealLoading;}resumeMovementRefresh();}
 };
 async function loadNotes(epoch=loadEpoch,{merge=false}={}){
  if(!valid()||epoch!==loadEpoch)return;const uuid=record.workflow_uuid,previous=merge?resources.notes:null;resources.notesStatus='loading';refreshNotes();
  try{const notes=await api(`/api/deals/${dealId}/notes?expected_deal_uuid=${encodeURIComponent(uuid)}`,{fresh:true});if(!valid()||epoch!==loadEpoch)return;if(notes.deal_uuid!==uuid)throw new Error('O negócio mudou durante o carregamento.');resources.notes=previous?{...notes,notes:[...new Map([...previous.notes,...notes.notes].map(note=>[note.id,note])).values()].sort((a,b)=>a.id-b.id),has_more:previous.has_more,next_before_id:previous.next_before_id}:notes;resources.notesStatus='ready';}
  catch{if(!valid()||epoch!==loadEpoch)return;resources.notes=previous||null;resources.notesStatus=previous?'ready':'error';}
  refreshNotes();
 }
 function refreshNotes(){if(!valid())return;const list=root.querySelector('[data-deal-note-list]');if(list)list.innerHTML=notesHtml();const button=root.querySelector('[data-deal-note-form] button');if(button)button.disabled=!canEdit||busy||noteBusy||resources.notesStatus==='loading';bindNotesPagination();}
 function primaryPerson(){return record.people?.find(person=>Number(person.id)===Number(record.contact_id))||{...record,name:record.contact_name,notes:record.sdr_notes};}
 function hasRelatedDrafts(){return Boolean(peopleDrafts.size||companyDraft||personDialogDraft||noteEditing&&noteEditing.text!==noteEditing.original);}
 function otherPeopleHtml(){return(record.people||[]).filter(person=>Number(person.id)!==Number(record.contact_id)).map(person=>{
  const value={...person,...peopleDrafts.get(Number(person.id))},editable=canEdit&&!record.commercial_excluded;
  return `<section class="deal-linked-person" data-linked-person="${Number(person.id)}"><header><div><span class="overline">Pessoa vinculada</span><h4>${esc(contactName(person)||person.name||'Pessoa')}</h4></div><button type="button" class="icon-button" data-unlink-deal-person="${Number(person.id)}" aria-label="Remover vínculo de ${esc(person.name)}" title="Remover pessoa deste negócio" ${editable?'':'disabled'}>${icon('x')}</button></header><form data-deal-person-form="${Number(person.id)}"><fieldset ${editable?'':'disabled'}>${personFieldsMarkup(value)}</fieldset><div class="deal-form-actions"><p data-person-feedback role="status"></p><button type="submit" class="ghost-button" ${editable?'':'disabled'}>Salvar dados da pessoa</button></div></form></section>`;
 }).join('');}
 async function saveRelated(path,body,{method='PATCH',key=null,beforePaint=()=>{},message='Dados atualizados.'}={}){
  if(!canEdit||record.commercial_excluded||record.status==='deleted'||busy||noteBusy||emailBusy||!valid())return false;
  const before=record,draft=captureFormDraft();busy=true;status('Salvando dados compartilhados…');
  root.querySelectorAll('[data-deal-company-form] fieldset,[data-deal-company-form] button,[data-deal-person-form] fieldset,[data-deal-person-form] button,[data-add-deal-person]').forEach(control=>control.disabled=true);
  try{
   const result=await api(path,{method,headers:{'If-Match':etag(before),'Idempotency-Key':key||crypto.randomUUID()},body:{...body,expected_deal_uuid:before.workflow_uuid}});if(!valid())return false;
   const saved=await readSavedDeal(result,before,{requireNewVersion:false});if(!saved||!valid())return false;
   beforePaint();onSaved(saved);paintSavedRecord(saved,draft);status(message);notify('Dados atualizados',message);return true;
  }catch(error){apiError(error);return false;}
  finally{busy=false;if(valid()){root.querySelectorAll('[data-deal-company-form] fieldset,[data-deal-company-form] button,[data-deal-person-form] fieldset,[data-deal-person-form] button,[data-add-deal-person],[data-unlink-deal-person]').forEach(control=>control.disabled=!canEdit||Boolean(record.commercial_excluded));syncImmediatePresentation();refreshNotes();}resumeMovementRefresh();}
 }
 function bindPeopleForms(){
  root.querySelectorAll('[data-deal-person-form]').forEach(form=>{
   const id=Number(form.dataset.dealPersonForm);form.oninput=()=>peopleDrafts.set(id,readPersonFields(form));
   form.onsubmit=event=>{event.preventDefault();if(!form.reportValidity())return;void saveRelated(`/api/deals/${record.id}/people/${id}`,readPersonFields(form),{beforePaint:()=>peopleDrafts.delete(id),message:'Os dados da pessoa foram atualizados em toda a organização.'});};
  });
  root.querySelectorAll('[data-unlink-deal-person]').forEach(button=>button.onclick=()=>{
   const id=Number(button.dataset.unlinkDealPerson),person=record.people.find(person=>Number(person.id)===id);if(!person||!confirm(`Remover ${person.name||'esta pessoa'} deste negócio? O cadastro e as conversas serão mantidos.`))return;
   void saveRelated(`/api/deals/${record.id}/people/${id}`,{}, {method:'DELETE',beforePaint:()=>peopleDrafts.delete(id),message:'Vínculo removido. O cadastro da pessoa foi preservado.'});
  });
 }
 function bindCompanyForm(){
  const form=root.querySelector('[data-deal-company-form]');if(!form)return;
  form.oninput=()=>{if(!companyDraft){companyDraftId=record.company_record?.id??null;companyDraftUpdatedAt=record.company_record?.updated_at;}companyDraft=readCompanyFields(form);};
  form.onsubmit=event=>{event.preventDefault();if(!form.reportValidity())return;const company=readCompanyFields(form);if(companyDraft&&(record.company_record?.id??null)!==companyDraftId){form.querySelector('[data-company-feedback]').textContent='A empresa vinculada mudou. Atualize os dados do negócio antes de salvar este rascunho.';return;}if(!company.name){form.querySelector('[data-company-feedback]').textContent='Informe o nome da empresa para salvar seus dados.';return;}if(record.company_record?.id){company.id=record.company_record.id;company.expected_updated_at=companyDraft?companyDraftUpdatedAt:record.company_record.updated_at;}
   void saveRelated(`/api/deals/${record.id}/company`,{company},{beforePaint:()=>{companyDraft=null;companyDraftId=null;companyDraftUpdatedAt=null;},message:'Os dados da empresa foram atualizados em Contatos e nos negócios vinculados.'});
  };
 }
 function openPersonDialog(){
  if(!canEdit||busy||noteBusy||emailBusy||!valid()||document.querySelector('dialog.deal-person-dialog'))return;
  const dialog=document.createElement('dialog'),identity=record.workflow_uuid;dialog.className='deal-person-dialog';dialog.setAttribute('aria-label','Adicionar pessoa ao negócio');let mode='existing',searchVersion=0,timer=null,saving=false,searchRows=[],selectedId=null,requestKey=null;
  dialog.innerHTML=`<header><div><h3>Adicionar pessoa ao negócio</h3><p>Vincule um cadastro existente ou crie uma nova pessoa.</p></div><button type="button" class="icon-button" data-close-person aria-label="Fechar">${icon('x')}</button></header><div class="deal-person-tabs" role="tablist"><button type="button" class="ghost-button" data-person-mode="existing" role="tab" aria-selected="true">Selecionar pessoa</button><button type="button" class="ghost-button" data-person-mode="new" role="tab" aria-selected="false">Cadastrar pessoa</button></div><section data-existing-person><label>Pesquisar pessoa<input type="search" data-person-search autocomplete="off" placeholder="Nome, e-mail ou telefone"></label><div class="deal-person-results" data-person-results role="status">Pesquise para escolher um cadastro da sua organização.</div></section><form data-new-person hidden>${personFieldsMarkup({})}</form><p data-person-dialog-feedback role="status"></p><div class="modal-actions"><button type="button" class="ghost-button" data-cancel-person>Cancelar</button><button type="button" class="primary-button" data-add-person disabled>Vincular pessoa</button></div>`;
  const current=()=>valid()&&record.workflow_uuid===identity&&dialog.isConnected,feedback=dialog.querySelector('[data-person-dialog-feedback]'),submit=dialog.querySelector('[data-add-person]'),newForm=dialog.querySelector('[data-new-person]');
  const close=()=>{if(saving)return;if(personDialogDraft&&!confirm('Descartar os dados desta nova pessoa?'))return;personDialogDraft=null;dialog.close();};
  dialog.querySelector('[data-close-person]').onclick=close;dialog.querySelector('[data-cancel-person]').onclick=close;dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  dialog.addEventListener('close',()=>{clearTimeout(timer);searchVersion++;dialog.remove();if(valid())root.querySelector('[data-add-deal-person]')?.focus({preventScroll:true});resumeMovementRefresh();},{once:true});
  dialog.querySelectorAll('[data-person-mode]').forEach(button=>button.onclick=()=>{if(saving||!current())return;mode=button.dataset.personMode;dialog.querySelector('[data-existing-person]').hidden=mode!=='existing';newForm.hidden=mode!=='new';dialog.querySelectorAll('[data-person-mode]').forEach(tab=>tab.setAttribute('aria-selected',String(tab.dataset.personMode===mode)));submit.disabled=mode==='existing'?!selectedId:false;submit.textContent=mode==='existing'?'Vincular pessoa':'Cadastrar e vincular';feedback.textContent='';});
  newForm.oninput=()=>personDialogDraft=readPersonFields(newForm);newForm.onsubmit=event=>{event.preventDefault();submit.click();};
  const search=dialog.querySelector('[data-person-search]');search.oninput=()=>{clearTimeout(timer);selectedId=null;submit.disabled=true;const query=search.value.trim(),version=++searchVersion,resultRoot=dialog.querySelector('[data-person-results]');if(!query){resultRoot.textContent='Pesquise para escolher um cadastro da sua organização.';return;}resultRoot.textContent='Buscando pessoas…';timer=setTimeout(async()=>{try{const result=await api(`/api/contacts/page?${new URLSearchParams({q:query,scope:'all',page:'1'})}`,{fresh:true});if(!current()||version!==searchVersion)return;searchRows=(result.items||[]).filter(person=>!(record.people||[{id:record.contact_id}]).some(linked=>Number(linked.id)===Number(person.id)));resultRoot.innerHTML=searchRows.length?searchRows.map(person=>`<button type="button" class="deal-person-result" data-person-choice="${Number(person.id)}"><strong>${esc(person.display_name||person.name)}</strong><small>${esc(person.email||usablePersonPhone(person.phone)||'Sem telefone ou e-mail')}</small></button>`).join(''):'<p>Nenhuma pessoa disponível com esta pesquisa.</p>';resultRoot.querySelectorAll('[data-person-choice]').forEach(button=>button.onclick=()=>{if(saving)return;selectedId=Number(button.dataset.personChoice);resultRoot.querySelectorAll('[data-person-choice]').forEach(row=>row.classList.toggle('selected',row===button));submit.disabled=false;});}catch(error){if(current()&&version===searchVersion)resultRoot.textContent=error.message;}},180);};
  submit.onclick=async()=>{if(saving||busy||!current()||mode==='existing'&&!selectedId||mode==='new'&&!newForm.reportValidity())return;const body=mode==='existing'?{contact_id:selectedId}:{person:readPersonFields(newForm)},signature=JSON.stringify(body);if(requestKey?.signature!==signature)requestKey={signature,key:crypto.randomUUID()};saving=true;dialog.querySelectorAll('button,input').forEach(control=>control.disabled=true);feedback.textContent='Vinculando pessoa…';const ok=await saveRelated(`/api/deals/${record.id}/people`,body,{method:'POST',key:requestKey.key,beforePaint:()=>personDialogDraft=null,message:'Pessoa vinculada ao negócio. O cadastro também está disponível em Contatos.'});saving=false;if(!current())return;if(ok){personDialogDraft=null;dialog.close();}else{feedback.textContent='Não foi possível confirmar o vínculo. Os dados foram mantidos; tente novamente ou atualize o negócio.';dialog.querySelectorAll('button,input').forEach(control=>control.disabled=false);submit.disabled=mode==='existing'&&!selectedId;}};
  document.body.append(dialog);dialog.showModal();search.focus();
 }
 function usablePersonPhone(value){return /^(?:manual:|import:|instagram:|meta-lead:)/.test(String(value||''))?'':value||'';}
 function bindWorkspaceActivities(){
  if(!activityPanels)activityPanels=createDealActivityPanels({root,api,isCurrent:valid,getRecord:()=>record,loadTaskTypes,taskPermissions,canViewTasks,onNewTask,onEditTask,onTaskMutation:async()=>{onSaved(record);await onTaskMutation();}});
  tabsController=bindDealTabs(root,{selected:activeTab,isCurrent:valid,onChange:key=>{activeTab=key;if(key==='email')openEmail({scroll:false});activityPanels.activate(key);}});
  activeTab=tabsController.selected;if(emailOpen&&canSendEmail)openEmail({scroll:false});tabsController.select(activeTab,{notify:true});
 }
 function paint(){
  const person=primaryPerson(),stages=resources.stages.filter(stage=>stage.pipeline_id===record.pipeline_id),active=record.status!=='deleted'&&!record.commercial_excluded,editable=canEdit&&!record.commercial_excluded&&resources.catalogsReady,archived=pipelineArchived(record.pipeline_id),statusLabel={open:'Em aberto',won:'Ganho',lost:'Perdido'}[record.status]||record.status,phone=/^(manual:|instagram:|meta-lead:)/.test(record.phone||'')?'':record.phone||'';
  const ownerName=record.owner_name||(record.owner_id?'Responsável anterior':'Sem responsável');
  const outcomeActions=`<div class="deal-outcome-actions"><button type="button" class="deal-outcome-won" data-deal-won aria-label="Marcar como ganho" title="Marcar como ganho" ${editable&&active&&record.status!=='won'?'':'disabled'}>${icon('check')} <span><span class="deal-action-prefix">Marcar como </span>ganho</span></button><button type="button" class="deal-outcome-lost" data-deal-lost aria-label="Marcar como perdido" title="Marcar como perdido" ${editable&&active&&record.status!=='lost'?'':'disabled'}>${icon('x')} <span><span class="deal-action-prefix">Marcar como </span>perdido</span></button>${canDelete?`<button type="button" class="deal-outcome-delete" data-deal-delete aria-label="Excluir negócio" title="Excluir negócio">${icon('trash')}</button>`:''}</div>`;
  tabsController?.destroy();
  root.innerHTML=`<div class="deal-workspace"><header class="deal-page-header"><div class="deal-page-topline"><button type="button" class="link-button deal-page-back" data-deal-back>${icon('arrow')} Voltar aos negócios</button></div><div class="deal-heading-meta"><p class="overline">${esc(record.pipeline_name||'Negócio')} · ${esc(record.stage_name)}</p><span class="deal-page-status ${record.status}">${esc(statusLabel)}</span></div><div class="deal-title-line"><h2 data-deal-page-title title="${esc(record.title)}">${esc(record.title)}</h2><div class="deal-title-actions"><button type="button" class="deal-title-owner" data-deal-owner-picker aria-haspopup="dialog" aria-label="Alterar responsável: ${esc(ownerName)}" title="Responsável: ${esc(ownerName)}" ${editable?'':'disabled'}>${icon('users')}<span>${esc(ownerName)}</span>${icon('chevron')}</button>${outcomeActions}</div></div></header>
  ${record.commercial_excluded?'<p class="deal-page-notice">Este registro mantém o histórico original. A classificação atual do contato o retirou da carteira comercial.</p>':''}
  <section class="panel deal-stage-panel"><div class="deal-stage-heading"><label class="deal-pipeline-picker">Funil atual<select data-deal-pipeline aria-label="Funil do negócio" ${editable&&active&&resources.pipelineCatalogReady?'':'disabled'}>${pipelineOptions(record.pipeline_id)}</select><small data-deal-pipeline-hint>${esc(pipelineHint(record.pipeline_id))}</small></label></div><ol class="deal-stage-ribbon" data-pipeline-id="${record.pipeline_id}" aria-label="Etapas do funil">${stages.map((stage,index)=>`<li class="${stage.id===record.stage_id?'current':index<stages.findIndex(item=>item.id===record.stage_id)?'visited':''}" ${stage.id===record.stage_id?'aria-current="step"':''}><button type="button" data-deal-ribbon-stage="${stage.id}" title="${esc(stage.name)}" ${stage.id===record.stage_id?'aria-current="step"':''} ${editable&&active&&!archived&&(stage.id!==record.stage_id||record.status!=='open')?'':'disabled'}><i aria-hidden="true">${index+1}</i><span>${esc(stage.name)}</span></button></li>`).join('')||`<li class="current" aria-current="step" title="${esc(record.stage_name)}">${esc(record.stage_name)}</li>`}</ol></section>
  <p data-deal-feedback class="deal-page-feedback" role="status" aria-live="polite"></p><button type="button" data-reload-deal class="link-button" hidden>Atualizar dados do negócio</button>
  <div class="deal-page-columns"><main class="deal-page-main"><section class="panel deal-activity-workspace">${dealTabsMarkup(record.id,{canViewTasks,canSendEmail})}<div class="deal-tab-panels">
  <section class="deal-notes-panel" data-deal-panel="notes" role="tabpanel" id="deal-panel-${record.id}-notes" aria-labelledby="deal-tab-${record.id}-notes"><header><h3>Anotações deste negócio</h3><p>Registre contexto, combinados e próximos passos.</p></header><form data-deal-note-form><label class="sr-only" for="deal-note-text">Nova anotação</label><textarea id="deal-note-text" name="text" rows="4" maxlength="10000" placeholder="Escreva uma anotação sobre este negócio…" required ${canEdit?'':'disabled'}></textarea><div class="deal-form-actions"><p data-deal-note-feedback role="status"></p><button class="primary-button" ${canEdit?'':'disabled'}>Adicionar anotação</button></div></form><div data-deal-note-list>${notesHtml()}</div></section>
  ${canViewTasks?`<section class="deal-activity-panel" data-deal-panel="tasks" role="tabpanel" id="deal-panel-${record.id}-tasks" aria-labelledby="deal-tab-${record.id}-tasks" hidden></section>`:''}
  <section class="deal-activity-panel" data-deal-panel="whatsapp" role="tabpanel" id="deal-panel-${record.id}-whatsapp" aria-labelledby="deal-tab-${record.id}-whatsapp" hidden><header class="deal-activity-heading"><div><h3>Conversa do WhatsApp</h3><p>Abra a conversa vinculada à pessoa deste negócio.</p></div></header><div class="deal-whatsapp-contact"><strong>${esc(contactName(record))}</strong><span>${esc(phone||'Telefone não informado')}</span><button type="button" class="primary-button" data-deal-conversation ${record.conversation_id?'':'disabled'}>${icon('message')} Abrir conversa</button>${!record.conversation_id?'<p>Ainda não há uma conversa vinculada a esta pessoa.</p>':''}</div></section>
  ${canSendEmail?`<section data-deal-panel="email" role="tabpanel" id="deal-panel-${record.id}-email" aria-labelledby="deal-tab-${record.id}-email" hidden><section data-deal-email-pane hidden></section></section>`:''}
  <section class="deal-activity-panel" data-deal-panel="history" role="tabpanel" id="deal-panel-${record.id}-history" aria-labelledby="deal-tab-${record.id}-history" hidden></section></div></section><button type="button" class="link-button deal-workflow-link" data-deal-workflow>${icon('pipeline')} Ver histórico de etapas e automações</button></main>
  <aside class="deal-page-aside"><section class="panel deal-data-panel"><header><h3>Dados do negócio</h3><span>Etapa e responsável são salvos ao selecionar.</span></header><form data-deal-form><fieldset ${editable?'':'disabled'}><label class="deal-full">Nome do negócio<input name="title" maxlength="180" value="${esc(record.title)}" required></label><div class="deal-field-grid"><label>Valor (${esc(record.currency||'BRL')})<input name="value" type="number" min="0" step="0.01" value="${Number(record.value_cents||0)/100}" required></label><label>Responsável<select name="owner_id">${organizationOwnerOptions(resources.users,record.owner_id,{emptyLabel:'— Selecionar usuário —',currentName:record.owner_name})}</select></label><label>Origem<select name="lead_source_id">${leadSourceOptions(resources.sources,record.lead_source_id)}</select></label><label>Intenção<select name="lead_temperature">${temperatureOptions(record.lead_temperature)}</select></label><label>Etapa atual<select name="stage_id" data-pipeline-id="${record.pipeline_id}" ${active&&!archived?'':'disabled'}>${stages.map(stage=>`<option value="${stage.id}" ${stage.id===record.stage_id?'selected':''}>${esc(stage.name)}</option>`).join('')||`<option value="${record.stage_id}">${esc(record.stage_name)}</option>`}</select></label><label>Previsão de fechamento<input name="expected_close_at" type="date" value="${esc(String(record.expected_close_at||'').slice(0,10))}"></label><label>Fit comercial<input value="${Math.max(0,Math.min(100,Number(record.score)||0))}%" readonly aria-label="Fit comercial calculado pelos Critérios de Qualificação"><small class="deal-section-hint">Calculado pelos Critérios de Qualificação.</small></label><label>Tipo do contato<select data-deal-type aria-label="Tipo do contato">${contactTypeOptions(record).map(([type,label])=>`<option value="${esc(type)}" ${contactType(record)===type?'selected':''}>${esc(label)}</option>`).join('')}</select></label></div></fieldset><div class="deal-form-actions"><span data-deal-dirty></span><button type="submit" class="primary-button" ${editable?'':'disabled'}>Salvar dados do negócio</button></div></form><dl class="deal-record-dates"><dt>Criado em</dt><dd>${esc(date(record.created_at))}</dd><dt>Atualizado em</dt><dd>${esc(date(record.updated_at))}</dd>${record.lost_reason?`<dt>Motivo de perda</dt><dd>${esc(record.lost_reason)}</dd>`:''}</dl></section>
  <section class="panel deal-data-panel deal-person-panel"><header><h3>Dados da pessoa</h3><p>Cadastro compartilhado com Contatos e com as conversas.</p></header><form data-deal-person-form="${Number(record.contact_id)}"><fieldset ${editable?'':'disabled'}>${personFieldsMarkup({...person,...peopleDrafts.get(Number(record.contact_id))},{disabledPhone:String(record.phone||'').startsWith('instagram:')})}</fieldset><div class="deal-form-actions"><p data-person-feedback role="status"></p><button type="submit" class="primary-button" ${editable?'':'disabled'}>Salvar dados da pessoa</button></div></form><div class="deal-additional-people" data-deal-people>${otherPeopleHtml()}</div><button type="button" class="ghost-button deal-add-person" data-add-deal-person ${editable?'':'disabled'}>${icon('plus')} Adicionar pessoa ao negócio</button></section>
  <section class="panel deal-data-panel deal-company-panel"><header><h3>Dados da empresa</h3><p>Cadastro compartilhado com Contatos e com os negócios vinculados.</p></header><form data-deal-company-form><fieldset ${editable?'':'disabled'}>${companyFieldsMarkup(companyDraft||record.company_record||{})}</fieldset><div class="deal-form-actions"><p data-company-feedback role="status"></p><button type="submit" class="primary-button" ${editable?'':'disabled'}>Salvar dados da empresa</button></div></form></section>
  <section class="panel deal-origin-panel"><details><summary>Rastreamento de origem</summary>${dealOriginDetails(record)}</details></section></aside></div></div>`;
  bindPeopleForms();bindCompanyForm();root.querySelector('[data-add-deal-person]')?.addEventListener('click',()=>openPersonDialog());
  root.querySelector('[data-deal-back]').onclick=()=>onBack(record);root.querySelector('[data-deal-conversation]').onclick=()=>onConversation(record);root.querySelector('[data-deal-workflow]').onclick=()=>onWorkflow(record);root.querySelector('[data-reload-deal]').onclick=()=>{if(canLeave()){dirty=false;peopleDrafts.clear();companyDraft=null;companyDraftId=null;companyDraftUpdatedAt=null;noteEditing=null;personDialogDraft=null;void load().catch(apiError);}};
  const form=root.querySelector('[data-deal-form]');form.oninput=event=>{if(['owner_id','stage_id'].includes(event.target?.name))return;dirty=true;root.querySelector('[data-deal-dirty]').textContent='Alterações ainda não salvas.';};form.onsubmit=async event=>{event.preventDefault();if(!canEdit||busy||!valid())return;const values=Object.fromEntries(new FormData(form)),body={title:values.title,value_cents:Math.round(Number(values.value)*100),lead_source_id:values.lead_source_id?Number(values.lead_source_id):null,lead_temperature:values.lead_temperature||null,expected_close_at:values.expected_close_at||null};if(values.stage_id&&Number(values.stage_id)!==record.stage_id)body.stage_id=Number(values.stage_id);await mutate(body);};
  form.elements.owner_id.onchange=event=>void queueImmediateMutation('owner_id',event.target.value?Number(event.target.value):null);form.elements.stage_id.onchange=event=>void queueImmediateMutation('stage_id',Number(event.target.value));
  root.querySelectorAll('[data-deal-ribbon-stage]').forEach(button=>button.onclick=()=>void queueImmediateMutation('stage_id',Number(button.dataset.dealRibbonStage)));root.querySelector('[data-deal-won]').onclick=()=>void mutate({status:'won'},{preserveFormDraft:true});root.querySelector('[data-deal-lost]').onclick=()=>void mutate({status:'lost'},{preserveFormDraft:true});
  root.querySelector('[data-deal-delete]')?.addEventListener('click',()=>void deleteBusiness());
  root.querySelector('[data-deal-owner-picker]').onclick=()=>openOwnerPicker();root.querySelector('[data-deal-pipeline]').onchange=event=>void queueImmediateMutation('pipeline_id',Number(event.target.value));syncImmediatePresentation();
  requestAnimationFrame(()=>{if(!valid())return;const ribbon=root.querySelector('.deal-stage-ribbon'),current=ribbon?.querySelector('.current');if(current)ribbon.scrollLeft=Math.max(0,current.offsetLeft-ribbon.offsetLeft-(ribbon.clientWidth-current.clientWidth)/2);});
  root.querySelector('[data-deal-type]').onchange=async event=>{const type=event.target.value;if(emailBusy||noteBusy||busy){event.target.value=contactType(record);return;}if(dirty&&!confirm('Descartar as alterações não salvas e alterar o tipo do contato?')){event.target.value=contactType(record);return;}const before=record;busy=true;event.target.disabled=true;try{await api(`/api/contacts/${record.contact_id}/commercial-type`,{method:'PATCH',body:{commercial_type:type,source_deal_id:record.id,expected_deal_uuid:record.workflow_uuid,expected_version:etag(record)}});if(!valid())return;onSaved();const saved=await readSavedDeal(null,before,{requireNewVersion:false});if(!saved||!valid())return;paintSavedRecord(saved,null);notify('Tipo de contato atualizado','A classificação foi integrada às conversas e aos negócios.');}catch(error){apiError(error);event.target.value=contactType(record);}finally{busy=false;event.target.disabled=!canEdit;resumeMovementRefresh();}};
  root.querySelector('[data-deal-note-form]').onsubmit=async event=>{event.preventDefault();if(!canEdit||!valid())return;if(busy||noteBusy||resources.notesStatus==='loading')return;const noteForm=event.currentTarget,text=noteForm.elements.text.value.trim();if(!text)return;const button=noteForm.querySelector('button'),feedback=root.querySelector('[data-deal-note-feedback]');if(!noteKey||noteKey.text!==text)noteKey={text,key:crypto.randomUUID()};noteBusy=true;button.disabled=true;noteForm.elements.text.disabled=true;try{await api(`/api/deals/${record.id}/notes`,{method:'POST',headers:{'Idempotency-Key':noteKey.key,'If-Match':etag(record)},body:{text,expected_deal_uuid:record.workflow_uuid,expected_version:etag(record),client_request_id:noteKey.key}});if(!valid())return;const notes=await api(`/api/deals/${record.id}/notes?expected_deal_uuid=${encodeURIComponent(record.workflow_uuid)}`,{fresh:true});if(!valid())return;const previous=resources.notes;resources.notesStatus='ready';resources.notes={...notes,notes:[...new Map([...(previous?.notes||[]),...notes.notes].map(note=>[note.id,note])).values()].sort((a,b)=>a.id-b.id),has_more:previous?.has_more??notes.has_more,next_before_id:previous?.next_before_id??notes.next_before_id};root.querySelector('[data-deal-note-list]').innerHTML=notesHtml();bindNotesPagination();noteForm.reset();noteDraft='';noteKey=null;feedback.textContent='Anotação adicionada ao histórico.';}catch(error){if(valid())feedback.textContent=error.message;}finally{noteBusy=false;if(valid()){noteForm.elements.text.disabled=!canEdit;refreshNotes();}resumeMovementRefresh();}};
  const noteForm=root.querySelector('[data-deal-note-form]');noteForm.elements.text.value=noteDraft;noteForm.oninput=()=>noteDraft=noteForm.elements.text.value;bindNotesPagination();bindWorkspaceActivities();
 }
 function notesHtml(){
  if(resources.notesStatus==='loading')return '<p role="status">Carregando anotações deste negócio…</p>';
  if(!resources.notes)return '<p role="alert">Não foi possível carregar as anotações.</p><button type="button" class="ghost-button" data-retry-deal-notes>Tentar novamente</button>';
  return resources.notes.notes.map(note=>{
   const editing=noteEditing?.id===note.id,editable=canEdit&&note.can_edit!==false&&typeof note.version==='string'&&Boolean(note.version);
   return `<article class="deal-history-note" data-history-note="${note.id}"><header><div><strong>${esc(note.author_name||'Equipe')}</strong><time>${esc(date(note.created_at))}${note.updated_at&&note.updated_at!==note.created_at?` · Editada ${esc(date(note.updated_at))}`:''}</time></div><div class="deal-note-actions">${editable?`<button type="button" class="icon-button" data-edit-deal-note="${note.id}" aria-label="Editar anotação" title="Editar anotação" ${noteBusy?'disabled':''}>${icon('edit')}</button><button type="button" class="icon-button deal-note-delete" data-delete-deal-note="${note.id}" aria-label="Excluir anotação" title="Excluir anotação" ${noteBusy?'disabled':''}>${icon('trash')}</button>`:''}</div></header>${editing?`<form data-edit-deal-note-form="${note.id}"><label class="sr-only" for="edit-deal-note-${note.id}">Editar anotação</label><textarea id="edit-deal-note-${note.id}" name="text" maxlength="10000" rows="4" required ${noteBusy?'disabled':''}>${esc(noteEditing.text)}</textarea><p data-note-edit-feedback role="status">${esc(noteEditing.error||'')}</p><div class="deal-note-edit-actions"><button type="button" class="ghost-button" data-cancel-note-edit ${noteBusy?'disabled':''}>Cancelar</button><button type="submit" class="primary-button" ${noteBusy?'disabled':''}>Salvar anotação</button></div></form>`:`<p>${esc(note.text)}</p>`}</article>`;
  }).join('')+(resources.notes.has_more?'<button type="button" class="ghost-button" data-earlier-deal-notes>Carregar anotações anteriores</button>':'')||'<p class="deal-empty-note">Ainda não há anotações neste negócio.</p>';
 }
 function bindNoteEdits(){
  root.querySelectorAll('[data-edit-deal-note]').forEach(button=>button.onclick=()=>{
   if(!canEdit||busy||noteBusy||!valid())return;const note=resources.notes.notes.find(note=>Number(note.id)===Number(button.dataset.editDealNote));if(!note?.version)return;
   if(noteEditing&&noteEditing.id!==note.id&&noteEditing.text!==noteEditing.original&&!confirm('Descartar a edição da outra anotação?'))return;
   noteEditing={id:note.id,text:note.text,original:note.text,version:note.version,error:''};refreshNotes();root.querySelector('[data-edit-deal-note-form] textarea')?.focus();
  });
  root.querySelectorAll('[data-delete-deal-note]').forEach(button=>button.onclick=()=>{
   if(!canEdit||busy||noteBusy||!valid())return;const note=resources.notes.notes.find(note=>Number(note.id)===Number(button.dataset.deleteDealNote));if(!note?.version||!confirm('Excluir esta anotação do negócio?'))return;
   void changeNote(note,'DELETE');
  });
  const form=root.querySelector('[data-edit-deal-note-form]');if(!form)return;
  form.oninput=()=>{if(noteEditing)noteEditing.text=form.elements.text.value;};
  form.querySelector('[data-cancel-note-edit]').onclick=()=>{if(noteBusy)return;noteEditing=null;refreshNotes();resumeMovementRefresh();};
  form.onsubmit=event=>{event.preventDefault();if(!form.reportValidity()||!noteEditing)return;const note=resources.notes.notes.find(note=>note.id===noteEditing.id);if(note)void changeNote({...note,version:noteEditing.version},'PATCH',noteEditing.text);};
 }
 async function changeNote(note,method,text=''){
  if(!canEdit||busy||noteBusy||!valid()||!note.version)return;
  const before=record,identity=before.workflow_uuid;noteBusy=true;refreshNotes();
  try{
   const body={expected_deal_uuid:identity,expected_note_version:note.version,...(method==='PATCH'?{text:text.trim()}: {})},signature=JSON.stringify([method,note.id,body]);if(!noteWriteKeys.has(signature))noteWriteKeys.set(signature,crypto.randomUUID());
   const result=await api(`/api/deals/${before.id}/notes/${note.id}`,{method,headers:{'Idempotency-Key':noteWriteKeys.get(signature)},body});if(!valid()||record.workflow_uuid!==identity)return;
   if(Number(result?.deal_id)!==Number(before.id)||result.deal_uuid!==identity||method==='DELETE'&&(result.deleted!==true||Number(result.note_id)!==Number(note.id))||method==='PATCH'&&Number(result.note?.id)!==Number(note.id))throw new Error('Não foi possível confirmar a alteração da anotação. Atualize os dados antes de tentar novamente.');
   resources.notes.notes=method==='DELETE'?resources.notes.notes.filter(item=>item.id!==note.id):resources.notes.notes.map(item=>item.id===note.id?result.note:item);
   if(noteEditing?.id===note.id)noteEditing=null;noteWriteKeys.delete(signature);onSaved(record);notify(method==='DELETE'?'Anotação excluída':'Anotação atualizada','O histórico deste negócio foi atualizado.');
  }catch(error){if(valid()){if(noteEditing?.id===note.id)noteEditing.error=error.message;else status(error.message,true);}}
  finally{noteBusy=false;if(valid())refreshNotes();resumeMovementRefresh();}
 }

 function openOwnerPicker(){
  if(!canEdit||!resources.catalogsReady||record.commercial_excluded||busy&&!immediateRunning||noteBusy||emailBusy||!valid()||document.querySelector('dialog.deal-owner-dialog'))return;
  const dialog=document.createElement('dialog'),identity=record.workflow_uuid;dialog.className='deal-owner-dialog';dialog.setAttribute('aria-label','Alterar responsável pelo negócio');
  dialog.innerHTML=`<form><h3>Responsável pelo negócio</h3><p>Selecione para transferir imediatamente o negócio, o contato e suas conversas.</p><label>Responsável<select name="owner_id" disabled data-owner-loading>${organizationOwnerOptions(resources.users,displayedImmediate('owner_id'),{currentName:record.owner_name})}</select></label><p role="status" data-owner-error>Carregando responsáveis…</p><div class="modal-actions"><button type="button" class="ghost-button" data-owner-cancel>Fechar</button></div></form>`;
  document.body.append(dialog);const form=dialog.querySelector('form'),cancel=dialog.querySelector('[data-owner-cancel]');cancel.onclick=()=>dialog.close();
  const timer=setInterval(()=>{if(!dialog.isConnected||!valid()){clearInterval(timer);if(dialog.isConnected)dialog.close();}},300);dialog.addEventListener('close',()=>{clearInterval(timer);dialog.remove();if(valid())root.querySelector('[data-deal-owner-picker]')?.focus({preventScroll:true});},{once:true});
  form.onsubmit=event=>event.preventDefault();
  form.elements.owner_id.onchange=()=>{if(!valid()||record.workflow_uuid!==identity)return dialog.close();void queueImmediateMutation('owner_id',form.elements.owner_id.value?Number(form.elements.owner_id.value):null);};
  dialog.showModal();cancel.focus();
  void (async()=>{try{const users=activeOrganizationOwners(await api('/api/users?scope=owners',{fresh:true}));if(!valid()||record.workflow_uuid!==identity||!dialog.isConnected)return;resources.users=users;const selected=displayedImmediate('owner_id');form.elements.owner_id.innerHTML=organizationOwnerOptions(users,selected,{currentName:record.owner_name});const main=root.querySelector('[data-deal-form] [name=owner_id]');if(main){main.innerHTML=organizationOwnerOptions(users,selected,{emptyLabel:'— Selecionar usuário —',currentName:record.owner_name});main.value=selected?String(selected):'';}form.elements.owner_id.removeAttribute('data-owner-loading');form.elements.owner_id.disabled=busy&&!immediateRunning;syncImmediatePresentation();form.elements.owner_id.focus();}catch(error){if(valid()&&dialog.isConnected)dialog.querySelector('[data-owner-error]').textContent='Não foi possível atualizar os responsáveis. Feche e abra esta opção para tentar novamente. '+error.message;}})();
 }
 async function deleteBusiness(){
  if(!canDelete||busy||noteBusy||emailBusy||!valid())return;
  const drafts=dirty||emailDirty||noteDraft.trim();
  if(!confirm(`Excluir o negócio “${record.title}”?\n\nO contato e as conversas serão mantidos.${drafts?' As alterações e os rascunhos não salvos desta página serão descartados.':''}`)||!valid())return;
  const identity=etag(record);if(deleteKey?.identity!==identity)deleteKey={identity,key:crypto.randomUUID()};
  const controls=[...root.querySelectorAll('button,input,select,textarea,fieldset')].map(node=>[node,node.disabled]);busy=true;controls.forEach(([node])=>node.disabled=true);status('Excluindo negócio…');
  try{
   const result=await api(`/api/deals/${record.id}`,{method:'DELETE',headers:{'If-Match':identity,'Idempotency-Key':deleteKey.key},body:{expected_deal_uuid:record.workflow_uuid,expected_version:identity}});
   if(!valid())return;if(result?.deleted!==true)throw new Error('Não foi possível confirmar a exclusão. Atualize o negócio antes de tentar novamente.');
   dirty=false;emailDirty=false;emailDraft=null;emailOpen=false;noteDraft='';busy=false;onSaved();notify('Negócio excluído','O contato e as conversas foram mantidos.');onDeleted(record,result);
  }catch(error){apiError(error);}finally{busy=false;if(valid()){controls.forEach(([node,disabled])=>node.disabled=disabled);refreshNotes();}resumeMovementRefresh();}
 }
 function displayedImmediate(field){
  if(field==='pipeline_id'){const intent=immediatePending.get('stage_id')||(immediateActive?.field==='stage_id'?immediateActive:null);if(intent)return intent.pipeline_id??resources.stages.find(stage=>Number(stage.id)===Number(intent.value))?.pipeline_id??record.pipeline_id;}
  if(immediatePending.has(field))return immediatePending.get(field).value;
  if(immediateActive?.field===field)return immediateActive.value;
  return record[field]??null;
 }
 function stageOutcome(stage){const type=String(stage?.stage_type||stage?.type||'').toUpperCase();return ['LOST','ARCHIVED'].includes(type)?'lost':type==='WON'?'won':null;}
 function closedStage(stage){return stage.is_closed===1||stage.is_closed===true||Boolean(stageOutcome(stage));}
 function pipelineArchived(pipelineId){return Number(pipelineId)===Number(record.pipeline_id)&&Boolean(record.pipeline_archived_at)||Boolean((resources.pipelines||[]).find(pipeline=>Number(pipeline.id)===Number(pipelineId))?.archived_at);}
 function pipelineHint(pipelineId){return pipelineArchived(pipelineId)?'Este funil foi excluído. O negócio e seu histórico foram preservados. Para alterar a etapa, selecione outro funil ativo.':resources.pipelineCatalogReady?'A seleção salva automaticamente na primeira etapa do funil.':'Não foi possível carregar os funis. Atualize os dados do negócio.';}
 function availablePipelines(){return(resources.pipelines||[]).filter(pipeline=>pipeline.is_active!==0&&pipeline.is_active!==false&&!pipeline.deleted_at&&!pipelineArchived(pipeline.id)&&contactAllowsPipeline(record,pipeline.kind||pipeline.pipeline_kind||'sales')&&resources.stages.some(stage=>Number(stage.pipeline_id)===Number(pipeline.id)&&!closedStage(stage)));}
 function pipelineOptions(selectedId){const pipelines=availablePipelines();return(!pipelines.some(pipeline=>Number(pipeline.id)===Number(selectedId))?`<option value="${Number(selectedId)}" selected disabled>${esc(record.pipeline_name||'Funil atual')} (${pipelineArchived(selectedId)?'excluído · histórico':'atual'})</option>`:'')+pipelines.map(pipeline=>`<option value="${Number(pipeline.id)}" ${Number(pipeline.id)===Number(selectedId)?'selected':''}>${esc(pipeline.name)}</option>`).join('');}
 function ribbonMarkup(stages,stageId){return stages.map((stage,index)=>`<li class="${Number(stage.id)===stageId?'current':index<stages.findIndex(item=>Number(item.id)===stageId)?'visited':''}"><button type="button" data-deal-ribbon-stage="${Number(stage.id)}" title="${esc(stage.name)}"><i aria-hidden="true">${index+1}</i><span>${esc(stage.name)}</span></button></li>`).join('');}
 function syncImmediatePresentation(){
  if(!valid())return;
  const pipelineId=Number(displayedImmediate('pipeline_id')),stageId=Number(displayedImmediate('stage_id')),ownerId=displayedImmediate('owner_id'),stage=resources.stages.find(item=>Number(item.id)===stageId),owner=resources.users.find(item=>Number(item.id)===Number(ownerId));
  const pipeline=(resources.pipelines||[]).find(item=>Number(item.id)===pipelineId),stages=resources.stages.filter(item=>Number(item.pipeline_id)===pipelineId),index=stages.findIndex(item=>Number(item.id)===stageId),editable=canEdit&&resources.catalogsReady&&!record.commercial_excluded,active=editable&&record.status!=='deleted',archived=pipelineArchived(pipelineId);
  const saving=field=>immediateActive?.field===field||immediatePending.has(field),form=root.querySelector('[data-deal-form]'),ribbon=root.querySelector('.deal-stage-ribbon');
  if(ribbon&&Number(ribbon.dataset.pipelineId)!==pipelineId){ribbon.dataset.pipelineId=String(pipelineId);ribbon.innerHTML=ribbonMarkup(stages,stageId);ribbon.querySelectorAll('[data-deal-ribbon-stage]').forEach(button=>button.onclick=()=>void queueImmediateMutation('stage_id',Number(button.dataset.dealRibbonStage)));}
  const pipelineSelect=root.querySelector('[data-deal-pipeline]');if(pipelineSelect){pipelineSelect.value=String(pipelineId);pipelineSelect.disabled=!active||!resources.pipelineCatalogReady||busy&&!immediateRunning;pipelineSelect.classList.toggle('is-saving',saving('stage_id'));if(saving('stage_id'))pipelineSelect.setAttribute('aria-busy','true');else pipelineSelect.removeAttribute('aria-busy');}
  const hint=root.querySelector('[data-deal-pipeline-hint]');if(hint)hint.textContent=pipelineHint(pipelineId);
  if(form){const field=form.elements.stage_id;if(field.dataset&&Number(field.dataset.pipelineId)!==pipelineId){field.dataset.pipelineId=String(pipelineId);field.innerHTML=stages.map(item=>`<option value="${Number(item.id)}">${esc(item.name)}</option>`).join('');}form.elements.stage_id.value=String(stageId);field.disabled=!active||archived||busy&&!immediateRunning;form.elements.owner_id.value=ownerId?String(ownerId):'';const fieldset=form.querySelector('fieldset');if(fieldset)fieldset.disabled=!editable||busy&&!immediateRunning;form.querySelectorAll('button').forEach(button=>button.disabled=!active||busy);}
  root.querySelectorAll('[data-deal-ribbon-stage]').forEach(button=>{
   const current=Number(button.dataset.dealRibbonStage)===stageId,position=stages.findIndex(item=>Number(item.id)===Number(button.dataset.dealRibbonStage)),li=button.closest('li');
   li?.classList.toggle('current',current);li?.classList.toggle('visited',position>=0&&position<index);button.disabled=!active||archived||busy&&!immediateRunning||current&&record.status==='open';
   for(const node of [li,button])if(node){if(current)node.setAttribute('aria-current','step');else node.removeAttribute('aria-current');}
   button.classList.toggle('is-saving',current&&saving('stage_id'));if(current&&saving('stage_id'))button.setAttribute('aria-busy','true');else button.removeAttribute('aria-busy');
  });
  const panel=root.querySelector('.deal-stage-panel');if(saving('stage_id'))panel?.setAttribute('aria-busy','true');else panel?.removeAttribute('aria-busy');
  const ownerName=owner?.name||(ownerId?(Number(ownerId)===Number(record.owner_id)?record.owner_name:null)||'Responsável anterior':'Sem responsável'),ownerButton=root.querySelector('[data-deal-owner-picker]');
  if(ownerButton){const label=ownerButton.querySelector('span');if(label)label.textContent=ownerName;ownerButton.disabled=!editable||busy&&!immediateRunning;ownerButton.setAttribute('aria-label',`Alterar responsável: ${ownerName}`);ownerButton.setAttribute('title',`Responsável: ${ownerName}`);ownerButton.classList.toggle('is-saving',saving('owner_id'));if(saving('owner_id'))ownerButton.setAttribute('aria-busy','true');else ownerButton.removeAttribute('aria-busy');}
  const dialog=document.querySelector('dialog.deal-owner-dialog');if(dialog){const select=dialog.querySelector('[name=owner_id]');if(select)select.value=ownerId?String(ownerId):'';const feedback=dialog.querySelector('[data-owner-error]');if(feedback)feedback.textContent=select?.hasAttribute('data-owner-loading')?'Carregando responsáveis…':saving('owner_id')?'Transferindo responsável…':'';}
  const heading=root.querySelector('.deal-heading-meta .overline');if(heading&&stage)heading.textContent=`${pipeline?.name||record.pipeline_name||'Negócio'} · ${stage.name}`;
  const badge=root.querySelector('.deal-page-status');if(badge){badge.className=`deal-page-status ${record.status}`;badge.textContent={open:'Em aberto',won:'Ganho',lost:'Perdido'}[record.status]||record.status;}
  root.querySelectorAll('[data-deal-won],[data-deal-lost],[data-deal-delete]').forEach(button=>button.disabled=busy||!active||(button.hasAttribute('data-deal-won')?record.status==='won':button.hasAttribute('data-deal-lost')?record.status==='lost':!canDelete));
 }
 function queueImmediateMutation(field,value){
  if(!['stage_id','owner_id','pipeline_id'].includes(field)||!canEdit||!resources.catalogsReady||record.commercial_excluded||record.status==='deleted'||busy&&!immediateRunning||noteBusy||emailBusy||!valid()){if(valid())syncImmediatePresentation();return;}
  if(field==='pipeline_id'){const pipeline=resources.pipelineCatalogReady&&availablePipelines().find(item=>Number(item.id)===value),stage=pipeline&&resources.stages.find(item=>Number(item.pipeline_id)===value&&!closedStage(item));if(!stage){syncImmediatePresentation();status('Este funil não está disponível para este contato.',true);return;}if(Number(displayedImmediate('pipeline_id'))===value)return immediatePromise;field='stage_id';value=Number(stage.id);}
  const stage=field==='stage_id'?resources.stages.find(item=>Number(item.id)===value):null;
  if(field==='stage_id'&&stage&&pipelineArchived(stage.pipeline_id)){syncImmediatePresentation();status('Este funil foi excluído. Selecione outro funil ativo para alterar a etapa.',true);return;}
  if(field==='stage_id'&&(!stage||Number(stage.pipeline_id)!==Number(displayedImmediate('pipeline_id'))&&!availablePipelines().some(pipeline=>Number(pipeline.id)===Number(stage.pipeline_id))))return;
  if(field==='owner_id'&&value!==null&&!resources.users.some(user=>Number(user.id)===value))return;
  if((displayedImmediate(field)??null)===(value??null))return immediatePromise;
  // Keep the latest unsent choice for each field. The active request completes
  // before another PATCH uses its confirmed version and updated timestamp.
  immediatePending.set(field,{field,value,...(stage?{pipeline_id:Number(stage.pipeline_id)}:{})});
  syncImmediatePresentation();status(field==='owner_id'?'Transferindo responsável…':Number(stage?.pipeline_id)!==Number(record.pipeline_id)?'Atualizando funil e etapa…':'Atualizando etapa…');
  if(immediateRunning)return immediatePromise;
  immediateRunning=true;busy=true;syncImmediatePresentation();
  immediatePromise=drainImmediateMutations();return immediatePromise;
 }
 async function drainImmediateMutations(){
  try{
   while(immediatePending.size&&valid()){
    const intent=immediatePending.values().next().value;immediatePending.delete(intent.field);immediateActive=intent;
    const before=record;
    if((before[intent.field]??null)===(intent.value??null)){immediateActive=null;syncImmediatePresentation();continue;}
    const outcome=intent.field==='stage_id'?stageOutcome(resources.stages.find(stage=>Number(stage.id)===intent.value)):null,body={[intent.field]:intent.value,...(outcome?{status:outcome}:{}),...(intent.field==='stage_id'&&Number(intent.pipeline_id)!==Number(before.pipeline_id)?{pipeline_id:intent.pipeline_id}:{}),expected_deal_uuid:before.workflow_uuid,expected_version:etag(before),expected_updated_at:before.updated_at};
    syncImmediatePresentation();
    let accepted=false;
    try{
     const prepared=await prepareMutation(before,body);if(!prepared||!valid()){immediatePending.clear();if(valid())status('Alteração cancelada.');break;}
     const result=await api(`/api/deals/${before.id}`,{method:'PATCH',headers:{'If-Match':etag(before),'Idempotency-Key':crypto.randomUUID()},body:prepared});
     if(!valid())break;accepted=true;
     const saved=await readSavedDeal(result,before);if(!saved||!valid())break;
     const changedLayout=saved.pipeline_id!==before.pipeline_id||Boolean(saved.commercial_excluded)!==Boolean(before.commercial_excluded)||saved.status==='deleted';
     immediateActive=null;
     if(changedLayout){if(saved.commercial_excluded||saved.status==='deleted')immediatePending.clear();paintSavedRecord(saved,captureFormDraft());}else record=saved;
     onSaved(saved,{fields:intent.field==='stage_id'&&saved.pipeline_id!==before.pipeline_id?['pipeline_id','stage_id']:[intent.field],immediate:true});if(saved.status==='lost'&&before.status!=='lost')void loadNotes(loadEpoch,{merge:true});
     syncImmediatePresentation();
     if(!immediatePending.size){const message=intent.field==='owner_id'?'Responsável transferido no negócio, no contato e nas conversas.':saved.pipeline_id!==before.pipeline_id?'Funil e etapa atualizados.':'Etapa atualizada.';status(message+(dirty?' Os outros campos continuam como rascunho.':''));notify('Negócio atualizado',message);}
    }catch(error){
     immediatePending.clear();immediateActive=null;
     if(valid()){syncImmediatePresentation();if(error.code==='WORKFLOW_CANCELLED')status('Alteração cancelada.');else{if(accepted){root.querySelector('[data-reload-deal]')?.removeAttribute('hidden');status('A alteração foi aceita, mas os dados precisam ser atualizados antes de continuar.',true);}else apiError(error);const feedback=document.querySelector('dialog.deal-owner-dialog [data-owner-error]');if(feedback)feedback.textContent=error.message;}}
     break;
    }
   }
  }finally{
   immediatePending.clear();immediateActive=null;immediateRunning=false;immediatePromise=null;busy=false;
   if(valid()){syncImmediatePresentation();refreshNotes();}resumeMovementRefresh();
  }
 }
 function captureFormDraft(){
  if(!dirty)return null;const form=root.querySelector('[data-deal-form]');if(!form)return null;
  return {uuid:record.workflow_uuid,fields:[...form.querySelectorAll('input[name],select[name],textarea[name]')].filter(field=>!['stage_id','owner_id'].includes(field.name)).map(field=>({name:field.name,value:field.value,label:field.selectedOptions?.[0]?.textContent})),contactOpen:Boolean(form.querySelector('.deal-contact-fields')?.open)};
 }
 function restoreFormDraft(draft){
  if(!draft||!valid()||draft.uuid!==record.workflow_uuid)return false;const form=root.querySelector('[data-deal-form]');if(!form)return false;
  for(const {name,value,label} of draft.fields){const field=form.elements.namedItem(name);if(!field)continue;if(field.tagName==='SELECT'&&value&&![...field.options].some(option=>option.value===value)){const option=document.createElement('option');option.value=value;option.textContent=label||value;field.append(option);}field.value=value;}
  const contactFields=form.querySelector('.deal-contact-fields');if(contactFields)contactFields.open=draft.contactOpen;dirty=true;root.querySelector('[data-deal-dirty]').textContent='Alterações ainda não salvas.';return true;
 }
 async function readSavedDeal(value,before,{requireNewVersion=true}={}){
  const mismatch=item=>item&&typeof item==='object'&&(item.id!==undefined&&Number(item.id)!==Number(before.id)||item.contact_id!==undefined&&Number(item.contact_id)!==Number(before.contact_id)||item.workflow_uuid!==undefined&&item.workflow_uuid!==before.workflow_uuid);
  const conflict=()=>Object.assign(new Error('O negócio mudou. Atualize os dados antes de continuar.'),{statusCode:409});
  if(!valid())return null;if(mismatch(value))throw conflict();
  if(!completeDealRecord(value))value=await api(`/api/deals/${dealId}`,{fresh:true});
  if(!valid())return null;if(mismatch(value))throw conflict();
  if(!completeDealRecord(value))throw new Error('O servidor retornou dados incompletos do negócio.');
  if(!Number.isSafeInteger(Number(value.workflow_version))||Number(value.workflow_version)<Number(before.workflow_version)+(requireNewVersion?1:0))throw conflict();
  return value;
 }
 function showPendingMutation(body){
  const stage=body.stage_id?resources.stages.find(item=>Number(item.id)===Number(body.stage_id)):null;
  const target=body.stage_id?[...root.querySelectorAll('[data-deal-ribbon-stage]')].find(button=>Number(button.dataset.dealRibbonStage)===Number(body.stage_id)):root.querySelector(body.status==='won'?'[data-deal-won]':body.status==='lost'?'[data-deal-lost]':body.owner_id!==undefined?'[data-deal-owner-picker]':'[data-deal-form] [type=submit]');
  const panel=root.querySelector('.deal-stage-panel');target?.classList.add('is-saving');target?.setAttribute('aria-busy','true');if(body.stage_id)panel?.setAttribute('aria-busy','true');
  status(stage?`Movendo para ${stage.name}…`:body.status==='won'?'Registrando ganho…':body.status==='lost'?'Registrando perda…':'Salvando alterações…');
  return ()=>{target?.classList.remove('is-saving');target?.removeAttribute('aria-busy');if(body.stage_id)panel?.removeAttribute('aria-busy');};
 }
 function resumeMovementRefresh(){if(externalRefreshPending&&!dirty&&!emailDirty&&!noteDraft.trim()&&!hasRelatedDrafts()&&!busy&&!noteBusy&&!emailBusy){externalRefreshPending=false;movementRefreshPending=true;}if(movementRefreshPending&&!movementRefreshLoading&&!busy&&!noteBusy&&!emailBusy&&!root.dataset.dealLoading&&valid()){movementRefreshPending=false;queueMicrotask(()=>void refreshMovement());}}
 function refreshExternal(){
  if(!valid())return;
  if(dirty||emailDirty||noteDraft.trim()||hasRelatedDrafts()){externalRefreshPending=true;status('Há dados novos deste negócio. Salve seus rascunhos ou atualize os dados para carregar as mudanças.');root.querySelector('[data-reload-deal]')?.removeAttribute('hidden');return;}
  return refreshMovement();
 }
 async function refreshMovement(){
  if(!valid())return;if(movementRefreshLoading||busy||noteBusy||emailBusy||root.dataset.dealLoading){movementRefreshPending=true;return;}
  movementRefreshLoading=true;movementRefreshPending=false;const before=record,identity=etag(before);
  try{const saved=await readSavedDeal(null,before,{requireNewVersion:false});if(!saved||!valid())return;if(busy||noteBusy||emailBusy||root.dataset.dealLoading||etag(record)!==identity){movementRefreshPending=true;return;}paintSavedRecord(saved,captureFormDraft());}
  catch(error){if(valid()){apiError(error);const reload=root.querySelector('[data-reload-deal]');if(reload)reload.hidden=false;}}
  finally{movementRefreshLoading=false;resumeMovementRefresh();}
 }
 function paintSavedRecord(saved,draft){
  const focused=document.activeElement,inside=root.contains(focused),group=inside?focused.closest('[data-deal-note-form]')?'note':focused.closest('[data-deal-email-form]')?'email':focused.closest('[data-deal-form]')?'deal':null:null;
  const focus=inside?{group,name:focused.name,stage:focused.dataset?.dealRibbonStage,owner:focused.hasAttribute('data-deal-owner-picker'),selectionStart:focused.selectionStart,selectionEnd:focused.selectionEnd}:null;
  // Preserve authoritative archive metadata even when the active catalog was
  // fetched before the archive and the deal has just moved to another funnel.
  if(record.pipeline_archived_at)resources.pipelines=(resources.pipelines||[]).map(pipeline=>Number(pipeline.id)===Number(record.pipeline_id)?{...pipeline,archived_at:record.pipeline_archived_at}:pipeline);
  record=saved;dirty=false;paint();const retained=restoreFormDraft(draft);
  if(focus){const form=focus.group?root.querySelector(focus.group==='note'?'[data-deal-note-form]':focus.group==='email'?'[data-deal-email-form]':'[data-deal-form]'):null;let target=form?.elements.namedItem(focus.name);if(focus.stage)target=[...root.querySelectorAll('[data-deal-ribbon-stage]')].find(button=>button.dataset.dealRibbonStage===focus.stage);if(focus.owner)target=root.querySelector('[data-deal-owner-picker]');if(target&&!target.disabled){target.focus({preventScroll:true});if(Number.isInteger(focus.selectionStart)&&typeof target.setSelectionRange==='function')try{target.setSelectionRange(focus.selectionStart,focus.selectionEnd);}catch{}}}
  return retained;
 }
 async function mutate(body,{preserveFormDraft=false}={}){
  if(!canEdit||!resources.catalogsReady||record.commercial_excluded||record.status==='deleted'||busy||noteBusy||emailBusy||!valid())return;
  const draft=preserveFormDraft?captureFormDraft():null,before=record,clearPending=showPendingMutation(body);let accepted=false;busy=true;
  root.querySelectorAll('[data-deal-form] fieldset,[data-deal-form] button,[data-deal-won],[data-deal-lost],[data-deal-owner-picker],[data-deal-ribbon-stage],[data-deal-pipeline]').forEach(node=>node.disabled=true);
  try{
   const guarded={...body,expected_deal_uuid:before.workflow_uuid,expected_version:etag(before),expected_updated_at:before.updated_at},prepared=await prepareMutation(before,guarded);if(!prepared||!valid()){if(valid())status('Alteração cancelada.');return;}
   const result=await api(`/api/deals/${before.id}`,{method:'PATCH',headers:{'If-Match':etag(before),'Idempotency-Key':crypto.randomUUID()},body:prepared});if(!valid())return;
   accepted=true;onSaved();const saved=await readSavedDeal(result,before);if(!saved||!valid())return;
   const retained=paintSavedRecord(saved,draft);if(saved.status==='lost')void loadNotes(loadEpoch,{merge:true});const message=retained?'A movimentação foi salva. Os outros campos continuam como rascunho.':'As alterações foram salvas.';status(message);notify('Negócio atualizado',message);return true;
  }catch(error){if(error.code!=='WORKFLOW_CANCELLED'){if(accepted){const refresh=root.querySelector('[data-reload-deal]');if(refresh)refresh.hidden=false;status(`A alteração foi salva, mas não foi possível atualizar os dados: ${error.message}`,true);}else apiError(error);}return false;}
  finally{busy=false;clearPending();if(valid()){
   const fieldset=root.querySelector('[data-deal-form] fieldset');if(fieldset)fieldset.disabled=!canEdit||!resources.catalogsReady||Boolean(record.commercial_excluded);
   root.querySelectorAll('[data-deal-form] button').forEach(button=>button.disabled=!canEdit||!resources.catalogsReady||Boolean(record.commercial_excluded)||record.status==='deleted');
   const ownerButton=root.querySelector('[data-deal-owner-picker]');if(ownerButton)ownerButton.disabled=!canEdit||!resources.catalogsReady||Boolean(record.commercial_excluded);
   const active=record.status!=='deleted'&&!record.commercial_excluded;
   root.querySelectorAll('[data-deal-won],[data-deal-lost]').forEach(button=>button.disabled=!canEdit||!resources.catalogsReady||!active||(button.hasAttribute('data-deal-won')?record.status==='won':record.status==='lost'));
   root.querySelectorAll('[data-deal-ribbon-stage]').forEach(button=>button.disabled=!canEdit||!resources.catalogsReady||!active||(record.status==='open'&&Number(button.dataset.dealRibbonStage)===record.stage_id));syncImmediatePresentation();refreshNotes();
  }resumeMovementRefresh();}
 }
 function updateEmailConnection(){
  if(!valid())return;const pane=root.querySelector('[data-deal-email-pane]');if(!pane||pane.hidden)return;
  const connected=emailResource.status==='ready'&&emailResource.value?.connected&&emailResource.value?.gmail_connected;
  pane.querySelector('[data-email-connection]').textContent=emailResource.status==='error'?'Não foi possível verificar a conexão de e-mail. Tente novamente.':emailResource.status!=='ready'?'Verificando conexão de e-mail…':connected?`Envio pela conta ${emailResource.value.email||'Google conectada'}.`:'Conecte uma conta de e-mail da empresa para salvar rascunhos e enviar mensagens.';
  pane.querySelector('[data-connect-email]').hidden=emailResource.status!=='ready'||Boolean(connected);pane.querySelector('[data-retry-email-status]').hidden=emailResource.status!=='error';
  pane.querySelectorAll('[data-save-email-draft],[type=submit]').forEach(button=>button.disabled=emailBusy||!connected);
 }
 async function loadEmailStatus(force=false){
  if(!valid()||emailResource.status==='loading'||emailResource.status==='ready'&&!force)return;emailResource.status='loading';updateEmailConnection();
  try{const value=await api('/api/integrations/google/status');if(!valid())return;emailResource.value=value;emailResource.status='ready';}catch{if(!valid())return;emailResource.value=null;emailResource.status='error';}updateEmailConnection();
 }
 function openEmail({scroll=true}={}){
  const pane=root.querySelector('[data-deal-email-pane]');if(!canSendEmail||!pane)return;if(!pane.hidden&&emailDirty){pane.querySelector('[name=body]')?.focus();return;}emailOpen=true;pane.hidden=false;
  pane.innerHTML=`<section class="panel deal-email-panel"><header><div><h3>Escrever e-mail</h3><p data-email-connection role="status">Verificando conexão de e-mail…</p></div><button type="button" class="icon-button" data-close-email aria-label="Fechar composição">${icon('x')}</button></header><button type="button" class="primary-button" data-connect-email hidden>Conectar e-mail</button><button type="button" class="ghost-button" data-retry-email-status hidden>Tentar verificar novamente</button><form data-deal-email-form><label>Para<input name="to" type="email" value="${esc(record.email)}" required></label><label>Assunto<input name="subject" value="${esc(record.title)}" maxlength="200" required></label><label>Mensagem<textarea name="body" rows="7" required></textarea></label><p data-email-feedback role="status"></p><div class="modal-actions"><button type="button" class="ghost-button" data-save-email-draft disabled>Salvar rascunho</button><button type="submit" class="primary-button" disabled>Enviar e-mail</button></div></form></section>`;
  pane.querySelector('[data-close-email]').onclick=()=>{if(!emailBusy&&(!emailDirty||confirm('Descartar esta mensagem de e-mail?'))){pane.hidden=true;emailOpen=false;emailDirty=false;emailDraft=null;tabsController?.select('notes');}};pane.querySelector('[data-connect-email]').onclick=()=>onIntegrations();pane.querySelector('[data-retry-email-status]').onclick=()=>void loadEmailStatus(true);
  const form=pane.querySelector('form');if(emailDraft)for(const [key,value] of Object.entries(emailDraft))if(form.elements[key])form.elements[key].value=value;form.oninput=()=>{emailDirty=true;emailDraft=Object.fromEntries(new FormData(form));};
  const send=async draft=>{
   const connected=emailResource.status==='ready'&&emailResource.value?.connected&&emailResource.value?.gmail_connected;if(!valid()||!connected||emailBusy||!form.reportValidity())return;
   const payload={...Object.fromEntries(new FormData(form)),deal_id:record.id,expected_deal_uuid:record.workflow_uuid},controls=form.querySelectorAll('button,input,textarea');emailBusy=true;controls.forEach(control=>control.disabled=true);
   try{await api(draft?'/api/email/drafts':'/api/email/send',{method:'POST',body:payload,suppressSessionExpiry:true});if(!valid())return;emailDirty=false;emailDraft=null;form.reset();pane.querySelector('[data-email-feedback]').textContent=draft?'Rascunho salvo na conta de e-mail.':'E-mail enviado pela conta conectada.';}
   catch(error){if(valid())pane.querySelector('[data-email-feedback]').textContent=error.message;}finally{emailBusy=false;if(valid()){controls.forEach(control=>control.disabled=false);updateEmailConnection();}resumeMovementRefresh();}
  };
  form.onsubmit=event=>{event.preventDefault();void send(false);};pane.querySelector('[data-save-email-draft]').onclick=()=>void send(true);updateEmailConnection();void loadEmailStatus();if(scroll){pane.scrollIntoView({behavior:'smooth',block:'start'});form.elements.to.focus();}
 }
 function canLeave(){return !valid()||!busy&&!noteBusy&&!emailBusy&&!activityPanels?.isBusy&&(!(dirty||emailDirty||noteDraft.trim()||hasRelatedDrafts())||confirm('Descartar as alterações não salvas deste negócio?'));}
 function bindNotesPagination(){bindNoteEdits();const retry=root.querySelector('[data-retry-deal-notes]');if(retry)retry.onclick=()=>{if(!busy&&!noteBusy)void loadNotes();};const button=root.querySelector('[data-earlier-deal-notes]');if(!button)return;button.onclick=async()=>{if(noteBusy||busy||!valid())return;noteBusy=true;button.disabled=true;try{const older=await api(`/api/deals/${record.id}/notes?expected_deal_uuid=${encodeURIComponent(record.workflow_uuid)}&before_id=${resources.notes.next_before_id}`,{fresh:true});if(!valid())return;resources.notes={...older,notes:[...new Map([...older.notes,...resources.notes.notes].map(note=>[note.id,note])).values()].sort((a,b)=>a.id-b.id)};root.querySelector('[data-deal-note-list]').innerHTML=notesHtml();bindNotesPagination();}catch(error){apiError(error);if(valid())button.disabled=false;}finally{noteBusy=false;if(valid())refreshNotes();resumeMovementRefresh();}};}
 await load();return {canLeave,refreshMovement,refreshExternal,refreshTasks:()=>activityPanels?.refreshTasks(),close(){destroyed=true;tabsController?.destroy();activityPanels?.close();movementRefreshPending=false;externalRefreshPending=false;immediatePending.clear();document.querySelectorAll('dialog.deal-loss-dialog,dialog.deal-owner-dialog,dialog.deal-person-dialog').forEach(dialog=>dialog.close());},get deal(){return record;}};
}
