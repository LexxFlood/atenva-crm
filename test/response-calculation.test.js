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
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
const tenant=Number(run("INSERT INTO company_profiles(name,slug) VALUES('Response test','response-test')").lastInsertRowid);
const other=Number(run("INSERT INTO company_profiles(name,slug) VALUES('Other','other-response')").lastInsertRowid);
let phone=0;
function conversation(company=tenant){const contact=Number(run('INSERT INTO contacts(company_id,name,phone) VALUES(?,?,?)',[company,'Fixture',`+5500400${++phone}`]).lastInsertRowid);return Number(run('INSERT INTO conversations(contact_id) VALUES(?)',[contact]).lastInsertRowid);}
const msg=(id,direction,date,{status='sent',type='text',sender=direction==='inbound'?'contact':'human'}={})=>run('INSERT INTO messages(conversation_id,direction,sender_type,type,content,status,created_at) VALUES(?,?,?,?,?,?,?)',[id,direction,sender,type,'Fixture',status,date]);
const api=(path,company=tenant,user=7)=>routeApi({method:'GET'},null,new URL('http://fixture'+path),{},{user:{id:user,companyId:company,role:'admin'}});
test('response calculation covers successful sends, same-second order, delayed replies, UTC dates, weighting and isolation',async()=>{
 const a=conversation();msg(a,'outbound','2026-11-01 09:59:00');msg(a,'inbound','2026-11-01 10:00:00');msg(a,'inbound','2026-11-01T10:05:00Z');
 for(const [status,type] of [['queued','text'],['failed','text'],['received','text'],['sent','reaction']])msg(a,'outbound','2026-11-01 10:06:00',{status,type});
 msg(a,'internal','2026-11-01 10:07:00',{sender:'system'});msg(a,'outbound','2026-11-01T10:10:00Z',{sender:'ai'});msg(a,'outbound','2026-11-01 11:00:00');
 const b=conversation();msg(b,'inbound','2026-11-02T10:00:00Z');msg(b,'outbound','2026-11-02 10:00:00'); // zero seconds, id breaks ties
 const c=conversation();msg(c,'inbound','2026-11-02T23:59:00Z');msg(c,'outbound','2026-11-03T00:01:00Z',{status:'delivered'});
 const d=conversation();msg(d,'inbound','2026-11-02T12:00:00Z'); // unanswered is not a zero
 const e=conversation(other);msg(e,'inbound','2026-11-01 10:00:00');msg(e,'outbound','2026-11-01 15:00:00');
 const f=conversation();msg(f,'inbound','2026-11-01 12:00:00',{type:'reaction'});msg(f,'outbound','2026-11-01 12:01:00');
 const result=responseTrend(tenant,{start:'2026-11-01',end:'2026-11-02'});
 assert.equal(result.responses,4);assert.ok(Math.abs(result.minutes-4.25)<.00001);assert.ok(Math.abs(result.days[0].minutes-7.5)<.00001);assert.ok(Math.abs(result.days[1].minutes-1)<.00001);
 const overview=await api('/api/dashboard?start=2026-11-01&end=2026-11-02&include=preferences');assert.equal(overview.metrics.response_samples,4);assert.equal(overview.metrics.response_minutes,result.minutes);assert.equal(overview.preferences.cards.includes('response_minutes'),true);
 const empty=responseTrend(tenant,{start:'2020-11-01',end:'2020-11-02'});assert.equal(empty.minutes,null);assert.equal(empty.responses,0);
 assert.equal(responseDuration(0),'0 s');assert.equal(responseDuration(.5),'30 s');assert.equal(responseDuration(null),'Sem respostas');
});
test('combined overview preferences retain user and company layout scope',async()=>{
 run('INSERT INTO settings(key,value) VALUES(?,?)',[`dashboard-layout:${tenant}:7`,JSON.stringify({traffic:{span:20,height:300}})]);
 const query='/api/dashboard?start=2020-11-01&end=2020-11-02&include=preferences';
 assert.deepEqual((await api(query)).preferences.layout,{traffic:{span:20,height:300}});
 assert.deepEqual((await api(query,other)).preferences.layout,{});assert.deepEqual((await api(query,tenant,8)).preferences.layout,{});
});
test('window calculation agrees with an independent chronological pairing reference for mixed timestamp formats',()=>{
 const t=Number(run("INSERT INTO company_profiles(name,slug) VALUES('Reference','response-reference')").lastInsertRowid),c=conversation(t);
 for(let i=0;i<180;i++){const date=new Date(Date.UTC(2025,5,1,0,i));msg(c,i%4===3?'outbound':'inbound',i%2?date.toISOString():date.toISOString().replace('T',' ').replace('.000Z',''),{status:i%11===0?'failed':'sent'});}
 const rows=all('SELECT *,julianday(created_at) AS time FROM messages WHERE conversation_id=? ORDER BY julianday(created_at),id',[c]);
 const samples=rows.flatMap((row,i)=>{if(row.direction!=='inbound')return [];const reply=rows.slice(i+1).find(m=>m.direction==='outbound'&&['sent','delivered','read'].includes(m.status));return reply?[(reply.time-row.time)*1440]:[];});
 const result=responseTrend(t,{start:'2025-06-01',end:'2025-06-01'});assert.equal(result.responses,samples.length);assert.ok(Math.abs(result.minutes-samples.reduce((a,b)=>a+b,0)/samples.length)<.000001);
});
