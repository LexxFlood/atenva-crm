import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {validReportRange} from '../public/assets/report-periods.js';

const folder=mkdtempSync(join(tmpdir(),'revenue-report-boundaries-'));
process.env.DATABASE_PATH=join(folder,'db');process.env.WHATSAPP_SIMULATE='true';
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,get,run,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {revenueAnalytics,revenueRange}=await import('../src/revenue-analytics.js');
const {recordRevenueJourney,enqueueRevenueExport}=await import('../src/revenue-ledger.js');
const {reportDateRange}=await import('../src/dashboard-customization.js');
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});

test('revenue and canonical report ranges agree on leap years, malformed dates and São Paulo defaults',()=>{
 const accepted=new URL('http://fixture?start=2024-01-01&end=2024-12-31');
 assert.ok(validReportRange('2024-01-01','2024-12-31'));assert.deepEqual(revenueRange(accepted),{...reportDateRange(accepted),currency:'BRL'});
 for(const query of ['start=2024-01-01&end=2025-01-01','start=2026-02-30&end=2026-03-01','end=2026-02-30','start=2026-11-02&end=2026-11-01','start=2026-1-01&end=2026-11-01'])assert.throws(()=>revenueRange(new URL('http://fixture?'+query)),error=>error.statusCode===400);
 for(const currency of ['brl','123','BRLUSD','<script>'])assert.throws(()=>revenueRange(new URL('http://fixture?currency='+encodeURIComponent(currency))),error=>error.statusCode===400);
 const OriginalDate=globalThis.Date;
 class FixedDate extends OriginalDate{constructor(...args){super(...(args.length?args:['2026-11-02T01:30:00Z']));}static now(){return OriginalDate.parse('2026-11-02T01:30:00Z');}}
 try{globalThis.Date=FixedDate;assert.deepEqual(revenueRange(new URL('http://fixture')),{start:'2026-10-03',end:'2026-11-01',currency:'BRL'});}finally{globalThis.Date=OriginalDate;}
});

test('revenue conversations, sales, source, stage and export windows include the entire São Paulo day and preserve date-only facts',()=>{
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Revenue boundaries','revenue-boundaries','active')").lastInsertRowid);ensureCompanyPipelines(company);
 const stage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE s.company_id=? AND p.company_id=? AND p.kind='sales' ORDER BY s.id LIMIT 1",[company,company]).id;
 const edges=[['before','2026-11-01T02:59:59.999Z',99999],['first','2026-11-01T03:00:00Z',1100],['last','2026-11-02T02:59:59.999Z',2200],['date-only','2026-11-01',3300],['offset','2026-11-01T23:30:00-03:00',4400],['after','2026-11-02T03:00:00Z',99999]],included=[];
 for(const [name,time,value] of edges){
  const contact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type,created_at) VALUES(?,?,?,'lead',?)",[company,name,'manual:revenue-boundary-'+name,time]).lastInsertRowid),conversation=Number(run("INSERT INTO conversations(contact_id,assigned_to,created_at) VALUES(?,1,?)",[contact,time]).lastInsertRowid),deal=Number(run("INSERT INTO deals(contact_id,stage_id,title,value_cents,created_at) VALUES(?,?,?,?,?)",[contact,stage,name,value,time]).lastInsertRowid);
  const event=recordRevenueJourney({companyId:company,contactId:contact,conversationId:conversation,dealId:deal,stageId:stage,eventName:'sale',valueCents:value,currency:'BRL',transactionId:'boundary-'+name,dedupKey:'boundary-'+name,occurredAt:time});
  enqueueRevenueExport(company,event.id,{destination:'meta',validateOnly:false});run('UPDATE revenue_conversion_exports SET created_at=? WHERE journey_event_id=?',[time,event.id]);
  if(!['before','after'].includes(name))included.push(event.id);
 }
 const query=day=>new URL(`http://fixture?start=${day}&end=${day}`),report=revenueAnalytics(company,query('2026-11-01'));
 assert.equal(report.overview.conversations,4);assert.equal(report.overview.sales,4);assert.equal(report.overview.revenue_cents,11000);assert.deepEqual(report.recent_sales.map(row=>row.id).sort((a,b)=>a-b),included.sort((a,b)=>a-b));
 assert.equal(report.steps.find(row=>row.event_name==='sale').count,4);assert.equal(report.sources.reduce((sum,row)=>sum+(row.sales||0),0),4);assert.equal(report.dimensions.campaign.reduce((sum,row)=>sum+(row.sales||0),0),4);assert.equal(report.team.reduce((sum,row)=>sum+(row.sales||0),0),4);
 assert.equal(report.stage_history.reduce((sum,row)=>sum+row.businesses,0),4);assert.equal(report.quality.export_health.total,4);assert.equal(report.quality.exports.reduce((sum,row)=>sum+row.count,0),4);
 assert.equal(revenueAnalytics(company,query('2026-10-31')).overview.revenue_cents,99999);assert.equal(revenueAnalytics(company,query('2026-11-02')).overview.revenue_cents,99999);
});
