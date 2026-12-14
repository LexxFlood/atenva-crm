const escape=value=>String(value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
export const scheduleTimeZone='America/Sao_Paulo';
const formatter=new Intl.DateTimeFormat('en-CA',{timeZone:scheduleTimeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});

export function scheduleDateTimeParts(value=Date.now()){
 const fields=Object.fromEntries(formatter.formatToParts(new Date(value)).map(part=>[part.type,part.value]));
 return {date:`${fields.year}-${fields.month}-${fields.day}`,time:`${fields.hour}:${fields.minute}`};
}

export function scheduleDateTimeIso(date,time){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^\d{2}:\d{2}$/.test(time))throw Error('Escolha uma data e um horário válidos.');
 // São Paulo currently uses UTC−3. Round-trip through the named zone rejects
 // invalid dates and prevents the device's local timezone changing the send.
 const when=new Date(`${date}T${time}:00-03:00`),parts=Number.isFinite(when.getTime())?scheduleDateTimeParts(when):{};
 if(parts.date!==date||parts.time!==time)throw Error('Escolha uma data e um horário válidos.');
 return when.toISOString();
}

export function scheduleTemplateVariableCount(template){
 return Math.max(0,...[...String(template?.body||'').matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map(match=>Number(match[1])));
}

export function conversationScheduleRow(index,{messageOnly=false,templates=[],icon=()=>'',now=Date.now()}={}){
 const {date,time}=scheduleDateTimeParts(now+3600000+index*86400000);
 return `<div class="conversation-schedule-row ${messageOnly?'schedule-message-row':''}" data-schedule-row><header><strong>${messageOnly?'Mensagem':'Etapa'} ${index+1}</strong><button type="button" data-remove-schedule aria-label="Remover ${messageOnly?'mensagem':'etapa'}">${icon('trash')}</button></header>${messageOnly?'<input type="hidden" data-schedule-kind value="followup">':'<label>Tipo<select data-schedule-kind><option value="followup">Mensagem no WhatsApp</option><option value="reminder">Lembrete interno</option><option value="calendar">Compromisso</option></select></label>'}<div class="form-grid-two"><label>Data<input type="date" data-schedule-date value="${date}" required></label><label>Horário<input type="time" data-schedule-time value="${time}" required></label></div><div data-followup-options><label>Mensagem<select data-schedule-template>${templateOptions(templates)}</select></label><div data-schedule-variables hidden></div></div><p data-schedule-help class="schedule-help" role="status" hidden></p><label><span data-schedule-content-label>Texto da mensagem</span><textarea data-schedule-content rows="3" maxlength="4000" placeholder="Escreva a mensagem…" required></textarea></label></div>`;
}

function templateOptions(templates){return '<option value="">Escrever mensagem</option>'+templates.map(template=>`<option value="${Number(template.id)}">${escape(template.display_name||template.meta_name)}</option>`).join('');}

export function bindConversationScheduleRow(row,{templates=[],loading=false}={}){
 const kind=row.querySelector('[data-schedule-kind]'),select=row.querySelector('[data-schedule-template]'),content=row.querySelector('[data-schedule-content]'),variables=row.querySelector('[data-schedule-variables]'),help=row.querySelector('[data-schedule-help]'),options=row.querySelector('[data-followup-options]');
 const update=()=>{
  const message=kind.value==='followup',template=templates.find(item=>Number(item.id)===Number(select.value)),count=message?scheduleTemplateVariableCount(template):0;
  options.hidden=!message;select.disabled=loading||!message;content.readOnly=message&&Boolean(template);content.required=!template||!message;
  row.querySelector('[data-schedule-content-label]').textContent=message?(template?'Prévia da mensagem':'Texto da mensagem'):'Descrição';
  content.placeholder=message?'Escreva a mensagem…':'Descreva o lembrete ou compromisso…';
  const variableKey=template?`${template.id}:${count}`:'';
  if(variables.dataset.template!==variableKey){variables.dataset.template=variableKey;variables.innerHTML=Array.from({length:count},(_,index)=>`<label>Valor ${index+1}<input data-schedule-variable maxlength="1024" placeholder="Substitui {{${index+1}}}" required></label>`).join('');}
  variables.hidden=count===0;variables.querySelectorAll('input').forEach(input=>input.disabled=!message||count===0);
  help.textContent=kind.value==='reminder'?'Lembrete interno, sem envio ao contato.':kind.value==='calendar'?'Salvo no Atenva e sincronizado se o Google Agenda estiver conectado.':'';help.hidden=!help.textContent;
 };
 const preview=()=>{
  const template=templates.find(item=>Number(item.id)===Number(select.value));if(!template)return;
  const values=[...variables.querySelectorAll('[data-schedule-variable]')].map(input=>input.value.trim());
  content.value=String(template.body||'').replace(/\{\{\s*(\d+)\s*\}\}/g,(placeholder,index)=>values[Number(index)-1]||placeholder);
 };
 select.onchange=()=>{
  if(select.value){if(!row.dataset.selectedTemplate)row.dataset.freeText=content.value;row.dataset.selectedTemplate=select.value;}
  else{content.value=row.dataset.freeText||'';delete row.dataset.selectedTemplate;}
  update();preview();
 };
 kind.onchange=()=>{if(kind.value!=='followup'&&select.value){select.value='';content.value=row.dataset.freeText||'';delete row.dataset.selectedTemplate;}update();};
 variables.oninput=preview;update();if(select.value)preview();
}

export function collectConversationSchedules(host,{templates=[],now=Date.now()}={}){
 return [...host.querySelectorAll('[data-schedule-row]')].map((row,index)=>{
  const kind=row.querySelector('[data-schedule-kind]').value,date=row.querySelector('[data-schedule-date]').value,time=row.querySelector('[data-schedule-time]').value;
  let sendAt;try{sendAt=scheduleDateTimeIso(date,time);}catch{throw Error(`Mensagem ${index+1}: escolha uma data e um horário válidos.`);}
  if(new Date(sendAt).getTime()<now+30000)throw Error(`Mensagem ${index+1}: escolha uma data e um horário futuros.`);
  const templateId=kind==='followup'?(Number(row.querySelector('[data-schedule-template]').value)||null):null,template=templateId?templates.find(item=>Number(item.id)===templateId):null;
  if(templateId&&!template)throw Error(`Mensagem ${index+1}: selecione um modelo disponível.`);
  const variables=template?[...row.querySelectorAll('[data-schedule-variable]')].map(input=>input.value.trim()):[];
  if(template&&(variables.length!==scheduleTemplateVariableCount(template)||variables.some(value=>!value)))throw Error(`Mensagem ${index+1}: preencha os valores do modelo.`);
  const content=template?template.body:row.querySelector('[data-schedule-content]').value.trim();
  if(!content)throw Error(`Mensagem ${index+1}: preencha a mensagem ou descrição.`);
  return {kind,send_at:sendAt,template_id:templateId,variables,content};
 });
}

export function conversationScheduleDialogMarkup({conversation,messageOnly=false,icon=()=>''}={}){
 return `<div class="modal-icon">${icon('calendar')}</div><p class="overline">${escape(conversation.name)}</p><h2>${messageOnly?'Agendar mensagem':'Follow-ups e lembretes'}</h2><p>${messageOnly?'Escolha a mensagem e quando enviar pelo WhatsApp.':'Agende mensagens, lembretes internos ou compromissos.'}</p><p class="schedule-timezone">Horário de Brasília (UTC−3).</p><p class="schedule-help">Texto livre: até 24 horas após a última mensagem do contato. Depois disso, use um modelo aprovado.</p><p id="schedule-form-error" role="alert" hidden></p><form id="conversation-schedule-form"><div id="conversation-schedule-rows">${conversationScheduleRow(0,{messageOnly,icon})}</div><button type="button" class="ghost-button add-schedule-row" id="add-conversation-schedule">${icon('plus')} ${messageOnly?'Adicionar outra mensagem':'Adicionar outra etapa'}</button><div class="modal-actions"><button type="button" class="ghost-button" data-close-modal>Cancelar</button><button type="submit" class="primary-button">${messageOnly?'Agendar mensagem':'Salvar agendamentos'}</button></div></form>`;
}

export function openConversationScheduleDialog({conversation,messageOnly=false,host,api,headers={},isCurrent=()=>true,open=()=>{},close=()=>{},toast=()=>{},onSaved=()=>{},icon=()=>''}){
 host.innerHTML=conversationScheduleDialogMarkup({conversation,messageOnly,icon});
 const form=host.querySelector('#conversation-schedule-form'),rows=host.querySelector('#conversation-schedule-rows'),errorLabel=host.querySelector('#schedule-form-error'),submit=form.querySelector('[type=submit]'),submitText=submit.textContent;
 let templates=[],loading=true,busy=false,closed=false,requestId=null,fingerprint='';
 const current=()=>!closed&&isCurrent()&&host.querySelector('#conversation-schedule-form')===form;
 const bind=()=>{
  rows.querySelectorAll('[data-schedule-row]').forEach(row=>{
   bindConversationScheduleRow(row,{templates,loading});
   row.querySelector('[data-remove-schedule]').onclick=()=>{
    if(busy||!current())return;
    if(rows.children.length===1)return toast('Mantenha uma mensagem','Adicione outra mensagem antes de remover esta.','error');
    row.remove();[...rows.children].forEach((item,index)=>item.querySelector('header strong').textContent=`${messageOnly?'Mensagem':'Etapa'} ${index+1}`);
   };
  });
 };
 host.querySelectorAll('[data-close-modal]').forEach(button=>button.onclick=()=>{if(!busy){closed=true;close();}});
 host.querySelector('#add-conversation-schedule').onclick=()=>{
  if(busy||!current())return;
  if(rows.children.length>=12)return toast('Limite de mensagens','Agende no máximo 12 mensagens por vez.','error');
  rows.insertAdjacentHTML('beforeend',conversationScheduleRow(rows.children.length,{messageOnly,templates,icon}));bind();
 };
 form.onsubmit=async event=>{
  event.preventDefault();if(busy||!current())return;errorLabel.hidden=true;errorLabel.textContent='';
  try{
   if(loading)throw Error('Aguarde o carregamento dos modelos.');
   const items=collectConversationSchedules(rows,{templates}),next=JSON.stringify(items);
   if(next!==fingerprint){fingerprint=next;requestId=crypto.randomUUID();}
   busy=true;submit.disabled=true;submit.textContent='Salvando…';
   form.querySelectorAll('input,textarea,select,button').forEach(input=>input.disabled=true);
   const result=await api(`/api/conversations/${conversation.id}/schedules`,{method:'POST',headers,body:{items,client_request_id:requestId},timeoutMs:90000});
   if(!current())return;
   closed=true;close();const warnings=(result.created||[]).filter(item=>item.calendar_sync_warning);
   toast(messageOnly?'Mensagem agendada':'Agendamentos salvos',warnings.length?warnings.map(item=>item.calendar_sync_warning).join(' '):`${result.created.length} ${messageOnly?'mensagem(ns) agendada(s).':'item(ns) salvo(s).'}`);
   await onSaved(result);
  }catch(error){if(current()){errorLabel.hidden=false;errorLabel.textContent=error.message;toast('Não foi possível agendar',error.message,'error');}}
  finally{busy=false;if(current()){form.querySelectorAll('input,textarea,select,button').forEach(input=>input.disabled=false);submit.textContent=submitText;bind();}}
 };
 open();bind();
 void api('/api/message-templates',{headers,timeoutMs:6000}).then(items=>{
  if(!current())return;
  templates=Array.isArray(items)?items.filter(item=>item.source==='meta'&&item.status==='approved'):[];
  rows.querySelectorAll('[data-schedule-template]').forEach(select=>select.innerHTML=templateOptions(templates));
 }).catch(()=>{}).finally(()=>{loading=false;if(current())bind();});
 return {form,current};
}
