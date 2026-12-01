import {lossReasonMetrics} from './loss-reasons.js';
import {internalTaskSql} from './task-origin.js';
import {all,get} from './db.js';
import {companyOwnerCandidates} from './company-owners.js';
import {decorateDealSources} from './lead-sources.js';
import {originEvidenceSql} from './deal-attribution.js';
import {workflowAnalytics} from './pipeline-workflow.js';
import {reportDateSql as createdDate,reportDateRange} from './dashboard-customization.js';
import {commercialContactSql,contactTypeSql,inboundLeadSql} from './contact-lifecycle-policy.js';
import {commercialDealSql,historicalSalesSql,salesPipelineSql} from './contact-reporting-policy.js';
import {pipelineReportSelection,pipelineDealFilter,pipelineContactFilter,pipelineConversationFilter,pipelineTaskFilter} from './report-pipeline-scope.js';
import {contactNameSql} from './contact-details.js';
import {stageConversion} from './report-stage-conversion.js';
import {reportMessageSql} from './report-message-policy.js';
const fail=message=>Object.assign(new Error(message),{statusCode:400});
const staleBusinessSql="julianday(d.updated_at)<=julianday('now','-7 days')";
// A successful acquisition remains in its business-created cohort after the
// contact becomes a customer and the original sale leaves approved_deals.
// Other noncommercial classifications stay outside operational acquisition
// reports, while the separate financial history continues to retain the sale.
function businessCohortSql(pipelineId){
 const eligible=`EXISTS(SELECT 1 FROM approved_deals eligible WHERE eligible.id=d.id) AND ${pipelineId===null?commercialDealSql('d','ct'):'1=1'}`;
 const retained=`d.status='won' AND ${historicalSalesSql('d','ct')} AND ${contactTypeSql('ct')} IN ('lead','prospect','customer') AND ${pipelineId===null?salesPipelineSql('d','ct'):'1=1'}`;
 return `((${eligible}) OR (${retained}))`;
}
function qualificationTotals(companyId,{start,end,owner,pipelineId}){
 const normalMembership=pipelineId===null
  ? `${commercialContactSql('ct')} AND (${inboundLeadSql('ct')} OR EXISTS(SELECT 1 FROM approved_deals known WHERE known.contact_id=ct.id AND ${commercialDealSql('known','ct')}))`
  : pipelineContactFilter(companyId,pipelineId,'ct');
 const normalOwner=`(:owner IS NULL OR EXISTS(SELECT 1 FROM approved_deals owned WHERE owned.contact_id=ct.id AND owned.owner_id=:owner AND ${pipelineDealFilter(companyId,pipelineId,'owned')}) OR EXISTS(SELECT 1 FROM conversations cv WHERE cv.contact_id=ct.id AND cv.assigned_to=:owner AND ${pipelineConversationFilter(companyId,pipelineId,'cv')}))`;
 // Conversion changes the contact to customer and retires its acquisition
 // card from approved_deals. Keep that same person in the qualification cohort
 // only when a genuine, owned acquisition sale proves the prior membership.
 const retainedCustomer=`${contactTypeSql('ct')}='customer' AND EXISTS(SELECT 1 FROM deals qualification_sale WHERE qualification_sale.contact_id=ct.id AND qualification_sale.status='won' AND ${historicalSalesSql('qualification_sale','ct')} AND ${salesPipelineSql('qualification_sale','ct')} AND ${pipelineDealFilter(companyId,pipelineId,'qualification_sale')} AND (:owner IS NULL OR qualification_sale.owner_id=:owner))`;
 return get(`SELECT COUNT(*) FILTER(WHERE qualification='lead') AS lead,COUNT(*) FILTER(WHERE qualification='mql') AS mql,
 COUNT(*) FILTER(WHERE qualification='sql') AS sql,COUNT(*) FILTER(WHERE qualification='customer') AS customer
 FROM (SELECT CASE WHEN ${contactTypeSql('ct')}='customer' THEN 'customer' ELSE ct.qualification END AS qualification FROM contacts ct
 WHERE ct.company_id=:company AND ${createdDate('ct.created_at')} BETWEEN :start AND :end
 AND ((${normalMembership} AND ${normalOwner}) OR (${retainedCustomer})))`,{company:companyId,start,end,owner});
}
export function insightsDashboard(companyId,url){
 const {start,end}=reportDateRange(url,{days:90}),selection=pipelineReportSelection(companyId,url),pipelineId=selection.pipeline;
 const members=companyOwnerCandidates(companyId).map(({id,name})=>({id,name}));
 const ownerText=url.searchParams.get('owner')||'';const owner=ownerText?Number(ownerText):null;
 if(ownerText&&(!Number.isSafeInteger(owner)||!members.some(user=>user.id===owner)))throw fail('Responsável inválido para esta empresa.');
 const ownerScope=`ct.company_id=? AND (? IS NULL OR d.owner_id=?) AND ${pipelineDealFilter(companyId,pipelineId,'d')}`,scope=`${ownerScope} AND ${pipelineId===null?commercialDealSql('d','ct'):'1=1'}`,financialScope=`${ownerScope} AND ${historicalSalesSql('d','ct')}`;
 const businessScope=`${ownerScope} AND ${businessCohortSql(pipelineId)}`;
 const base=[companyId,owner,owner],range=[...base,start,end],won="d.status='won' AND d.historical_commercial_won=1";
 const closed=get(`SELECT COUNT(*) AS total,SUM(d.status='won') AS won,SUM(d.status='lost') AS lost,
 COALESCE(SUM(CASE WHEN d.status='won' AND d.currency='BRL' THEN d.value_cents ELSE 0 END),0) AS revenue,
 AVG(CASE WHEN d.status='won' AND d.currency='BRL' THEN d.value_cents END) AS ticket,
 AVG(CASE WHEN d.status='won' AND julianday(d.closed_at)>=julianday(d.created_at) THEN julianday(d.closed_at)-julianday(d.created_at) END) AS cycle_days
 FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE ${financialScope} AND d.status IN ('won','lost') AND ${createdDate('d.closed_at')} BETWEEN ? AND ?`,range);
 const portfolio=get(`SELECT COUNT(*) AS count,COALESCE(SUM(CASE WHEN d.currency='BRL' THEN d.value_cents ELSE 0 END),0) AS value,
 COALESCE(SUM(CASE WHEN d.currency='BRL' THEN d.value_cents*MIN(100,MAX(0,s.probability))/100.0 ELSE 0 END),0) AS weighted,
 COALESCE(SUM(${staleBusinessSql}),0) AS stale,COALESCE(SUM(d.expected_close_at IS NULL),0) AS no_close_date
 FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id WHERE ${scope} AND d.status='open' AND ${createdDate('d.created_at')} BETWEEN ? AND ?`,range);
 const monthlyStarted=all(`SELECT strftime('%Y-%m',${createdDate('d.created_at')}) AS month,COUNT(*) AS total,SUM(d.status='open') AS open,SUM(d.status='won') AS won,SUM(d.status='lost') AS lost
 FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE ${businessScope} AND ${createdDate('d.created_at')} BETWEEN ? AND ? GROUP BY month ORDER BY month`,range);
 const monthlyRevenue=all(`SELECT strftime('%Y-%m',${createdDate('d.closed_at')}) AS month,COUNT(*) AS count,COALESCE(SUM(CASE WHEN d.currency='BRL' THEN d.value_cents ELSE 0 END),0) AS value
 FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE ${financialScope} AND d.status='won' AND ${createdDate('d.closed_at')} BETWEEN ? AND ? GROUP BY month ORDER BY month`,range);
 const forecast=all(`SELECT strftime('%Y-%m',${createdDate('d.expected_close_at')}) AS month,COUNT(*) AS count,COALESCE(SUM(CASE WHEN d.currency='BRL' THEN d.value_cents ELSE 0 END),0) AS value,
 COALESCE(SUM(CASE WHEN d.currency='BRL' THEN d.value_cents*MIN(100,MAX(0,s.probability))/100.0 ELSE 0 END),0) AS weighted
 FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id WHERE ${scope} AND d.status='open' AND ${createdDate('d.expected_close_at')} BETWEEN ? AND ? GROUP BY month ORDER BY month`,range);
 const team=all(`SELECT d.owner_id,COALESCE(u.name,CASE WHEN d.owner_id IS NULL THEN 'Sem responsável' ELSE 'Responsável anterior' END) AS name,COUNT(*) AS closed,SUM(d.status='won') AS won,SUM(d.status='lost') AS lost,COALESCE(SUM(CASE WHEN d.status='won' AND d.currency='BRL' THEN d.value_cents ELSE 0 END),0) AS revenue
 FROM deals d JOIN contacts ct ON ct.id=d.contact_id LEFT JOIN users u ON u.id=d.owner_id AND EXISTS(SELECT 1 FROM user_company_memberships owner_scope WHERE owner_scope.user_id=u.id AND owner_scope.company_id=ct.company_id) WHERE ${financialScope} AND d.status IN ('won','lost') AND ${createdDate('d.closed_at')} BETWEEN ? AND ? GROUP BY d.owner_id ORDER BY revenue DESC,won DESC`,range);
 const sources=all(`SELECT COALESCE(ls.name,'Não informado') AS source,COUNT(*) AS total,SUM(${won}) AS won,COALESCE(SUM(CASE WHEN ${won} AND d.currency='BRL' THEN d.value_cents ELSE 0 END),0) AS revenue
 FROM deals d JOIN contacts ct ON ct.id=d.contact_id LEFT JOIN company_lead_sources ls ON ls.id=d.lead_source_id AND ls.company_id=ct.company_id WHERE ${businessScope} AND ${createdDate('d.created_at')} BETWEEN ? AND ? GROUP BY COALESCE(ls.name,'Não informado') ORDER BY total DESC,source`,range);
 const tracked=`EXISTS(SELECT 1 FROM contact_attribution_events e WHERE e.company_id=ct.company_id AND e.contact_id=ct.id AND e.deal_id=d.id AND ${originEvidenceSql('e')})`;
 const originSummary=get(`SELECT COUNT(*) AS total,COALESCE(SUM(${tracked}),0) AS tracked,COALESCE(SUM(d.lead_source_manual=1),0) AS manual FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE ${businessScope} AND ${createdDate('d.created_at')} BETWEEN ? AND ?`,range);
 const originDeals=decorateDealSources(companyId,all(`SELECT d.id,d.title,d.lead_source_id,d.lead_source_manual,d.created_at,ct.name AS contact_name,ct.whatsapp_profile_name,${contactNameSql('ct')} AS contact_display_name
 FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE ${businessScope} AND ${createdDate('d.created_at')} BETWEEN ? AND ? ORDER BY d.updated_at DESC,d.id DESC LIMIT 50`,range));
 const tracking={...originSummary,untracked:Number(originSummary.total)-Number(originSummary.tracked||0),deals:originDeals,limit:50};
 const stages=pipelineId!==null?null:all(`SELECT s.id,s.pipeline_id,p.name||' · '||COALESCE(ps.display_name,s.display_name,s.name) AS name,COUNT(*) AS count,
 COALESCE(SUM(${staleBusinessSql}),0) AS stale,COALESCE(SUM(CASE WHEN d.currency='BRL' THEN d.value_cents ELSE 0 END),0) AS value
 FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=ct.company_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=ct.company_id
 WHERE ${scope} AND d.status='open' AND ${createdDate('d.created_at')} BETWEEN ? AND ? GROUP BY s.id ORDER BY count DESC,s.pipeline_id,s.id`,range);
 const tasks=get(`SELECT SUM(status='completed' AND ${createdDate('completed_at')} BETWEEN ? AND ?) AS completed,
 SUM(status='pending' AND ${createdDate('due_at')} BETWEEN ? AND ?) AS pending_in_period,
 SUM(status='pending' AND datetime(due_at)<datetime('now')) AS overdue,
 SUM(status='pending' AND due_at IS NULL) AS undated FROM tasks WHERE company_id=? AND (? IS NULL OR assigned_to=?)
 AND ${internalTaskSql()}
 AND ${pipelineId===null?`(contact_id IS NULL OR EXISTS(SELECT 1 FROM contacts report_contact WHERE report_contact.id=tasks.contact_id AND report_contact.company_id=tasks.company_id AND ${commercialContactSql('report_contact')}))`:pipelineTaskFilter(companyId,pipelineId,'tasks')}
 AND ${createdDate("CASE WHEN status='completed' THEN completed_at ELSE COALESCE(due_at,created_at) END")} BETWEEN ? AND ?`,[start,end,start,end,...base,start,end]);
 const service=get(`SELECT COUNT(*) AS active,
 COALESCE(SUM((SELECT m.direction FROM messages m WHERE m.conversation_id=c.id AND ${reportMessageSql('m')} ORDER BY julianday(m.created_at) DESC,m.id DESC LIMIT 1)='inbound'),0) AS awaiting,
 COALESCE(SUM(c.mode='human'),0) AS human FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE ct.company_id=? AND ${pipelineId===null?commercialContactSql('ct'):'1=1'} AND ${pipelineConversationFilter(companyId,pipelineId,'c')} AND (? IS NULL OR c.assigned_to=?) AND c.status IN ('open','waiting')
 AND (${createdDate('c.created_at')} BETWEEN ? AND ? OR EXISTS(SELECT 1 FROM messages period_message WHERE period_message.conversation_id=c.id AND ${reportMessageSql('period_message')} AND ${createdDate('period_message.created_at')} BETWEEN ? AND ?))`,[...range,start,end]);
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

function currentBusinessStages(companyId,{start,end,owner,pipelineId}){
 const raw=all(`SELECT s.id,s.pipeline_id,p.name AS pipeline_name,COALESCE(ps.display_name,s.display_name,s.name) AS label,
 COALESCE(ps.local_position,s.local_position,s.position) AS position,s.color,COALESCE(ps.is_visible,1) AS is_visible
 FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=s.company_id
 LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=s.company_id
 WHERE s.company_id=? AND ${pipelineId===null?"p.kind<>'customers'":'s.pipeline_id=?'}
 ORDER BY p.is_default DESC,p.id,position,s.id`,pipelineId===null?[companyId]:[companyId,pipelineId]);
 const rows=all(`SELECT d.stage_id,COUNT(*) AS total,
 COALESCE(SUM(d.status='won' AND d.historical_commercial_won=1),0) AS won,
 COALESCE(SUM(d.status='open'),0) AS open_count,
 COALESCE(SUM(d.status='open' AND ${staleBusinessSql}),0) AS stale,
 COALESCE(SUM(CASE WHEN d.status='open' AND d.currency='BRL' THEN d.value_cents ELSE 0 END),0) AS amount
 FROM deals d JOIN contacts ct ON ct.id=d.contact_id
 WHERE ct.company_id=? AND (? IS NULL OR d.owner_id=?) AND ${pipelineDealFilter(companyId,pipelineId,'d')}
 AND ${businessCohortSql(pipelineId)}
 AND ${createdDate('d.created_at')} BETWEEN ? AND ? GROUP BY d.stage_id`,[companyId,owner,owner,start,end]);
 const byStage=new Map(rows.map(row=>[row.stage_id,row]));
 const stages=raw.filter(stage=>stage.is_visible||byStage.has(stage.id)).map(stage=>{
  const row=byStage.get(stage.id);
  return {...stage,label:pipelineId===null?`${stage.pipeline_name} · ${stage.label}`:stage.label,value:row?.total??0,current_value:row?.open_count??0,stale:row?.stale??0,amount:row?.amount??0};
 });
 const won=rows.reduce((sum,row)=>sum+row.won,0),total=rows.reduce((sum,row)=>sum+row.total,0);
 return {stages,win_rate:{won,total,percentage:total?won/total*100:0},stage_basis:'current_business_stage'};
}

function selectedPipelineOverview(companyId,{start,end,owner,pipelineId,selectedPipeline}){
 const facts=currentBusinessStages(companyId,{start,end,owner,pipelineId});
 const totals=qualificationTotals(companyId,{start,end,owner,pipelineId});
 const loss_reasons=lossReasonMetrics(companyId,{start,end,owner,pipelineId});
 const recovery=all(`SELECT COALESCE(d.recovery_strategy,'arquivar') AS label,COUNT(*) AS value FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id
 WHERE ct.company_id=? AND (? IS NULL OR d.owner_id=?) AND ${pipelineDealFilter(companyId,pipelineId,'d')} AND ${commercialDealSql('d','ct')}
 AND d.status='lost' AND ${createdDate('d.closed_at')} BETWEEN ? AND ? GROUP BY label`,[companyId,owner,owner,start,end]);
 return {pipeline:{id:selectedPipeline.id,name:selectedPipeline.name},...facts,totals,loss_reasons,recovery};
}

function filteredOverview(companyId,{start,end,owner,pipelineId=null,selectedPipeline=null}){
 if(pipelineId!==null)return selectedPipelineOverview(companyId,{start,end,owner,pipelineId,selectedPipeline});
 const totals=qualificationTotals(companyId,{start,end,owner,pipelineId:null});
 const facts=currentBusinessStages(companyId,{start,end,owner,pipelineId:null});
 const lossScope=`ct.company_id=? AND (? IS NULL OR d.owner_id=?) AND ${commercialDealSql('d','ct')} AND d.status='lost' AND ${createdDate('d.closed_at')} BETWEEN ? AND ?`;
 const lossParams=[companyId,owner,owner,start,end];
 const loss_reasons=lossReasonMetrics(companyId,{start,end,owner});
 const recovery=all(`SELECT COALESCE(d.recovery_strategy,'arquivar') AS label,COUNT(*) AS value FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id WHERE ${lossScope} GROUP BY label ORDER BY value DESC`,lossParams);
 return {pipeline:null,...facts,totals,loss_reasons,recovery};
}
