import {all,get,now,run,transaction} from './db.js';
import {workflowEnabled,workflowStage} from './pipeline-workflow-policy.js';
import {contactAllowsPipeline} from '../public/assets/contact-type-policy.js';
import {workflowCompanyActive} from './workflow-context-queue.js';

export function runStageAutomations(dealId,stageId,companyId,userId=null){
  if(!workflowCompanyActive(companyId)||!get('SELECT 1 FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE s.id=? AND p.company_id=? AND p.archived_at IS NULL',[stageId,companyId]))return;
  const deal=get('SELECT d.* FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id WHERE d.id=? AND ct.company_id=?',[dealId,companyId]);
  if(!deal)return;
  const history=get('SELECT id FROM workflow_stage_history WHERE company_id=? AND deal_uuid=? ORDER BY id DESC LIMIT 1',[companyId,deal.workflow_uuid]);
  const automations=all("SELECT * FROM pipeline_automations WHERE company_id=? AND is_active=1 AND trigger_type='stage_entered' AND trigger_stage_id=?",[companyId,stageId]);
  for(const automation of automations){
    transaction(()=>{
    if(history&&!run("INSERT OR IGNORE INTO workflow_action_runs(company_id,history_id,action_key,status) VALUES(?,?,?,'running')",[companyId,history.id,`legacy:${automation.id}`]).changes)return;
    let skipped=null;
    if(automation.action_type==='move_deal'&&automation.target_stage_id&&automation.target_stage_id!==stageId){
      const target=get('SELECT s.id,p.kind FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE s.id=? AND p.company_id=? AND p.archived_at IS NULL',[automation.target_stage_id,companyId]),contact=get('SELECT * FROM contacts WHERE id=? AND company_id=?',[deal.contact_id,companyId]);
      if(!target||!contactAllowsPipeline(contact,target.kind))skipped='O destino não está disponível para este contato.';
      else if(workflowEnabled(companyId,stageId)||workflowEnabled(companyId,target.id))skipped='O avanço deste funil é controlado pelas regras de transição configuradas.';
      else if(workflowStage(companyId,target.id)?.policy.critical)skipped='A etapa de destino exige confirmação ou uma transição autorizada.';
      else run('UPDATE deals SET stage_id=?,transition_context=?,updated_at=? WHERE id=?',[target.id,JSON.stringify({initiated_by_type:'system',actor_id:userId,reason:`Automação configurada: ${automation.name}.`,legacy_automation_id:automation.id}),now(),dealId]);
    }
    else if(automation.action_type==='move_deal')skipped='O negócio já está na etapa de destino ou ela não está disponível.';
    if(automation.action_type==='add_tag'&&automation.action_value)run('INSERT OR IGNORE INTO contact_tags(contact_id,tag) VALUES (?,?)',[deal.contact_id,automation.action_value]);
    if(automation.action_type==='create_task')run(`INSERT INTO tasks(company_id,contact_id,deal_id,assigned_to,title,due_at,type,created_by)
      VALUES (?,?,?,?,?,?,'followup','system')`,[companyId,deal.contact_id,dealId,deal.owner_id,automation.action_value||`Acompanhar ${deal.title}`,new Date(Date.now()+24*3600000).toISOString()]);
    run("INSERT INTO activities(contact_id,deal_id,actor_type,actor_id,action,description) VALUES (?,?,'system',?,?,?)",[deal.contact_id,dealId,userId,skipped?'pipeline_automation_skipped':'pipeline_automation',skipped?`Automação não executada: ${automation.name}. ${skipped}`:`Automação executada: ${automation.name}.`]);
    if(history)run('UPDATE workflow_action_runs SET status=?,result=?,completed_at=?,attempts=attempts+1 WHERE company_id=? AND history_id=? AND action_key=?',[skipped?'skipped':'completed',skipped?JSON.stringify({skipped}):null,now(),companyId,history.id,`legacy:${automation.id}`]);
    });
  }
}
