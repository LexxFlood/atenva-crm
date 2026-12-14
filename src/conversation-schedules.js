import {createHash,randomUUID} from 'node:crypto';
import {get,run,asJson,now,transaction} from './db.js';
import {customerWindowIsOpen,whatsappDeliveryStatus} from './whatsapp.js';
import {inboxBlocked} from './inbox-actions.js';
import {conversationAgentChannel} from './agent-channel-scope.js';
import {createGoogleTaskEvent,googleStatus} from './google-calendar.js';
const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
export async function saveConversationSchedules(companyId,userId,conversationId,body){
 const conversation=get('SELECT c.*,ct.company_id,ct.phone,ct.whatsapp_id,ct.consent_status FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?',[conversationId,companyId]);if(!conversation)throw fail('Conversa não encontrada.',404);
 const items=body?.items;if(!Array.isArray(items)||items.length<1||items.length>12)throw fail('Adicione de 1 a 12 itens à sequência.');
 const requestId=body.client_request_id===undefined?randomUUID():String(body.client_request_id);if(!/^[a-zA-Z0-9_-]{16,100}$/.test(requestId))throw fail('Identificador do agendamento inválido.');
 const key=`schedule-batch:${companyId}:${userId}:${requestId}`,hash=createHash('sha256').update(JSON.stringify({conversationId,items})).digest('hex'),previous=asJson(get('SELECT value FROM settings WHERE key=?',[key])?.value,null);
 if(previous){if(previous.hash!==hash)throw fail('Esta tentativa já pertence a outro agendamento.',409);return {created:previous.created};}
 const prepared=items.map((entry,index)=>{
  const number=index+1,kind=entry?.kind;if(!['followup','reminder','calendar'].includes(kind))throw fail(`Etapa ${number}: escolha um tipo válido.`);
  const date=new Date(entry.send_at);if(typeof entry.send_at!=='string'||!/(?:Z|[+-]\d\d:\d\d)$/.test(entry.send_at)||!Number.isFinite(date.getTime())||date.getTime()<Date.now()+30000)throw fail(`Etapa ${number}: escolha uma data e um horário futuros.`);
  let content=String(entry.content||'').trim();if(content.length>4000)throw fail(`Etapa ${number}: use até 4.000 caracteres.`);
  let templateId=null,variables=[],phoneNumberId=null,recipient=null;
  if(kind==='followup'){
   if(get('SELECT 1 FROM instagram_bindings WHERE conversation_id=? AND company_id=?',[conversationId,companyId]))throw fail('Follow-up pelo WhatsApp não se aplica a conversas do Instagram.',409);
   if(inboxBlocked(companyId,conversation.contact_id))throw fail('Desbloqueie os envios deste contato antes de agendar um follow-up.',409);
   if(conversation.consent_status==='revoked')throw fail('Este contato recusou o recebimento de mensagens.',409);
   const whatsappId=String(conversation.whatsapp_id||'').trim();recipient=(/^\d{10,15}$/.test(whatsappId)?whatsappId:String(conversation.phone||'')).replace(/\D/g,'');
   if(!/^\d{10,15}$/.test(recipient))throw fail('Atualize o telefone deste contato antes de agendar uma mensagem.');
   phoneNumberId=conversationAgentChannel(companyId,conversationId);
   if(entry.template_id!==undefined&&entry.template_id!==null&&entry.template_id!==''){
    if(!['string','number'].includes(typeof entry.template_id))throw fail(`Etapa ${number}: modelo inválido.`);
    templateId=Number(entry.template_id);
    if(!Number.isSafeInteger(templateId)||templateId<1)throw fail(`Etapa ${number}: modelo inválido.`);
   }
   const template=templateId?get("SELECT * FROM message_templates WHERE id=? AND company_id=? AND source='meta' AND status='approved'",[templateId,companyId]):null;
   if(templateId&&!template)throw fail(`Etapa ${number}: selecione um modelo aprovado desta empresa.`);
   variables=Array.isArray(entry.variables)?entry.variables.map(v=>String(v).trim()):[];
   if(template){const count=Math.max(0,...[...template.body.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map(m=>Number(m[1])));if(variables.length!==count||variables.length>20||variables.some(v=>!v||v.length>1024))throw fail(`Etapa ${number}: informe ${count} valor(es) para as variáveis do modelo.`);content=template.body.replace(/\{\{\s*(\d+)\s*\}\}/g,(_,n)=>variables[Number(n)-1]);}
   const delivery=whatsappDeliveryStatus(companyId,phoneNumberId||undefined);if(!delivery.configured&&!delivery.simulated)throw fail('Conecte o número de WhatsApp desta conversa antes de agendar mensagens.',409);
   if(!templateId&&delivery.configured&&!customerWindowIsOpen(conversation.customer_window_until,date.getTime()))throw fail(`Etapa ${number}: esse horário fica fora da janela de 24 horas do WhatsApp. Selecione um modelo aprovado ou antecipe o envio.`);
  }
  if(!content)throw fail(`Etapa ${number}: preencha a mensagem ou a descrição.`);
  return {kind,sendAt:date.toISOString(),content,templateId,variables,phoneNumberId,recipient,index};
 });
 const created=transaction(()=>{
  const rows=prepared.map(entry=>{
   if(entry.kind==='followup'){const result=run("INSERT INTO scheduled_messages(conversation_id,template_id,send_at,payload,status) VALUES (?,?,?,?,'scheduled')",[conversationId,entry.templateId,entry.sendAt,JSON.stringify({kind:entry.kind,content:entry.content,variables:entry.variables,company_id:companyId,phone_number_id:entry.phoneNumberId,recipient:entry.recipient,created_by:userId,request_id:requestId})]);return {kind:entry.kind,id:Number(result.lastInsertRowid),send_at:entry.sendAt,content:entry.content,status:'scheduled'};}
   const result=run("INSERT INTO tasks(company_id,contact_id,conversation_id,assigned_to,title,description,due_at,type,priority,created_by) VALUES (?,?,?,?,?,?,?,?,?,'human')",[companyId,conversation.contact_id,conversationId,userId,entry.kind==='calendar'?'Compromisso da conversa':'Lembrete da conversa',entry.content,entry.sendAt,entry.kind==='calendar'?'meeting':'followup','normal']);return {kind:entry.kind,id:Number(result.lastInsertRowid),send_at:entry.sendAt,content:entry.content,status:'pending',google_event_id:null};
  });
  run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?)',[key,JSON.stringify({hash,created:rows}),now()]);return rows;
 });
 for(const entry of created.filter(row=>row.kind==='calendar')){
  try{if(!googleStatus(companyId).connected)throw Error('Google Agenda não conectado. O compromisso foi salvo no Atenva.');const task=get('SELECT * FROM tasks WHERE id=? AND company_id=?',[entry.id,companyId]);const eventId='atenva'+createHash('sha256').update(`${companyId}:${requestId}:${created.indexOf(entry)}`).digest('hex');const event=await createGoogleTaskEvent(companyId,task,{eventId});if(!event?.id)throw Error('O Google não confirmou a sincronização. O compromisso foi salvo no Atenva.');run("UPDATE tasks SET google_event_id=?,google_calendar_id='primary' WHERE id=? AND company_id=?",[event.id,entry.id,companyId]);entry.google_event_id=event.id;}
  catch(error){entry.calendar_sync_warning=String(error.message||'Compromisso salvo no Atenva, mas sem sincronização com o Google.').slice(0,500);}
 }
 run('UPDATE settings SET value=?,updated_at=? WHERE key=?',[JSON.stringify({hash,created}),now(),key]);return {created};
}
