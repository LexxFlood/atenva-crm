import {createHash} from 'node:crypto';
import {all,get,run,now,transaction} from './db.js';
import {snapshotWorkflowVersion} from './pipeline-workflow-policy.js';

const fail=(message,statusCode=400,code='PIPELINE_ARCHIVE_INVALID')=>Object.assign(new Error(message),{statusCode,code});
export function canDeletePipeline(companyId,userId){return Boolean(get(`SELECT 1 FROM user_company_memberships m JOIN users u ON u.id=m.user_id JOIN company_profiles c ON c.id=m.company_id
 WHERE m.company_id=? AND m.user_id=? AND m.is_active=1 AND m.role IN('owner','admin') AND u.is_active=1 AND c.deleted_at IS NULL
 AND(c.status='active' OR(c.status='trial' AND(c.trial_ends_at IS NULL OR julianday(c.trial_ends_at)>julianday('now'))))`,[companyId,userId]));}
export function requirePipelineDeleteAdmin(companyId,userId){if(!canDeletePipeline(companyId,userId))throw fail('Somente administradores desta conta podem excluir funis.',403,'PIPELINE_ARCHIVE_FORBIDDEN');}
function pipelineRecord(companyId,pipelineId){const pipeline=get('SELECT * FROM pipelines WHERE id=? AND company_id=?',[pipelineId,companyId]);if(!pipeline)throw fail('Funil não encontrado nesta conta.',404,'PIPELINE_NOT_FOUND');return pipeline;}
function version(pipeline){
 const policy=get('SELECT revision FROM workflow_pipeline_policies WHERE company_id=? AND pipeline_id=?',[pipeline.company_id,pipeline.id]);
 const stages=all('SELECT s.id,s.name,s.display_name,s.local_position,s.position,s.color,s.probability,s.is_closed,ps.display_name AS configured_name,ps.local_position AS configured_position,ps.is_visible FROM pipeline_stages s LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=s.company_id WHERE s.company_id=? AND s.pipeline_id=? ORDER BY s.id',[pipeline.company_id,pipeline.id]);
 return createHash('sha256').update(JSON.stringify({pipeline,revision:policy?.revision||0,stages})).digest('hex');
}
export function pipelineDeletionMetadata(companyId,pipelineId,userId){
 const pipeline=pipelineRecord(companyId,pipelineId);
 return {can_delete:!pipeline.archived_at&&canDeletePipeline(companyId,userId),uuid:pipeline.workflow_uuid,version:version(pipeline),name:pipeline.name,archived_at:pipeline.archived_at||null,
  deal_count:Number(get('SELECT COUNT(*) AS n FROM deals d JOIN contacts c ON c.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id WHERE c.company_id=? AND s.company_id=c.company_id AND s.pipeline_id=?',[companyId,pipelineId]).n),
  history_count:Number(get('SELECT COUNT(*) AS n FROM workflow_stage_history WHERE company_id=? AND pipeline_id=?',[companyId,pipelineId]).n)};
}
// Validate identity before consulting an idempotency receipt: a recycled
// numeric id can never return the acknowledgement for a different funnel.
export function validatePipelineDeletionIdentity(companyId,pipelineId,input){
 const pipeline=pipelineRecord(companyId,pipelineId);
 if(!input||typeof input.expected_uuid!=='string'||input.expected_uuid!==pipeline.workflow_uuid)throw fail('O funil mudou. Reabra a edição antes de continuar.',409,'PIPELINE_ARCHIVE_STALE');
 return pipeline;
}
export function archivePipeline(companyId,pipelineId,userId,input){return transaction(()=>{
 requirePipelineDeleteAdmin(companyId,userId);
 const pipeline=validatePipelineDeletionIdentity(companyId,pipelineId,input);
 if(Object.keys(input).some(key=>!['expected_uuid','expected_version','confirmation_name'].includes(key)))throw fail('Informe somente a identificação e a confirmação do funil.');
 if(pipeline.archived_at)throw fail('Este funil já foi excluído das listas ativas.',409,'PIPELINE_ALREADY_ARCHIVED');
 if(typeof input.expected_version!=='string'||input.expected_version!==version(pipeline))throw fail('O funil foi alterado. Reabra a edição para conferir os dados atuais.',409,'PIPELINE_ARCHIVE_STALE');
 if(typeof input.confirmation_name!=='string'||input.confirmation_name.trim()!==pipeline.name)throw fail('Digite o nome atual do funil para confirmar a exclusão.');
 const at=now();snapshotWorkflowVersion(companyId,pipelineId,userId);
 if(!run('UPDATE pipelines SET archived_at=?,archived_by=?,is_default=0 WHERE id=? AND company_id=? AND workflow_uuid=? AND archived_at IS NULL',[at,userId,pipelineId,companyId,pipeline.workflow_uuid]).changes)throw fail('O funil mudou. Reabra a edição antes de continuar.',409,'PIPELINE_ARCHIVE_STALE');
 const next=get('SELECT id FROM pipelines WHERE company_id=? AND archived_at IS NULL ORDER BY is_default DESC,id LIMIT 1',[companyId]);
 if(pipeline.is_default&&next)run('UPDATE pipelines SET is_default=1 WHERE id=? AND company_id=? AND archived_at IS NULL',[next.id,companyId]);
 run('UPDATE workflow_pipeline_policies SET enabled=0,revision=revision+1,updated_at=? WHERE company_id=? AND pipeline_id=?',[at,companyId,pipelineId]);
 snapshotWorkflowVersion(companyId,pipelineId,userId);
 run("UPDATE workflow_context_jobs SET status='skipped',error='pipeline_archived',claim_token=NULL,claimed_at=NULL,updated_at=? WHERE company_id=? AND pipeline_id=? AND status IN('pending','processing','failed')",[at,companyId,pipelineId]);
 run("UPDATE workflow_events SET status='ignored',last_error='Funil excluído das listas ativas.',processed_at=? WHERE company_id=? AND status='pending' AND deal_id IN(SELECT d.id FROM deals d JOIN pipeline_stages s ON s.id=d.stage_id WHERE s.company_id=? AND s.pipeline_id=?)",[at,companyId,companyId,pipelineId]);
 run("UPDATE workflow_suggestions SET status='stale',reviewed_at=? WHERE company_id=? AND status='pending' AND deal_id IN(SELECT d.id FROM deals d JOIN pipeline_stages s ON s.id=d.stage_id WHERE s.company_id=? AND s.pipeline_id=?)",[at,companyId,companyId,pipelineId]);
 run('UPDATE pipeline_automations SET is_active=0 WHERE company_id=? AND(trigger_stage_id IN(SELECT id FROM pipeline_stages WHERE pipeline_id=? AND company_id=?) OR target_stage_id IN(SELECT id FROM pipeline_stages WHERE pipeline_id=? AND company_id=?) OR target_pipeline_id=?)',[companyId,pipelineId,companyId,pipelineId,companyId,pipelineId]);
 for(const table of ['pipeline_outcome_rules','pipeline_deleted_outcome_rules'])run(`UPDATE ${table} SET is_active=0,updated_at=? WHERE company_id=? AND(source_pipeline_id=? OR target_stage_id IN(SELECT id FROM pipeline_stages WHERE company_id=? AND pipeline_id=?))`,[at,companyId,pipelineId,companyId,pipelineId]);
 run("UPDATE chatbot_runs SET status='canceled',reason='pipeline_archived',version=version+1,updated_at=? WHERE company_id=? AND pipeline_id=? AND status IN('running','sending','waiting','delayed','unknown','failed')",[at,companyId,pipelineId]);
 // Keep provider claims intact so an accepted send can still record its
 // receipt, while the canceled run can no longer advance its graph.
 run("UPDATE chatbot_jobs SET status='canceled',updated_at=? WHERE company_id=? AND status='pending' AND run_id IN(SELECT id FROM chatbot_runs WHERE company_id=? AND pipeline_id=? AND status='canceled')",[at,companyId,companyId,pipelineId]);
 run("UPDATE scheduled_messages SET status='cancelled' WHERE status='scheduled' AND claimed_at IS NULL AND json_valid(payload) AND json_extract(payload,'$.kind')='workflow' AND conversation_id IN(SELECT cv.id FROM conversations cv JOIN contacts c ON c.id=cv.contact_id WHERE c.company_id=?) AND(json_extract(payload,'$.workflow_history_id') IN(SELECT id FROM workflow_stage_history WHERE company_id=? AND pipeline_id=?) OR json_extract(payload,'$.deal_uuid') IN(SELECT d.workflow_uuid FROM deals d JOIN pipeline_stages s ON s.id=d.stage_id WHERE s.company_id=? AND s.pipeline_id=?))",[companyId,companyId,pipelineId,companyId,pipelineId]);
 run("INSERT INTO security_events(user_id,event_type,details) VALUES(?,'pipeline_archived',?)",[userId,JSON.stringify({company_id:companyId,pipeline_id:pipelineId,pipeline_uuid:pipeline.workflow_uuid,name:pipeline.name,archived_at:at})]);
 return {archived:true,pipeline_id:pipelineId,pipeline_uuid:pipeline.workflow_uuid,name:pipeline.name,archived_at:at,remaining_pipeline_id:next?.id||null};
});}
