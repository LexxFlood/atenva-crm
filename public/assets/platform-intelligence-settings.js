import {readIntelligenceRuntime,intelligenceRuntimePresentation,intelligenceRuntimeMarkup} from './intelligence-runtime-status.js';
import {openIntelligenceDialog} from './intelligence-settings-dialog.js';
const featureKeys=['conversation_summary','channel_attribution'];
const details=['brief','balanced','detailed'];
const clone=value=>JSON.parse(JSON.stringify(value));
const same=(left,right)=>JSON.stringify(left)===JSON.stringify(right);
const labels={conversation_summary:'Resumo do Atenva',channel_attribution:'Inteligência de atribuição de canal',automatic_advancement:'Avanço Automático',qualification:'Critérios de Qualificação'};

export function readPlatformIntelligenceSettings(value,companyId){
 if(!value||Number(value.company_id)!==Number(companyId)||!Number.isSafeInteger(value.revision)||value.revision<0)throw Error('Não foi possível confirmar as configurações desta organização.');
 const summary=value.conversation_summary,channel=value.channel_attribution;
 if(!summary||typeof summary.enabled!=='boolean'||!details.includes(summary.detail)||typeof summary.focus!=='string'||summary.focus.length>500||!channel||typeof channel.enabled!=='boolean'||typeof channel.min_confidence!=='number'||!Number.isFinite(channel.min_confidence)||channel.min_confidence<.60||channel.min_confidence>1||typeof channel.instructions!=='string'||channel.instructions.length>500)throw Error('As configurações de inteligência retornadas estão incompletas. Atualize para tentar novamente.');
 return {company_id:Number(value.company_id),revision:value.revision,conversation_summary:{enabled:summary.enabled,detail:summary.detail,focus:summary.focus},channel_attribution:{enabled:channel.enabled,min_confidence:channel.min_confidence,instructions:channel.instructions},capabilities:{edit:value.capabilities?.edit===true},runtime:readIntelligenceRuntime(value.runtime)};
}

export function mountPlatformIntelligenceSettings(root,{api,companyId,initialRead=null,isCurrent=()=>true,canEdit=()=>true,escapeHtml=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char])),icon=()=>'',toast=()=>{},document=globalThis.document,onChange=()=>{},onOpenAdvancement=null,canManageRevenue=()=>false,mountRevenueSettings=null}={}){
 let destroyed=false,generation=0,loading=false,saving=false,settings=null,drafts=null,error='',needsRefresh=false,notice='',savingFeature=null,modal=null,qualificationDraft=null,externalController=null,opening=0;
 const valid=()=>!destroyed&&root.isConnected!==false&&isCurrent();
 const editable=()=>valid()&&canEdit()&&settings?.capabilities.edit===true;
 const dirty=key=>Boolean(settings&&drafts&&!same(settings[key],drafts[key]));
 const hasDraft=()=>featureKeys.some(dirty)||Boolean(qualificationDraft?.dirty)||Boolean(modal?.revenueController?.isDirty?.());
 if(document?.head&&!document.querySelector('#platform-intelligence-settings-style')){const link=document.createElement('link');link.id='platform-intelligence-settings-style';link.rel='stylesheet';link.href='/assets/platform-intelligence-settings.css?v=20261130-runtime-status';document.head.append(link);}
 const restoreFocus=key=>{if(valid())root.querySelector(`[data-open-intelligence="${key}"]`)?.focus?.({preventScroll:true});};
 function feedback(){
  if(!valid())return;
  for(const host of [root,modal?.view.current()?modal.view.content:null].filter(Boolean)){
   const alert=host.querySelector('[data-intelligence-error]');if(alert){alert.textContent=error;alert.hidden=!error;}
   const message=host.querySelector('[data-intelligence-notice]');if(message){message.textContent=notice;message.hidden=!notice;}
  }
  for(const key of featureKeys){const state=root.querySelector(`[data-intelligence-state="${key}"]`);if(state)state.textContent=`Configuração: ${settings[key].enabled?'ativada':'desativada'}${dirty(key)?' · alterações não salvas':''}`;}
  paintRuntimeModal();
  const form=modal?.view.current()?modal.view.content.querySelector('[data-intelligence-feature]'):null;if(!form)return;
  const key=form.dataset.intelligenceFeature,changed=dirty(key),status=form.querySelector('[data-feature-status]'),button=form.querySelector('[data-save-intelligence]'),state=form.querySelector('[data-function-state]');
  if(status)status.textContent=changed?'Alterações ainda não salvas.':'';if(button)button.disabled=!editable()||loading||saving||needsRefresh||!changed;if(state)state.textContent=`${drafts[key].enabled?'Ativada':'Desativada'}${settings[key].enabled!==drafts[key].enabled?' ao salvar':''}`;
 }
 function paint(){
  if(!valid())return;
  if(!settings){root.innerHTML=`<div class="platform-intelligence"><p role="${error?'alert':'status'}">${escapeHtml(error||'Carregando configurações de inteligência…')}</p>${error?'<button type="button" class="ghost-button" data-refresh-intelligence>Tentar novamente</button>':''}</div>`;root.querySelector('[data-refresh-intelligence]')?.addEventListener('click',()=>void load());return;}
  const row=(key,symbol,description,configured)=>{const state=intelligenceRuntimePresentation(settings.runtime?.[key],{enabled:settings[key]?.enabled,feature:key}),metadata=state.metadata,configuration=featureKeys.includes(key)?`Configuração: ${settings[key].enabled?'ativada':'desativada'}`:key==='automatic_advancement'&&typeof metadata?.enabled==='boolean'?`Análise por funil: ${metadata.enabled?'ativada':'desativada'}`:configured;return `<button type="button" class="platform-intelligence-row" data-open-intelligence="${key}" ${loading||saving?'disabled':''}><span class="platform-intelligence-icon">${icon(symbol)}</span><span class="platform-intelligence-row-copy"><strong>${labels[key]}</strong><small>${description}</small></span><span class="platform-intelligence-row-state"><strong class="intelligence-runtime-badge is-${state.tone}" data-intelligence-runtime-label="${key}">${escapeHtml(state.label)}</strong><small ${featureKeys.includes(key)?`data-intelligence-state="${key}"`:''}>${escapeHtml(configuration)}</small></span><span class="platform-intelligence-chevron" aria-hidden="true">${icon('chevron')||'›'}</span></button>`;};
  root.innerHTML=`<section class="platform-intelligence" aria-label="Inteligência da plataforma" aria-busy="${loading||saving}"><div class="platform-intelligence-intro"><div><span class="platform-intelligence-eyebrow">Inteligência da plataforma</span><h3>Funções de inteligência</h3><p>Selecione uma função para consultar ou ajustar sua configuração. O atendimento das conversas permanece em Agente Atenva.</p></div><button type="button" class="ghost-button" data-refresh-intelligence ${loading||saving?'disabled':''} aria-label="Atualizar configurações de inteligência">${icon('refresh')} ${loading?'Atualizando…':'Atualizar'}</button></div><p role="alert" data-intelligence-error ${error?'':'hidden'}>${escapeHtml(error)}</p><p role="status" data-intelligence-notice ${notice?'':'hidden'}>${escapeHtml(notice)}</p><div class="platform-intelligence-list" aria-label="Funções configuráveis">${row('conversation_summary','spark','Contexto e próximo passo nas informações do contato.',settings.conversation_summary.enabled?'Ativada':'Desativada')}${row('channel_attribution','flag','Origem dos leads, rastreamento e conversões em uma única configuração.',settings.channel_attribution.enabled?'Ativada':'Desativada')}${row('automatic_advancement','pipeline','Regras e contexto para mover negócios entre as etapas de cada funil.','Por funil')}${row('qualification','check','Critérios de MQL e SQL, pontuação e dados obrigatórios.','MQL e SQL')}</div></section>`;
  root.querySelector('[data-refresh-intelligence]').addEventListener('click',()=>void load());root.querySelectorAll('[data-open-intelligence]').forEach(button=>button.addEventListener('click',()=>void open(button.dataset.openIntelligence)));
  if(modal?.view.current())paintModal();feedback();
 }
 function paintRuntimeModal(){
  if(!settings||!modal?.view.current())return;const {key,view}=modal,host=view.content.querySelector('[data-intelligence-runtime-host]');if(!host)return;
  const metadata=settings.runtime?.[key],snapshot=JSON.stringify([key,metadata,settings[key]?.enabled,loading,saving]);if(modal.runtimeSnapshot===snapshot)return;modal.runtimeSnapshot=snapshot;
  host.innerHTML=intelligenceRuntimeMarkup(metadata,{enabled:settings[key]?.enabled,feature:key});const refresh=host.querySelector('[data-refresh-intelligence-runtime]');if(refresh){refresh.disabled=loading||saving;refresh.onclick=()=>void load();}
 }
 function paintModal(){
  if(!modal?.view.current()||!settings)return;
  const {key,view}=modal,value=drafts[key],disabled=!editable()||loading||saving,readOnly=!editable();view.setBusy(loading||saving);
  const fields=key==='conversation_summary'?`<label class="platform-intelligence-toggle"><span><strong>Ativar resumo</strong><small data-function-state></small></span><input type="checkbox" name="enabled" ${value.enabled?'checked':''} role="switch" aria-label="Ativar Resumo do Atenva"></label><label>Nível de detalhe<select name="detail"><option value="brief" ${value.detail==='brief'?'selected':''}>Breve</option><option value="balanced" ${value.detail==='balanced'?'selected':''}>Equilibrado</option><option value="detailed" ${value.detail==='detailed'?'selected':''}>Detalhado</option></select></label><label>O que destacar<textarea name="focus" maxlength="500" rows="4" placeholder="Ex.: necessidade do contato, pendências e próximo passo">${escapeHtml(value.focus)}</textarea><small>Orientações para o resumo, em até 500 caracteres.</small></label>`:`<label class="platform-intelligence-toggle"><span><strong>Ativar atribuição de canal</strong><small data-function-state></small></span><input type="checkbox" name="enabled" ${value.enabled?'checked':''} role="switch" aria-label="Ativar Inteligência de atribuição de canal"></label><label>Certeza mínima para categorizar (%)<input type="number" name="confidence" min="60" max="100" step="any" required value="${Number((value.min_confidence*100).toFixed(8))}" inputmode="decimal"><small>Se não houver evidência suficiente, a origem atual é mantida.</small></label><label>Contexto para identificar os canais<textarea name="instructions" maxlength="500" rows="4" placeholder="Ex.: como os clientes costumam mencionar suas campanhas">${escapeHtml(value.instructions)}</textarea><small>Usa somente canais ativos já cadastrados. Origens manuais ou comprovadas pelo rastreamento são mantidas.</small></label>`;
  let formHost=view.content.querySelector('[data-intelligence-form-host]');
  if(!formHost){
   view.content.innerHTML='<div data-intelligence-runtime-host aria-live="polite"></div><div data-intelligence-form-host></div>'+(key==='channel_attribution'&&canManageRevenue()?'<details class="intelligence-attribution-revenue" data-attribution-revenue><summary><strong>Rastreamento e conversões</strong><span>Modelo de atribuição, etapas, Meta, Google, consentimento e integrações</span></summary><div data-revenue-config-host><p>Abra para consultar as configurações desta organização.</p></div></details>':'');
   formHost=view.content.querySelector('[data-intelligence-form-host]');
   const section=view.content.querySelector('[data-attribution-revenue]');if(section){const owner=modal;section.addEventListener('toggle',async()=>{
    if(!section.open||owner.revenueController||owner.revenueLoading)return;const active=()=>modal===owner&&view.current()&&canManageRevenue();if(!active())return;owner.revenueLoading=true;const host=section.querySelector('[data-revenue-config-host]');
    try{const mount=mountRevenueSettings||(await import('./revenue-settings-controller.js')).mountRevenueSettings;if(!active())return;const controller=await mount(host,{api,isCurrent:active,onSaved:()=>{if(active())toast('Atribuição atualizada','Rastreamento e conversões desta organização foram salvos.');}});if(!active())controller?.destroy?.();else owner.revenueController=controller;}
    catch(problem){if(active())host.innerHTML=`<p role="alert">${escapeHtml(problem.message||'Não foi possível carregar o rastreamento.')}</p>`;}
    finally{owner.revenueLoading=false;}
   });}
  }
  formHost.innerHTML=`${readOnly?'<p class="account-readonly-note">Você pode consultar esta função. A edição depende da permissão concedida pelo administrador da empresa.</p>':''}<form class="platform-intelligence-form" data-intelligence-feature="${key}"><fieldset ${disabled?'disabled':''}>${fields}</fieldset><p role="alert" data-intelligence-error ${error?'':'hidden'}>${escapeHtml(error)}</p><p role="status" data-intelligence-notice ${notice?'':'hidden'}>${escapeHtml(notice)}</p><footer><span role="status" data-feature-status></span><div><button type="button" class="ghost-button" data-close-function>Fechar</button>${needsRefresh?'<button type="button" class="ghost-button" data-refresh-intelligence>Atualizar dados</button>':''}${readOnly?'':`<button type="submit" class="primary-button" data-save-intelligence>${savingFeature===key?'Salvando…':key==='conversation_summary'?'Salvar resumo':'Salvar atribuição'}</button>`}</div></footer></form>`;
  const form=view.content.querySelector('form'),change=()=>{if(!editable()||loading||saving||!view.current())return;drafts[key]=readDraft(form);notice='';feedback();};form.addEventListener('input',change);form.addEventListener('change',change);form.addEventListener('submit',event=>{event.preventDefault();void save(form);});view.content.querySelector('[data-close-function]').onclick=view.close;view.content.querySelector('[data-refresh-intelligence]')?.addEventListener('click',()=>void load());
 }
 function readDraft(form){const key=form.dataset.intelligenceFeature;return key==='conversation_summary'?{enabled:form.elements.enabled.checked,detail:form.elements.detail.value,focus:form.elements.focus.value}:{enabled:form.elements.enabled.checked,min_confidence:Number(form.elements.confidence.value)/100,instructions:form.elements.instructions.value};}
 async function open(key){
  if(!valid()||loading||saving||!settings||!Object.hasOwn(labels,key))return;
  const ticket=++opening,active=()=>valid()&&ticket===opening;modal?.view.close();externalController?.close?.();externalController=null;
  if(key==='automatic_advancement'){
   if(typeof onOpenAdvancement!=='function'){error='Não foi possível abrir a configuração de avanço automático.';feedback();return;}
   try{const controller=await onOpenAdvancement({api,isCurrent:active,companyId,onClose:()=>{if(active())restoreFocus(key);},runtimeStatus:settings.runtime?.[key],onRuntimeRefresh:async()=>{await load();return settings.runtime?.[key];}});if(!active())controller?.close?.();else externalController=controller;}catch(problem){if(valid()){error=problem.message;feedback();}}return;
  }
  if(key==='qualification'){
   try{const {openQualificationSettings}=await import('./qualification-settings.js');if(!active())return;const controller=await openQualificationSettings({api,companyId,isCurrent:active,canEdit:editable,escapeHtml,icon,toast,document,initialDraft:qualificationDraft,runtimeStatus:settings.runtime?.qualification,onRuntimeRefresh:async()=>{await load();return settings.runtime?.qualification;},onDraft:value=>{qualificationDraft=value;},onClose:()=>{if(active())restoreFocus(key);}});if(!active())controller?.close?.();else externalController=controller;}catch(problem){if(valid()){error=problem.message;feedback();}}return;
  }
  const descriptions={conversation_summary:'Configure o resumo do contexto e do próximo passo exibido nas informações do contato.',channel_attribution:'Configure a identificação da origem pelo histórico das conversas e o rastreamento de canais, etapas e conversões.'};
  const view=openIntelligenceDialog({title:labels[key],description:descriptions[key],document,isCurrent:valid,onClose:()=>{if(modal?.view===view){modal.revenueController?.destroy?.();modal=null;}restoreFocus(key);}});if(!view)return;modal={key,view};paintModal();feedback();
 }
 async function load(){
  if(!valid()||loading||saving)return;const ticket=++generation;loading=true;error='';notice='';paint();
  try{const first=initialRead;initialRead=null;const response=first?await first:{value:await api('/api/company/intelligence',{fresh:true})};if(response.error)throw response.error;const result=readPlatformIntelligenceSettings(response.value,companyId);if(!valid()||ticket!==generation)return;const retained=settings&&drafts?Object.fromEntries(featureKeys.filter(dirty).map(key=>[key,clone(drafts[key])])):{};settings=result;drafts={conversation_summary:clone(result.conversation_summary),channel_attribution:clone(result.channel_attribution),...retained};needsRefresh=false;notice=Object.keys(retained).length?'Dados atualizados. Suas alterações ainda não salvas foram mantidas.':'';}
  catch(problem){if(valid()&&ticket===generation)error=problem.message||'Não foi possível carregar as configurações de inteligência.';}
  finally{if(ticket===generation){loading=false;paint();}}
 }
 async function save(form){
  const key=form.dataset.intelligenceFeature;if(!featureKeys.includes(key)||!valid()||form.isConnected===false||!editable()||loading||saving||needsRefresh||!modal?.view.current())return;
  drafts[key]=readDraft(form);if(!dirty(key))return;if(key==='channel_attribution'&&(!Number.isFinite(drafts[key].min_confidence)||drafts[key].min_confidence<.60||drafts[key].min_confidence>1)){error='Informe uma certeza mínima entre 60% e 100%.';feedback();return;}
  const candidate={revision:settings.revision,conversation_summary:clone(settings.conversation_summary),channel_attribution:clone(settings.channel_attribution),[key]:clone(drafts[key])};
  try{readPlatformIntelligenceSettings({...candidate,company_id:companyId},companyId);}catch(problem){error=problem.message;feedback();return;}
  const ticket=++generation;saving=true;savingFeature=key;error='';notice='';paint();
  try{const result=readPlatformIntelligenceSettings(await api('/api/company/intelligence',{method:'PUT',body:candidate,timeoutMs:35000}),companyId);if(!valid()||ticket!==generation)return;if(result.revision<=candidate.revision)throw Error('Não foi possível confirmar a nova versão destas configurações.');settings=result;drafts[key]=clone(result[key]);needsRefresh=false;notice=key==='conversation_summary'?'Configuração do resumo salva.':'Configuração de atribuição de canal salva.';try{onChange(result);}catch{}toast('Inteligência atualizada',notice);}
  catch(problem){if(valid()&&ticket===generation){needsRefresh=true;error=`${problem.message||'Não foi possível confirmar a alteração.'} Atualize os dados para conferir o estado atual antes de salvar novamente. Suas alterações serão mantidas.`;}}
  finally{if(ticket===generation){saving=false;savingFeature=null;paint();}}
 }
 paint();const ready=load();
 return {ready,load,refresh:load,open,isDirty:hasDraft,destroy(){destroyed=true;generation++;opening++;modal?.view.close();externalController?.close?.();}};
}
