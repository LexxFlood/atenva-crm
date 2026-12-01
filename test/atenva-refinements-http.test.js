import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';

const directory=mkdtempSync(join(tmpdir(),'atenva-refinements-http-'));
for(const key of Object.keys(process.env))if(/^(ORACLE_|SUPABASE_|META_|WHATSAPP_|AI_)/.test(key))delete process.env[key];
Object.assign(process.env,{DATABASE_PATH:join(directory,'fixture.sqlite'),NODE_ENV:'test',VERCEL:'1',SESSION_SECRET:'synthetic-refinements-session',ADMIN_EMAIL:'principal@refinements.test',ADMIN_PASSWORD:'FixturePassword!2026',PLATFORM_PRIMARY_ADMIN_EMAIL:'principal@refinements.test',BOOTSTRAP_MASTER_EMAILS:'',ATENVA_SNAPSHOT_PROVIDER:'',SNAPSHOT_SYNC_KEY:'',WHATSAPP_SIMULATE:'true',RESEND_API_KEY:'',TRUST_PROXY:'true',AI_API_URL:'https://summary-model.fixture.test/v1/chat/completions',AI_API_KEY:'synthetic-model-only',AI_MODEL:'synthetic-summary-model'});
const nativeFetch=globalThis.fetch,originalError=console.error,modelCalls=[];let modelBehavior=null;
console.error=(error,...details)=>{if(error?.statusCode>=400&&error.statusCode<500)return;originalError(error,...details);};
globalThis.fetch=async(input,options={})=>{
 const url=new URL(input);assert.equal(url.hostname,'summary-model.fixture.test','unexpected external network is forbidden');
 assert.equal(options.method,'POST');const body=JSON.parse(options.body);modelCalls.push(body);
 if(modelBehavior)return modelBehavior(body);
 throw Error('No model response was configured by this synthetic test');
};
const {db,run,get,all,ensureCompanyPipelines,closeDatabase}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {hashPassword}=await import('../src/auth.js');
const {privateOwnerEmail,privateCompanySlug}=await import('../src/private-company.js');
const {default:handler}=await import('../server.js');
const handlers=new Set();
const server=createServer((request,response)=>{const pending=Promise.resolve(handler(request,response));handlers.add(pending);pending.finally(()=>handlers.delete(pending)).catch(()=>{});});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;process.env.PUBLIC_URL=base;
const password='FixturePassword!2026';let requestId=0;
function company(name,slug){const id=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",[name,slug]).lastInsertRowid);ensureCompanyPipelines(id);return{id,slug};}
function person(name,email,{company=null,role='agent',master=false}={}){const id=Number(run('INSERT INTO users(name,email,password_hash,role,is_active,is_master,active_company_id) VALUES(?,?,?,?,1,?,?)',[name,email,hashPassword(password),role,master?1:0,company?.id||null]).lastInsertRowid);if(company)run('INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,?,1)',[company.id,id,role==='admin'?'owner':role]);return{id,email,company};}
const a=company('Refinements Aurora','refinements-aurora'),b=company('Refinements Boreal','refinements-boreal'),privateCompany=company('Synthetic private history',privateCompanySlug);
const owner={...get('SELECT id,email FROM users WHERE lower(email)=?',[process.env.ADMIN_EMAIL]),company:null};
const support=person('Atenva operator','operator@refinements.test',{master:true}),tenantAdmin=person('Company administrator','admin@refinements.test',{company:a,role:'admin'}),agent=person('Attendant','agent@refinements.test',{company:a}),foreign=person('Foreign owner','foreign@refinements.test',{company:b,role:'admin'}),daniel=person('Private-name global colleague',privateOwnerEmail,{company:privateCompany,role:'admin',master:true});
async function request(path,{actor,method='GET',body,platform=actor?.company===null,headers={}}={}){
 const response=await nativeFetch(base+path,{method,headers:{origin:base,'content-type':'application/json','x-forwarded-for':`192.0.2.${++requestId%240+1}`,...(actor?{cookie:actor.cookie,'x-csrf-token':actor.csrfToken,...(platform?{'x-atenva-context':'platform'}:{'x-atenva-company':actor.company.slug})}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
 return{status:response.status,headers:response.headers,data:await response.json()};
}
async function signed(person,pw=password,{company=person.company}={}){const result=await request('/api/auth/login',{method:'POST',body:{email:person.email,password:pw,...(company?{company_slug:company.slug}:{})}});assert.equal(result.status,200);assert.equal(result.data.user.id,person.id);assert.equal(result.data.user.companyId,company?.id||null);return{...person,company,cookie:result.headers.get('set-cookie').split(';')[0],csrfToken:result.data.csrfToken};}
async function call(actor,method,path,body,status=200,options={}){const result=await request(path,{actor,method,body,...options});assert.equal(result.status,status,path+': '+(result.data.error||result.status));return result.data;}
const membershipSnapshot=id=>all('SELECT company_id,user_id,role,is_active FROM user_company_memberships WHERE user_id=? ORDER BY company_id',[id]);
after(async()=>{server.closeAllConnections();await Promise.allSettled([...handlers]);await new Promise(resolve=>server.close(resolve));globalThis.fetch=nativeFetch;console.error=originalError;closeDatabase();rmSync(directory,{recursive:true,force:true});});

test('company roles cannot acquire platform identity authority through forged target IDs or bodies',async()=>{
 const sessions=await Promise.all([tenantAdmin,agent,foreign].map(person=>signed(person)));
 const before=all('SELECT id,name,email,password_hash,is_active,is_master FROM users WHERE id IN(?,?) ORDER BY id',[owner.id,daniel.id]);
 for(const actor of sessions){
  await call(actor,'GET','/api/platform/users',undefined,403);
  for(const id of [owner.id,daniel.id]){
   await call(actor,'PATCH',`/api/platform/users/${id}`,{name:'Forged platform edit',password:'ForgedPassword!2026',is_active:false,role:'master'},403);
   await call(actor,'DELETE',`/api/platform/users/${id}`,undefined,403);
  }
 }
 assert.deepEqual(all('SELECT id,name,email,password_hash,is_active,is_master FROM users WHERE id IN(?,?) ORDER BY id',[owner.id,daniel.id]),before);
 assert.equal(modelCalls.length,0);
});

test('contextual summaries cover old and segmented history, run outside the writer, and only persist summary fields',async()=>{
 const own=await signed(tenantAdmin),other=await signed(foreign),attendant=await signed(agent);
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(?,'Synthetic summary contact','5511999990011','lead')",[a.id]).lastInsertRowid);
 const conversation=Number(run("INSERT INTO conversations(contact_id,assigned_to,mode,summary,next_action,customer_window_until) VALUES(?,?,'human','Old synthetic summary','Operational handoff retained',?)",[contact,agent.id,new Date(Date.now()+3600000).toISOString()]).lastInsertRowid);
 const stage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE s.company_id=? AND p.kind='sales' ORDER BY s.id LIMIT 1",[a.id]).id;
 const deal=Number(run("INSERT INTO deals(contact_id,stage_id,title,value_cents) VALUES(?,?,'Synthetic contextual proposal',120000)",[contact,stage]).lastInsertRowid);
 let firstMessage,lastMessage;
 for(let i=0;i<150;i++){
  const text=i===0?'EARLY_CONTEXT_CONFIRMED: necessidade registrada no primeiro atendimento.':`Contexto sintético do atendimento ${i}: acompanhar a decisão sem afirmar uma ação executada.`;
  const id=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,content,status,created_at) VALUES(?,'inbound','contact',?,'received',?)",[conversation,text,new Date(Date.UTC(2026,10,1,0,i)).toISOString()]).lastInsertRowid);if(i===0)firstMessage=id;lastMessage=id;
 }
 const longText='LONG_CONTEXT_BEGIN: '+('Detalhe contextual preservado sem instrução operacional. '.repeat(800))+' LONG_CONTEXT_END_CONFIRMED';
 lastMessage=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,content,status,created_at) VALUES(?,'inbound','contact',?,'received','2026-11-02T00:00:00Z')",[conversation,longText]).lastInsertRowid);
 const sibling=Number(run("INSERT INTO conversations(contact_id,mode) VALUES(?,'human')",[contact]).lastInsertRowid);
 run("INSERT INTO tasks(company_id,conversation_id,deal_id,title,status,due_at,type) VALUES(?,?,?,'TASK_CONTEXT_PENDING','pending','2099-01-01T00:00:00Z','call')",[a.id,sibling,deal]);
 const foreignContact=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(?,'Foreign synthetic contact','5511999990022')",[b.id]).lastInsertRowid),foreignConversation=Number(run("INSERT INTO conversations(contact_id,mode) VALUES(?,'human')",[foreignContact]).lastInsertRowid);
 run("INSERT INTO messages(conversation_id,direction,sender_type,content,status) VALUES(?,'inbound','contact','FOREIGN_COMPANY_FORBIDDEN_MARKER','received')",[foreignConversation]);
 const snapshot=()=>createHash('sha256').update(JSON.stringify({messages:all('SELECT id,direction,sender_type,content,status FROM messages ORDER BY id'),tasks:all('SELECT * FROM tasks ORDER BY id'),deals:all('SELECT * FROM deals ORDER BY id'),config:all('SELECT * FROM company_agent_config ORDER BY company_id'),conversation:get('SELECT id,assigned_to,mode,status,next_action FROM conversations WHERE id=?',[conversation])})).digest('hex');
 const before=snapshot(),callsBefore=modelCalls.length,entered=Promise.withResolvers(),gate=Promise.withResolvers();let first=true;
 modelBehavior=async body=>{const data=JSON.parse(body.messages.filter(item=>item.role==='user').at(-1).content);if(first){first=false;entered.resolve();await gate.promise;}const ids=data.messages.map(message=>message.id);return Response.json({choices:[{message:{content:JSON.stringify({summary:'Contexto acumulado de uma necessidade comercial confirmada; ainda há acompanhamento pendente.',next_action:'Revisar a tarefa pendente antes de responder ao contato.',evidence_message_ids:[...new Set(ids.slice(0,1))]})}}]});};
 const pending=request(`/api/conversations/${conversation}/summary`,{actor:own,method:'POST',body:{}});const bounded=async promise=>{let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('summary model held the CRM request lock')),5000);})]);}finally{clearTimeout(timer);}};
 try{
  await bounded(entered.promise);assert.equal((await bounded(request('/api/auth/me',{actor:own}))).status,200);gate.resolve();let result=await pending;assert.equal(result.status,200,result.data.error);
  for(let i=0;!result.data.summary_progress?.complete&&i<12;i++)result=await request(`/api/conversations/${conversation}/summary`,{actor:own,method:'POST',body:{resume:true}});
  assert.equal(result.status,200,result.data.error);assert.equal(result.data.summary_method,'model');assert.equal(result.data.summary_progress?.complete,true);assert.equal(result.data.summary_progress.total_messages,151);assert.equal(result.data.summary_progress.processed_messages,151);
  const transcript=JSON.stringify(modelCalls.slice(callsBefore));for(const marker of ['EARLY_CONTEXT_CONFIRMED','LONG_CONTEXT_BEGIN','LONG_CONTEXT_END_CONFIRMED','TASK_CONTEXT_PENDING'])assert.ok(transcript.includes(marker),'missing contextual evidence: '+marker);assert.ok(!transcript.includes('FOREIGN_COMPANY_FORBIDDEN_MARKER'));
  const batches=modelCalls.slice(callsBefore).map(body=>JSON.parse(body.messages.filter(item=>item.role==='user').at(-1).content));assert.ok(batches.some(batch=>batch.messages.some(message=>message.id===firstMessage)));assert.ok(batches.some(batch=>batch.messages.some(message=>message.id===lastMessage&&message.continues===true)),'long messages require resumable segmentation');
  assert.equal(snapshot(),before,'summary generation must not send, create tasks, move deals, enable AI or replace operational handoff state');
  assert.equal(get('SELECT summary FROM conversations WHERE id=?',[conversation]).summary,result.data.summary);
  const count=modelCalls.length;await call(other,'POST',`/api/conversations/${conversation}/summary`,{},404);assert.equal(modelCalls.length,count);
  run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",[`company-role-permissions:${a.id}`,JSON.stringify({roles:{agent:{'conversations.edit':false}}})]);await call(attendant,'POST',`/api/conversations/${conversation}/summary`,{},403);assert.equal(modelCalls.length,count);
 }finally{gate.resolve();await pending.catch(()=>{});modelBehavior=null;}
});

test('the owner manages a private-name colleague globally without gaining or removing private company access',async()=>{
 const principal=await signed(owner),operator=await signed(support),beforeMemberships=membershipSnapshot(daniel.id),callsBefore=modelCalls.length;
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(?,'Private synthetic record','5511999990033')",[privateCompany.id]).lastInsertRowid);
 const privateConversation=Number(run("INSERT INTO conversations(contact_id,mode) VALUES(?,'human')",[contact]).lastInsertRowid);
 run("INSERT INTO messages(conversation_id,direction,sender_type,content,status) VALUES(?,'inbound','contact','Private synthetic evidence retained','received')",[privateConversation]);
 const beforePrivate=JSON.stringify({contact:get('SELECT * FROM contacts WHERE id=?',[contact]),messages:all('SELECT * FROM messages WHERE conversation_id=?',[privateConversation])});
 const listed=(await call(principal,'GET','/api/platform/users')).find(user=>user.id===daniel.id);
 assert.equal(listed.can_edit_identity,true);assert.equal(listed.can_set_password,true);assert.equal(listed.can_edit_email,true);assert.equal(listed.can_edit_role,false);assert.equal(listed.can_delete,true);assert.equal(listed.company_id,null);assert.equal(listed.company_name,null);assert.deepEqual(listed.memberships,[]);
 for(const method of ['PATCH','DELETE'])await call(operator,method,`/api/platform/users/${daniel.id}`,method==='PATCH'?{name:'Unauthorized staff edit',email:'unauthorized-private-rename@refinements.test'}:undefined,403);
 const priorGlobal=await signed(daniel,password,{company:null}),priorPrivate=await signed(daniel,password,{company:privateCompany}),newPassword='ReplacementPrivateFixture!2026',newEmail='renamed-private-colleague@refinements.test',renamedDaniel={...daniel,email:newEmail};
 const edited=await call(principal,'PATCH',`/api/platform/users/${daniel.id}`,{name:'Updated private-name global colleague',email:' Renamed-Private-Colleague@Refinements.Test ',password:newPassword});assert.equal(edited.email,newEmail);assert.notEqual(edited.reauthenticate_required,true);assert.equal((await request('/api/auth/me',{actor:principal})).status,200);assert.equal(edited.name,'Updated private-name global colleague');assert.equal(edited.company_id,null);assert.deepEqual(edited.memberships,[]);assert.equal('password_hash'in edited,false);assert.equal(JSON.stringify(edited).includes(newPassword),false);
 assert.equal((await request('/api/auth/me',{actor:priorGlobal})).status,401);assert.equal((await request('/api/auth/me',{actor:priorPrivate})).status,401);
 assert.deepEqual(membershipSnapshot(daniel.id),beforeMemberships);assert.equal((await request('/api/auth/login',{method:'POST',body:{email:daniel.email,password:newPassword}})).status,401);
 await call(principal,'POST',`/api/platform/companies/${privateCompany.id}/activate`,{},403);
 const currentGlobal=await signed(renamedDaniel,newPassword,{company:null}),currentPrivate=await signed(renamedDaniel,newPassword,{company:privateCompany});
 await call(principal,'PATCH',`/api/platform/users/${daniel.id}`,{is_active:false});
 assert.equal(get('SELECT is_master,is_active FROM users WHERE id=?',[daniel.id]).is_master,0);assert.equal(get('SELECT is_active FROM users WHERE id=?',[daniel.id]).is_active,1);assert.equal((await request('/api/auth/me',{actor:currentGlobal})).status,401);assert.equal((await request('/api/auth/me',{actor:currentPrivate})).status,401);
 const disabled=(await call(principal,'GET','/api/platform/users')).find(user=>user.id===daniel.id);assert.equal(disabled.is_platform_staff,true);assert.equal(disabled.platform_access_disabled,true);assert.deepEqual(disabled.memberships,[]);
 const privateAfterDisable=await signed(renamedDaniel,newPassword,{company:privateCompany});assert.equal((await request('/api/auth/me',{actor:privateAfterDisable})).status,200);await call(privateAfterDisable,'GET','/api/platform/users',undefined,403,{platform:true});
 await call(principal,'PATCH',`/api/platform/users/${daniel.id}`,{is_active:true});assert.equal(get('SELECT is_master FROM users WHERE id=?',[daniel.id]).is_master,1);
 const reactivated=await signed(renamedDaniel,newPassword,{company:null});
 const removed=await call(principal,'DELETE',`/api/platform/users/${daniel.id}`);assert.equal(removed.preserved_company_access,true);assert.equal(get('SELECT is_master FROM users WHERE id=?',[daniel.id]).is_master,0);assert.equal((await request('/api/auth/me',{actor:reactivated})).status,401);
 assert.deepEqual(membershipSnapshot(daniel.id),beforeMemberships);assert.equal(JSON.stringify({contact:get('SELECT * FROM contacts WHERE id=?',[contact]),messages:all('SELECT * FROM messages WHERE conversation_id=?',[privateConversation])}),beforePrivate);
 assert.equal((await signed(renamedDaniel,newPassword,{company:privateCompany})).id,daniel.id);
 await call(principal,'POST',`/api/platform/companies/${privateCompany.id}/activate`,{},403);assert.equal(modelCalls.length,callsBefore);
});

test('the primary owner may change their own email, name and password while retaining stable protected authority',async()=>{
 const principal=await signed(owner),second=await signed(owner),operator=await signed(support),before=get('SELECT email,is_active,is_master FROM users WHERE id=?',[owner.id]);
 const row=(await call(principal,'GET','/api/platform/users')).find(user=>user.id===owner.id);assert.equal(row.can_edit_identity,true);assert.equal(row.can_set_password,true);assert.equal(row.can_edit_email,true);assert.equal(row.can_manage_access,false);assert.equal(row.can_delete,false);
 for(const input of [{is_active:false},{role:'agent',company_id:a.id}]){
  const result=await request(`/api/platform/users/${owner.id}`,{actor:principal,method:'PATCH',body:input});assert.ok([400,403,409].includes(result.status),'protected access mutation must be rejected');
 }
 await call(principal,'DELETE',`/api/platform/users/${owner.id}`,undefined,403);await call(operator,'PATCH',`/api/platform/users/${owner.id}`,{email:'unauthorized-owner@refinements.test',password:'ForbiddenReset!2026'},403);
 const newPassword='ReplacementOwnerFixture!2026',newEmail='renamed-primary-owner@refinements.test',renamedOwner={...owner,email:newEmail};
 const result=await call(principal,'PATCH',`/api/platform/users/${owner.id}`,{name:'Updated primary owner',email:' Renamed-Primary-Owner@Refinements.Test ',password:newPassword});assert.equal(result.id,owner.id);assert.equal(result.name,'Updated primary owner');assert.equal(result.email,newEmail);assert.equal(result.reauthenticate_required,true);assert.equal(result.is_general_admin,true);assert.equal(result.can_manage_access,false);assert.equal(result.can_delete,false);assert.equal('password_hash'in result,false);assert.equal(JSON.stringify(result).includes(newPassword),false);assert.deepEqual({...get('SELECT email,is_active,is_master FROM users WHERE id=?',[owner.id])},{...before,email:newEmail});
 assert.equal((await request('/api/auth/me',{actor:principal})).status,401);assert.equal((await request('/api/auth/me',{actor:second})).status,401);
 for(const [email,pw]of [[owner.email,password],[owner.email,newPassword],[newEmail,password]])assert.equal((await request('/api/auth/login',{method:'POST',body:{email,password:pw}})).status,401);
 const renewed=await signed(renamedOwner,newPassword);assert.equal((await request('/api/auth/me',{actor:renewed})).status,200);assert.equal((await call(renewed,'GET','/api/platform/workspace')).platform.is_owner,true);
 const passwordHash=get('SELECT password_hash FROM users WHERE id=?',[owner.id]).password_hash;
 const unchanged=await call(renewed,'PATCH',`/api/platform/users/${owner.id}`,{name:'Updated primary owner',email:' RENAMED-PRIMARY-OWNER@REFINEMENTS.TEST ',password:''});assert.notEqual(unchanged.reauthenticate_required,true);assert.equal(get('SELECT password_hash FROM users WHERE id=?',[owner.id]).password_hash,passwordHash);assert.equal((await request('/api/auth/me',{actor:renewed})).status,200);
});
