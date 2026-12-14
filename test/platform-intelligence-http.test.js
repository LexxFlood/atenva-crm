import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const folder=mkdtempSync(join(tmpdir(),'platform-intelligence-http-'));
for(const name of Object.keys(process.env))if(/^(ORACLE_|SUPABASE_|SNAPSHOT_|META_|WHATSAPP_|AI_)/.test(name))delete process.env[name];
Object.assign(process.env,{DATABASE_PATH:join(folder,'fixture.sqlite'),NODE_ENV:'test',VERCEL:'1',SESSION_SECRET:'synthetic-platform-intelligence-session',ADMIN_EMAIL:'primary@intelligence-http.test',ADMIN_PASSWORD:'IntelligenceHttp!2026',PLATFORM_PRIMARY_ADMIN_EMAIL:'primary@intelligence-http.test',BOOTSTRAP_MASTER_EMAILS:'',ATENVA_SNAPSHOT_PROVIDER:'',WHATSAPP_SIMULATE:'true',RESEND_API_KEY:'',TRUST_PROXY:'true',AI_API_URL:'https://model.intelligence-http.test/v1/chat/completions',AI_API_KEY:'synthetic-intelligence-key',AI_MODEL:'synthetic-intelligence-model'});
delete process.env.VERCEL_OIDC_TOKEN;
const nativeFetch=globalThis.fetch,originalError=console.error;let serial=0,providerCalls=0,provider=null;
const answer=value=>Response.json({choices:[{message:{content:JSON.stringify(value)}}]});
globalThis.fetch=async(input,options)=>{
 assert.equal(String(input),process.env.AI_API_URL,'Only the synthetic model is permitted; messages and external services are forbidden');
 providerCalls++;const body=JSON.parse(options.body),evidence=JSON.parse(body.messages.at(-1).content);
 if(provider)return provider(evidence,body);
 if(evidence.type==='conversation_summary_evidence')return answer({summary:'A pessoa procurou orientação sobre o serviço e aguarda avaliação da equipe.',next_action:'Esclarecer a necessidade e combinar a próxima etapa.',evidence_message_ids:[evidence.messages[0].id]});
 assert.equal(evidence.type,'channel_attribution_evidence');const message=evidence.messages.find(row=>row.direction==='inbound'&&row.text.includes('anúncio do Google'));
 return answer({source_id:evidence.sources.find(row=>row.code==='google_ads').id,confidence:.97,evidence:[{message_id:message.id,quote:'Vi o anúncio do Google e quero saber mais.'}],reason:'A pessoa informou explicitamente o canal de chegada.'});
};
console.error=(error,...rest)=>{if(error?.statusCode>=400&&error.statusCode<500)return;originalError(error,...rest);};
const {run,get,all,ensureCompanyPipelines,closeDatabase}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {hashPassword}=await import('../src/auth.js');
const {companyAgentConfig}=await import('../src/agent.js');
const {sourceByCode}=await import('../src/lead-sources.js');
const {default:handler}=await import('../server.js');
const tasks=new Set(),server=createServer((request,response)=>{const task=Promise.resolve(handler(request,response));tasks.add(task);task.finally(()=>tasks.delete(task)).catch(()=>{});});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;process.env.PUBLIC_URL=base;
const password='IntelligenceHttp!2026';
function company(label){const slug='intelligence-http-'+label,id=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",['Intelligence '+label,slug]).lastInsertRowid);ensureCompanyPipelines(id);companyAgentConfig(id);return{id,slug};}
function user(company,role='admin'){const email=`intelligence-${++serial}@example.test`,id=Number(run('INSERT INTO users(name,email,password_hash,role,is_active,active_company_id) VALUES(?,?,?,?,1,?)',[`Intelligence person ${serial}`,email,hashPassword(password),role,company.id]).lastInsertRowid);run('INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,?,1)',[company.id,id,role==='admin'?'owner':role]);return{id,email,company};}
const aurora=company('aurora'),boreal=company('boreal'),owner=user(aurora),manager=user(aurora,'manager'),attendant=user(aurora,'agent'),foreign=user(boreal);
async function request(path,{actor,method='GET',body,csrf=true}={}){const response=await nativeFetch(base+path,{method,headers:{origin:base,'content-type':'application/json','x-forwarded-for':'192.0.2.'+(++serial%230+1),...(actor?{cookie:actor.cookie,'x-atenva-company':actor.company.slug,...(csrf?{'x-csrf-token':actor.csrfToken}:{})}:{} )},...(body===undefined?{}:{body:JSON.stringify(body)})});return{status:response.status,data:await response.json(),headers:response.headers};}
async function signed(person){const response=await request('/api/auth/login',{method:'POST',body:{email:person.email,password,company_slug:person.company.slug}});assert.equal(response.status,200);return{...person,cookie:response.headers.get('set-cookie').split(';')[0],csrfToken:response.data.csrfToken};}
let actorsPromise;const actors=()=>actorsPromise||=Promise.all([owner,manager,attendant,foreign].map(signed)).then(([owner,manager,attendant,foreign])=>({owner,manager,attendant,foreign}));
async function call(actor,method,path,body,status=200,options={}){const response=await request(path,{actor,method,body,...options});assert.equal(response.status,status,`${method} ${path}: ${response.data.error||response.status}`);return response.data;}
const configBody=value=>({revision:value.revision,conversation_summary:{...value.conversation_summary},channel_attribution:{...value.channel_attribution}});
async function configure(actor,change){const config=await call(actor,'GET','/api/company/intelligence');return call(actor,'PUT','/api/company/intelligence',change(configBody(config)));}
function conversation(company=aurora,{type='lead',status='open',source='whatsapp',manual=false,name}={}){
 const contact=Number(run('INSERT INTO contacts(company_id,name,phone,commercial_type,source,consent_status) VALUES(?,?,?,?,?,?)',[company.id,name||`Intelligence contact ${++serial}`,'+55119'+String(++serial).padStart(8,'0'),type,source,'granted']).lastInsertRowid),pipeline=get("SELECT id FROM pipelines WHERE company_id=? AND kind=? ORDER BY id LIMIT 1",[company.id,type==='customer'?'customers':'sales']).id,stage=get('SELECT id FROM pipeline_stages WHERE pipeline_id=? ORDER BY local_position,id LIMIT 1',[pipeline]).id;
 const conversation=Number(run("INSERT INTO conversations(contact_id,mode,status,customer_window_until) VALUES(?,'human','open','2099-01-01')",[contact]).lastInsertRowid),deal=Number(run('INSERT INTO deals(contact_id,stage_id,title,status,lead_source_id,lead_source_manual,commercial_excluded) VALUES(?,?,?,?,?,?,?)',[contact,stage,'Commercial title '+serial,status,sourceByCode(company.id,source).id,manual?1:0,type==='lead'?0:1]).lastInsertRowid);
 const message=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,status) VALUES(?,'inbound','contact','text','Vi o anúncio do Google e quero saber mais.','received')",[conversation]).lastInsertRowid);
 return{company,contact,conversation,deal,pipeline,message};
}
function operational(f){return{contact:get('SELECT * FROM contacts WHERE id=?',[f.contact]),deal:get('SELECT * FROM deals WHERE id=?',[f.deal]),conversation:get('SELECT * FROM conversations WHERE id=?',[f.conversation]),messages:all('SELECT * FROM messages WHERE conversation_id=?',[f.conversation])};}
const deferred=()=>{let resolve;const promise=new Promise(yes=>{resolve=yes;});return{promise,resolve};};
after(async()=>{provider=null;server.closeAllConnections();await Promise.allSettled([...tasks]);await new Promise(resolve=>server.close(resolve));globalThis.fetch=nativeFetch;console.error=originalError;closeDatabase();rmSync(folder,{recursive:true,force:true});});

test('intelligence HTTP configuration is organization scoped, revision protected and independent of the conversation agent',async()=>{
 const s=await actors(),initial=await call(s.owner,'GET','/api/company/intelligence'),beforeAgent=get('SELECT * FROM company_agent_config WHERE company_id=?',[aurora.id]);
 assert.equal(initial.company_id,aurora.id);assert.equal(initial.conversation_summary.enabled,true);assert.equal(initial.channel_attribution.enabled,false);assert.equal(initial.capabilities.edit,true);
 const body=configBody(initial);body.conversation_summary.detail='brief';body.conversation_summary.focus='Priorize a necessidade e o próximo passo.';body.channel_attribution.enabled=true;
 await call(s.owner,'PUT','/api/company/intelligence',body,403,{csrf:false});
 const saved=await call(s.owner,'PUT','/api/company/intelligence',body);assert.equal(saved.revision,initial.revision+1);assert.equal(saved.conversation_summary.detail,'brief');
 await call(s.owner,'PUT','/api/company/intelligence',body,409);assert.equal((await call(s.foreign,'GET','/api/company/intelligence')).channel_attribution.enabled,false);
 assert.deepEqual(get('SELECT * FROM company_agent_config WHERE company_id=?',[aurora.id]),beforeAgent);
 const invalid=configBody(saved);invalid.channel_attribution.min_confidence=.3;await call(s.owner,'PUT','/api/company/intelligence',invalid,400);assert.equal((await call(s.owner,'GET','/api/company/intelligence')).revision,saved.revision);
 const policy=await call(s.owner,'GET','/api/company/role-permissions');policy.roles.agent['account.view']=true;await call(s.owner,'PUT','/api/company/role-permissions',policy);
 const readonly=await call(s.attendant,'GET','/api/company/intelligence');assert.equal(readonly.capabilities.edit,false);await call(s.attendant,'PUT','/api/company/intelligence',configBody(readonly),403);
 const grant=await call(s.owner,'GET','/api/company/role-permissions');assert.ok(Object.hasOwn(grant.roles.manager,'account.intelligence.manage'));grant.roles.manager['account.intelligence.manage']=true;await call(s.owner,'PUT','/api/company/role-permissions',grant);assert.equal((await call(s.manager,'GET','/api/company/intelligence')).capabilities.edit,true);const managerSaved=await configure(s.manager,c=>({...c,conversation_summary:{...c.conversation_summary,focus:'Orientação delegada ao gestor.'}}));const revoke=await call(s.owner,'GET','/api/company/role-permissions');revoke.roles.manager['account.intelligence.manage']=false;await call(s.owner,'PUT','/api/company/role-permissions',revoke);await call(s.manager,'PUT','/api/company/intelligence',configBody(managerSaved),403);assert.equal((await call(s.manager,'GET','/api/company/intelligence')).capabilities.edit,false);
});

test('disabling summaries gates model work and hides the old summary without changing the chat agent or operational data',async()=>{
 const s=await actors(),f=conversation(),agentBefore=get('SELECT * FROM company_agent_config WHERE company_id=?',[aurora.id]);
 const summarized=await call(s.owner,'POST',`/api/conversations/${f.conversation}/summary`,{});assert.match(summarized.grounded_summary,/orientação/);const before=operational(f),calls=providerCalls;
 await configure(s.owner,c=>({...c,conversation_summary:{...c.conversation_summary,enabled:false}}));
 const current=await call(s.owner,'GET',`/api/conversations/${f.conversation}?message_limit=1`);assert.equal(current.summary_enabled,false);assert.equal(current.grounded_summary,'');await call(s.owner,'POST',`/api/conversations/${f.conversation}/summary`,{},409);assert.equal(providerCalls,calls);
 assert.deepEqual(operational(f),before);assert.deepEqual(get('SELECT * FROM company_agent_config WHERE company_id=?',[aurora.id]),agentBefore);
 await configure(s.owner,c=>({...c,conversation_summary:{...c.conversation_summary,enabled:true}}));assert.equal((await call(s.owner,'GET',`/api/conversations/${f.conversation}?message_limit=1`)).summary_enabled,true);
});

test('base activations expose only explicit customers even when excluded types have won historical deals',async()=>{
 const s=await actors(),eligible=[conversation(aurora,{type:'customer',name:'Eligible customer without a win'}),conversation(aurora,{type:'customer',status:'won',name:'Eligible customer with a win'})],excluded=['lead','prospect','staff','partner','other'].map(type=>conversation(aurora,{type,status:'won',name:'Excluded '+type})),remote=conversation(boreal,{type:'customer'});
 for(const f of [...eligible,...excluded].filter(f=>get('SELECT commercial_type FROM contacts WHERE id=?',[f.contact]).commercial_type!=='lead'))assert.equal(get('SELECT id FROM approved_deals WHERE id=?',[f.deal]),undefined,'Activation history must remain excluded from commercial cards and metrics');
 for(const path of ['/api/automations/overview?offset=0&segment=all','/api/relationships']){const response=await call(s.owner,'GET',path),overview=response.overview||response,ids=overview.contacts.map(row=>row.id);for(const f of eligible)assert.ok(ids.includes(f.contact));for(const f of [...excluded,remote])assert.ok(!ids.includes(f.contact));assert.equal(overview.summary.total,eligible.length);}
});

test('a disabled channel feature cancels an in-flight model result while leaving records readable and sending no messages',async()=>{
 const s=await actors(),f=conversation(),{queueChannelIntelligence}=await import('../src/channel-intelligence.js'),{processChannelIntelligence}=await import('../src/channel-intelligence-worker.js');
 await configure(s.owner,c=>({...c,channel_attribution:{...c.channel_attribution,enabled:true}}));queueChannelIntelligence(aurora.id,f.conversation);const before=operational(f),entered=deferred(),release=deferred();
 provider=async evidence=>{entered.resolve();await release.promise;return answer({source_id:evidence.sources.find(row=>row.code==='google_ads').id,confidence:.97,evidence:[{message_id:f.message,quote:'Vi o anúncio do Google e quero saber mais.'}],reason:'Canal informado pelo contato.'});};
 try{const processing=processChannelIntelligence({companyId:aurora.id,conversationId:f.conversation,read:async fn=>fn(),write:async fn=>fn(),maxBatches:2});await entered.promise;const current=await request('/api/contacts',{actor:s.owner});assert.equal(current.status,200);await configure(s.owner,c=>({...c,channel_attribution:{...c.channel_attribution,enabled:false}}));release.resolve();await processing;assert.deepEqual(operational(f),before);}finally{release.resolve();provider=null;}
});

test('channel attribution applies valid own-company evidence, but preserves manual choices and rejects foreign sources',async()=>{
 const s=await actors(),{queueChannelIntelligence}=await import('../src/channel-intelligence.js'),{processChannelIntelligence}=await import('../src/channel-intelligence-worker.js'),worker=f=>processChannelIntelligence({companyId:f.company.id,conversationId:f.conversation,read:async fn=>fn(),write:async fn=>fn(),maxBatches:2});
 await configure(s.owner,c=>({...c,channel_attribution:{...c.channel_attribution,enabled:true}}));const f=conversation(),manual=conversation(aurora,{manual:true,source:'instagram'}),foreignCopy=conversation(boreal),foreignBefore=operational(foreignCopy),messages=get('SELECT count(*) n FROM messages').n;
 queueChannelIntelligence(aurora.id,f.conversation);await worker(f);const source=sourceByCode(aurora.id,'google_ads');assert.equal(get('SELECT source FROM contacts WHERE id=?',[f.contact]).source,source.code);assert.equal(get('SELECT lead_source_id FROM deals WHERE id=?',[f.deal]).lead_source_id,source.id);const pipeline=await call(s.owner,'GET',`/api/pipeline?pipeline_id=${f.pipeline}`);assert.equal(pipeline.deals.find(row=>row.id===f.deal).lead_source.id,source.id);const report=await call(s.owner,'GET',`/api/insights/dashboard?pipeline=${f.pipeline}`),origin=report.tracking.deals.find(row=>row.id===f.deal);assert.equal(origin.origin_attribution.matched_by,'AI_CONVERSATION');assert.equal(origin.origin_attribution.confidence,.97);assert.equal(origin.lead_source.id,source.id);assert.equal(Number(report.tracking.tracked),0,'Inferred origin must not claim native or token tracking');assert.equal(report.sources.find(row=>row.source===source.name).total,1);
 const manualBefore=operational(manual);queueChannelIntelligence(aurora.id,manual.conversation);await worker(manual);assert.deepEqual(operational(manual),manualBefore);
 const invalid=conversation(),before=operational(invalid);provider=async()=>answer({source_id:sourceByCode(boreal.id,'google_ads').id,confidence:.99,evidence:[{message_id:invalid.message,quote:'Vi o anúncio do Google e quero saber mais.'}],reason:'Invalid foreign source'});try{queueChannelIntelligence(aurora.id,invalid.conversation);await worker(invalid);}finally{provider=null;}
 assert.deepEqual(operational(invalid),before);assert.deepEqual(operational(foreignCopy),foreignBefore);assert.equal(get('SELECT count(*) n FROM messages').n,messages+1);
});

test('a manual channel correction during model work wins over the late inference',async()=>{
 const s=await actors(),f=conversation(),{queueChannelIntelligence}=await import('../src/channel-intelligence.js'),{processChannelIntelligence}=await import('../src/channel-intelligence-worker.js');
 await configure(s.owner,c=>({...c,channel_attribution:{...c.channel_attribution,enabled:true}}));queueChannelIntelligence(aurora.id,f.conversation);
 const entered=deferred(),release=deferred();provider=async evidence=>{entered.resolve();await release.promise;return answer({source_id:evidence.sources.find(row=>row.code==='google_ads').id,confidence:.99,evidence:[{message_id:f.message,quote:'Vi o anúncio do Google e quero saber mais.'}],reason:'Late inference must not overwrite a manual decision'});};
 try{const processing=processChannelIntelligence({companyId:aurora.id,conversationId:f.conversation,read:async fn=>fn(),write:async fn=>fn(),maxBatches:2});await entered.promise;
  const chosen=sourceByCode(aurora.id,'instagram');await call(s.owner,'PATCH',`/api/deals/${f.deal}`,{lead_source_id:chosen.id});const manual=operational(f);assert.equal(manual.deal.lead_source_manual,1);
  release.resolve();await processing;assert.deepEqual(operational(f),manual);assert.equal(get('SELECT lead_source_id FROM deals WHERE id=?',[f.deal]).lead_source_id,chosen.id);
 }finally{release.resolve();provider=null;}
});

test('an incoming message queues durable platform attribution even while the conversation agent is disabled',async()=>{
 const s=await actors();await configure(s.owner,c=>({...c,channel_attribution:{...c.channel_attribution,enabled:true}}));
 const agent=get('SELECT * FROM company_agent_config WHERE company_id=?',[aurora.id]),calls=providerCalls;
 run('UPDATE company_agent_config SET enabled=0,autonomy_level=0 WHERE company_id=?',[aurora.id]);
 try{const incoming=await call(s.owner,'POST','/api/simulate/inbound',{phone:'+551199900'+String(++serial).padStart(4,'0'),name:'Inbound durable intelligence',content:'Vi o anúncio do Google e quero saber mais.'});
  const job=JSON.parse(get('SELECT value FROM settings WHERE key=?',[`channel-intelligence-job:v1:${aurora.id}:${incoming.conversationId}`]).value);assert.equal(job.status,'queued');assert.equal(job.company_id,aurora.id);assert.equal(job.conversation_id,incoming.conversationId);assert.equal(job.cursor.index,0);
  assert.equal(incoming.agent.status,'disabled');assert.equal(providerCalls,calls);assert.equal(get("SELECT count(*) n FROM messages WHERE conversation_id=? AND direction='outbound'",[incoming.conversationId]).n,0);
 }finally{run('UPDATE company_agent_config SET enabled=?,autonomy_level=? WHERE company_id=?',[agent.enabled,agent.autonomy_level,aurora.id]);}
});

test('a manual summary refresh joins an automatic in-flight analysis without duplicate inference or a false failure',async()=>{
 const scope=company('summary-concurrency'),actor=await signed(user(scope)),f=conversation(scope),{flushIntelligenceEvidence}=await import('../src/intelligence-evidence.js'),{processPendingConversationSummaries}=await import('../src/conversation-summary-jobs.js');
 flushIntelligenceEvidence({companyId:scope.id});const entered=deferred(),release=deferred();
 provider=async evidence=>{assert.equal(evidence.type,'conversation_summary_evidence');entered.resolve();await release.promise;return answer({summary:'O contato aguarda orientação da equipe.',next_action:'Esclarecer a necessidade do contato.',evidence_message_ids:[f.message]});};
 try{
  const work=processPendingConversationSummaries({read:async fn=>fn(),write:async fn=>fn(),companyId:scope.id,limit:1,maxBatches:1});await entered.promise;
  const calls=providerCalls,joined=await call(actor,'POST',`/api/conversations/${f.conversation}/summary`,{});assert.equal(joined.summary_progress.status,'processing');assert.equal(joined.summary_progress.complete,false);assert.equal(providerCalls,calls);
  release.resolve();assert.equal((await work).completed,1);const saved=await call(actor,'GET',`/api/conversations/${f.conversation}?message_limit=1`);assert.equal(saved.summary_progress.complete,true);assert.match(saved.grounded_summary,/aguarda orientação/);
 }finally{release.resolve();provider=null;}
});
