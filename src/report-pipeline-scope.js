import {all} from './db.js';
import {commercialContactSql} from './contact-lifecycle-policy.js';

const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const alias=value=>{if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(value))throw new TypeError('Alias de relatório inválido.');return value;};
const id=value=>{const number=Number(value);if(!Number.isSafeInteger(number)||number<1)throw new TypeError('Escopo de relatório inválido.');return number;};
export function pipelineReportSelection(companyId,url){
 const company=id(companyId),catalog=all('SELECT id,name,kind FROM pipelines WHERE company_id=? ORDER BY is_default DESC,id',[company]);
 const text=url?.searchParams.get('pipeline')||'';
 if(text&&!/^[1-9]\d*$/.test(text))throw fail('Selecione um funil válido.');
 const pipeline=text?Number(text):null;
 if(pipeline!==null&&!Number.isSafeInteger(pipeline))throw fail('Selecione um funil válido.');
 const selected=pipeline===null?null:catalog.find(item=>item.id===pipeline);
 if(pipeline!==null&&!selected)throw fail('Funil não encontrado nesta empresa.',404);
 return {pipeline,selected,pipelines:catalog.map(({id,name})=>({id,name}))};
}
// Callers validate the selected pipeline once. Only integer literals and fixed
// aliases enter these fragments, keeping repeated correlated scopes composable.
export function pipelineDealFilter(companyId,pipelineId,dealAlias='d'){
 const company=id(companyId),deal=alias(dealAlias),lead=`EXISTS(SELECT 1 FROM contacts report_deal_contact WHERE report_deal_contact.id=${deal}.contact_id AND report_deal_contact.company_id=${company} AND ${commercialContactSql('report_deal_contact')})`;
 if(pipelineId===null||pipelineId===undefined)return lead;
 const pipeline=id(pipelineId);
 return `(${lead} AND EXISTS(SELECT 1 FROM pipeline_stages report_selected_stage JOIN pipelines report_selected_pipeline ON report_selected_pipeline.id=report_selected_stage.pipeline_id WHERE report_selected_stage.id=${deal}.stage_id AND report_selected_stage.company_id=${company} AND report_selected_pipeline.company_id=${company} AND report_selected_pipeline.id=${pipeline}))`;
}
export function pipelineContactFilter(companyId,pipelineId,contactAlias='ct'){
 const contact=alias(contactAlias),company=id(companyId);
 const lead=`${contact}.company_id=${company} AND ${commercialContactSql(contact)}`;
 if(pipelineId===null||pipelineId===undefined)return `(${lead})`;
 return `(${lead} AND EXISTS(SELECT 1 FROM approved_deals report_contact_deal WHERE report_contact_deal.contact_id=${contact}.id AND ${pipelineDealFilter(company,pipelineId,'report_contact_deal')}))`;
}
export function pipelineConversationFilter(companyId,pipelineId,conversationAlias='cv'){
 const conversation=alias(conversationAlias),company=id(companyId);
 const lead=`EXISTS(SELECT 1 FROM contacts report_conversation_owner WHERE report_conversation_owner.id=${conversation}.contact_id AND report_conversation_owner.company_id=${company} AND ${commercialContactSql('report_conversation_owner')})`;
 if(pipelineId===null||pipelineId===undefined)return lead;
 const binding=`FROM workflow_conversation_deals report_binding JOIN approved_deals report_bound_deal ON report_bound_deal.id=report_binding.deal_id WHERE report_binding.company_id=${company} AND report_binding.conversation_id=${conversation}.id AND report_binding.is_primary=1 AND report_bound_deal.contact_id=${conversation}.contact_id`;
 return `(${lead} AND (EXISTS(SELECT 1 ${binding} AND ${pipelineDealFilter(company,pipelineId,'report_bound_deal')}) OR (NOT EXISTS(SELECT 1 ${binding}) AND EXISTS(SELECT 1 FROM approved_deals report_conversation_deal WHERE report_conversation_deal.contact_id=${conversation}.contact_id AND ${pipelineDealFilter(company,pipelineId,'report_conversation_deal')}))))`;
}
export function pipelineTaskFilter(companyId,pipelineId,taskAlias='t'){
 if(pipelineId===null||pipelineId===undefined)return '1=1';
 const task=alias(taskAlias),company=id(companyId);
 return `(${task}.company_id=${company} AND CASE WHEN ${task}.deal_id IS NOT NULL THEN EXISTS(SELECT 1 FROM approved_deals report_task_deal WHERE report_task_deal.id=${task}.deal_id AND (${task}.contact_id IS NULL OR ${task}.contact_id=report_task_deal.contact_id) AND ${pipelineDealFilter(company,pipelineId,'report_task_deal')}) WHEN ${task}.conversation_id IS NOT NULL THEN EXISTS(SELECT 1 FROM conversations report_task_conversation JOIN contacts report_task_owner ON report_task_owner.id=report_task_conversation.contact_id AND report_task_owner.company_id=${company} WHERE report_task_conversation.id=${task}.conversation_id AND (${task}.contact_id IS NULL OR ${task}.contact_id=report_task_conversation.contact_id) AND ${pipelineConversationFilter(company,pipelineId,'report_task_conversation')}) WHEN ${task}.contact_id IS NOT NULL THEN EXISTS(SELECT 1 FROM contacts report_task_contact WHERE report_task_contact.id=${task}.contact_id AND ${pipelineContactFilter(company,pipelineId,'report_task_contact')}) ELSE 0 END)`;
}
