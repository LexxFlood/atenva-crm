import {dealBusinessName,leadIntentDefinition,leadIntentDot,leadSourceOptions,temperatureOptions} from './deal-lead-fields.js';
import {contactType,contactTypeLabel,contactTypeOptions} from './contact-type-policy.js';
import {contactName} from './contact-name.js';
import {uniqueBusinessChoices} from './business-choices.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const color=value=>/^#[\da-f]{6}$/i.test(value||'')?value:'#76847a';
export function originFilterOptions(sources,selected=''){
 const choices=sources.filter(source=>source.is_active||String(source.id)===String(selected)).slice().sort((a,b)=>(Number(a.position)||0)-(Number(b.position)||0)||Number(a.id)-Number(b.id));
 return '<option value="">Todas as origens</option><option value="none">Sem origem</option>'+choices.map(source=>`<option value="${Number(source.id)}">${esc(source.name)}${source.is_active?'':' (excluída)'}</option>`).join('');
}
// Catalog entries are isolated by tenant/user scope and never inferred from inbox rows.
export function createOriginCatalog({maxAge=15000,now=Date.now}={}){
 const entries=new Map();
 const peek=scope=>entries.get(scope)?.items||[];
 const isFresh=scope=>{const entry=entries.get(scope);return Boolean(entry?.loaded&&now()-entry.loadedAt<maxAge);};
 return {peek,isFresh,invalidate(scope){if(scope)entries.delete(scope);else entries.clear();},read(scope,load,{fresh=false}={}){
  let entry=entries.get(scope);if(entry?.pending)return entry.pending;if(!fresh&&isFresh(scope))return Promise.resolve(entry.items);
  if(!entry){entry={items:[],loaded:false,loadedAt:0,pending:null};entries.set(scope,entry);while(entries.size>6)entries.delete(entries.keys().next().value);}
  entry.pending=Promise.resolve().then(load).then(items=>{if(entries.get(scope)!==entry)throw Object.assign(new Error('O catálogo foi atualizado.'),{staleRequest:true});if(!Array.isArray(items))throw new Error('Não foi possível carregar as origens.');entry.items=items;entry.loaded=true;entry.loadedAt=now();return items;}).finally(()=>{entry.pending=null;});return entry.pending;
 }};
}
const conversationOnly=item=>contactType(item)!=='lead';
const typeLabel=contactTypeLabel;
export function inboxBusinessName(contact,deal=null){
 if(deal)return dealBusinessName({...contact,...deal,contact_name:contact.name,contact_display_name:contact.display_name,whatsapp_profile_name:contact.whatsapp_profile_name,phone:contact.phone});
 const preferred=String(contact.preferred_deal_title||'').trim();if(preferred&&preferred.length<=180)return preferred;
 for(const value of [contactName(contact),contact.name,contact.phone]){const name=String(value||'').trim();if(/[\p{L}\p{N}]/u.test(name)&&!['Novo contato','Contato sem nome'].includes(name)&&!/^(manual|import|instagram|meta-lead|google-lead):/i.test(name))return name.slice(0,180);}
 return 'Contato sem nome';
}
export function inboxBusinessChoiceLabel(contact,deal){return [inboxBusinessName(contact,deal),deal.pipeline_name,deal.stage_name].map(value=>String(value||'').trim()).filter(Boolean).join(' · ');}
export function inboxBusinessPill(item,{compact=false}={}){
 const hasBusiness=Boolean(item.business_deal_id)&&!conversationOnly(item),source=hasBusiness?item.lead_source:null,intention=hasBusiness?item.lead_temperature:null,unavailable=!hasBusiness;
 const originName=source?.name||'Não informada',intentName=hasBusiness?leadIntentDefinition(intention).label:'Indisponível',hint=hasBusiness?'Editar Origem, Intenção e Tipo de contato.':'Origem e Intenção precisam de um negócio elegível. Edite o tipo de contato.';
 return `<div class="inbox-business-summary">${compact?'':`<button type="button" class="inbox-origin-pill ${unavailable?'is-unavailable':''}" data-edit-business="${item.id}" aria-label="Origem de ${esc(item.name)}: ${esc(unavailable?'Indisponível':originName)}. Editar dados do contato" title="${esc(hint)}" style="--origin-color:${color(source?.color)}"><i aria-hidden="true"></i><span>${esc(source?.name||'Origem')}</span></button>`}<button type="button" class="inbox-contact-type" data-edit-business="${item.id}" aria-label="Tipo de contato de ${esc(item.name)}: ${esc(typeLabel(item))}. Editar dados do contato" title="Tipo de contato: ${esc(typeLabel(item))}"><span>${esc(typeLabel(item))}</span></button>${compact?'':`<button type="button" class="inbox-intent-button ${unavailable?'is-unavailable':''}" data-edit-business="${item.id}" aria-label="Intenção do negócio de ${esc(item.name)}: ${esc(intentName)}. Alterar intenção" title="${esc(hasBusiness?'Intenção: '+intentName:hint)}">${leadIntentDot(intention)}</button>`}</div>`;
}
export function inboxBusinessStageOptions(stages,deal){
 if(!deal)return '';const choices=(stages||[]).filter(stage=>Number(stage.pipeline_id)===Number(deal.pipeline_id)&&Number.isSafeInteger(Number(stage.id))&&Number(stage.id)>0).slice();
 if(deal?.stage_id&&!choices.some(stage=>Number(stage.id)===Number(deal.stage_id)))choices.unshift({id:deal.stage_id,pipeline_id:deal.pipeline_id,pipeline_name:deal.pipeline_name,name:deal.stage_name});
 const groups=new Map();for(const stage of choices){const key=String(stage.pipeline_id),group=groups.get(key)||{name:stage.pipeline_name,stages:[]};group.stages.push(stage);groups.set(key,group);}
 return [...groups.values()].map(group=>`<optgroup label="${esc(group.name)}">${group.stages.map(stage=>`<option value="${Number(stage.id)}" ${Number(stage.id)===Number(deal?.stage_id)?'selected':''}>${esc(stage.pipeline_name)} — ${esc(stage.name)}</option>`).join('')}</optgroup>`).join('');
}
export function inboxBusinessPayload(context,values){
 const type=values.commercial_type;if(!contactTypeOptions(context.contact).some(([value])=>value===type))throw new Error('Selecione um tipo de contato válido.');
 const deals=uniqueBusinessChoices(context.deals,{contactId:context.contact?.id??null}),payload={commercial_type:type,...(context.contact?{expected_contact_type:contactType(context.contact)}:{})},deal=deals.find(item=>Number(item.id)===Number(values.deal_id));
 if(values.deal_id&&!deal)throw new Error('Selecione um negócio disponível para este contato.');
 if(values.deal_title!==undefined){const title=String(values.deal_title||'').trim();if(!deal&&deals.length)throw new Error('Selecione um negócio para alterar o nome.');if(!title||title.length>180)throw new Error('Informe um nome de negócio com até 180 caracteres.');payload.deal_title=title;if(!deal&&context.contact?.updated_at)payload.expected_contact_updated_at=context.contact.updated_at;}
 if(deal)Object.assign(payload,{deal_id:deal.id,expected_deal_uuid:deal.workflow_uuid,...(deal.updated_at?{expected_deal_updated_at:deal.updated_at}:{}),lead_source_id:values.lead_source_id?Number(values.lead_source_id):null,lead_temperature:values.lead_temperature||null});
 if(values.stage_id!==undefined&&Number(values.stage_id)!==Number(deal?.stage_id)){
  const stageId=Number(values.stage_id);if(!deal)throw new Error('Selecione um negócio para alterar a etapa.');if(type!==contactType(context.contact))throw new Error('Salve o tipo do contato antes de alterar a etapa.');if(!Number.isSafeInteger(stageId)||stageId<1||!(context.stages||[]).some(stage=>Number(stage.id)===stageId&&Number(stage.pipeline_id)===Number(deal.pipeline_id)))throw new Error('Selecione uma etapa disponível.');
  if(!deal.workflow_uuid||!Number.isSafeInteger(Number(deal.workflow_version)))throw new Error('Atualize os dados do negócio antes de alterar a etapa.');Object.assign(payload,{stage_id:stageId,expected_version:`${deal.workflow_uuid}:${deal.workflow_version}`});
 }
 return payload;
}
export async function openInboxBusiness({api,item,isCurrent=()=>true,onSaved=()=>{},prepareStageChange=async({payload})=>payload,canEdit=true,canChooseBusiness=true}){
 const previous=document.activeElement,dialog=document.createElement('dialog');let busy=false,stageRequest=null;
 dialog.className='inbox-business-dialog';dialog.setAttribute('aria-label','Origem, Intenção e Tipo de contato');dialog.innerHTML=`<header><div><small>Dados do contato</small><h2>Origem, Intenção e Tipo</h2><p>${esc(inboxBusinessName({...item,preferred_deal_title:null}))}</p></div><button type="button" data-close aria-label="Fechar">×</button></header><div data-content><p role="status">Carregando dados…</p></div>`;
 document.body.append(dialog);dialog.showModal();const close=dialog.querySelector('[data-close]');close.onclick=()=>{if(!busy)dialog.close();};dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});dialog.addEventListener('close',()=>{dialog.remove();if(previous?.isConnected)previous.focus({preventScroll:true});},{once:true});
 const root=dialog.querySelector('[data-content]');
 try{
  const [context,sources]=await Promise.all([api(`/api/conversations/${item.id}/business-context`,{fresh:true}),api('/api/lead-sources?catalog=1&include_inactive=1')]);if(!isCurrent()||!dialog.isConnected)return dialog.close();
  const contact=context.contact||item,deals=conversationOnly(contact)?[]:uniqueBusinessChoices(context.deals,{contactId:contact.id??item.contact_id??null}),selected=deals.some(deal=>Number(deal.id)===Number(context.selected_deal_id))?Number(context.selected_deal_id):deals.length===1?Number(deals[0].id):null;
  dialog.querySelector('header p').textContent=inboxBusinessName({...contact,preferred_deal_title:null});
  root.innerHTML=`<form>${deals.length>1?`<label>Selecionar negócio<select name="deal_id"><option value="">Selecionar negócio</option>${deals.map(deal=>`<option value="${Number(deal.id)}" ${Number(deal.id)===selected?'selected':''}>${esc(inboxBusinessChoiceLabel(contact,deal))}</option>`).join('')}</select></label>`:deals.length?`<input type="hidden" name="deal_id" value="${selected||''}">`:''}<div data-fields></div><label>Tipo de contato<select name="commercial_type">${contactTypeOptions(contact).map(([value,label])=>`<option value="${esc(value)}" ${value===contactType(contact)?'selected':''}>${esc(label)}</option>`).join('')}</select></label><p class="business-help">O tipo vale para este contato em toda a Atenva. Somente Lead participa dos funis e das métricas comerciais. Os demais tipos permanecem nos contatos e nas conversas, com seu histórico preservado.</p><p role="alert" data-error></p><button class="primary-button" type="submit">Salvar alterações</button></form>`;
  const form=root.querySelector('form'),choice=form.querySelector('[name=deal_id]'),selectedDeal=()=>deals.find(deal=>deal.id===Number(choice?.value));
  const syncDisabled=()=>{form.querySelectorAll('select,input').forEach(field=>{field.disabled=busy||!canEdit||(field.name==='deal_id'&&!canChooseBusiness)||(field.name==='deal_title'&&deals.length>0&&!selectedDeal())||(field.name==='stage_id'&&(!selectedDeal()||selectedDeal().commercial_excluded||selectedDeal().status==='deleted'))||(['lead_source_id','lead_temperature'].includes(field.name)&&!selectedDeal());});const submit=form.querySelector('[type=submit]');submit.disabled=busy||!canEdit;submit.textContent=busy?'Salvando…':'Salvar alterações';close.disabled=busy;dialog.setAttribute('aria-busy',String(busy));};
  const fields=()=>{const deal=selectedDeal(),name=deal?inboxBusinessName(contact,deal):deals.length?'':inboxBusinessName(contact),nameHelp=!deals.length&&!String(contact.preferred_deal_title||'').trim()&&/[\p{L}\p{N}]/u.test(String(contact.whatsapp_profile_name||''))?'Nome preenchido pelo WhatsApp. Você pode editar.':'Edite para personalizar o nome.',explanation=deal?'Nome, Funil, Etapa, Origem e Intenção atualizam este negócio em toda a Atenva.':deals.length?'Selecione o negócio para editar seus dados. Você pode alterar apenas o tipo do contato.':'Origem e Intenção ficam disponíveis quando houver um negócio vinculado.';form.querySelector('[data-fields]').innerHTML=`<label>Nome do negócio<input type="text" name="deal_title" value="${esc(name)}" maxlength="180" required placeholder="${deals.length&&!deal?'Selecione um negócio':'Nome do negócio'}"><small class="business-help inbox-business-name-help">${esc(nameHelp)}</small></label>${deal?`<label>Funil — Etapa<select name="stage_id">${inboxBusinessStageOptions(context.stages,deal)}</select></label>`:`<div class="inbox-business-location"><small>Funil — Etapa</small><strong>${deals.length?'Selecione um negócio':'Sem funil — Sem etapa'}</strong></div>`}<div class="inbox-business-field-pair"><label>Origem<select name="lead_source_id">${leadSourceOptions(sources,deal?.lead_source_id)}</select></label><label>Intenção<select name="lead_temperature">${temperatureOptions(deal?.lead_temperature)}</select></label></div><p class="business-help" data-business-availability>${esc(explanation)}</p>`;syncDisabled();};
  if(choice)choice.onchange=fields;fields();
  form.onsubmit=async event=>{
   event.preventDefault();if(busy||!canEdit)return;if(!isCurrent())return dialog.close();
   const values=Object.fromEntries(new FormData(form));if(choice)values.deal_id=choice.value;form.querySelector('[data-error]').textContent='';
   try{let payload=inboxBusinessPayload({deals,contact,stages:context.stages},values);busy=true;syncDisabled();let headers;
    if(payload.stage_id){const signature=JSON.stringify(payload);if(stageRequest?.signature===signature)payload=stageRequest.payload;else{payload=await prepareStageChange({deal:selectedDeal(),stages:context.stages,stageId:payload.stage_id,payload});if(!isCurrent())return dialog.close();if(!payload)return;stageRequest={signature,payload,key:crypto.randomUUID()};}headers={'Idempotency-Key':stageRequest.key,'If-Match':payload.expected_version};}
    const result=await api(`/api/conversations/${item.id}/business-fields`,{method:'PATCH',body:payload,...(headers?{headers}:{})});if(isCurrent())await onSaved(result);dialog.close();}
   catch(error){if(Number(error.status)>=400&&Number(error.status)<500&&![408,429].includes(Number(error.status)))stageRequest=null;if(!isCurrent())return dialog.close();form.querySelector('[data-error]').textContent=error.message;}
   finally{busy=false;if(dialog.isConnected)syncDisabled();}
  };
 }catch(error){if(!isCurrent())dialog.close();else if(dialog.isConnected)root.innerHTML=`<p role="alert">${esc(error.message)}</p>`;}
 return dialog;
}
export function contactBusinessFields(item,{compact=false}={}){
 if(conversationOnly(item))return '';
 const business=item.business;
 const title=esc(business?.title||(item.business_count>1?'Selecione uma oportunidade':'Nenhum negócio vinculado'));
 const summary=compact?`<strong class="inbox-contact-business-name">${title}</strong><div class="inbox-contact-business-tags">${business?.stage_name?`<span class="stage-badge">${esc([business.pipeline_name,business.stage_name].filter(Boolean).join(' · '))}</span>`:''}<span class="stage-badge">${esc(typeLabel(item))}</span></div><details class="contact-detail-options"><summary>Dados do negócio</summary>`:'';
 return `${summary}<div class="contact-business-fields"><div><small>Negócio</small><strong>${esc(business?.title||(item.business_count>1?'Selecione uma oportunidade':'Nenhum negócio vinculado'))}</strong></div><div><small>Origem</small><strong><i class="business-origin-dot" style="background:${color(item.lead_source?.color)}"></i>${esc(item.lead_source?.name||'Não informada')}</strong></div><div><small>Intenção</small><strong>${leadIntentDot(item.lead_temperature)}<span>${esc(leadIntentDefinition(item.lead_temperature).label||'Não informada')}</span></strong></div>${business?`<div><small>Funil e etapa</small><strong>${esc(business.pipeline_name)} · ${esc(business.stage_name)}</strong></div><div><small>Valor do negócio</small><strong>${new Intl.NumberFormat('pt-BR',{style:'currency',currency:business.currency||'BRL'}).format(Number(business.value_cents||0)/100)}</strong></div><div><small>Fit comercial</small><strong>${Number(business.score)||0}%</strong></div><div><small>Responsável pelo negócio</small><strong>${esc(business.owner_name||'Sem responsável')}</strong></div>`:''}<button type="button" class="ghost-button" data-edit-business="${item.id}">Editar dados do negócio</button></div>${compact?'</details>':''}`;
}
