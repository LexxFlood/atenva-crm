import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {reportMessageSql} from '../src/report-message-policy.js';
const directory=mkdtempSync(join(tmpdir(),'overview-message-integrity-'));
Object.assign(process.env,{DATABASE_PATH:join(directory,'db'),WHATSAPP_SIMULATE:'true',NODE_ENV:'test'});
for(const key of Object.keys(process.env))if(/^(?:ORACLE_|SUPABASE_|SNAPSHOT_)/.test(key)||key==='ATENVA_SNAPSHOT_PROVIDER')delete process.env[key];
const {db,run,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
after(()=>{db.close();rmSync(directory,{recursive:true,force:true});});
let serial=0;
function fixture(){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Activity metrics',?,'active')",[`activity-${++serial}`]).lastInsertRowid);ensureCompanyPipelines(company);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,1,'owner',1)",[company]);
 const context={user:{id:1,companyId:company,role:'admin',companyRole:'owner',isMaster:true}};
 const api=path=>routeApi({method:'GET'},null,new URL('http://fixture/api/'+path+'?start=2026-11-01&end=2026-11-01'),{},context);
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type,created_at) VALUES(?,'Fixture',?,'lead','2026-10-01')",[company,`activity-${++serial}`]).lastInsertRowid);
 const conversation=Number(run("INSERT INTO conversations(contact_id,assigned_to,status,mode,created_at) VALUES(?,1,'open','human','2026-10-01')",[contact]).lastInsertRowid);
 const message=(time,{direction='inbound',sender=direction==='inbound'?'contact':'human',type='text',status=direction==='inbound'?'received':'sent',content='Visible customer message'}={})=>run('INSERT INTO messages(conversation_id,direction,sender_type,type,status,content,created_at) VALUES(?,?,?,?,?,?,?)',[conversation,direction,sender,type,status,content,time]);
 return {api,contact,conversation,message};
}

test('Overview, Reports and their conversation details share delivered chronological activity',async()=>{
 const f=fixture();
 f.message('2026-11-01T15:00:00Z');
 f.message('2026-11-01T15:01:00Z',{direction:'outbound',status:'failed',content:'FAILED PRIVATE ATTEMPT'});
 f.message('2026-11-01T15:02:00Z',{direction:'outbound',type:'reaction'});
 f.message('2026-11-01T15:03:00Z',{direction:'internal',sender:'system'});
 f.message('2026-11-01T15:04:00Z',{type:'edit'});
 f.message('2026-11-01T15:05:00Z',{type:'status'});
 f.message('2026-11-01T14:00:00Z',{direction:'outbound'}); // Replayed earlier message has a later ID.
 let overview=await f.api('dashboard'),report=await f.api('insights/dashboard');
 assert.equal(overview.metrics.received_messages,1);assert.equal(overview.metrics.sent_messages,1);
 assert.equal(overview.metrics.open_conversations,report.service.active);assert.equal(report.service.active,1);
 assert.equal(overview.metrics.unanswered_conversations,report.service.awaiting);assert.equal(report.service.awaiting,1);
 assert.equal(overview.metricDetails.unanswered_conversations[0].last_message,'Visible customer message');
 assert.equal(overview.conversations[0].last_message,'Visible customer message');
 assert.ok(!JSON.stringify(overview).includes('FAILED PRIVATE ATTEMPT'));
 f.message('2026-11-01T15:06:00Z',{direction:'outbound',sender:'system',content:'Delivered automation'});
 overview=await f.api('dashboard');report=await f.api('insights/dashboard');
 assert.equal(overview.metrics.sent_messages,2);assert.equal(overview.metrics.unanswered_conversations,0);assert.equal(report.service.awaiting,0);
 assert.equal(overview.metricDetails.unanswered_conversations.length,0);assert.equal(overview.conversations[0].last_message,'Delivered automation');
 run("UPDATE messages SET type='reaction' WHERE conversation_id=?",[f.conversation]);
 overview=await f.api('dashboard');report=await f.api('insights/dashboard');
 assert.equal(overview.metrics.received_messages,0);assert.equal(overview.metrics.sent_messages,0);assert.equal(overview.metrics.active_days,0);
 assert.equal(overview.metrics.open_conversations,0);assert.equal(report.service.active,0);assert.equal(overview.conversations.length,0);
});

test('daily volume preserves São Paulo boundaries and excludes failed inbound and protocol events',async()=>{
 const f=fixture();
 f.message('2026-11-01T02:59:59Z'); // Previous civil day.
 f.message('2026-11-01T03:00:00Z');
 f.message('2026-11-02T02:59:59Z',{direction:'outbound',status:'delivered'});
 f.message('2026-11-02T03:00:00Z',{direction:'outbound'}); // Next civil day.
 for(const type of ['reaction','status','system','edit','revoke'])f.message('2026-11-01T12:00:00Z',{type});
 f.message('2026-11-01T13:00:00Z',{status:'failed'});f.message('invalid-date');
 const result=await f.api('dashboard');
 assert.deepEqual(result.trend.map(({day,inbound,outbound})=>({day,inbound,outbound})),[{day:'2026-11-01',inbound:1,outbound:1}]);
 assert.equal(result.metrics.received_messages,1);assert.equal(result.metrics.sent_messages,1);assert.equal(result.metrics.active_days,1);
 assert.throws(()=>reportMessageSql('m;DROP TABLE messages'),TypeError);
});
