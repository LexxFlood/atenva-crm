import {all,asJson,get,now,run,transaction} from './db.js';
import {requirePermission} from './role-permissions.js';
import {isPlatformAdmin} from './access-levels.js';
import {inboundLeadSql} from './contact-lifecycle-policy.js';

const key=companyId=>`sales-automation:${companyId}`;
const defaults={distribution_enabled:false,seller_ids:[],followup_enabled:false,delays_hours:[24,72],enabled_at:null,start_history_id:0};
const fail=message=>Object.assign(new Error(message),{statusCode:400});
export function salesAutomationConfig(companyId){return {...defaults,...asJson(get('SELECT value FROM settings WHERE key=?',[key(companyId)])?.value,{})};}
export function salesSellers(companyId){return all(`SELECT u.id,u.name,m.role FROM users u JOIN user_company_memberships m ON m.user_id=u.id WHERE m.company_id=? AND m.is_active=1 AND u.is_active=1 AND COALESCE(u.is_master,0)=0 ORDER BY u.name,u.id`,[companyId]);}
export function saveSalesAutomation(companyId,input){
 if(!input||Array.isArray(input)||typeof input.distribution_enabled!=='boolean'||Object.hasOwn(input,'followup_enabled')&&typeof input.followup_enabled!=='boolean')throw fail('Informe as automações que deseja habilitar.');
 const previous=salesAutomationConfig(companyId),sellers=salesSellers(companyId),ids=input.seller_ids,delays=input.delays_hours??previous.delays_hours;
 if(!Array.isArray(ids)||ids.length>100||ids.some(id=>!Number.isSafeInteger(id)||!sellers.some(s=>s.id===id)))throw fail('Selecione vendedores ativos desta empresa.');
 if(input.distribution_enabled&&!ids.length)throw fail('Selecione ao menos um vendedor para distribuir os leads.');
 if(!Array.isArray(delays)||!delays.length||delays.length>5||delays.some((n,i)=>!Number.isSafeInteger(n)||n<1||n>2160||i>0&&n<=delays[i-1]))throw fail('Use até cinco prazos crescentes, entre 1 e 2160 horas.');
 const latestHistory=get('SELECT COALESCE(MAX(id),0) AS id FROM workflow_stage_history WHERE company_id=?',[companyId]).id;
 const config={...previous,distribution_enabled:input.distribution_enabled,seller_ids:[...new Set(ids)],followup_enabled:input.followup_enabled??previous.followup_enabled,delays_hours:delays,enabled_at:previous.enabled_at||now(),start_history_id:!previous.distribution_enabled&&!previous.followup_enabled?latestHistory:previous.start_history_id,distribution_start_history_id:!previous.distribution_enabled||!Number.isSafeInteger(previous.distribution_start_history_id)?latestHistory:previous.distribution_start_history_id};
 run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[key(companyId),JSON.stringify(config),now()]);
 return config;
}
export function salesAutomationApi(method,body,context){
 const companyId=context?.user?.companyId,actor=get('SELECT id,role FROM users WHERE id=? AND is_active=1',[context?.user?.id||0]),membership=actor&&get('SELECT role FROM user_company_memberships WHERE user_id=? AND company_id=? AND is_active=1',[actor.id,companyId||0]);
 if(!actor||!membership&&!isPlatformAdmin(context)||!get("SELECT id FROM company_profiles WHERE id=? AND deleted_at IS NULL AND (status='active' OR(status='trial' AND(trial_ends_at IS NULL OR datetime(trial_ends_at)>datetime('now'))))",[companyId||0]))throw Object.assign(new Error('Seu acesso a esta empresa não está ativo.'),{statusCode:403});
 requirePermission({user:{...context.user,role:membership?.role==='owner'?'admin':membership?.role||actor.role,companyRole:membership?.role||null,isMaster:isPlatformAdmin(context)}},'pipelines.edit');
 if(method==='GET')return {config:salesAutomationConfig(companyId),sellers:salesSellers(companyId)};
 if(method==='PUT')return transaction(()=>({config:saveSalesAutomation(companyId,body),sellers:salesSellers(companyId)}));
 throw Object.assign(new Error('Método não permitido.'),{statusCode:405});
}
// Only the inbound creation hook calls this, inside the same writer transaction.
// The immutable creation history/UUID claims a single turn, independently of stage rules.
export function distributeInboundLead({companyId,dealId,conversationId,messageId}){
 return transaction(()=>{
  const config=salesAutomationConfig(companyId);if(!config.distribution_enabled)return {assigned:false};
  const deal=get(`SELECT d.*,h.id AS history_id,c.assigned_to,c.contact_id AS conversation_contact_id FROM approved_deals d
   JOIN contacts ct ON ct.id=d.contact_id AND ct.company_id=?
   JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=ct.company_id JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=ct.company_id
   JOIN company_profiles cp ON cp.id=ct.company_id
   JOIN conversations c ON c.id=? AND c.contact_id=ct.id
   JOIN messages m ON m.id=? AND m.conversation_id=c.id AND m.direction='inbound' AND m.sender_type='contact'
   JOIN workflow_stage_history h ON h.company_id=ct.company_id AND h.deal_uuid=d.workflow_uuid AND h.initial=0 AND h.from_stage_id IS NULL AND json_extract(h.context,'$.created')=1
   WHERE d.id=? AND d.status='open' AND p.kind<>'customers' AND ${inboundLeadSql('ct')}
   AND cp.deleted_at IS NULL AND(cp.status='active' OR(cp.status='trial' AND(cp.trial_ends_at IS NULL OR datetime(cp.trial_ends_at)>datetime('now'))))
   AND EXISTS(SELECT 1 FROM activities a WHERE a.deal_id=d.id AND a.contact_id=ct.id AND a.action='whatsapp_lead_received')
   AND NOT EXISTS(SELECT 1 FROM workflow_action_runs a WHERE a.company_id=ct.company_id AND a.history_id=h.id AND a.action_key='sales:distribution:created')`,[companyId,conversationId,messageId,dealId]);
  if(!deal||deal.history_id<=(config.distribution_start_history_id??config.start_history_id??0))return {assigned:false};
  const claim=result=>run("INSERT INTO workflow_action_runs(company_id,history_id,action_key,status,result,completed_at) VALUES(?,?,'sales:distribution:created','completed',?,?)",[companyId,deal.history_id,JSON.stringify(result),now()]);
  // A human-selected owner on either surface takes precedence and consumes no turn.
  if(deal.owner_id||deal.assigned_to){
   const people=salesSellers(companyId);
   if(!deal.owner_id&&people.some(person=>person.id===deal.assigned_to))run('UPDATE deals SET owner_id=?,updated_at=? WHERE id=? AND owner_id IS NULL',[deal.assigned_to,now(),deal.id]);
   if(deal.owner_id&&!deal.assigned_to&&people.some(person=>person.id===deal.owner_id))run('UPDATE conversations SET assigned_to=?,updated_at=? WHERE id=? AND contact_id=? AND assigned_to IS NULL',[deal.owner_id,now(),conversationId,deal.contact_id]);
   claim({preserved:true,message_id:messageId});return {assigned:false,preserved:true};
  }
  const sellers=salesSellers(companyId).filter(person=>config.seller_ids.includes(person.id)).sort((a,b)=>a.id-b.id);
  if(!sellers.length){claim({skipped:'no_active_participants',message_id:messageId});return {assigned:false};}
  const cursor=`sales-round-robin:${companyId}`,last=Number(get('SELECT value FROM settings WHERE key=?',[cursor])?.value)||0,owner=sellers.find(person=>person.id>last)||sellers[0];
  const updated=run('UPDATE deals SET owner_id=?,updated_at=? WHERE id=? AND workflow_uuid=? AND owner_id IS NULL',[owner.id,now(),deal.id,deal.workflow_uuid]);
  if(!updated.changes)return {assigned:false};
  run('UPDATE conversations SET assigned_to=?,updated_at=? WHERE id=? AND contact_id=? AND assigned_to IS NULL',[owner.id,now(),conversationId,deal.contact_id]);
  run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[cursor,String(owner.id),now()]);
  run("INSERT INTO activities(contact_id,deal_id,actor_type,action,description) VALUES(?,?,'system','lead_distributed',?)",[deal.contact_id,deal.id,`Lead distribuído para ${owner.name}.`]);
  claim({owner_id:owner.id,message_id:messageId});return {assigned:true,owner_id:owner.id};
 });
}
// Legacy follow-up actions stay intact. Distribution never runs on stage history scans.
export function processSalesAutomation({companyId=null,limit=100}={}){
 let assigned=0,created=0;
 const settings=all("SELECT key,value FROM settings WHERE key LIKE 'sales-automation:%'"+(companyId?' AND key=?':''),companyId?[key(companyId)]:[]);
 if(!settings.length)return {assigned,created};
 // Cancel only tasks owned by this automation when the stage/eligibility ends.
 run(`UPDATE tasks SET status='cancelled' WHERE status='pending' AND id IN (
 SELECT json_extract(a.result,'$.task_id') FROM workflow_action_runs a
 JOIN workflow_stage_history h ON h.id=a.history_id AND h.company_id=a.company_id
 LEFT JOIN approved_deals d ON d.id=h.deal_id AND d.workflow_uuid=h.deal_uuid
 WHERE a.action_key LIKE 'sales:followup:%' AND (? IS NULL OR a.company_id=?) AND (
 d.id IS NULL OR d.status!='open' OR h.id!=(SELECT MAX(current.id) FROM workflow_stage_history current WHERE current.company_id=h.company_id AND current.deal_uuid=h.deal_uuid)
 OR COALESCE((SELECT json_extract(value,'$.followup_enabled') FROM settings WHERE key='sales-automation:'||a.company_id),0)=0))`,[companyId,companyId]);
 run(`UPDATE tasks SET assigned_to=(SELECT d.owner_id FROM deals d WHERE d.id=tasks.deal_id) WHERE status='pending' AND assigned_to IS NOT (SELECT d.owner_id FROM deals d WHERE d.id=tasks.deal_id) AND (? IS NULL OR company_id=?) AND id IN(SELECT json_extract(result,'$.task_id') FROM workflow_action_runs WHERE action_key LIKE 'sales:followup:%' AND (? IS NULL OR company_id=?))`,[companyId,companyId,companyId,companyId]);
 for(const setting of settings){
  const tenant=Number(setting.key.split(':')[1]),config={...defaults,...asJson(setting.value,{})};
  if(!config.followup_enabled)continue;
  const histories=all(`SELECT h.id AS history_id,d.*,c.company_id FROM workflow_stage_history h JOIN approved_deals d ON d.workflow_uuid=h.deal_uuid AND d.stage_id=h.to_stage_id JOIN contacts c ON c.id=d.contact_id AND c.company_id=h.company_id JOIN company_profiles cp ON cp.id=c.company_id JOIN pipelines p ON p.id=h.pipeline_id LEFT JOIN workflow_pipeline_policies w ON w.company_id=c.company_id AND w.pipeline_id=p.id WHERE h.company_id=? AND h.initial=0 AND h.id=(SELECT MAX(latest.id) FROM workflow_stage_history latest WHERE latest.company_id=h.company_id AND latest.deal_uuid=h.deal_uuid) AND h.id>? AND d.status='open' AND p.kind<>'customers' AND COALESCE(w.enabled,0)=0 AND cp.deleted_at IS NULL AND (cp.status='active' OR(cp.status='trial' AND(cp.trial_ends_at IS NULL OR datetime(cp.trial_ends_at)>datetime('now')))) AND NOT EXISTS(SELECT 1 FROM workflow_action_runs a WHERE a.company_id=h.company_id AND a.history_id=h.id AND a.action_key='sales:initialized') ORDER BY h.id LIMIT ?`,[tenant,config.start_history_id,limit]);
  for(const deal of histories)transaction(()=>{
   if(config.followup_enabled)for(const hours of config.delays_hours){
    const actionKey=`sales:followup:${hours}`,claim=run("INSERT OR IGNORE INTO workflow_action_runs(company_id,history_id,action_key,status) VALUES(?,?,?,'running')",[tenant,deal.history_id,actionKey]);if(!claim.changes)continue;
    const taskId=Number(run("INSERT INTO tasks(company_id,contact_id,deal_id,assigned_to,title,description,due_at,type,created_by) VALUES(?,?,?,?,?,?,?,'followup','system')",[tenant,deal.contact_id,deal.id,deal.owner_id,`Follow-up: ${deal.title}`.slice(0,160),`Acompanhamento automático após ${hours}h nesta etapa.`,new Date((Date.parse(deal.stage_entered_at?.includes('T')?deal.stage_entered_at:deal.stage_entered_at?.replace(' ','T')+'Z')||Date.now())+hours*3600000).toISOString()]).lastInsertRowid);
    run("UPDATE workflow_action_runs SET status='completed',result=?,completed_at=? WHERE id=?",[JSON.stringify({task_id:taskId}),now(),Number(claim.lastInsertRowid)]);created++;
   }
   run("INSERT OR IGNORE INTO workflow_action_runs(company_id,history_id,action_key,status,completed_at) VALUES(?,?,?,'completed',?)",[tenant,deal.history_id,'sales:initialized',now()]);
  });
 }
 return {assigned,created};
}
