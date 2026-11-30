import {lossReasonMetrics} from './loss-reasons.js';
import {internalTaskSql} from './task-origin.js';
import {all,get} from './db.js';
import {companyOwnerCandidates} from './company-owners.js';
import {decorateDealSources} from './lead-sources.js';
import {originEvidenceSql} from './deal-attribution.js';
import {workflowAnalytics} from './pipeline-workflow.js';
import {reportDateSql as createdDate,reportDateRange} from './dashboard-customization.js';
import {commercialContactSql,inboundLeadSql} from './contact-lifecycle-policy.js';
import {commercialDealSql,historicalSalesSql} from './contact-reporting-policy.js';
import {pipelineReportSelection,pipelineDealFilter,pipelineContactFilter,pipelineConversationFilter,pipelineTaskFilter} from './report-pipeline-scope.js';
import {contactNameSql} from './contact-details.js';
import {stageConversion} from './report-stage-conversion.js';
const fail=message=>Object.assign(new Error(message),{statusCode:400});
export function insightsDashboard(companyId,url){
 const {start,end}=reportDateRange(url,{days:90}),selection=pipelineReportSelection(companyId,url),pipelineId=selection.pipeline;
 const members=companyOwnerCandidates(companyId).map(({id,name})=>({id,name}));
 const ownerText=url.searchParams.get('owner')||'';const owner=ownerText?Number(ownerText):null;
 if(ownerText&&(!Number.isSafeInteger(owner)||!members.some(user=>user.id===owner)))throw fail('Responsável inválido para esta empresa.');
 const ownerScope=`ct.company_id=? AND (? IS NULL OR d.owner_id=?) AND ${pipelineDealFilter(companyId,pipelineId,'d')}`,scope=`${ownerScope} AND ${pipelineId===null?commercialDealSql('d','ct'):'1=1'}`,financialScope=`${ownerScope} AND ${historicalSalesSql('d','ct')}`;
 const base=[companyId,owner,owner],range=[...base,start,end],won=pipelineId===null?"d.status='won'":"d.status='won' AND d.historical_commercial_won=1";
 const closed=get(`SELECT COUNT(*) AS total,SUM(d.status='won') AS won,SUM(d.status='lost') AS lost,
 COALESCE(SUM(CASE WHEN d.status='won' AND d.currency='BRL' THEN d.value_cents ELSE 0 END),0) AS revenue,
 AVG(CASE WHEN d.status='won' AND d.currency='BRL' THEN d.value_cents END) AS ticket,
 AVG(CASE WHEN d.status='won' AND julianday(d.closed_at)>=julianday(d.created_at) THEN julianday(d.closed_at)-julianday(d.created_at) END) AS cycle_days
 FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE ${financialScope} AND d.status IN ('won','lost') AND ${createdDate('d.closed_at')} BETWEEN ? AND ?`,range);
 const portfolio=get(`SELECT COUNT(*) AS count,COALESCE(SUM(CASE WHEN d.currency='BRL' THEN d.value_cents ELSE 0 END),0) AS value,
 COALESCE(SUM(CASE WHEN d.currency='BRL' THEN d.value_cents*MIN(100,MAX(0,s.probability))/100.0 ELSE 0 END),0) AS weighted,
 SUM(date(d.updated_at)<date('now','-7 days')) AS stale,SUM(d.expected_close_at IS NULL) AS no_close_date
 FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id WHERE ${scope} AND d.status='open' AND ${createdDate('d.created_at')} BETWEEN ? AND ?`,range);
 const monthlyStarted=all(`SELECT strftime('%Y-%m',${createdDate('d.created_at')}) AS month,COUNT(*) AS total,SUM(d.status='open') AS open,SUM(${won}) AS won,SUM(d.status='lost') AS lost
 FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id WHERE ${scope} AND ${createdDate('d.created_at')} BETWEEN ? AND ? GROUP BY month ORDER BY month`,range);
 const monthlyRevenue=all(`SELECT strftime('%Y-%m',${createdDate('d.closed_at')}) AS month,COUNT(*) AS count,COALESCE(SUM(CASE WHEN d.currency='BRL' THEN d.value_cents ELSE 0 END),0) AS value
 FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE ${financialScope} AND d.status='won' AND ${createdDate('d.closed_at')} BETWEEN ? AND ? GROUP BY month ORDER BY month`,range);
 const forecast=all(`SELECT strftime('%Y-%m',d.expected_close_at) AS month,COUNT(*) AS count,COALESCE(SUM(CASE WHEN d.currency='BRL' THEN d.value_cents ELSE 0 END),0) AS value,
 COALESCE(SUM(CASE WHEN d.currency='BRL' THEN d.value_cents*MIN(100,MAX(0,s.probability))/100.0 ELSE 0 END),0) AS weighted
 FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id WHERE ${scope} AND d.status='open' AND date(d.expected_close_at) BETWEEN ? AND ? GROUP BY month ORDER BY month`,range);
 const team=all(`SELECT d.owner_id,COALESCE(u.name,CASE WHEN d.owner_id IS NULL THEN 'Sem responsável' ELSE 'Responsável anterior' END) AS name,COUNT(*) AS closed,SUM(d.status='won') AS won,SUM(d.status='lost') AS lost,COALESCE(SUM(CASE WHEN d.status='won' AND d.currency='BRL' THEN d.value_cents ELSE 0 END),0) AS revenue
 FROM deals d JOIN contacts ct ON ct.id=d.contact_id LEFT JOIN users u ON u.id=d.owner_id AND EXISTS(SELECT 1 FROM user_company_memberships owner_scope WHERE owner_scope.user_id=u.id AND owner_scope.company_id=ct.company_id) WHERE ${financialScope} AND d.status IN ('won','lost') AND ${createdDate('d.closed_at')} BETWEEN ? AND ? GROUP BY d.owner_id ORDER BY revenue DESC,won DESC`,range);
 const sources=all(`SELECT COALESCE(ls.name,'Não informado') AS source,COUNT(*) AS total,SUM(${won}) AS won,COALESCE(SUM(CASE WHEN ${won} AND d.currency='BRL' THEN d.value_cents ELSE 0 END),0) AS revenue
 FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id LEFT JOIN company_lead_sources ls ON ls.id=d.lead_source_id AND ls.company_id=ct.company_id WHERE ${scope} AND ${createdDate('d.created_at')} BETWEEN ? AND ? GROUP BY COALESCE(ls.name,'Não informado') ORDER BY total DESC LIMIT 10`,range);
 const tracked=`EXISTS(SELECT 1 FROM contact_attribution_events e WHERE e.company_id=ct.company_id AND e.contact_id=ct.id AND e.deal_id=d.id AND ${originEvidenceSql('e')})`;
 const originSummary=get(`SELECT COUNT(*) AS total,SUM(${tracked}) AS tracked,SUM(d.lead_source_manual=1) AS manual FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id WHERE ${scope} AND ${createdDate('d.created_at')} BETWEEN ? AND ?`,range);
 const originDeals=decorateDealSources(companyId,all(`SELECT d.id,d.title,d.lead_source_id,d.lead_source_manual,d.created_at,ct.name AS contact_name,ct.whatsapp_profile_name,${contactNameSql('ct')} AS contact_display_name
 FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id WHERE ${scope} AND ${createdDate('d.created_at')} BETWEEN ? AND ? ORDER BY d.updated_at DESC,d.id DESC LIMIT 50`,range));
 const tracking={...originSummary,untracked:Number(originSummary.total)-Number(originSummary.tracked||0),deals:originDeals,limit:50};
 const stages=pipelineId!==null?null:all(`SELECT s.id,COALESCE(ps.display_name,s.display_name,s.name) AS name,COUNT(*) AS count,
 SUM(date(d.updated_at)<date('now','-7 days')) AS stale,COALESCE(SUM(CASE WHEN d.currency='BRL' THEN d.value_cents ELSE 0 END),0) AS value
 FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=ct.company_id
 WHERE ${scope} AND d.status='open' AND ${createdDate('d.created_at')} BETWEEN ? AND ? GROUP BY s.id ORDER BY count DESC LIMIT 12`,range);
 const tasks=get(`SELECT SUM(status='completed' AND ${createdDate('completed_at')} BETWEEN ? AND ?) AS completed,
 SUM(status='pending' AND ${createdDate('due_at')} BETWEEN ? AND ?) AS pending_in_period,
 SUM(status='pending' AND datetime(due_at)<datetime('now')) AS overdue,
 SUM(status='pending' AND due_at IS NULL) AS undated FROM tasks WHERE company_id=? AND (? IS NULL OR assigned_to=?)
 AND ${internalTaskSql()}
 AND ${pipelineId===null?`(contact_id IS NULL OR EXISTS(SELECT 1 FROM contacts report_contact WHERE report_contact.id=tasks.contact_id AND report_contact.company_id=tasks.company_id AND ${commercialContactSql('report_contact')}))`:pipelineTaskFilter(companyId,pipelineId,'tasks')}
 AND ${createdDate("CASE WHEN status='completed' THEN completed_at ELSE COALESCE(due_at,created_at) END")} BETWEEN ? AND ?`,[start,end,start,end,...base,start,end]);
 const service=get(`SELECT COUNT(*) AS active,
 SUM((SELECT direction FROM messages WHERE conversation_id=c.id AND direction!='internal' ORDER BY id DESC LIMIT 1)='inbound') AS awaiting,
 SUM(c.mode='human') AS human FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE ct.company_id=? AND ${pipelineId===null?commercialContactSql('ct'):'1=1'} AND ${pipelineConversationFilter(companyId,pipelineId,'c')} AND (? IS NULL OR c.assigned_to=?) AND c.status IN ('open','waiting') AND ${createdDate('c.created_at')} BETWEEN ? AND ?`,range);
 const months=[];let cursor=new Date(`${start.slice(0,7)}-01T12:00:00Z`);while(cursor.toISOString().slice(0,7)<=end.slice(0,7)){months.push(cursor.toISOString().slice(0,7));cursor.setUTCMonth(cursor.getUTCMonth()+1);}
 const financialResult=`${historicalSalesSql('d','ct')} AND ${createdDate('d.closed_at')} BETWEEN :start AND :end`;
 const openResult=`d.status='open' AND EXISTS(SELECT 1 FROM approved_deals eligible WHERE eligible.id=d.id) AND ${pipelineId===null?commercialDealSql('d','ct'):'1=1'} AND ${createdDate('d.created_at')} BETWEEN :start AND :end`;
 const pipeline_results=all(`WITH facts AS (
 SELECT s.pipeline_id,
 CASE WHEN d.status='won' AND ${financialResult} THEN 1 ELSE 0 END AS won,
 CASE WHEN d.status='lost' AND ${financialResult} THEN 1 ELSE 0 END AS lost,
 CASE WHEN d.status='won' AND d.currency='BRL' AND ${financialResult} THEN d.value_cents ELSE 0 END AS revenue,
 CASE WHEN ${openResult} THEN 1 ELSE 0 END AS open_count
 FROM deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=ct.company_id
 WHERE ct.company_id=:company AND (:owner IS NULL OR d.owner_id=:owner) AND ${pipelineDealFilter(companyId,pipelineId,'d')}
 ) SELECT p.id,p.name,COALESCE(SUM(f.won),0) AS won,COALESCE(SUM(f.lost),0) AS lost,
 COALESCE(SUM(f.revenue),0) AS revenue,COALESCE(SUM(f.open_count),0) AS open_count
 FROM pipelines p LEFT JOIN facts f ON f.pipeline_id=p.id
 WHERE p.company_id=:company AND (:pipeline IS NULL OR p.id=:pipeline) GROUP BY p.id ORDER BY p.name,p.id`,{company:companyId,owner,pipeline:pipelineId,start,end});
 const overview=filteredOverview(companyId,{start,end,owner,pipelineId,selectedPipeline:selection.selected});
 const reportStages=stages??overview.stages.map(stage=>({id:stage.id,name:stage.label,count:stage.current_value,stale:stage.stale,value:stage.amount}));
 const workflowUrl=new URL(url);workflowUrl.searchParams.set('start',start);workflowUrl.searchParams.set('end',end);
 return {stage_conversion:stageConversion(companyId,{start,end,owner,pipelineId,selectedPipeline:selection.selected}),workflow:workflowAnalytics(companyId,workflowUrl),overview,range:{start,end,owner,pipeline:pipelineId},pipelines:selection.pipelines,members,currency:'BRL',closed:{...closed,win_rate:closed.total?Number(closed.won||0)/closed.total*100:0},portfolio,tasks,service,team,sources,stages:reportStages,tracking,pipeline_results,
 monthly_started:months.map(month=>({month,total:0,open:0,won:0,lost:0,...monthlyStarted.find(row=>row.month===month)})),
 monthly_revenue:months.map(month=>({month,value:0,count:0,...monthlyRevenue.find(row=>row.month===month)})),forecast};
}

function selectedPipelineOverview(companyId,{start,end,owner,pipelineId,selectedPipeline}){
 const raw=all(`SELECT s.id,COALESCE(ps.display_name,s.display_name,s.name) AS label,
 COALESCE(ps.local_position,s.local_position,s.position) AS position,s.color
 FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=s.company_id
 LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=s.company_id
 WHERE s.company_id=? AND s.pipeline_id=? AND COALESCE(ps.is_visible,1)=1 ORDER BY position,s.id`,[companyId,pipelineId]);
 const rows=all(`SELECT d.stage_id,COUNT(*) AS total,
 COALESCE(SUM(d.status='won' AND d.historical_commercial_won=1),0) AS won,
 COALESCE(SUM(d.status='open'),0) AS open_count,
 COALESCE(SUM(d.status='open' AND date(d.updated_at)<date('now','-7 days')),0) AS stale,
 COALESCE(SUM(CASE WHEN d.status='open' AND d.currency='BRL' THEN d.value_cents ELSE 0 END),0) AS amount
 FROM deals d JOIN contacts ct ON ct.id=d.contact_id
 WHERE ct.company_id=? AND (? IS NULL OR d.owner_id=?) AND ${pipelineDealFilter(companyId,pipelineId,'d')}
 AND (EXISTS(SELECT 1 FROM approved_deals eligible WHERE eligible.id=d.id) OR (d.status='won' AND ${historicalSalesSql('d','ct')}))
 AND ${createdDate('d.created_at')} BETWEEN ? AND ? GROUP BY d.stage_id`,[companyId,owner,owner,start,end]);
 const byStage=new Map(rows.map(row=>[row.stage_id,row]));
 const stages=raw.map(stage=>{
  const row=byStage.get(stage.id);
  return {...stage,value:row?.total??0,current_value:row?.open_count??0,stale:row?.stale??0,amount:row?.amount??0};
 });
 const totals=get(`SELECT COALESCE(SUM(ct.qualification='lead'),0) AS lead,COALESCE(SUM(ct.qualification='mql'),0) AS mql,
 COALESCE(SUM(ct.qualification='sql'),0) AS sql,COALESCE(SUM(ct.qualification='customer'),0) AS customer
 FROM contacts ct WHERE ct.company_id=? AND ${pipelineContactFilter(companyId,pipelineId,'ct')} AND ${createdDate('ct.created_at')} BETWEEN ? AND ?
 AND (? IS NULL OR EXISTS(SELECT 1 FROM approved_deals owned WHERE owned.contact_id=ct.id AND owned.owner_id=? AND ${pipelineDealFilter(companyId,pipelineId,'owned')})
 OR EXISTS(SELECT 1 FROM conversations cv WHERE cv.contact_id=ct.id AND cv.assigned_to=? AND ${pipelineConversationFilter(companyId,pipelineId,'cv')}))`,[companyId,start,end,owner,owner,owner]);
 const loss_reasons=lossReasonMetrics(companyId,{start,end,owner,pipelineId});
 const recovery=all(`SELECT COALESCE(d.recovery_strategy,'arquivar') AS label,COUNT(*) AS value FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id
 WHERE ct.company_id=? AND (? IS NULL OR d.owner_id=?) AND ${pipelineDealFilter(companyId,pipelineId,'d')} AND ${commercialDealSql('d','ct')}
 AND d.status='lost' AND ${createdDate('d.closed_at')} BETWEEN ? AND ? GROUP BY label`,[companyId,owner,owner,start,end]);
 const won=rows.reduce((sum,row)=>sum+row.won,0),total=rows.reduce((sum,row)=>sum+row.total,0);
 return {pipeline:{id:selectedPipeline.id,name:selectedPipeline.name},stages,totals,loss_reasons,recovery,
 win_rate:{won,total,percentage:total?won/total*100:0},stage_basis:'current_business_stage'};
}

function filteredOverview(companyId,{start,end,owner,pipelineId=null,selectedPipeline=null}){
 if(pipelineId!==null)return selectedPipelineOverview(companyId,{start,end,owner,pipelineId,selectedPipeline});
 const cohort=`SELECT ct.id FROM contacts ct WHERE ct.company_id=? AND ${commercialContactSql('ct')} AND (${inboundLeadSql('ct')} OR EXISTS(SELECT 1 FROM approved_deals known WHERE known.contact_id=ct.id AND ${commercialDealSql('known','ct')})) AND ${createdDate('ct.created_at')} BETWEEN ? AND ? AND
 (? IS NULL OR EXISTS(SELECT 1 FROM approved_deals d WHERE d.contact_id=ct.id AND d.owner_id=?) OR EXISTS(SELECT 1 FROM conversations c WHERE c.contact_id=ct.id AND c.assigned_to=?))`;
 const params=[companyId,start,end,owner,owner,owner];
 const totals=get(`SELECT COALESCE(SUM(qualification='lead'),0) AS lead,COALESCE(SUM(qualification='mql'),0) AS mql,
 COALESCE(SUM(qualification='sql'),0) AS sql,COALESCE(SUM(qualification='customer'),0) AS customer FROM contacts WHERE id IN (${cohort})`,params);
 const contacts=Number(get(`SELECT COUNT(*) AS count FROM contacts WHERE id IN (${cohort})`,params).count);
 const pipeline=get("SELECT id,name FROM pipelines WHERE company_id=? AND kind='sales' ORDER BY is_default DESC,id LIMIT 1",[companyId]);
 const raw=pipeline?all(`SELECT s.id,COALESCE(ps.display_name,s.display_name,s.name) AS label,COALESCE(ps.local_position,s.local_position,s.position) AS position,s.color
 FROM pipeline_stages s LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=? WHERE s.pipeline_id=? AND s.company_id=? AND COALESCE(ps.is_visible,1)=1 ORDER BY position`,[companyId,pipeline.id,companyId]):[];
 const journey=all(`SELECT d.contact_id,d.stage_id,d.status,d.currency,d.value_cents,s.pipeline_id,COALESCE(ps.local_position,s.local_position,s.position) AS position
 FROM approved_deals d JOIN pipeline_stages s ON s.id=d.stage_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=?
 WHERE d.contact_id IN (${cohort}) AND (? IS NULL OR d.owner_id=?)`,[companyId,...params,owner,owner]);
 let previous=contacts;
 const stages=raw.map((stage,index)=>{const reached=index===0?contacts:new Set(journey.filter(deal=>deal.status==='won'||(deal.pipeline_id===pipeline.id&&Number(deal.position)>=Number(stage.position))).map(deal=>deal.contact_id)).size;const value=Math.min(previous,reached);previous=value;const current=journey.filter(deal=>deal.stage_id===stage.id&&deal.status==='open');return {...stage,value,current_value:current.length,amount:current.reduce((total,deal)=>total+(deal.currency==='BRL'?deal.value_cents:0),0)};});
 const won=new Set(journey.filter(deal=>deal.status==='won').map(deal=>deal.contact_id)).size;
 const lossScope=`ct.company_id=? AND (? IS NULL OR d.owner_id=?) AND ${commercialDealSql('d','ct')} AND d.status='lost' AND ${createdDate('d.closed_at')} BETWEEN ? AND ?`;
 const lossParams=[companyId,owner,owner,start,end];
 const loss_reasons=lossReasonMetrics(companyId,{start,end,owner});
 const recovery=all(`SELECT COALESCE(d.recovery_strategy,'arquivar') AS label,COUNT(*) AS value FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id WHERE ${lossScope} GROUP BY label ORDER BY value DESC`,lossParams);
 return {pipeline,stages,totals,loss_reasons,recovery,win_rate:{won,total:contacts,percentage:contacts?won/contacts*100:0}};
}
