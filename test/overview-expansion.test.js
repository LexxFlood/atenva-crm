import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {overviewDefaultMetrics,overviewMetrics,overviewMetricSelection,overviewOperationalBlocks,normalizeOverviewLayout} from '../public/assets/overview-layout-model.js';
import {overviewOperationsMarkup} from '../public/assets/overview-layout.js';
import {overviewPresentationModels} from '../public/assets/dashboard-presentations.js';
import {renderPresentation} from '../public/assets/chart-presentation.js';

const directory=mkdtempSync(join(tmpdir(),'atenva-overview-expansion-'));
process.env.DATABASE_PATH=join(directory,'db.sqlite');process.env.WHATSAPP_SIMULATE='true';
for(const key of Object.keys(process.env))if(/^(?:ORACLE_|SUPABASE_|SNAPSHOT_)/.test(key)||key==='ATENVA_SNAPSHOT_PROVIDER')delete process.env[key];
const {db,run,all,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
const {leadSources}=await import('../src/lead-sources.js');
after(()=>{db.close();rmSync(directory,{recursive:true,force:true});});
let serial=0;
function tenant(){const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Daily metrics',?,'active')",['overview-more-'+ ++serial]).lastInsertRowid);ensureCompanyPipelines(company);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,1,'owner',1)",[company]);return{company,context:{user:{id:1,companyId:company,role:'admin',companyRole:'owner',isMaster:true}}};}
const call=(f,method,path,body={})=>routeApi({method},null,new URL('http://test/api/'+path),body,f.context);
function person(f,{name='Contact',source='whatsapp',created='2026-11-04',type='lead'}={}){return Number(run('INSERT INTO contacts(company_id,name,phone,source,created_at,commercial_type) VALUES(?,?,?,?,?,?)',[f.company,name,'manual:'+ ++serial,source,created,type]).lastInsertRowid);}
function conversation(contact,{mode='human',status='open',unread=0,created='2026-11-01'}={}){return Number(run('INSERT INTO conversations(contact_id,mode,status,unread_count,created_at) VALUES(?,?,?,?,?)',[contact,mode,status,unread,created]).lastInsertRowid);}
function message(id,direction,status,created,type='text'){run('INSERT INTO messages(conversation_id,direction,sender_type,content,status,created_at,type) VALUES(?,?,?,?,?,?,?)',[id,direction,direction==='inbound'?'contact':'human','Synthetic activity',status,created,type]);}
function activity(f,{status='pending',due='2026-11-04',created='2026-11-01',completed=null,contact=null,google=null,by='human'}={}){run('INSERT INTO tasks(company_id,title,status,due_at,created_at,completed_at,contact_id,google_event_id,created_by) VALUES(?,?,?,?,?,?,?,?,?)',[f.company,'Synthetic task',status,due,created,completed,contact,google,by]);}

test('expanded operation metrics use real message outcomes, current service modes and São Paulo dates without crossing companies',async()=>{
 const f=tenant(),other=tenant(),a=person(f),b=person(f,{source:'instagram'}),foreign=person(other,{name:'FOREIGN PRIVATE'}),sources=leadSources(f.company);
 const stage=all("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='sales' ORDER BY s.local_position LIMIT 1",[f.company])[0];
 run("INSERT INTO deals(contact_id,stage_id,title,lead_source_id,status) VALUES(?,?,'Synthetic opportunity',?,'open')",[a,stage.id,sources.find(row=>row.code==='google_ads').id]);
 const human=conversation(a,{unread:1}),copilot=conversation(b,{mode:'copilot'});
 conversation(a,{mode:'autopilot',created:'2026-11-04'});conversation(a,{status:'closed',created:'2026-11-04'});conversation(a);
 message(human,'inbound','received','2026-11-04T03:00:00Z');message(human,'inbound','received','2026-11-04T04:00:00Z','reaction');
 message(human,'outbound','sent','2026-11-04T05:00:00Z');message(human,'outbound','failed','2026-11-04T06:00:00Z');message(human,'outbound','queued','2026-11-04T07:00:00Z');message(human,'outbound','read','2026-11-04T08:00:00Z');message(human,'outbound','delivered','2026-11-05T02:59:59Z');message(human,'inbound','received','2026-11-05T03:00:00Z');message(copilot,'inbound','received','2026-11-04T05:00:00Z');
 message(conversation(foreign,{created:'2026-11-04'}),'inbound','received','2026-11-04T05:00:00Z');
 activity(f);activity(f,{due:null,created:'2026-11-04'});activity(f,{due:'2026-11-06'});activity(f,{status:'completed',completed:'2026-11-04'});activity(f,{status:'completed',completed:'2026-11-05'});activity(f,{google:'external-calendar-only',by:'system'});activity(f,{contact:foreign});activity(other);
 const data=await call(f,'GET','dashboard?start=2026-11-04&end=2026-11-04'),m=data.metrics;
 assert.equal(m.new_contacts,2);assert.equal(m.open_conversations,3);assert.equal(m.human_conversations,1);assert.equal(m.ai_conversations,2);assert.equal(m.closed_conversations,1);assert.equal(m.unread_in_period,1);
 assert.equal(m.received_messages,2);assert.equal(m.sent_messages,3);assert.equal(m.active_days,1);assert.equal(m.pending_tasks,2);assert.equal(m.overdue_tasks,1);assert.equal(m.undated_tasks,1);assert.equal(m.completed_tasks,1);assert.deepEqual(data.trend.map(row=>[row.contacts,row.inbound,row.outbound]),[[2,2,3]]);
 assert.deepEqual(Object.fromEntries(data.lead_channels.map(row=>[row.name,row.count])),{'Google Ads':1,Instagram:1});assert.equal(data.lead_channels.reduce((sum,row)=>sum+row.count,0),m.new_contacts);assert.ok(!JSON.stringify(data).includes('FOREIGN PRIVATE'));
 const models=overviewPresentationModels(data);assert.deepEqual(models.task_status.rows.map(row=>row.values[0]),[1,1,1]);assert.deepEqual(models.service_modes.rows.map(row=>row.values[0]),[1,2]);assert.equal(models.lead_channels.rows.reduce((sum,row)=>sum+row.values[0],0),2);assert.equal(models.contacts_daily.rows[0].values[0],2);
 const blank=await call(f,'GET','dashboard?start=2026-11-02&end=2026-11-02');for(const key of ['new_contacts','open_conversations','received_messages','sent_messages','active_days','human_conversations','ai_conversations','closed_conversations','unread_in_period','pending_tasks','completed_tasks','overdue_tasks','undated_tasks'])assert.equal(blank.metrics[key],0,key);assert.deepEqual(blank.lead_channels,[]);
});

test('new metrics remain optional and formats/layouts persist alongside prior customizations',async()=>{
 assert.equal(overviewMetrics.length,15);assert.deepEqual(overviewMetricSelection(null),overviewDefaultMetrics);assert.deepEqual(overviewMetricSelection(['sent_messages','completed_tasks']),['sent_messages','completed_tasks']);
 for(const key of ['task_status','service_modes','lead_channels','contacts_daily'])assert.ok(overviewOperationalBlocks.includes(key));for(const key of ['won_deals','pipeline_value','funnel'])assert.ok(!overviewOperationalBlocks.includes(key));
 const f=tenant(),layout={operations:{span:22,height:350,presentation:'table',title:'Minha operação'},received_messages:{span:12,height:180,hidden:false,presentation:'table'},task_status:{span:30,height:340,hidden:false,presentation:'pie'},service_modes:{span:30,height:340,hidden:true,presentation:'bars'},lead_channels:{span:30,height:340,presentation:'table'},contacts_daily:{span:30,height:340,presentation:'line'},pipeline_value:{hidden:true,title:'Legacy preserved'}};
 assert.deepEqual(normalizeOverviewLayout(layout),layout);await call(f,'PUT','dashboard/preferences',{layout});await call(f,'PUT','dashboard/preferences',{cards:['received_messages','sent_messages','completed_tasks']});const saved=await call(f,'GET','dashboard/preferences');assert.deepEqual(saved.layout,layout);assert.deepEqual(saved.cards,['received_messages','sent_messages','completed_tasks']);
 const other=tenant();assert.deepEqual((await call(other,'GET','dashboard/preferences')).layout,{});
 await assert.rejects(()=>call(f,'PUT','dashboard/preferences',{layout:{operations:{presentation:'pie'}}}),error=>error.statusCode===400);assert.deepEqual((await call(f,'GET','dashboard/preferences')).layout,layout);
});

test('operation summary has dedicated label/value semantics and alternate views retain every value',()=>{
 const metrics={open_conversations:1200,unanswered_conversations:123,pending_tasks:37,completed_tasks:80,overdue_tasks:5},html=overviewOperationsMarkup(metrics),model=overviewPresentationModels({metrics}).operations;
 assert.equal((html.match(/<dt>/g)||[]).length,5);assert.equal((html.match(/<dd>/g)||[]).length,5);assert.match(html,/<dt>Conversas em andamento<\/dt><dd>1\.200<\/dd>/);assert.ok(!html.includes('task-item'));assert.ok(!html.includes('automation-summary'));
 for(const mode of ['indicator','table']){const alternate=renderPresentation(model,mode);for(const value of ['1.200','123','37','80','5'])assert.ok(alternate.includes(value),`${mode}: ${value}`);assert.ok(!/NaN|Infinity/.test(alternate));}
});
