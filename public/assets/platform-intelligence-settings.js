const featureKeys=['conversation_summary','channel_attribution'];
const details=['brief','balanced','detailed'];
const clone=value=>JSON.parse(JSON.stringify(value));
const same=(left,right)=>JSON.stringify(left)===JSON.stringify(right);

export function readPlatformIntelligenceSettings(value,companyId){
 if(!value||Number(value.company_id)!==Number(companyId)||!Number.isSafeInteger(value.revision)||value.revision<0)throw Error('Não foi possível confirmar as configurações desta organização.');
 const summary=value.conversation_summary,channel=value.channel_attribution;
 if(!summary||typeof summary.enabled!=='boolean'||!details.includes(summary.detail)||typeof summary.focus!=='string'||summary.focus.length>500||!channel||typeof channel.enabled!=='boolean'||typeof channel.min_confidence!=='number'||!Number.isFinite(channel.min_confidence)||channel.min_confidence<.60||channel.min_confidence>1||typeof channel.instructions!=='string'||channel.instructions.length>500)throw Error('As configurações de inteligência retornadas estão incompletas. Atualize para tentar novamente.');
 return {company_id:Number(value.company_id),revision:value.revision,conversation_summary:{enabled:summary.enabled,detail:summary.detail,focus:summary.focus},channel_attribution:{enabled:channel.enabled,min_confidence:channel.min_confidence,instructions:channel.instructions},capabilities:{edit:value.capabilities?.edit===true}};
}

export function mountPlatformIntelligenceSettings(root,{api,companyId,isCurrent=()=>true,canEdit=()=>true,escapeHtml=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char])),icon=()=>'',toast=()=>{},document=globalThis.document,onChange=()=>{}}){
 let destroyed=false,generation=0,loading=false,saving=false,settings=null,drafts=null,error='',needsRefresh=false,notice='',savingFeature=null;
 const valid=()=>!destroyed&&root.isConnected!==false&&isCurrent();
 const editable=()=>valid()&&canEdit()&&settings?.capabilities.edit===true;
 const dirty=key=>Boolean(settings&&drafts&&!same(settings[key],drafts[key]));
 const hasDraft=()=>featureKeys.some(dirty);
 if(document?.head&&!document.querySelector('#platform-intelligence-settings-style')){const link=document.createElement('link');link.id='platform-intelligence-settings-style';link.rel='stylesheet';link.href='/assets/platform-intelligence-settings.css?v=20261129.1';document.head.append(link);}
 function feedback(){
  if(!valid())return;
  const alert=root.querySelector('[data-intelligence-error]');if(alert){alert.textContent=error;alert.hidden=!error;}
  const message=root.querySelector('[data-intelligence-notice]');if(message){message.textContent=notice;message.hidden=!notice;}
  for(const key of featureKeys){const form=root.querySelector(`[data-intelligence-feature="${key}"]`);if(!form)continue;const changed=dirty(key),status=form.querySelector('[data-feature-status]'),button=form.querySelector('[data-save-intelligence]'),state=form.querySelector('[data-function-state]');if(status)status.textContent=changed?'Alterações ainda não salvas.':'';if(button)button.disabled=!editable()||loading||saving||needsRefresh||!changed;if(state)state.textContent=`${drafts[key].enabled?'Ativada':'Desativada'}${settings[key].enabled!==drafts[key].enabled?' ao salvar':''}`;}
 }
 function paint(){
  if(!valid())return;
  if(!settings){root.innerHTML=`<div class="platform-intelligence"><p role="${error?'alert':'status'}">${escapeHtml(error||'Carregando configurações de inteligência…')}</p>${error?'<button type="button" class="ghost-button" data-refresh-intelligence>Tentar novamente</button>':''}</div>`;bind();return;}
  const disabled=!editable()||loading||saving,readOnly=!editable(),summary=drafts.conversation_summary,channel=drafts.channel_attribution;
  root.innerHTML=`<section class="platform-intelligence" aria-label="Inteligência da plataforma" aria-busy="${loading||saving}"><div class="platform-intelligence-intro"><div><span class="platform-intelligence-eyebrow">Inteligência da plataforma</span><h3>Atividades inteligentes na sua organização</h3><p>Escolha quais funções analisam os dados e auxiliam a operação. O agente que atende seus contatos continua configurado em Agente Atenva.</p></div><button type="button" class="ghost-button" data-refresh-intelligence ${loading||saving?'disabled':''} aria-label="Atualizar configurações de inteligência">${icon('refresh')} ${loading?'Atualizando…':'Atualizar'}</button></div>${readOnly?'<p class="account-readonly-note">Você pode consultar estas configurações. A edição depende da permissão concedida pelo administrador da empresa.</p>':''}<p role="alert" data-intelligence-error ${error?'':'hidden'}>${escapeHtml(error)}</p><p role="status" data-intelligence-notice ${notice?'':'hidden'}>${escapeHtml(notice)}</p><div class="platform-intelligence-grid">
   <form class="platform-intelligence-card" data-intelligence-feature="conversation_summary"><header><span class="platform-intelligence-icon">${icon('spark')}</span><div><h4>Resumo do Atenva</h4><p>Resume o contexto da conversa e indica o próximo passo nas Informações do contato.</p></div></header><fieldset ${disabled?'disabled':''}><label class="platform-intelligence-toggle"><span><strong>Ativar resumo</strong><small data-function-state>${summary.enabled?'Ativada':'Desativada'}</small></span><input type="checkbox" name="enabled" ${summary.enabled?'checked':''} role="switch" aria-label="Ativar Resumo do Atenva"></label><label>Nível de detalhe<select name="detail"><option value="brief" ${summary.detail==='brief'?'selected':''}>Breve</option><option value="balanced" ${summary.detail==='balanced'?'selected':''}>Equilibrado</option><option value="detailed" ${summary.detail==='detailed'?'selected':''}>Detalhado</option></select></label><label>O que destacar<textarea name="focus" maxlength="500" rows="3" placeholder="Ex.: necessidade do contato, pendências e próximo passo">${escapeHtml(summary.focus)}</textarea><small>Orientações para o resumo, em até 500 caracteres.</small></label></fieldset><footer><span role="status" data-feature-status></span>${readOnly?'':`<button type="submit" class="primary-button" data-save-intelligence>${savingFeature==='conversation_summary'?'Salvando…':'Salvar resumo'}</button>`}</footer></form>
   <form class="platform-intelligence-card" data-intelligence-feature="channel_attribution"><header><span class="platform-intelligence-icon">${icon('flag')}</span><div><h4>Inteligência de atribuição de canal</h4><p>Analisa o histórico das conversas para identificar de onde o lead veio e categorizá-lo em um Canal de Origem existente.</p></div></header><fieldset ${disabled?'disabled':''}><label class="platform-intelligence-toggle"><span><strong>Ativar atribuição de canal</strong><small data-function-state>${channel.enabled?'Ativada':'Desativada'}</small></span><input type="checkbox" name="enabled" ${channel.enabled?'checked':''} role="switch" aria-label="Ativar Inteligência de atribuição de canal"></label><label>Certeza mínima para categorizar (%)<input type="number" name="confidence" min="60" max="100" step="any" required value="${Number((channel.min_confidence*100).toFixed(8))}" inputmode="numeric"><small>Se não houver evidência suficiente, a origem atual é mantida.</small></label><label>Contexto para identificar os canais<textarea name="instructions" maxlength="500" rows="3" placeholder="Ex.: como os clientes costumam mencionar suas campanhas">${escapeHtml(channel.instructions)}</textarea><small>A inteligência usa somente os canais ativos já cadastrados. Origens definidas manualmente ou comprovadas pelo rastreamento são mantidas.</small></label></fieldset><footer><span role="status" data-feature-status></span>${readOnly?'':`<button type="submit" class="primary-button" data-save-intelligence>${savingFeature==='channel_attribution'?'Salvando…':'Salvar atribuição'}</button>`}</footer></form>
  </div></section>`;
  bind();feedback();
 }
 function readDraft(form){
  const key=form.dataset.intelligenceFeature;
  return key==='conversation_summary'?{enabled:form.elements.enabled.checked,detail:form.elements.detail.value,focus:form.elements.focus.value}:{enabled:form.elements.enabled.checked,min_confidence:Number(form.elements.confidence.value)/100,instructions:form.elements.instructions.value};
 }
 function bind(){
  root.querySelector('[data-refresh-intelligence]')?.addEventListener('click',()=>void load());
  root.querySelectorAll('[data-intelligence-feature]').forEach(form=>{
   const change=()=>{if(!editable()||loading||saving)return;drafts[form.dataset.intelligenceFeature]=readDraft(form);notice='';feedback();};
   form.addEventListener('input',change);form.addEventListener('change',change);form.addEventListener('submit',event=>{event.preventDefault();void save(form);});
  });
 }
 async function load(){
  if(!valid()||loading||saving)return;const ticket=++generation;loading=true;error='';notice='';paint();
  try{const result=readPlatformIntelligenceSettings(await api('/api/company/intelligence',{fresh:true}),companyId);if(!valid()||ticket!==generation)return;const retained=settings&&drafts?Object.fromEntries(featureKeys.filter(dirty).map(key=>[key,clone(drafts[key])])):{};settings=result;drafts={conversation_summary:clone(result.conversation_summary),channel_attribution:clone(result.channel_attribution),...retained};needsRefresh=false;notice=Object.keys(retained).length?'Dados atualizados. Suas alterações ainda não salvas foram mantidas.':'';}
  catch(problem){if(valid()&&ticket===generation)error=problem.message||'Não foi possível carregar as configurações de inteligência.';}
  finally{if(ticket===generation){loading=false;paint();}}
 }
 async function save(form){
  const key=form.dataset.intelligenceFeature;if(!featureKeys.includes(key)||!valid()||form.isConnected===false||!editable()||loading||saving||needsRefresh)return;
  drafts[key]=readDraft(form);if(!dirty(key))return;if(key==='channel_attribution'&&(!Number.isFinite(drafts[key].min_confidence)||drafts[key].min_confidence<.60||drafts[key].min_confidence>1)){error='Informe uma certeza mínima entre 60% e 100%.';feedback();return;}
  const candidate={revision:settings.revision,conversation_summary:clone(settings.conversation_summary),channel_attribution:clone(settings.channel_attribution),[key]:clone(drafts[key])};
  try{readPlatformIntelligenceSettings({...candidate,company_id:companyId},companyId);}catch(problem){error=problem.message;feedback();return;}
  const ticket=++generation;saving=true;savingFeature=key;error='';notice='';paint();
  try{const result=readPlatformIntelligenceSettings(await api('/api/company/intelligence',{method:'PUT',body:candidate,timeoutMs:35000}),companyId);if(!valid()||ticket!==generation)return;if(result.revision<=candidate.revision)throw Error('Não foi possível confirmar a nova versão destas configurações.');settings=result;drafts[key]=clone(result[key]);needsRefresh=false;notice=key==='conversation_summary'?'Configuração do resumo salva.':'Configuração de atribuição de canal salva.';try{onChange(result);}catch{}toast('Inteligência atualizada',notice);}
  catch(problem){if(valid()&&ticket===generation){needsRefresh=true;error=`${problem.message||'Não foi possível confirmar a alteração.'} Atualize os dados para conferir o estado atual antes de salvar novamente. Suas alterações serão mantidas.`;}}
  finally{if(ticket===generation){saving=false;savingFeature=null;paint();}}
 }
 paint();void load();
 return {load,refresh:load,isDirty:hasDraft,destroy(){destroyed=true;generation++;}};
}
