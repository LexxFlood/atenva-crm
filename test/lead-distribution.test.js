import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCipheriv,createHash,randomBytes} from 'node:crypto';

const folder=mkdtempSync(join(tmpdir(),'lead-distribution-'));
Object.assign(process.env,{DATABASE_PATH:join(folder,'db'),NODE_ENV:'test',INTEGRATION_ENCRYPTION_KEY:'local-distribution-fixture-key'});
for(const name of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','SUPABASE_DELTA_URL','AI_API_KEY','AI_GATEWAY_API_KEY','VERCEL_OIDC_TOKEN'])delete process.env[name];
const {db,run,get,all,transaction,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi,processWebhook}=await import('../src/api.js');
const {distributeInboundLead,processSalesAutomation,salesAutomationConfig}=await import('../src/sales-automation.js');
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
let serial=0;
function person(company,name,role='agent'){
 const id=Number(run('INSERT INTO users(name,email,role) VALUES(?,?,?)',[name,`distribution-${++serial}@example.test`,role]).lastInsertRowid);
 run('INSERT INTO user_company_memberships(company_id,user_id,role) VALUES(?,?,?)',[company,id,role]);return id;
}
function tenant(){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Distribution',?,'active')",[`distribution-${++serial}`]).lastInsertRowid);ensureCompanyPipelines(company);
 const owner=person(company,'Administrator','admin'),a=person(company,'Alice'),b=person(company,'Bruno');
 const context={user:{id:owner,companyId:company,role:'admin',companyRole:'admin'}},phones=[String(900000+company*2),String(900001+company*2)];
 const value={accessToken:'synthetic-token',phoneNumberId:phones[0],numbers:phones.map(phoneNumberId=>({phoneNumberId,accessToken:'synthetic-token'}))};
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY).digest(),iv),encrypted=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);
 run('INSERT INTO settings(key,value) VALUES(?,?)',[`integration:meta-whatsapp:${company}`,['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),encrypted.toString('base64url')].join('.')]);
 const stages=all("SELECT s.id,s.pipeline_id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='sales' AND s.is_closed=0 ORDER BY s.local_position,s.id",[company]);
 return {company,owner,a,b,context,phones,stages};
}
const api=(scope,method,path,body={})=>routeApi({method},null,new URL('http://local'+path),body,scope.context);
const config=(scope,extra={})=>api(scope,'PUT','/api/sales-automation',{distribution_enabled:true,seller_ids:[scope.a,scope.b],...extra});
async function inbound(scope,{phone,external,number=scope.phones[0]}={}){
 const digits=phone||`551190${String(++serial).padStart(7,'0')}`,id=external||`synthetic-${++serial}`;
 const payload={object:'whatsapp_business_account',entry:[{id:'synthetic-business',changes:[{field:'messages',value:{metadata:{phone_number_id:number},contacts:[{wa_id:digits,profile:{name:'Inbound lead'}}],messages:[{id,from:digits,timestamp:String(Math.floor(Date.now()/1000)),type:'text',text:{body:'Olá, gostaria de informações'}}]}}]}]};
 const [result]=await processWebhook(payload,{resolveCompany:()=>scope.company,deferAgent:true});
 const message=get('SELECT m.*,c.contact_id,c.assigned_to FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE m.whatsapp_message_id=?',[id]),deal=get('SELECT * FROM deals WHERE contact_id=? ORDER BY id DESC LIMIT 1',[message.contact_id]);
 return {result,message,deal,payload,phone:digits};
}

test('real inbound creation rotates A B A B across numbers and workflow-enabled custom funnels, durably',async()=>{
 const s=tenant();await config(s);
 const custom=Number(run("INSERT INTO pipelines(company_id,name,kind) VALUES(?,'Custom inbound','custom')",[s.company]).lastInsertRowid),position=get('SELECT MAX(position)+1 AS n FROM pipeline_stages').n;
 const stage=Number(run("INSERT INTO pipeline_stages(company_id,pipeline_id,name,display_name,position,local_position,color) VALUES(?,?,'custom-entry','Entrada personalizada',?,1,'#246044')",[s.company,custom,position]).lastInsertRowid);
 run('INSERT INTO workflow_pipeline_policies(company_id,pipeline_id,enabled) VALUES(?,?,1)',[s.company,custom]);
 run('INSERT INTO settings(key,value) VALUES(?,?)',[`whatsapp-number-routing:${s.company}`,JSON.stringify({version:1,routes:{[s.phones[1]]:{pipeline_id:custom,stage_id:stage}}})]);
 const leads=[];for(let index=0;index<4;index++)leads.push(await inbound(s,{number:s.phones[index%2]}));
 assert.deepEqual(leads.map(item=>item.deal.owner_id),[s.a,s.b,s.a,s.b]);
 assert.deepEqual(leads.map(item=>item.message.assigned_to),[s.a,s.b,s.a,s.b]);
 assert.equal(leads[1].deal.stage_id,stage);assert.equal(leads[3].deal.stage_id,stage);
 assert.equal(all('SELECT id FROM tasks WHERE company_id=?',[s.company]).length,0,'Distribution alone creates no follow-up tasks');
 const cursor=get('SELECT value FROM settings WHERE key=?',[`sales-round-robin:${s.company}`]).value;
 processSalesAutomation({companyId:s.company});
 await processWebhook(leads[0].payload,{resolveCompany:()=>s.company,deferAgent:true});
 await inbound(s,{phone:leads[0].phone});
 assert.equal(get('SELECT value FROM settings WHERE key=?',[`sales-round-robin:${s.company}`]).value,cursor);
 assert.equal(get('SELECT COUNT(*) AS n FROM activities WHERE action=\'lead_distributed\' AND contact_id IN(SELECT id FROM contacts WHERE company_id=?)',[s.company]).n,4);
 assert.equal((await inbound(s)).deal.owner_id,s.a,'A new execution reads the persisted cursor, not an in-memory counter');
});

test('enabling is not retroactive; manual owners, history, unrelated conversations and follow-up configuration survive',async()=>{
 const s=tenant(),old=await inbound(s);assert.equal(old.deal.owner_id,null);
 await config(s,{followup_enabled:true,delays_hours:[48]});
 const saved=await config(s);assert.equal(saved.config.followup_enabled,true);assert.deepEqual(saved.config.delays_hours,[48]);
 const manualContact=Number(run("INSERT INTO contacts(company_id,name,phone,whatsapp_id) VALUES(?,'Manual owner','+5511900009090','5511900009090')",[s.company]).lastInsertRowid);
 run('INSERT INTO conversations(contact_id,assigned_to) VALUES(?,?)',[manualContact,s.b]);
 const manual=await inbound(s,{phone:'5511900009090'});assert.equal(manual.deal.owner_id,s.b);assert.equal(manual.message.assigned_to,s.b,'A preselected conversation owner takes precedence without rotating the cursor');
 await inbound(s,{phone:old.phone});processSalesAutomation({companyId:s.company});assert.equal(get('SELECT owner_id FROM deals WHERE id=?',[old.deal.id]).owner_id,null);
 const lead=await inbound(s);assert.equal(lead.deal.owner_id,s.a);
 run('UPDATE deals SET owner_id=? WHERE id=?',[s.b,lead.deal.id]);run('UPDATE conversations SET assigned_to=? WHERE id=?',[s.b,lead.message.conversation_id]);
 const other=Number(run('INSERT INTO conversations(contact_id,assigned_to) VALUES(?,?)',[lead.deal.contact_id,s.a]).lastInsertRowid);
 assert.equal(distributeInboundLead({companyId:s.company,dealId:lead.deal.id,conversationId:lead.message.conversation_id,messageId:lead.message.id}).assigned,false);
 assert.equal(get('SELECT owner_id FROM deals WHERE id=?',[lead.deal.id]).owner_id,s.b);assert.equal(get('SELECT assigned_to FROM conversations WHERE id=?',[other]).assigned_to,s.a);
 await config(s,{distribution_enabled:false});await config(s);
 assert.equal(get('SELECT owner_id FROM deals WHERE id=?',[old.deal.id]).owner_id,null);
 assert.equal((await inbound(s)).deal.owner_id,s.b,'Manual changes and re-enabling never consume a round-robin turn');
 assert.ok(get('SELECT COUNT(*) AS n FROM workflow_stage_history WHERE deal_uuid=?',[lead.deal.workflow_uuid]).n>0);
});

test('current database eligibility, tenant boundaries, disabled participants and fresh actor membership are enforced',async()=>{
 const s=tenant(),foreign=tenant();await config(s);await config(foreign);
 run('UPDATE user_company_memberships SET is_active=0 WHERE company_id=? AND user_id=?',[s.company,s.a]);
 assert.equal((await inbound(s)).deal.owner_id,s.b);
 run('UPDATE users SET is_active=0 WHERE id=?',[s.b]);const unavailable=await inbound(s);assert.equal(unavailable.deal.owner_id,null);assert.equal(unavailable.message.assigned_to,null);
 run('UPDATE users SET is_active=1 WHERE id=?',[s.b]);assert.equal(distributeInboundLead({companyId:s.company,dealId:unavailable.deal.id,conversationId:unavailable.message.conversation_id,messageId:unavailable.message.id}).assigned,false,'A missed shift is not backfilled later');
 const owned=await inbound(foreign);assert.equal(owned.deal.owner_id,foreign.a);
 assert.equal(distributeInboundLead({companyId:s.company,dealId:owned.deal.id,conversationId:owned.message.conversation_id,messageId:owned.message.id}).assigned,false);
 await assert.rejects(()=>config(s,{seller_ids:[foreign.a]}),error=>error.statusCode===400);
 run('UPDATE user_company_memberships SET is_active=0 WHERE company_id=? AND user_id=?',[s.company,s.owner]);await assert.rejects(()=>config(s),error=>error.statusCode===403);
 run('UPDATE user_company_memberships SET is_active=1,role=\'agent\' WHERE company_id=? AND user_id=?',[s.company,s.owner]);await assert.rejects(()=>config(s),error=>error.statusCode===403,'A stale admin DTO cannot retain revoked permissions');
});

test('assignment, conversation, durable cursor and claim roll back atomically if the enclosing inbound transaction fails',async()=>{
 const s=tenant();await config(s);
 assert.throws(()=>transaction(()=>{const contact=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(?,'Rollback','manual:rollback')",[s.company]).lastInsertRowid),conversation=Number(run('INSERT INTO conversations(contact_id) VALUES(?)',[contact]).lastInsertRowid),message=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,status) VALUES(?,'inbound','contact','text','Hello','received')",[conversation]).lastInsertRowid),deal=Number(run("INSERT INTO deals(contact_id,stage_id,title) VALUES(?,?,'Rollback')",[contact,s.stages[0].id]).lastInsertRowid);run("INSERT INTO activities(contact_id,deal_id,actor_type,action,description) VALUES(?,?,'system','whatsapp_lead_received','Inbound')",[contact,deal]);assert.equal(distributeInboundLead({companyId:s.company,dealId:deal,conversationId:conversation,messageId:message}).owner_id,s.a);throw Error('synthetic rollback');}),/synthetic rollback/);
 assert.equal(get('SELECT value FROM settings WHERE key=?',[`sales-round-robin:${s.company}`]),undefined);
 assert.equal((await inbound(s)).deal.owner_id,s.a);
});
