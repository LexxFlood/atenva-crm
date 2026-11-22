import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const folder=mkdtempSync(join(tmpdir(),'response-calculation-'));
process.env.DATABASE_PATH=join(folder,'fixture.db');
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {run,all,db}=await import('../src/db.js');
const {routeApi}=await import('../src/api.js');
const {responseTrend}=await import('../src/dashboard-customization.js');
const {responseDuration}=await import('../public/assets/response-trend.js');
const {revenueAnalytics}=await import('../src/revenue-analytics.js');
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
const tenant=Number(run("INSERT INTO company_profiles(name,slug) VALUES('Response test','response-test')").lastInsertRowid);
const other=Number(run("INSERT INTO company_profiles(name,slug) VALUES('Other','other-response')").lastInsertRowid);
let phone=0;
function conversation(company=tenant){const contact=Number(run('INSERT INTO contacts(company_id,name,phone) VALUES(?,?,?)',[company,'Fixture',`+5500400${++phone}`]).lastInsertRowid);return Number(run('INSERT INTO conversations(contact_id) VALUES(?)',[contact]).lastInsertRowid);}
const msg=(id,direction,date,{status='sent',type='text',sender=direction==='inbound'?'contact':'human'}={})=>run('INSERT INTO messages(conversation_id,direction,sender_type,type,content,status,created_at) VALUES(?,?,?,?,?,?,?)',[id,direction,sender,type,'Fixture',status,date]);
const api=(path,company=tenant,user=7)=>routeApi({method:'GET'},null,new URL('http://fixture'+path),{},{user:{id:user,companyId:company,role:'admin'}});
test('response waits count each customer turn once, successful replies, same-second order and tenant isolation',async()=>{
 const a=conversation();msg(a,'outbound','2026-11-01 09:59:00');msg(a,'inbound','2026-11-01 10:00:00');msg(a,'inbound','2026-11-01T10:05:00Z');
 for(const [status,type] of [['queued','text'],['failed','text'],['received','text'],['sent','reaction']])msg(a,'outbound','2026-11-01 10:06:00',{status,type});
 msg(a,'internal','2026-11-01 10:07:00',{sender:'system'});msg(a,'outbound','2026-11-01T10:10:00Z',{sender:'ai'});msg(a,'outbound','2026-11-01 11:00:00');
 const b=conversation();msg(b,'inbound','2026-11-02T10:00:00Z');msg(b,'outbound','2026-11-02 10:00:00'); // zero seconds, id breaks ties
 const c=conversation();msg(c,'inbound','2026-11-02T23:59:00Z');msg(c,'outbound','2026-11-03T00:01:00Z',{status:'delivered'});
 const d=conversation();msg(d,'inbound','2026-11-02T12:00:00Z'); // unanswered is not a zero
 const e=conversation(other);msg(e,'inbound','2026-11-01 10:00:00');msg(e,'outbound','2026-11-01 15:00:00');
 const f=conversation();msg(f,'inbound','2026-11-01 12:00:00',{type:'reaction'});msg(f,'outbound','2026-11-01 12:01:00');
 const result=responseTrend(tenant,{start:'2026-11-01',end:'2026-11-02'});
 assert.equal(result.responses,3);assert.equal(result.minutes,4);assert.equal(result.days[0].minutes,10);assert.equal(result.days[1].minutes,1);
 const overview=await api('/api/dashboard?start=2026-11-01&end=2026-11-02&include=preferences');assert.equal(overview.metrics.response_samples,3);assert.equal(overview.metrics.response_minutes,result.minutes);assert.equal(overview.preferences.cards.includes('response_minutes'),true);
 const empty=responseTrend(tenant,{start:'2020-11-01',end:'2020-11-02'});assert.equal(empty.minutes,null);assert.equal(empty.responses,0);
 assert.equal(responseDuration(0),'0 s');assert.equal(responseDuration(.5),'30 s');assert.equal(responseDuration(null),'Sem respostas');
});
test('combined overview preferences retain user and company layout scope',async()=>{
 run('INSERT INTO settings(key,value) VALUES(?,?)',[`dashboard-layout:${tenant}:7`,JSON.stringify({traffic:{span:20,height:300}})]);
 const query='/api/dashboard?start=2020-11-01&end=2020-11-02&include=preferences';
 assert.deepEqual((await api(query)).preferences.layout,{traffic:{span:20,height:300}});
 assert.deepEqual((await api(query,other)).preferences.layout,{});assert.deepEqual((await api(query,tenant,8)).preferences.layout,{});
});
test('bounded calculation agrees with independent chronological response-turn pairing for mixed formats',()=>{
 const t=Number(run("INSERT INTO company_profiles(name,slug) VALUES('Reference','response-reference')").lastInsertRowid),c=conversation(t);
 for(let i=0;i<180;i++){const date=new Date(Date.UTC(2025,5,1,12,i));msg(c,i%4===3?'outbound':'inbound',i%2?date.toISOString():date.toISOString().replace('T',' ').replace('.000Z',''),{status:i%11===0?'failed':'sent'});}
 const rows=all('SELECT *,julianday(created_at) AS time FROM messages WHERE conversation_id=? ORDER BY julianday(created_at),id',[c]);
 const samples=[];let pending=null;for(const row of rows){if(row.status==='failed')continue;if(row.direction==='inbound'){pending??=row;continue;}if(row.direction==='outbound'&&['sent','delivered','read'].includes(row.status)&&pending){samples.push(Math.round((row.time-pending.time)*86400000)/60000);pending=null;}}
 const result=responseTrend(t,{start:'2025-06-01',end:'2025-06-01'});assert.equal(result.responses,samples.length);assert.ok(Math.abs(result.minutes-samples.reduce((a,b)=>a+b,0)/samples.length)<.000001);
});
test('local-day boundaries preserve an earlier pending turn and allow replies after the selected period',()=>{
 const company=Number(run("INSERT INTO company_profiles(name,slug) VALUES('Local boundary','response-local-boundary')").lastInsertRowid);
 const a=conversation(company);msg(a,'inbound','2026-11-01T02:55:00Z');msg(a,'inbound','2026-11-01T03:01:00Z');msg(a,'outbound','2026-11-01T03:05:00Z'); // one wait, belonging to Oct 31 in São Paulo
 const b=conversation(company);msg(b,'inbound','2026-11-02T02:59:00Z');msg(b,'outbound','2026-11-03T04:00:00Z'); // Nov 1 23:59, completed after the requested day
 const c=conversation(company);msg(c,'inbound','2026-11-01T03:00:00Z');msg(c,'outbound','2026-11-01T03:10:00Z');
 const result=responseTrend(company,{start:'2026-11-01',end:'2026-11-01'});assert.equal(result.responses,2);assert.equal(result.minutes,(1501+10)/2);assert.equal(result.days[0].day,'2026-11-01');
 const previous=responseTrend(company,{start:'2026-10-31',end:'2026-10-31'});assert.equal(previous.responses,1);assert.equal(previous.minutes,10);
});
test('system artifacts and unsuccessfully delivered messages neither start nor complete a customer wait',()=>{
 const company=Number(run("INSERT INTO company_profiles(name,slug) VALUES('Artifacts','response-artifacts')").lastInsertRowid),id=conversation(company);
 msg(id,'inbound','2026-11-01T12:00:00Z',{sender:'system'});msg(id,'outbound','2026-11-01T12:05:00Z');
 msg(id,'inbound','2026-11-01T13:00:00Z');msg(id,'outbound','2026-11-01T13:01:00Z',{sender:'system'});msg(id,'outbound','2026-11-01T13:02:00Z',{status:'queued'});msg(id,'outbound','2026-11-01T13:03:00Z',{status:'failed'});msg(id,'outbound','2026-11-01T13:06:00Z',{type:'reaction'});msg(id,'outbound','2026-11-01T13:10:00Z',{sender:'ai',status:'read'});
 msg(id,'inbound','2026-11-01T13:20:00Z');msg(id,'outbound','2026-11-01T13:25:00Z',{sender:'system'}); // remains unanswered, not counted as zero
 const result=responseTrend(company,{start:'2026-11-01',end:'2026-11-01'});assert.equal(result.responses,1);assert.equal(result.minutes,10);
});
test('revenue team first human response excludes AI, failed sends and unanswered conversations from its average',()=>{
 const company=Number(run("INSERT INTO company_profiles(name,slug) VALUES('Human team','response-human-team')").lastInsertRowid),a=conversation(company),b=conversation(company),old=conversation(company);
 run("UPDATE conversations SET created_at='2026-11-01T13:00:00Z' WHERE id IN(?,?)",[a,b]);run("UPDATE conversations SET created_at='2026-10-01T13:00:00Z' WHERE id=?",[old]);
 msg(a,'inbound','2026-11-01T13:00:00Z');msg(a,'outbound','2026-11-01T13:01:00Z',{sender:'ai'});msg(a,'outbound','2026-11-01T13:02:00Z',{status:'failed'});msg(a,'inbound','2026-11-01T13:05:00Z');msg(a,'outbound','2026-11-01T13:10:00Z');
 msg(b,'inbound','2026-11-01T13:00:00Z');msg(b,'outbound','2026-11-01T13:01:00Z',{sender:'system'});msg(b,'outbound','2026-11-01T13:02:00Z',{status:'queued'});
 msg(old,'inbound','2026-11-01T13:00:00Z');msg(old,'outbound','2026-11-01T16:00:00Z');
 const report=revenueAnalytics(company,new URL('http://fixture?start=2026-11-01&end=2026-11-01'));assert.equal(report.team.length,1);assert.equal(report.team[0].conversations,2);assert.equal(report.team[0].first_response_seconds,600);
});
