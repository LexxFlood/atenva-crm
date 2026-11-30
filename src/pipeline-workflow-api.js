import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {all,get,run,asJson,now} from './db.js';
import {requirePermission} from './role-permissions.js';
import {conversationBusinessContext} from './inbox-business.js';
import {workflowPipeline,workflowStage,saveWorkflowPolicy,workflowFail,validateWorkflowOwnerTargets} from './pipeline-workflow-policy.js';
import {workflowContextModelStatus} from './workflow-context-model.js';
import {workflowEventLabels} from '../public/assets/pipeline-workflow-policy.js';
import {workflowDeal,workflowEtag,checkWorkflowVersion,workflowIdempotent,recordWorkflowEvent,flushWorkflowEvents,moveWorkflowDeal,workflowDetail,reviewWorkflowSuggestion,setWorkflowControl,bindWorkflowDeal,workflowAnalytics,retryWorkflowAction} from './pipeline-workflow.js';
const fail=workflowFail,hash=value=>createHash('sha256').update(value).digest('hex');
export const isWorkflowPath=path=>path.startsWith('/api/pipeline-workflow/')||/^\/api\/(?:pipelines\/\d+\/workflow|deals\/\d+\/(?:workflow|events|move|reopen|history)|conversations\/\d+\/business-context)$/.test(path);
export function pipelineWorkflowApi(method,path,body,context,url,request){
 const companyId=context.user.companyId,actorId=context.user.id,key=request.headers?.['idempotency-key'];
 const expected=String(request.headers?.['if-match']||body.expected_version||'').replace(/^"|"$/g,'');
 const pipelinePath=path.match(/^\/api\/pipelines\/(\d+)\/workflow$/);
 if(pipelinePath){requirePermission(context,'pipelines.edit');const id=Number(pipelinePath[1]);if(method==='GET')return {...workflowPipeline(companyId,id),context_model:workflowContextModelStatus()};if(method==='PUT'){if(get('SELECT 1 FROM workflow_idempotency WHERE company_id=? AND route=? AND key=?',[companyId,path,key]))validateWorkflowOwnerTargets(companyId,body);return workflowIdempotent(companyId,path,key,body,null,()=>saveWorkflowPolicy(companyId,id,actorId,body));}}
 const dealPath=path.match(/^\/api\/deals\/(\d+)\/(workflow|events|move|reopen|history)$/);
 if(dealPath){const id=Number(dealPath[1]),action=dealPath[2],deal=workflowDeal(companyId,id);if(method==='GET'){const detail=workflowDetail(companyId,id);if(action==='history')return detail.history;if(action==='events')return detail.events;return detail;}
  requirePermission(context,'deals.edit');
  if(method==='POST'||method==='PATCH')return workflowIdempotent(companyId,path,key,{...body,expected_version:expected},deal.contact_id,()=>{
   checkWorkflowVersion(workflowDeal(companyId,id),expected);const input={...body,expected_version:expected};
   if(action==='move'||action==='reopen'){
    if(action==='reopen'){
     const target=workflowStage(companyId,Number(input.to_stage_id));if(!target)throw fail('Etapa não encontrada.',404);
     if(['WON','LOST','ARCHIVED'].includes(target.policy.stage_type))throw fail('Selecione uma etapa aberta para reabrir o negócio.');
    }
    return moveWorkflowDeal(companyId,id,actorId,{...input,...(action==='reopen'?{status:'open',reopen:true}:{reopen:false})});
   }
   if(input.override)requirePermission(context,'pipelines.override');
   if(action==='workflow')return setWorkflowControl(companyId,id,actorId,input);
   if(action==='events'){
    const reason=String(body.reason||'').trim();if(reason.length<4)throw fail('Explique a confirmação do evento.');
    const event=recordWorkflowEvent({companyId,contactId:deal.contact_id,dealId:id,conversationId:body.conversation_id||null,eventType:body.event_type,source:'HUMAN',sourceEventId:key,actorId,evidence:{...(body.evidence||{}),reason},confidence:1});flushWorkflowEvents({companyId});return {event_id:event.id,...workflowDetail(companyId,id)};
   }
   throw fail('Ação indisponível.',404);
  });
 }
 const conversationPath=path.match(/^\/api\/conversations\/(\d+)\/business-context$/);
 if(conversationPath){const id=Number(conversationPath[1]),conversation=get('SELECT c.id,c.contact_id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?',[id,companyId]);if(!conversation)throw fail('Conversa não encontrada.',404);
  if(method==='GET')return conversationBusinessContext(companyId,id);
  if(method==='PUT'){requirePermission(context,'conversations.edit');requirePermission(context,'deals.edit');return workflowIdempotent(companyId,path,key,body,conversation.contact_id,()=>({deal:bindWorkflowDeal(companyId,id,Number(body.deal_id),actorId)}));}
 }
 const review=path.match(/^\/api\/pipeline-workflow\/suggestions\/(\d+)$/);
 const retryAction=path.match(/^\/api\/pipeline-workflow\/actions\/(\d+)\/retry$/);if(retryAction&&method==='POST'){requirePermission(context,'pipelines.edit');const history=get('SELECT h.contact_id FROM workflow_action_runs a JOIN workflow_stage_history h ON h.id=a.history_id WHERE a.id=? AND a.company_id=?',[Number(retryAction[1]),companyId]);if(!history)throw fail('Ação não encontrada.',404);return workflowIdempotent(companyId,path,key,body,history.contact_id,()=>retryWorkflowAction(companyId,Number(retryAction[1])));}
 if(review&&method==='POST'){requirePermission(context,'deals.edit');const suggestion=get('SELECT contact_id FROM workflow_suggestions WHERE id=? AND company_id=?',[Number(review[1]),companyId]);if(!suggestion)throw fail('Sugestão não encontrada.',404);return workflowIdempotent(companyId,path,key,{...body,expected_version:expected},suggestion.contact_id,()=>reviewWorkflowSuggestion(companyId,Number(review[1]),actorId,{...body,expected_version:expected}));}
 if(path==='/api/pipeline-workflow/analytics'&&method==='GET'){requirePermission(context,'revenue.view');return workflowAnalytics(companyId,url);}
 if(path==='/api/pipeline-workflow/alerts'&&method==='GET')return all("SELECT a.*,d.title AS deal_title FROM workflow_alerts a LEFT JOIN deals d ON d.id=a.deal_id WHERE a.company_id=? AND a.status='open' AND(a.assigned_to=? OR a.assigned_to IS NULL) ORDER BY a.id DESC LIMIT 50",[companyId,actorId]);
 if(path==='/api/pipeline-workflow/integration-keys'){
  requirePermission(context,'pipelines.edit');if(method==='GET')return all('SELECT id,name,allowed_events,created_at,revoked_at FROM workflow_integration_keys WHERE company_id=? ORDER BY id DESC',[companyId]).map(row=>({...row,allowed_events:asJson(row.allowed_events,[])}));
  if(method==='POST')return workflowIdempotent(companyId,path,key,body,null,()=>{const name=String(body.name||'').trim().slice(0,80),events=body.allowed_events;if(name.length<3||!Array.isArray(events)||!events.length||events.some(event=>event==='CONTEXT_MATCHED'||!Object.hasOwn(workflowEventLabels,event)))throw fail('Informe o nome e os eventos permitidos para esta integração.');const secret=randomBytes(32).toString('base64url'),id=Number(run('INSERT INTO workflow_integration_keys(company_id,name,key_hash,allowed_events,created_by) VALUES(?,?,?,?,?)',[companyId,name,hash(secret),JSON.stringify([...new Set(events)]),actorId]).lastInsertRowid);return {id,name,key:secret,endpoint:`/api/pipeline-events/inbound/${id}`,display_once:true};});
 }
 const revoke=path.match(/^\/api\/pipeline-workflow\/integration-keys\/(\d+)$/);if(revoke&&method==='DELETE'){requirePermission(context,'pipelines.edit');if(!run('UPDATE workflow_integration_keys SET revoked_at=? WHERE id=? AND company_id=?',[now(),Number(revoke[1]),companyId]).changes)throw fail('Integração não encontrada.',404);return {revoked:true};}
 const retry=path.match(/^\/api\/pipeline-workflow\/events\/(\d+)\/retry$/);if(retry&&method==='POST'){requirePermission(context,'pipelines.edit');const event=get("SELECT * FROM workflow_events WHERE id=? AND company_id=? AND status='dead'",[Number(retry[1]),companyId]);if(!event)throw fail('Evento sem falha definitiva para reprocessar.',404);return workflowIdempotent(companyId,path,key,body,event.contact_id,()=>{run("UPDATE workflow_events SET status='pending',attempts=0,available_at=?,last_error=NULL WHERE id=? AND company_id=?",[now(),event.id,companyId]);flushWorkflowEvents({companyId});return workflowDetail(companyId,event.deal_id);});}
 throw fail('Rota de avanço do funil não encontrada.',404);
}
export function pipelineWorkflowIntegrationRequest(request,keyId,raw){
 const secret=String(request.headers.authorization||'').replace(/^Bearer /,''),key=get("SELECT k.* FROM workflow_integration_keys k JOIN company_profiles c ON c.id=k.company_id WHERE k.id=? AND k.key_hash=? AND k.revoked_at IS NULL AND c.deleted_at IS NULL AND(c.status='active' OR(c.status='trial' AND(c.trial_ends_at IS NULL OR c.trial_ends_at>CURRENT_TIMESTAMP)))",[Number(keyId),hash(secret)]);if(!key)throw fail('Credencial inválida.',401);
 const timestamp=Number(request.headers['x-atenva-timestamp']),signature=Buffer.from(String(request.headers['x-atenva-signature']||'').replace(/^sha256=/,''),'hex'),expected=createHmac('sha256',secret).update(String(timestamp)+'.').update(raw).digest();if(!Number.isFinite(timestamp)||Math.abs(Date.now()/1000-timestamp)>300||signature.length!==expected.length||!timingSafeEqual(signature,expected))throw fail('Assinatura inválida ou expirada.',401);
 let input;try{input=JSON.parse(raw);}catch{throw fail('JSON inválido.');}if(!asJson(key.allowed_events,[]).includes(input.event_type))throw fail('Esta integração não pode confirmar este tipo de evento.',403);
 const deal=workflowDeal(key.company_id,Number(input.deal_id));
 return workflowIdempotent(key.company_id,`integration:${key.id}`,request.headers['idempotency-key'],input,deal.contact_id,()=>{
  if(input.expected_version)checkWorkflowVersion(deal,input.expected_version);
  const event=recordWorkflowEvent({companyId:key.company_id,dealId:deal.id,contactId:deal.contact_id,conversationId:input.conversation_id||null,eventType:input.event_type,source:'INTEGRATION',sourceEventId:`${key.id}:${String(input.event_id||request.headers['idempotency-key'])}`,evidence:{...(input.evidence||{}),integration_id:key.id},occurredAt:input.occurred_at||now()});flushWorkflowEvents({companyId:key.company_id});return {received:true,event_id:event.id,status:get('SELECT status FROM workflow_events WHERE id=?',[event.id]).status,deal_version:workflowEtag(workflowDeal(key.company_id,deal.id))};
 });
}
