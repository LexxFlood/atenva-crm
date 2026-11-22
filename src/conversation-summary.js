import {all,get,now,run,transaction} from './db.js';
import {relatedTasks} from './task-relations.js';
import {resolveWorkflowDeal} from './pipeline-workflow.js';
import {contactType} from '../public/assets/contact-type-policy.js';

const compact=(value,limit=220)=>String(value||'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,limit);
const dateLabel=value=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(new Date(value));
const validDate=value=>value&&Number.isFinite(Date.parse(value));
function messageText(message){
 const content=compact(message.content);
 if(!content||/^\[(?:image|audio|video|document|sticker|unsupported)\]$/i.test(content))return ({audio:'Áudio recebido, sem transcrição.',image:'Imagem recebida.',video:'Vídeo recebido.',document:'Documento recebido.',sticker:'Figurinha recebida.'})[message.type]||'Mensagem sem texto disponível.';
 return content;
}
export function buildConversationSummary({conversation,messages=[],deal=null,tasks=[],at=new Date()}){
 // Only delivered conversational evidence participates. Quotes are attributed to
 // their sender: a promise in a message is never reported as an executed action.
 const evidence=messages.filter(message=>message.type!=='reaction'&&(
  message.direction==='inbound'&&message.sender_type==='contact'&&!['queued','failed'].includes(message.status)||
  message.direction==='outbound'&&['human','ai'].includes(message.sender_type)&&['sent','delivered','read'].includes(message.status)
 )).sort((a,b)=>(Date.parse(a.created_at)||0)-(Date.parse(b.created_at)||0)||Number(a.id)-Number(b.id));
 const pending=tasks.filter(task=>task.status==='pending').sort((a,b)=>(validDate(a.due_at)?Date.parse(a.due_at):Infinity)-(validDate(b.due_at)?Date.parse(b.due_at):Infinity)||a.id-b.id);
 const latest=evidence.at(-1),inbound=evidence.filter(message=>message.direction==='inbound').slice(-2);
 const parts=[`${compact(conversation.name,120)||'Contato'}.`,deal?`Negócio: ${compact(deal.title,120)} · ${compact(deal.pipeline_name,100)} · ${compact(deal.stage_name,100)} (${({open:'em aberto',won:'ganho',lost:'perdido'})[deal.status]||'registrado'}).`:'Sem negócio ativo vinculado a esta conversa.'];
 if(inbound.length)parts.push(`Últimas mensagens do contato: ${inbound.map(message=>`“${messageText(message)}”`).join(' / ')}`);
 else parts.push('Ainda não há mensagem recebida do contato.');
 if(latest?.direction==='outbound')parts.push(`Última resposta enviada pela ${latest.sender_type==='ai'?'Atenva':'equipe'}: “${messageText(latest)}”`);
 parts.push(pending.length?`${pending.length} tarefa(s) pendente(s) do contato.`:'Nenhuma tarefa pendente do contato.');
 let nextAction;
 if(pending.length){const task=pending[0],due=validDate(task.due_at),overdue=due&&Date.parse(task.due_at)<new Date(at).getTime();nextAction=`${overdue?'Revisar tarefa vencida':'Realizar tarefa'}: ${compact(task.title,160)}${due?` (${dateLabel(task.due_at)})`:''}.`;}
 else if(!latest)nextAction='Iniciar o atendimento e definir a próxima atividade do contato.';
 else if(latest.direction==='inbound')nextAction=conversation.mode==='autopilot'?'Acompanhar a mensagem recebida e confirmar o próximo passo com o contato.':'Responder à última mensagem do contato e definir a próxima atividade.';
 else nextAction='Aguardar o retorno do contato ou criar uma tarefa de acompanhamento.';
 return {summary:parts.join(' '),next_action:nextAction,summary_method:'local',evidence_message_ids:evidence.slice(-3).map(message=>Number(message.id))};
}

export function conversationSummary(companyId,conversationId){
 const conversation=get('SELECT c.id,c.contact_id,c.mode,ct.name,ct.commercial_type,ct.lifecycle FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?',[conversationId,companyId]);
 if(!conversation)throw Object.assign(new Error('Conversa não encontrada.'),{statusCode:404});
 const messages=all(`SELECT id,direction,sender_type,type,content,status,created_at FROM messages WHERE conversation_id=? AND type<>'reaction' AND ((direction='inbound' AND sender_type='contact' AND status NOT IN('queued','failed')) OR (direction='outbound' AND sender_type IN('human','ai') AND status IN('sent','delivered','read'))) ORDER BY created_at DESC,id DESC LIMIT 60`,[conversationId]);
 let deal=null;
 if(['lead','prospect','customer'].includes(contactType(conversation))){
  const selected=resolveWorkflowDeal(companyId,conversation.contact_id,conversationId);
  if(selected)deal=get('SELECT d.title,d.status,p.name AS pipeline_name,COALESCE(ps.display_name,s.display_name,s.name) AS stage_name FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=ct.company_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=ct.company_id WHERE d.id=? AND ct.company_id=? AND ct.id=?',[selected.id,companyId,conversation.contact_id]);
 }
 const tasks=relatedTasks(companyId,{contactId:conversation.contact_id});
 return {...buildConversationSummary({conversation,messages,deal,tasks}),contact_tasks:tasks};
}
export function contactSummaryFields(companyId,conversationId){const result=conversationSummary(companyId,conversationId);return {grounded_summary:result.summary,summary_next_action:result.next_action,summary_method:result.summary_method,tasks:result.contact_tasks};}
export function refreshConversationSummary(companyId,conversationId){return transaction(()=>{
 const result=conversationSummary(companyId,conversationId),updatedAt=now();
 // next_action may carry an operational handoff/failure state from the agent.
 // Keep that state intact; the sidebar recommendation has its own response field.
 run('UPDATE conversations SET summary=? WHERE id=? AND contact_id IN(SELECT id FROM contacts WHERE company_id=?)',[result.summary,conversationId,companyId]);
 return {...result,grounded_summary:result.summary,summary_next_action:result.next_action,summary_updated_at:updatedAt};
});}
