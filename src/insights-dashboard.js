import {all,get} from './db.js';
import {companyTeam} from './platform-administration.js';
const fail=message=>Object.assign(new Error(message),{statusCode:400});
export function insightsDashboard(companyId,url){
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const end=url.searchParams.get('end')||today;
 const fallback=new Date(`${end}T12:00:00Z`);if(!Number.isFinite(fallback.getTime()))throw fail('Período inválido.');fallback.setUTCDate(fallback.getUTCDate()-89);
 const start=url.searchParams.get('start')||fallback.toISOString().slice(0,10);
 const valid=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(`${value}T12:00:00Z`).toISOString().slice(0,10)===value;
 if(!valid(start)||!valid(end)||start>end||(Date.parse(end)-Date.parse(start))/86400000>366)throw fail('Escolha um período de até 12 meses, com início anterior ao fim.');
 const members=companyTeam(companyId).filter(user=>user.is_active).map(({id,name})=>({id,name}));
 const ownerText=url.searchParams.get('owner')||'';const owner=ownerText?Number(ownerText):null;
 if(ownerText&&(!Number.isSafeInteger(owner)||!members.some(user=>user.id===owner)))throw fail('Responsável inválido para esta empresa.');
 const scope=`ct.company_id=? AND (? IS NULL OR d.owner_id=?)`;
 const base=[companyId,owner,owner],range=[...base,start,end];
 const closed=get(`SELECT COUNT(*) AS total,SUM(d.status='won') AS won,SUM(d.status='lost') AS lost,
 COALESCE(SUM(CASE WHEN d.status='won' AND d.currency='BRL' THEN d.value_cents ELSE 0 END),0) AS revenue,
 AVG(CASE WHEN d.status='won' AND d.currency='BRL' THEN d.value_cents END) AS ticket,
 AVG(CASE WHEN d.status='won' AND julianday(d.closed_at)>=julianday(d.created_at) THEN julianday(d.closed_at)-julianday(d.created_at) END) AS cycle_days
 FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE ${scope} AND d.status IN ('won','lost') AND date(d.closed_at) BETWEEN ? AND ?`,range);
 const portfolio=get(`SELECT COUNT(*) AS count,COALESCE(SUM(CASE WHEN d.currency='BRL' THEN d.value_cents ELSE 0 END),0) AS value,
 COALESCE(SUM(CASE WHEN d.currency='BRL' THEN d.value_cents*MIN(100,MAX(0,s.probability))/100.0 ELSE 0 END),0) AS weighted,
 SUM(date(d.updated_at)<date('now','-7 days')) AS stale,SUM(d.expected_close_at IS NULL) AS no_close_date
 FROM deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id WHERE ${scope} AND d.status='open'`,base);
 const monthlyStarted=all(`SELECT strftime('%Y-%m',d.created_at) AS month,COUNT(*) AS total,SUM(d.status='open') AS open,SUM(d.status='won') AS won,SUM(d.status='lost') AS lost
 FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE ${scope} AND date(d.created_at) BETWEEN ? AND ? GROUP BY month ORDER BY month`,range);
 const monthlyRevenue=all(`SELECT strftime('%Y-%m',d.closed_at) AS month,COUNT(*) AS count,COALESCE(SUM(CASE WHEN d.currency='BRL' THEN d.value_cents ELSE 0 END),0) AS value
 FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE ${scope} AND d.status='won' AND date(d.closed_at) BETWEEN ? AND ? GROUP BY month ORDER BY month`,range);
 const forecast=all(`SELECT strftime('%Y-%m',d.expected_close_at) AS month,COUNT(*) AS count,COALESCE(SUM(CASE WHEN d.currency='BRL' THEN d.value_cents ELSE 0 END),0) AS value,
 COALESCE(SUM(CASE WHEN d.currency='BRL' THEN d.value_cents*MIN(100,MAX(0,s.probability))/100.0 ELSE 0 END),0) AS weighted
 FROM deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id WHERE ${scope} AND d.status='open' AND date(d.expected_close_at) BETWEEN ? AND ? GROUP BY month ORDER BY month`,range);
 const team=all(`SELECT d.owner_id,COUNT(*) AS closed,SUM(d.status='won') AS won,SUM(d.status='lost') AS lost,COALESCE(SUM(CASE WHEN d.status='won' AND d.currency='BRL' THEN d.value_cents ELSE 0 END),0) AS revenue
 FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE ${scope} AND d.status IN ('won','lost') AND date(d.closed_at) BETWEEN ? AND ? GROUP BY d.owner_id ORDER BY revenue DESC,won DESC`,range).map(row=>({...row,name:members.find(user=>user.id===row.owner_id)?.name||'Sem responsável ativo'}));
 const sources=all(`SELECT COALESCE(NULLIF(ct.source,''),'Não informado') AS source,COUNT(*) AS total,SUM(d.status='won') AS won,COALESCE(SUM(CASE WHEN d.status='won' AND d.currency='BRL' THEN d.value_cents ELSE 0 END),0) AS revenue
 FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE ${scope} AND date(d.created_at) BETWEEN ? AND ? GROUP BY source ORDER BY total DESC LIMIT 10`,range);
 const stages=all(`SELECT s.id,COALESCE(ps.display_name,s.display_name,s.name) AS name,COUNT(*) AS count,
 SUM(date(d.updated_at)<date('now','-7 days')) AS stale,COALESCE(SUM(CASE WHEN d.currency='BRL' THEN d.value_cents ELSE 0 END),0) AS value
 FROM deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=ct.company_id
 WHERE ${scope} AND d.status='open' GROUP BY s.id ORDER BY count DESC LIMIT 12`,base);
 const tasks=get(`SELECT SUM(status='completed' AND date(completed_at) BETWEEN ? AND ?) AS completed,
 SUM(status='pending' AND date(due_at) BETWEEN ? AND ?) AS pending_in_period,
 SUM(status='pending' AND datetime(due_at)<datetime('now')) AS overdue,
 SUM(status='pending' AND due_at IS NULL) AS undated FROM tasks WHERE company_id=? AND (? IS NULL OR assigned_to=?)
 AND (google_event_id IS NULL OR created_by!='system')`,[start,end,start,end,...base]);
 const service=get(`SELECT COUNT(*) AS active,
 SUM((SELECT direction FROM messages WHERE conversation_id=c.id AND direction!='internal' ORDER BY id DESC LIMIT 1)='inbound') AS awaiting,
 SUM(c.mode='human') AS human FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE ct.company_id=? AND (? IS NULL OR c.assigned_to=?) AND c.status IN ('open','waiting')`,base);
 const months=[];let cursor=new Date(`${start.slice(0,7)}-01T12:00:00Z`);while(cursor.toISOString().slice(0,7)<=end.slice(0,7)){months.push(cursor.toISOString().slice(0,7));cursor.setUTCMonth(cursor.getUTCMonth()+1);}
 return {range:{start,end,owner},members,currency:'BRL',closed:{...closed,win_rate:closed.total?Number(closed.won||0)/closed.total*100:0},portfolio,tasks,service,team,sources,stages,
 monthly_started:months.map(month=>({month,total:0,open:0,won:0,lost:0,...monthlyStarted.find(row=>row.month===month)})),
 monthly_revenue:months.map(month=>({month,value:0,count:0,...monthlyRevenue.find(row=>row.month===month)})),forecast};
}
