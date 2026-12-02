import {whatsappNumberLabel,whatsappNumberSecondary} from './whatsapp-number-label.js';
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const positive=value=>Number.isSafeInteger(Number(value))&&Number(value)>0?Number(value):null;

// This catalog is local to the active company and is requested only when its menu opens.
export function mountWhatsAppNumbersAdmin(root,{api,initialRead=null,isCurrent=()=>true,canManage=false,canConnect=false,icon=()=>'',openModal,closeModals,toast=()=>{},onFacebook,document=root.ownerDocument}){
 if(!document.querySelector('link[data-whatsapp-numbers-style]')){const link=document.createElement('link');link.rel='stylesheet';link.href='/assets/whatsapp-numbers-admin.css?v=20261202.1';link.dataset.whatsappNumbersStyle='true';document.head.append(link);}
 let catalog=null,loading=false,disposed=false,ticket=0,senderBusy=false;
 const busy=new Set(),drafts=new Map(),nameDrafts=new Map();
 const current=()=>!disposed&&root.isConnected&&isCurrent();
 const message=(card,text,error=false)=>{const node=card.querySelector('[data-whatsapp-route-message]');node.textContent=text;node.setAttribute('role',error?'alert':'status');node.classList.toggle('is-error',error);};
 const routeKey=route=>`${route?.pipeline_id||''}:${route?.stage_id||''}`;
 function validate(value){
  if(!value||!Array.isArray(value.numbers)||!Array.isArray(value.pipelines))throw Error('Não foi possível ler os números desta empresa. Tente novamente.');
  return value;
 }
 const pipelineOptions=selected=>'<option value="">Entrada padrão da empresa</option>'+catalog.pipelines.map(pipeline=>`<option value="${positive(pipeline.id)||''}" ${Number(selected)===Number(pipeline.id)?'selected':''}>${escape(pipeline.name)}</option>`).join('');
 const stageOptions=(pipelineId,selected)=>'<option value="">Selecionar etapa</option>'+(catalog.pipelines.find(pipeline=>Number(pipeline.id)===Number(pipelineId))?.stages||[]).map(stage=>`<option value="${positive(stage.id)||''}" ${Number(selected)===Number(stage.id)?'selected':''}>${escape(stage.name)}</option>`).join('');
 function controls(card){
  const phone=card.dataset.whatsappPhone,number=catalog.numbers.find(item=>String(item.phone_number_id)===phone),pending=busy.has(phone)||senderBusy||loading,pipeline=card.querySelector('[data-whatsapp-pipeline]'),stage=card.querySelector('[data-whatsapp-stage]');
  pipeline.disabled=pending||!canManage;stage.disabled=pending||!canManage||!pipeline.value;
  card.querySelector('[data-whatsapp-save]').disabled=pending||!canManage;
  const nameInput=card.querySelector('[data-whatsapp-friendly-name]'),nameSave=card.querySelector('[data-whatsapp-name-save]');if(nameInput)nameInput.disabled=pending||!canManage;if(nameSave)nameSave.disabled=pending||!canManage;
  card.querySelector('[data-whatsapp-default]').disabled=pending||!canManage||(number.route_state==='default'&&!pipeline.value);
  const sender=card.querySelector('[data-whatsapp-sender]');if(sender)sender.disabled=senderBusy||busy.size>0||loading||!canManage||!number.connected;
  card.setAttribute('aria-busy',String(pending));
 }
 function cardMarkup(number){
  const phone=String(number.phone_number_id),draft=drafts.get(phone),selection=draft||number.route||{},pipelineId=selection.pipeline_id,stageId=selection.stage_id,invalid=number.route_state==='invalid';
  return `<article class="whatsapp-number-card" data-whatsapp-phone="${escape(phone)}"><header><span class="whatsapp-number-symbol" aria-hidden="true">${icon('whatsapp')}</span><div class="whatsapp-number-identity"><h3 data-whatsapp-number-title>${escape(whatsappNumberLabel(number))}</h3><p data-whatsapp-number-secondary>${escape(whatsappNumberSecondary(number))}</p><small>ID do número: ${escape(phone)}</small></div><div class="whatsapp-number-badges"><span class="whatsapp-number-status ${number.connected?'is-connected':'is-pending'}">${number.connected?'Conectado':'Conexão pendente'}</span><span class="whatsapp-number-sender" ${number.active?'':'hidden'}>Padrão de envio</span></div></header>
   <form class="whatsapp-number-name-form" data-whatsapp-name-form><label for="whatsapp-name-${escape(phone)}">Nome deste WhatsApp</label><div class="whatsapp-number-name-controls"><input id="whatsapp-name-${escape(phone)}" aria-describedby="whatsapp-name-hint-${escape(phone)}" name="friendly_name" data-whatsapp-friendly-name maxlength="80" autocomplete="off" value="${escape(nameDrafts.has(phone)?nameDrafts.get(phone):number.friendly_name||'')}" placeholder="Ex.: Comercial ou Atendimento"><button type="submit" class="ghost-button" data-whatsapp-name-save>Salvar nome</button></div><small id="whatsapp-name-hint-${escape(phone)}" class="whatsapp-number-name-hint">Este nome aparece primeiro ao escolher um número na Atenva.</small><p data-whatsapp-name-message class="whatsapp-number-message" role="status">${nameDrafts.has(phone)?'Alteração de nome ainda não salva.':''}</p></form>
   ${invalid?'<p class="whatsapp-number-warning" role="status">O destino anterior não está mais disponível. Escolha um funil e uma etapa válidos ou restaure a entrada padrão.</p>':''}
   <form class="whatsapp-number-route-form" data-whatsapp-route-form><div class="whatsapp-number-fields"><label>Funil de entrada<select data-whatsapp-pipeline name="pipeline_id">${pipelineOptions(pipelineId)}</select></label><label>Etapa de entrada<select data-whatsapp-stage name="stage_id">${stageOptions(pipelineId,stageId)}</select></label></div><div class="whatsapp-number-actions"><button class="primary-button" type="submit" data-whatsapp-save>Salvar destino</button><button class="ghost-button" type="button" data-whatsapp-default>Restaurar padrão</button>${number.active?'':`<button class="link-button" type="button" data-whatsapp-sender>Usar como padrão de envio</button>`}</div><p class="whatsapp-number-message" data-whatsapp-route-message role="status">${draft?'Alterações ainda não salvas.':number.route_state==='configured'?'Novos leads entram no destino selecionado.':invalid?'':'Novos leads seguem a entrada padrão da empresa.'}</p></form></article>`;
 }
 function bindCard(card){
  const phone=card.dataset.whatsappPhone,pipeline=card.querySelector('[data-whatsapp-pipeline]'),stage=card.querySelector('[data-whatsapp-stage]');
  const remember=()=>{drafts.set(phone,{pipeline_id:positive(pipeline.value),stage_id:positive(stage.value)});stage.setCustomValidity('');message(card,'Alterações ainda não salvas.');controls(card);};
  pipeline.onchange=()=>{if(!current()||busy.has(phone)||!canManage)return;const target=catalog.pipelines.find(item=>Number(item.id)===Number(pipeline.value));stage.innerHTML=stageOptions(target?.id,target?.stages?.[0]?.id);remember();};
  stage.onchange=()=>{if(current()&&!busy.has(phone)&&canManage)remember();};
  card.querySelector('[data-whatsapp-route-form]').onsubmit=event=>{event.preventDefault();void save(card,false);};
  card.querySelector('[data-whatsapp-name-form]').onsubmit=event=>{event.preventDefault();void saveName(card);};
  card.querySelector('[data-whatsapp-friendly-name]').oninput=event=>{if(!current()||!canManage||busy.has(phone))return;const number=catalog.numbers.find(item=>String(item.phone_number_id)===phone),value=event.currentTarget.value;if(value===String(number.friendly_name||''))nameDrafts.delete(phone);else nameDrafts.set(phone,value);card.querySelector('[data-whatsapp-name-message]').textContent=nameDrafts.has(phone)?'Alteração de nome ainda não salva.':'';};
  card.querySelector('[data-whatsapp-default]').onclick=()=>void save(card,true);
  card.querySelector('[data-whatsapp-sender]')?.addEventListener('click',()=>void selectSender(card));
  controls(card);
 }
 function updateCard(phone){
  const old=[...root.querySelectorAll('[data-whatsapp-phone]')].find(node=>node.dataset.whatsappPhone===phone),number=catalog.numbers.find(item=>String(item.phone_number_id)===phone);if(!old||!number)return;
  const template=document.createElement('template');template.innerHTML=cardMarkup(number);const next=template.content.firstElementChild;old.replaceWith(next);bindCard(next);return next;
 }
 async function save(card,reset){
  const phone=card.dataset.whatsappPhone;if(!current()||!canManage||busy.has(phone)||senderBusy||loading)return;
  const pipeline=card.querySelector('[data-whatsapp-pipeline]'),stage=card.querySelector('[data-whatsapp-stage]'),body=reset?{pipeline_id:null,stage_id:null}:{pipeline_id:positive(pipeline.value),stage_id:positive(stage.value)};
  if(!reset&&body.pipeline_id&&!catalog.pipelines.find(item=>Number(item.id)===body.pipeline_id)?.stages.some(item=>Number(item.id)===body.stage_id)){stage.setCustomValidity('Selecione uma etapa de entrada deste funil.');stage.reportValidity();return;}
  if(!reset&&!body.pipeline_id)body.stage_id=null;
  const number=catalog.numbers.find(item=>String(item.phone_number_id)===phone);
  if(number.route_state!=='invalid'&&routeKey(number.route)===routeKey(body)){drafts.delete(phone);message(card,'Este destino já está salvo.');return;}
  busy.add(phone);root.querySelectorAll('[data-whatsapp-phone]').forEach(controls);message(card,'Salvando destino de entrada…');
  try{const next=validate(await api(`/api/administration/whatsapp/numbers/${encodeURIComponent(phone)}/route`,{method:'PUT',body}));if(!current())return;
   if(!next.numbers.some(item=>String(item.phone_number_id)===phone))throw Error('O número não está mais disponível. Atualize a lista.');
   catalog={...catalog,pipelines:next.pipelines,numbers:catalog.numbers.map(item=>String(item.phone_number_id)===phone?next.numbers.find(saved=>String(saved.phone_number_id)===phone):item)};drafts.delete(phone);busy.delete(phone);const saved=updateCard(phone);if(saved)message(saved,reset?'Entrada padrão restaurada.':'Destino salvo. A alteração vale para os próximos leads.');
  }catch(error){if(current()&&card.isConnected)message(card,error.message,true);}
  finally{busy.delete(phone);if(current())root.querySelectorAll('[data-whatsapp-phone]').forEach(controls);}
 }
 async function saveName(card){
  const phone=card.dataset.whatsappPhone;if(!current()||!canManage||busy.has(phone)||senderBusy||loading)return;
  const input=card.querySelector('[data-whatsapp-friendly-name]'),feedback=card.querySelector('[data-whatsapp-name-message]'),number=catalog.numbers.find(item=>String(item.phone_number_id)===phone);
  const notify=(text,error=false)=>{feedback.textContent=text;feedback.setAttribute('role',error?'alert':'status');feedback.classList.toggle('is-error',error);};
  const name=input.value.trim();if(name===String(number.friendly_name||'')){nameDrafts.delete(phone);notify('Este nome já está salvo.');return;}
  if(name.length>80||/[\u0000-\u001f\u007f]/.test(input.value)){notify('Use um nome de até 80 caracteres, sem quebras de linha.',true);return;}
  nameDrafts.set(phone,input.value);busy.add(phone);root.querySelectorAll('[data-whatsapp-phone]').forEach(controls);notify('Salvando nome…');
  try{const next=validate(await api(`/api/administration/whatsapp/numbers/${encodeURIComponent(phone)}/name`,{method:'PUT',body:{friendly_name:input.value}}));if(!current())return;
   const saved=next.numbers.find(item=>String(item.phone_number_id)===phone);if(!saved)throw Error('O número não está mais disponível. Atualize a lista.');
   number.friendly_name=saved.friendly_name||null;nameDrafts.delete(phone);input.value=number.friendly_name||'';
   card.querySelector('[data-whatsapp-number-title]').textContent=whatsappNumberLabel(number);card.querySelector('[data-whatsapp-number-secondary]').textContent=whatsappNumberSecondary(number);
   notify(number.friendly_name?'Nome salvo. Ele será usado nas seleções deste WhatsApp.':'Nome removido. O telefone será exibido nas seleções.');
  }catch(error){if(current()&&card.isConnected)notify(error.message,true);}
  finally{busy.delete(phone);if(current())root.querySelectorAll('[data-whatsapp-phone]').forEach(controls);}
 }
 async function selectSender(card){
  if(!current()||!canManage||senderBusy||busy.size||loading)return;const phone=card.dataset.whatsappPhone,number=catalog.numbers.find(item=>String(item.phone_number_id)===phone);if(!number?.connected||number.active)return;
  senderBusy=true;root.querySelectorAll('[data-whatsapp-phone]').forEach(controls);message(card,'Alterando o padrão de envio…');
  try{await api('/api/meta/whatsapp/numbers/active',{method:'PUT',body:{phone_number_id:phone}});if(!current())return;
   catalog.numbers=catalog.numbers.map(item=>({...item,active:String(item.phone_number_id)===phone}));
   // Preserve every route form and its draft while updating the independent sender badges.
   root.querySelectorAll('[data-whatsapp-phone]').forEach(node=>{const active=node.dataset.whatsappPhone===phone;node.querySelector('.whatsapp-number-sender').hidden=!active;let button=node.querySelector('[data-whatsapp-sender]');if(active)button?.remove();else if(!button){button=document.createElement('button');button.type='button';button.className='link-button';button.dataset.whatsappSender='';button.textContent='Usar como padrão de envio';button.onclick=()=>void selectSender(node);node.querySelector('.whatsapp-number-actions').append(button);}});
   message(card,'Padrão de envio atualizado. Respostas continuam vinculadas ao número de cada conversa.');
  }catch(error){if(current()&&card.isConnected)message(card,error.message,true);}
  finally{senderBusy=false;if(current())root.querySelectorAll('[data-whatsapp-phone]').forEach(controls);}
 }
 function paint(){
  root.innerHTML=`<section class="whatsapp-numbers-admin"><header class="whatsapp-numbers-heading"><div><h3>Entradas por número</h3><p>Defina onde entram os novos leads de cada WhatsApp. Negócios existentes não serão movidos ou recriados.</p></div><button type="button" class="ghost-button" data-whatsapp-refresh>${icon('refresh')} Atualizar</button></header><p class="whatsapp-numbers-explanation">O destino de entrada é independente do padrão de envio. As respostas permanecem no número em que a conversa chegou.</p><div class="whatsapp-numbers-list">${catalog.numbers.length?catalog.numbers.map(cardMarkup).join(''):'<div class="whatsapp-numbers-empty"><h3>Nenhum número conectado</h3><p>Conecte um WhatsApp oficial desta empresa para escolher o destino dos novos leads.</p></div>'}</div><footer class="whatsapp-numbers-footer"><div class="whatsapp-numbers-connect">${canConnect?`<button type="button" class="ghost-button" data-whatsapp-connect>${icon('plus')} Conectar conta oficial existente</button>`:''}<a class="link-button" href="#integracoes" data-whatsapp-facebook>${canConnect?'Cadastrar número com Facebook':'Ver conexão em Integrações'} ${icon('arrow')}</a></div><p class="whatsapp-numbers-footnote">A conexão usa apenas contas e números autorizados da empresa ativa. A inteligência artificial não é ativada por este cadastro.</p></footer><p data-whatsapp-panel-error class="whatsapp-number-message" role="alert" hidden></p></section>`;
  root.querySelectorAll('[data-whatsapp-phone]').forEach(bindCard);
  root.querySelector('[data-whatsapp-refresh]').onclick=()=>{if(!busy.size&&!senderBusy)void load();};
  root.querySelector('[data-whatsapp-facebook]').onclick=event=>{if(!current()){event.preventDefault();return;}if(onFacebook){event.preventDefault();onFacebook();}};
  root.querySelector('[data-whatsapp-connect]')?.addEventListener('click',async event=>{if(!current())return;const button=event.currentTarget;button.disabled=true;try{const {openOfficialWhatsAppDirectConnect}=await import('./integrations-workspace.js');if(!current())return;openOfficialWhatsAppDirectConnect({api,icon,document,openModal,closeModals,toast,isCurrent:current,onConnected:()=>load()});}catch(error){if(current()){const box=root.querySelector('[data-whatsapp-panel-error]');box.hidden=false;box.textContent=error.message;}}finally{if(current()&&button.isConnected)button.disabled=false;}});
 }
 async function load(){
  if(!current()||loading||busy.size||senderBusy)return;loading=true;const version=++ticket;
  if(!catalog)root.innerHTML='<p role="status">Carregando números de WhatsApp…</p>';else{root.setAttribute('aria-busy','true');root.inert=true;root.querySelector('[data-whatsapp-refresh]').disabled=true;}
  try{const first=initialRead;initialRead=null;const response=first?await first:{value:await api('/api/administration/whatsapp',{fresh:true})};if(response.error)throw response.error;const next=validate(response.value);if(!current()||version!==ticket)return;catalog=next;paint();}
  catch(error){if(current()&&version===ticket){if(catalog){const box=root.querySelector('[data-whatsapp-panel-error]');box.hidden=false;box.textContent=error.message;}else{root.innerHTML=`<p role="alert">${escape(error.message)}</p><button type="button" class="ghost-button" data-whatsapp-retry>Tentar novamente</button>`;root.querySelector('[data-whatsapp-retry]').onclick=()=>void load();}}}
  finally{loading=false;if(current()){root.inert=false;root.setAttribute('aria-busy','false');root.querySelectorAll('[data-whatsapp-phone]').forEach(controls);const refresh=root.querySelector('[data-whatsapp-refresh]');if(refresh)refresh.disabled=false;}}
 }
 const ready=load();
 return {ready,reload:load,destroy(){disposed=true;ticket++;}};
}
