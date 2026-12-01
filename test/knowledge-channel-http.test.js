import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCipheriv,createHash,randomBytes} from 'node:crypto';

const folder=mkdtempSync(join(tmpdir(),'knowledge-channel-http-'));
for(const key of Object.keys(process.env))if(/^(ORACLE_|SUPABASE_|SNAPSHOT_|AI_|WHATSAPP_)/.test(key)||key==='ATENVA_SNAPSHOT_PROVIDER'||key==='VERCEL_OIDC_TOKEN')delete process.env[key];
Object.assign(process.env,{DATABASE_PATH:join(folder,'db'),NODE_ENV:'test',VERCEL:'1',SESSION_SECRET:'synthetic-knowledge-channel-http',ADMIN_EMAIL:'principal@knowledge-channel-http.test',ADMIN_PASSWORD:'KnowledgeChannel!2026',PLATFORM_PRIMARY_ADMIN_EMAIL:'principal@knowledge-channel-http.test',BOOTSTRAP_MASTER_EMAILS:'',TRUST_PROXY:'true',WHATSAPP_SIMULATE:'true',INTEGRATION_ENCRYPTION_KEY:'synthetic-knowledge-channel-http-key',AI_API_URL:'https://knowledge-channel-http.fixture.test/v1/chat/completions',AI_API_KEY:'synthetic-model-key',AI_MODEL:'fixture-model'});
const nativeFetch=globalThis.fetch;let requests=[],provider=null;
const answer=()=>Response.json({choices:[{message:{content:JSON.stringify({patterns:[{topic:'Estilo',pattern:'Explica os próximos passos com clareza e uma pergunta por vez.'}]})}}]});
globalThis.fetch=async(url,options)=>{assert.equal(String(url),process.env.AI_API_URL,'Synthetic QA must never contact a live provider');requests.push(JSON.parse(options.body));return provider?provider(url,options):answer();};
const {default:handler}=await import('../server.js');
const {run,get,closeDatabase}=await import('../src/db.js');
const {hashPassword}=await import('../src/auth.js');
const {ensureAgentChannels}=await import('../src/agent-channel-scope.js');
const server=createServer(handler);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;process.env.PUBLIC_URL=base;
after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));globalThis.fetch=nativeFetch;closeDatabase();rmSync(folder,{recursive:true,force:true});});
let serial=0;const password='KnowledgeChannel!2026';
function credentials(f,active=f.a){
 const config={activePhoneNumberId:active,phoneNumberId:active,numbers:[f.a,f.b].map(phone=>({phoneNumberId:phone,displayPhoneNumber:`+551190000${phone}`,accessToken:'synthetic-meta-token',appSecret:'synthetic-app-secret',verifyToken:'synthetic-verify',businessAccountId:'111222',connectedAt:'2026-11-01',webhooksSubscribed:true}))};
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY).digest(),iv),bytes=Buffer.concat([cipher.update(JSON.stringify(config)),cipher.final()]);
 run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[`integration:meta-whatsapp:${f.company}`,['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),bytes.toString('base64url')].join('.')]);
}
function fixture(role='manager'){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Knowledge HTTP',?,'active')",[`knowledge-channel-http-${++serial}`]).lastInsertRowid),slug=get('SELECT slug FROM company_profiles WHERE id=?',[company]).slug;
 const email=`knowledge-channel-http-${++serial}@fixture.test`,user=Number(run('INSERT INTO users(name,email,password_hash,role,is_active,active_company_id) VALUES(?,?,?,?,1,?)',['Canal administrador',email,hashPassword(password),role,company]).lastInsertRowid);
 run('INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,?,1)',[company,user,role]);
 const f={company,slug,user,email,a:String(900000+company*2),b:String(900001+company*2),ip:`192.0.2.${20+serial}`};credentials(f);ensureAgentChannels(company);return f;
}
async function request(actor,method,path,body,csrf=actor?.csrf){
 const headers={origin:base,'content-type':'application/json','x-forwarded-for':actor?.ip||'192.0.2.1'};
 if(actor?.cookie)headers.cookie=actor.cookie;if(actor?.slug)headers['x-atenva-company']=actor.slug;if(csrf)headers['x-csrf-token']=csrf;
 const response=await nativeFetch(base+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});
 return{status:response.status,data:await response.json(),headers:response.headers};
}
async function signed(f){const r=await request(f,'POST','/api/auth/login',{email:f.email,password,company_slug:f.slug});assert.equal(r.status,200,JSON.stringify(r.data));return{...f,cookie:r.headers.get('set-cookie').split(';')[0],csrf:r.data.csrfToken};}
async function call(actor,method,path,body,status=200){const r=await request(actor,method,path,body);assert.equal(r.status,status,`${method} ${path}: ${r.data.error||r.status}`);return r.data;}
const path=(name,phone)=>`/api/${name}?phone_number_id=${phone}`;
function messages(f){
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(?,'Pessoa sintética',?)",[f.company,`knowledge-http-person-${++serial}`]).lastInsertRowid),conversation=Number(run("INSERT INTO conversations(contact_id,mode) VALUES(?,'human')",[contact]).lastInsertRowid);
 for(const [phone,content,minute]of[[f.a,'ALPHA_PRIVATE_HUMAN_STYLE',0],[f.b,'BETA_PRIVATE_HUMAN_STYLE',1]])run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,status,metadata,created_at) VALUES(?,'outbound','human','text',?,'sent',?,?)",[conversation,content,JSON.stringify({phone_number_id:phone}),`2026-11-01T10:0${minute}:00Z`]);
 return conversation;
}
const deferred=()=>{let resolve;const promise=new Promise(yes=>{resolve=yes;});return{promise,resolve};};

test('authenticated knowledge routes enforce selected-number CRUD, conflicts and playbooks without global setting changes',async()=>{
 const actor=await signed(fixture()),foreign=await signed(fixture());
 run("INSERT OR IGNORE INTO company_agent_config(company_id,name,tone,objective) VALUES(?,'Nome original','Tom original','Objetivo original')",[actor.company]);
 const original={...get('SELECT * FROM company_agent_config WHERE company_id=?',[actor.company])};
 const a=await call(actor,'POST',path('knowledge',actor.a),{title:'Documento comum',category:'Geral',content:'ALPHA_PRIVATE_DOCUMENT'}),b=await call(actor,'POST',path('knowledge',actor.b),{title:'Documento comum',category:'Geral',content:'BETA_PRIVATE_DOCUMENT'});
 assert.deepEqual((await call(actor,'GET',path('knowledge',actor.a))).map(row=>row.id),[a.id]);assert.deepEqual((await call(actor,'GET',path('knowledge',actor.b))).map(row=>row.id),[b.id]);
 assert.equal((await call(actor,'GET',path('knowledge',actor.a)))[0].conflict_count,0);
 await call(actor,'PUT',path(`knowledge/${b.id}`,actor.a),{title:'Errado',content:'Não pode gravar.'},404);await call(actor,'DELETE',path(`knowledge/${b.id}`,actor.a),undefined,404);
 assert.equal(get('SELECT content FROM knowledge_documents WHERE id=?',[b.id]).content,'BETA_PRIVATE_DOCUMENT');
 await call(actor,'POST',path('knowledge',actor.a),{phone_number_id:actor.b,title:'Ambíguo',content:'Não pode gravar.'},400);await call(actor,'GET',path('knowledge',foreign.a),undefined,404);
 const body={title:'Playbook B',category:'Playbook',content:'Nome do agente: Outro nome\nTom de voz: Formal\nObjetivo principal: Outro objetivo\nMQL: 88\nSQL: 99',is_authoritative:true};
 const official=await call(actor,'POST',path('knowledge',actor.b),body);assert.equal(official.phone_number_id,actor.b);assert.deepEqual({...get('SELECT * FROM company_agent_config WHERE company_id=?',[actor.company])},original);
 credentials(actor,actor.b);ensureAgentChannels(actor.company);assert.ok((await call(actor,'GET','/api/knowledge')).some(row=>row.id===a.id));assert.ok(!(await call(actor,'GET','/api/knowledge')).some(row=>row.id===b.id));
 await call(actor,'DELETE',path(`knowledge/${b.id}`,actor.b));assert.equal(get('SELECT status FROM knowledge_documents WHERE id=?',[b.id]).status,'archived');assert.equal(get('SELECT status FROM knowledge_documents WHERE id=?',[a.id]).status,'active');
});

test('actual learning HTTP routes keep simultaneous jobs and delayed generated documents in their selected channels',async()=>{
 const actor=await signed(fixture()),foreign=await signed(fixture());messages(actor);messages(foreign);requests=[];
 const a=await call(actor,'POST',path('knowledge/conversation-learning',actor.a),{}),b=await call(actor,'POST',path('knowledge/conversation-learning',actor.b),{});
 assert.notEqual(a.id,b.id);assert.equal(a.messages_total,1);assert.equal(b.messages_total,1);assert.equal(a.phone_number_id,actor.a);assert.equal(b.phone_number_id,actor.b);
 assert.equal((await call(actor,'GET',path('knowledge/conversation-learning',actor.a))).job.id,a.id);assert.equal((await call(actor,'GET',path('knowledge/conversation-learning',actor.b))).job.id,b.id);
 const process=phone=>path(`knowledge/conversation-learning/${b.id}/process`,phone);
 await call(actor,'POST',process(actor.a),{},404);await call(foreign,'POST',path(`knowledge/conversation-learning/${b.id}/process`,foreign.a),{},404);assert.equal(requests.length,0);
 const entered=deferred(),release=deferred();provider=async()=>{entered.resolve();await release.promise;return answer();};
 try{
  const pending=call(actor,'POST',process(actor.b),{});await Promise.race([entered.promise,pending.then(()=>{throw Error('The learning request completed before reaching the selected-channel model call.');})]);
  const other=await call(actor,'GET',path('knowledge',actor.a));assert.deepEqual(other,[],'Model latency must leave ordinary reads available.');
  credentials(actor,actor.a);ensureAgentChannels(actor.company);release.resolve();const completed=await pending;
  assert.equal(completed.completed,1);assert.equal(completed.job.phone_number_id,actor.b);assert.ok(completed.job.document_id);
  assert.ok(JSON.stringify(requests).includes('BETA_PRIVATE_HUMAN_STYLE'));assert.ok(!JSON.stringify(requests).includes('ALPHA_PRIVATE_HUMAN_STYLE'));
  assert.deepEqual(await call(actor,'GET',path('knowledge',actor.a)),[]);assert.equal((await call(actor,'GET',path('knowledge',actor.b)))[0].id,completed.job.document_id);
  assert.equal((await call(actor,'GET',path('knowledge/conversation-learning',actor.a))).job.status,'queued');assert.equal((await call(actor,'GET',path('knowledge/conversation-learning',actor.a))).job.processed_messages,0);
 }finally{release.resolve();provider=null;}
});

test('phone selectors never bypass CSRF, organization membership or attendant write restrictions',async()=>{
 const actor=await signed(fixture()),attendant=await signed(fixture('agent'));messages(actor);requests=[];
 const missing=await request(actor,'POST',path('knowledge',actor.b),{title:'Não autorizado',content:'Não deve salvar.'},'wrong');assert.equal(missing.status,403);
 await call(attendant,'POST',path('knowledge',attendant.b),{title:'Não autorizado',content:'Não deve salvar.'},403);
 await call(attendant,'POST',path('knowledge/conversation-learning',attendant.b),{},403);
 const job=await call(actor,'POST',path('knowledge/conversation-learning',actor.b),{});
 run('UPDATE user_company_memberships SET is_active=0 WHERE company_id=? AND user_id=?',[actor.company,actor.user]);
 const denied=await request(actor,'POST',path(`knowledge/conversation-learning/${job.id}/process`,actor.b),{});assert.ok([401,403].includes(denied.status));assert.equal(requests.length,0);assert.equal(get('SELECT processed_messages FROM conversation_learning_jobs WHERE id=?',[job.id]).processed_messages,0);
});
