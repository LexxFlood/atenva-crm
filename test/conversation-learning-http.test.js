import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const folder=mkdtempSync(join(tmpdir(),'conversation-learning-http-'));
Object.assign(process.env,{DATABASE_PATH:join(folder,'fixture.sqlite'),NODE_ENV:'test',VERCEL:'1',SESSION_SECRET:'synthetic-learning-http-session',ADMIN_EMAIL:'principal@learning-http.test',ADMIN_PASSWORD:'LearningHttp!2026',PLATFORM_PRIMARY_ADMIN_EMAIL:'principal@learning-http.test',BOOTSTRAP_MASTER_EMAILS:'',WHATSAPP_SIMULATE:'true',TRUST_PROXY:'true',ATENVA_SNAPSHOT_PROVIDER:'',ORACLE_SNAPSHOT_URL:'',ORACLE_SNAPSHOT_KEY:'',SUPABASE_DELTA_URL:'',SUPABASE_SNAPSHOT_URL:'',SNAPSHOT_SYNC_KEY:'',SUPABASE_ANON_KEY:'',AI_API_URL:'https://model.learning-http.test/v1/chat/completions',AI_API_KEY:'synthetic-learning-http-key',AI_MODEL:'synthetic-model'});
delete process.env.AI_GATEWAY_API_KEY;delete process.env.VERCEL_OIDC_TOKEN;
const nativeFetch=globalThis.fetch;
let providerCalls=0,provider=null;
const answer=()=>Response.json({choices:[{message:{content:JSON.stringify({patterns:[{topic:'Orientação comercial',pattern:'O atendimento humano esclarece a necessidade antes de apresentar alternativas.'}]})}}]});
globalThis.fetch=async(input,options)=>{assert.equal(String(input),process.env.AI_API_URL,'No external provider calls are permitted');assert.equal(options.method,'POST');providerCalls++;return provider?provider(input,options):answer();};
const {default:handler}=await import('../server.js');
const {run,get,all,closeDatabase}=await import('../src/db.js');
const {hashPassword}=await import('../src/auth.js');
const {processConversationLearningJobs}=await import('../src/conversation-learning-worker.js');
const server=createServer(handler);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;process.env.PUBLIC_URL=base;
after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));globalThis.fetch=nativeFetch;closeDatabase();rmSync(folder,{recursive:true,force:true});});
const password='LearningHttp!2026';let serial=0;
function fixture(role='manager'){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Learning HTTP',?,'active')",[`learning-http-${++serial}`]).lastInsertRowid),slug=get('SELECT slug FROM company_profiles WHERE id=?',[company]).slug;
 const owner=Number(run('INSERT INTO users(name,email,password_hash,role,is_active,active_company_id) VALUES(?,?,?,?,1,?)',[`Learning owner ${serial}`,`learning-http-${serial}@example.test`,hashPassword(password),role,company]).lastInsertRowid),email=get('SELECT email FROM users WHERE id=?',[owner]).email;
 run('INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,?,1)',[company,owner,role]);
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(?,'Pessoa Exemplar',?)",[company,`learning-http-contact-${serial}`]).lastInsertRowid),conversation=Number(run("INSERT INTO conversations(contact_id,mode) VALUES(?,'human')",[contact]).lastInsertRowid);
 run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,status) VALUES(?,'outbound','human','text','Antes da proposta esclarecemos o objetivo e a necessidade.','sent')",[conversation]);
 return {company,slug,owner,email,conversation};
}
async function request(path,{method='GET',body,actor,csrf=actor?.csrfToken,company=actor?.slug}={}){
 const headers={origin:base,'content-type':'application/json','x-forwarded-for':'192.0.2.70'};
 if(actor)headers.cookie=actor.cookie;if(csrf)headers['x-csrf-token']=csrf;if(company)headers['x-atenva-company']=company;
 const response=await nativeFetch(base+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});
 return {status:response.status,data:await response.json(),headers:response.headers};
}
async function signed(f){const response=await request('/api/auth/login',{method:'POST',body:{email:f.email,password,company_slug:f.slug}});assert.equal(response.status,200);assert.equal(response.data.user.companyId,f.company);return {...f,csrfToken:response.data.csrfToken,cookie:response.headers.get('set-cookie').split(';')[0]};}
async function call(actor,method,path,body,status=200){const response=await request(path,{actor,method,body});assert.equal(response.status,status,`${path}: ${response.data.error||response.status}`);return response.data;}
const deferred=()=>{let resolve;const promise=new Promise(yes=>{resolve=yes;});return {promise,resolve};};

test('authenticated HTTP start/status/process publishes company knowledge while a delayed model leaves contacts readable and sends nothing',async()=>{
 const actor=await signed(fixture()),beforeMessages=get('SELECT COUNT(*) AS n FROM messages').n,beforeRules=get('SELECT COUNT(*) AS n FROM agent_learning_rules').n;
 const started=await call(actor,'POST','/api/knowledge/conversation-learning',{});assert.equal(started.status,'queued');assert.equal((await call(actor,'GET','/api/knowledge/conversation-learning')).job.id,started.id);
 const entered=deferred(),release=deferred();provider=async()=>{entered.resolve();await release.promise;return answer();};
 try{
  const process=call(actor,'POST',`/api/knowledge/conversation-learning/${started.id}/process`,{});await entered.promise;
  const contacts=await request('/api/contacts',{actor});assert.equal(contacts.status,200,'A model request must not hold the synchronized database reader/writer');
  release.resolve();const processed=await process;assert.equal(processed.completed,1);assert.equal(processed.job.status,'completed');assert.equal(processed.job.processed_messages,1);
  const documents=await call(actor,'GET','/api/knowledge');const learned=documents.find(document=>document.id===processed.job.document_id);assert.ok(learned);assert.equal(learned.company_id,actor.company);assert.equal(learned.is_authoritative,0);assert.equal(learned.priority,10);
  assert.equal(get('SELECT COUNT(*) AS n FROM messages').n,beforeMessages);assert.equal(get('SELECT COUNT(*) AS n FROM agent_learning_rules').n,beforeRules);assert.equal(get('SELECT mode FROM conversations WHERE id=?',[actor.conversation]).mode,'human');
 }finally{release.resolve();provider=null;}
});

test('real learning routes reject missing CSRF, attendant privileges, foreign jobs and inactive creator membership',async()=>{
 const actor=await signed(fixture()),foreign=await signed(fixture()),agent=await signed(fixture('agent'));
 const before=providerCalls;
 assert.equal((await request('/api/knowledge/conversation-learning',{method:'POST',body:{},actor,csrf:'wrong'})).status,403);
 await call(agent,'POST','/api/knowledge/conversation-learning',{},403);
 const started=await call(actor,'POST','/api/knowledge/conversation-learning',{});
 await call(foreign,'POST',`/api/knowledge/conversation-learning/${started.id}/process`,{},404);
 assert.equal((await request(`/api/knowledge/conversation-learning/${started.id}/process`,{method:'POST',body:{},actor,csrf:'wrong'})).status,403);
 run('UPDATE user_company_memberships SET is_active=0 WHERE company_id=? AND user_id=?',[actor.company,actor.owner]);
 const denied=await request(`/api/knowledge/conversation-learning/${started.id}/process`,{method:'POST',body:{},actor});assert.ok([401,403].includes(denied.status));assert.equal(providerCalls,before);
 assert.equal(get('SELECT cursor_message_id FROM conversation_learning_jobs WHERE id=?',[started.id]).cursor_message_id,0);
});

test('a currently authorized administrator explicitly resumes a former creator job without rewriting its creator or letting cron retry it',async()=>{
 const original=await signed(fixture()),started=await call(original,'POST','/api/knowledge/conversation-learning',{});
 run('UPDATE user_company_memberships SET is_active=0 WHERE company_id=? AND user_id=?',[original.company,original.owner]);
 const blocked=await processConversationLearningJobs({companyId:original.company,jobId:started.id,read:async fn=>fn(),write:async fn=>fn()});assert.equal(blocked.failed,1);
 const id=Number(run("INSERT INTO users(name,email,password_hash,role,is_active,active_company_id) VALUES('Replacement administrator',?,?,'admin',1,?)",[`replacement-learning-${++serial}@example.test`,hashPassword(password),original.company]).lastInsertRowid);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'admin',1)",[original.company,id]);
 const replacement=await signed({...original,owner:id,email:get('SELECT email FROM users WHERE id=?',[id]).email});
 const completed=await call(replacement,'POST',`/api/knowledge/conversation-learning/${started.id}/process`,{});assert.equal(completed.job.status,'completed');assert.equal(get('SELECT created_by FROM conversation_learning_jobs WHERE id=?',[started.id]).created_by,original.owner);
 assert.equal(all('SELECT id FROM knowledge_documents WHERE company_id=?',[original.company]).length,1);
});
