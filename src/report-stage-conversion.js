import {all,get} from './db.js';
import {reportDateRange,reportDateSql} from './dashboard-customization.js';
import {historicalSalesSql} from './contact-reporting-policy.js';

const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const positive=(value,label)=>{if(!['string','number'].includes(typeof value)||!/^[1-9]\d*$/.test(String(value))||!Number.isSafeInteger(Number(value))||Number(value)<1)throw fail(`${label} inválido.`);return Number(value);};
const context=value=>{try{const parsed=JSON.parse(value||'{}');return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:{};}catch{return {};}};
const baseNote='Negócios criados no período e atualmente vinculados ao funil. São contadas somente as passagens registradas até o fim do período; a conversão exige passagem pela etapa anterior antes da entrada na seguinte. A posição atual não reconstrói etapas anteriores.';

// History belongs to the permanent deal UUID, not a reusable numeric ID. The
// cohort and every stage/history join retain their organization boundary.
export function stageConversion(companyId,{start,end,owner=null,pipelineId=null}={}){
 const company=positive(companyId,'Organização');
 if(pipelineId===null||pipelineId===undefined)return {basis:'observed_stage_history',stages:[],won:0,total:0,win_rate:null,coverage:{complete:0,incomplete:0,missing:0},note:'Selecione um funil para analisar a conversão entre suas etapas.'};
 const pipeline=positive(pipelineId,'Funil'),ownerId=owner===null||owner===undefined?null:positive(owner,'Responsável');
 const selected=get('SELECT id,name FROM pipelines WHERE id=? AND company_id=?',[pipeline,company]);if(!selected)throw fail('Funil não encontrado nesta empresa.',404);
 const rangeUrl=new URL('http://report.local');if(start!==undefined)rangeUrl.searchParams.set('start',start);if(end!==undefined)rangeUrl.searchParams.set('end',end);const range=reportDateRange(rangeUrl);
 const params={company,pipeline,owner:ownerId,start:range.start,end:range.end};
 const catalog=all(`SELECT s.id,COALESCE(ps.display_name,s.display_name,s.name) AS label,s.color,
 COALESCE(ps.local_position,s.local_position,s.position) AS position
 FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=s.company_id
 LEFT JOIN pipeline_stage_settings ps ON ps.company_id=s.company_id AND ps.stage_id=s.id
 WHERE s.company_id=:company AND p.id=:pipeline AND COALESCE(ps.is_visible,1)=1 ORDER BY position,s.id`,{company,pipeline});
 const cohortSql=`SELECT d.id,d.workflow_uuid,d.contact_id FROM deals d
 JOIN contacts ct ON ct.id=d.contact_id
 JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=ct.company_id
 JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=ct.company_id
 WHERE ct.company_id=:company AND p.id=:pipeline AND (:owner IS NULL OR d.owner_id=:owner)
 AND ${reportDateSql('d.created_at')} BETWEEN :start AND :end
 AND ((d.status='won' AND ${historicalSalesSql('d','ct')}) OR (d.status<>'won' AND EXISTS(SELECT 1 FROM approved_deals eligible WHERE eligible.id=d.id)))`;
 const cohort=all(cohortSql,params),deals=new Map(cohort.map(deal=>[deal.workflow_uuid,{...deal,visits:new Set(),conversions:new Set(),created:false,migration:false,observed:false,status:null}]));
 const history=all(`WITH cohort AS (${cohortSql})
 SELECT h.deal_uuid,h.from_stage_id,h.to_stage_id,h.to_status,h.initial,h.context,
 (tp.id IS NOT NULL) AS to_owned,(fp.id IS NOT NULL) AS from_owned
 FROM cohort c JOIN workflow_stage_history h ON h.company_id=:company AND h.deal_uuid=c.workflow_uuid
 AND h.original_deal_id=c.id AND h.contact_id=c.contact_id
 LEFT JOIN pipeline_stages ts ON ts.id=h.to_stage_id AND ts.company_id=:company
 LEFT JOIN pipelines tp ON tp.id=ts.pipeline_id AND tp.company_id=:company
 LEFT JOIN pipeline_stages fs ON fs.id=h.from_stage_id AND fs.company_id=:company
 LEFT JOIN pipelines fp ON fp.id=fs.pipeline_id AND fp.company_id=:company
 WHERE ${reportDateSql('h.occurred_at')}<=:end AND (tp.id IS NOT NULL OR fp.id IS NOT NULL)
 ORDER BY julianday(CASE WHEN length(h.occurred_at)=10 THEN h.occurred_at||'T03:00:00Z' ELSE h.occurred_at END),h.id`,params);
 const stageIds=new Set(catalog.map(stage=>stage.id)),previousStage=new Map(catalog.slice(1).map((stage,index)=>[stage.id,catalog[index].id]));
 for(const event of history){
  const deal=deals.get(event.deal_uuid),metadata=context(event.context);deal.observed=true;
  if(event.from_owned&&stageIds.has(event.from_stage_id))deal.visits.add(event.from_stage_id);
  if(event.to_owned&&stageIds.has(event.to_stage_id)){
   // A backward move proves both stages were visited, but never a forward
   // conversion. Count an entry only after observing the preceding stage.
   // Status-only events and repeated moves must not fabricate another entry.
   if(event.from_stage_id!==event.to_stage_id&&deal.visits.has(previousStage.get(event.to_stage_id)))deal.conversions.add(event.to_stage_id);
   deal.visits.add(event.to_stage_id);
  }
  if(event.to_owned&&event.from_stage_id===null&&!event.initial&&(metadata.created===true||metadata.created===1))deal.created=true;
  if(event.initial===1||metadata.migration===true||metadata.migration===1)deal.migration=true;
  deal.status=event.to_owned&&['open','won','lost'].includes(event.to_status)?event.to_status:null;
 }
 const coverage={complete:0,incomplete:0,missing:0};let won=0;
 for(const deal of deals.values()){deal.complete=deal.created&&!deal.migration&&deal.status!==null;if(deal.complete)coverage.complete++;else coverage.incomplete++;if(!deal.observed)coverage.missing++;if(deal.status==='won')won++;}
 const reached=catalog.map(stage=>new Set([...deals].filter(([,deal])=>deal.visits.has(stage.id)).map(([uuid])=>uuid)));
 const stages=catalog.map((stage,index)=>{
  const previous=index?reached[index-1]:null,converted=previous?[...previous].filter(uuid=>deals.get(uuid).conversions.has(stage.id)).length:null;
  const completeBase=previous&&[...previous].every(uuid=>deals.get(uuid).complete);
  return {...stage,reached:reached[index].size,previous_reached:previous?.size??null,converted_count:converted,
   conversion_percent:previous?.size&&completeBase?converted/previous.size*100:null};
 });
 return {basis:'observed_stage_history',cohort_basis:'created_in_period_current_pipeline',pipeline_id:selected.id,pipeline_name:selected.name,range,total:deals.size,won,
  win_rate:deals.size&&coverage.incomplete===0?won/deals.size*100:null,coverage,stages,
  note:baseNote+(coverage.incomplete?` Histórico incompleto para ${coverage.incomplete} negócio(s); taxas sem base completa ficam indisponíveis.`:'')};
}
