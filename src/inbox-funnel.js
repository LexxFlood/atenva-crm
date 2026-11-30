import {decorateDealScores} from './lead-scoring.js';
import {all} from './db.js';
import {defaultWorkflowStage} from '../public/assets/pipeline-workflow-policy.js';
export function withStageType(stage){const {workflow_policy,...record}=stage;let configured={};try{configured=JSON.parse(workflow_policy||'{}');}catch{}return {...record,stage_type:configured.stage_type||defaultWorkflowStage(record).stage_type,is_visible:stage.is_visible??1};}
export function inboxFunnelStages(companyId){
 return all(`SELECT s.id,s.pipeline_id,s.is_closed,w.config AS workflow_policy,COALESCE(ps.display_name,s.display_name,s.name) AS name,p.name AS pipeline_name,p.kind,COALESCE(ps.local_position,s.local_position,s.position) AS local_position
 FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=p.company_id
 LEFT JOIN workflow_stage_policies w ON w.stage_id=s.id AND w.company_id=s.company_id
 WHERE p.company_id=? AND s.company_id=? AND p.archived_at IS NULL AND COALESCE(ps.is_visible,1)=1 ORDER BY p.is_default DESC,p.id,COALESCE(ps.local_position,s.local_position,s.position),s.id`,[companyId,companyId]).map(withStageType);
}
// Use the same visible-stage and deal-status rules as the account's Funnel board.
export function withInboxFunnelPositions(companyId,conversations){
 if(!conversations.length)return conversations;
 const contacts=new Set(conversations.map(c=>c.contact_id)),byContact=new Map();
 // One bound JSON list keeps every batch scoped, including lists over SQLite's
 // parameter limits, rather than falling back to all company contacts.
 const contactFilter=' AND ct.id IN (SELECT value FROM json_each(?))';
 const positions=all(`SELECT d.contact_id,d.id AS deal_id,d.title AS deal_title,d.value_cents,d.score,d.status AS deal_status,d.lost_reason,
 s.id AS stage_id,COALESCE(ps.display_name,s.display_name,s.name) AS stage_name,s.color AS stage_color,p.id AS pipeline_id,p.name AS pipeline_name
 FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id JOIN pipelines p ON p.id=s.pipeline_id
 LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=ct.company_id
 WHERE ct.company_id=? ${contactFilter} AND s.company_id=ct.company_id AND p.company_id=ct.company_id AND COALESCE(ps.is_visible,1)=1
 AND (d.status='open' OR (p.kind='customers' AND d.status='won')) ORDER BY julianday(d.updated_at) DESC,d.id DESC`,[companyId,JSON.stringify([...contacts])]);
 for(const {contact_id,...position} of decorateDealScores(companyId,positions)){if(!contacts.has(contact_id))continue;if(!byContact.has(contact_id))byContact.set(contact_id,[]);byContact.get(contact_id).push(position);}
 const empty={deal_id:null,deal_title:null,value_cents:null,score:null,deal_status:null,lost_reason:null,stage_id:null,stage_name:null,stage_color:null,pipeline_id:null,pipeline_name:null};
 return conversations.map(conversation=>{const current=byContact.get(conversation.contact_id)||[];return {...conversation,...(current[0]||empty),funnel_positions:current};});
}
