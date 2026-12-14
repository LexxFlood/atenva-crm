import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {createCipheriv,createHash,randomBytes,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';

mkdirSync('/workspace/tmp/agent-hierarchy',{recursive:true});
const directory=mkdtempSync('/workspace/tmp/agent-hierarchy/knowledge-access-http-');
for(const key of Object.keys(process.env))if(/^(?:ORACLE_|SUPABASE_|SNAPSHOT_|AI_|WHATSAPP_|RESEND_|SMTP_|TRANSCRIPTION_|OPENAI_|GROQ_|EMAIL_)/.test(key)||['ATENVA_SNAPSHOT_PROVIDER','VERCEL_OIDC_TOKEN'].includes(key))delete process.env[key];
Object.assign(process.env,{TMPDIR:directory,DATABASE_PATH:join(directory,'fixture.db'),NODE_ENV:'test',VERCEL:'1',SESSION_SECRET:'synthetic-agent-knowledge-access-session',ADMIN_EMAIL:'principal@agent-access.fixture.test',ADMIN_PASSWORD:'SyntheticAccess!2026',PLATFORM_PRIMARY_ADMIN_EMAIL:'principal@agent-access.fixture.test',BOOTSTRAP_MASTER_EMAILS:'',TRUST_PROXY:'true',WHATSAPP_SIMULATE:'true',INTEGRATION_ENCRYPTION_KEY:'synthetic-agent-knowledge-access-key',AI_API_URL:'https://agent-access.fixture.test/v1/chat/completions',AI_API_KEY:'synthetic-provider-key',AI_MODEL:'synthetic-access-model',TRANSCRIPTION_API_URL:'https://agent-access.fixture.test/v1',TRANSCRIPTION_API_KEY:'synthetic-transcription-key'});

// Observe statement execution, rather than prepare(), so cached statements and
// reopened snapshots cannot hide a business read before authorization.
const probe=new DatabaseSync(':memory:'),statementPrototype=Object.getPrototypeOf(probe.prepare('SELECT 1'));probe.close();
let observed=null;
const originals=new Map();
const businessTable=/\b(?:knowledge_documents|company_agent_config|agent_channel_configs|agent_command_sessions|agent_command_messages|agent_action_proposals|agent_learning_rules|conversation_learning_jobs|conversation_learning_batches|agent_runs|agent_tool_calls|activities)\b/i;
for(const name of ['get','all','run','iterate']){
 const original=statementPrototype[name];if(typeof original!=='function')continue;originals.set(name,original);
 statementPrototype[name]=function(...args){if(observed&&(businessTable.test(this.sourceSQL)||/\bsettings\b/i.test(this.sourceSQL)&&args.some(value=>typeof value==='string'&&/^(?:integration:meta-whatsapp:|agent-behavior:|agent-communication:)/.test(value))))observed.push(this.sourceSQL);return Reflect.apply(original,this,args);};
}
const nativeFetch=globalThis.fetch;
let providerBehavior=null,providerCalls=[];
const modelAnswer=()=>Response.json({choices:[{message:{content:JSON.stringify({reply:'SYNTHETIC_COMMAND_REPLY',response:'SYNTHETIC_PREVIEW_REPLY',actions:[],questions:[],analysis:{intent:'duvida_geral',confidence:.99},contact_updates:[],applied_rule_ids:[],source_ids:[],business_knowledge_required:false,business_evidence:[]})}}]});
globalThis.fetch=async(url,options)=>{
 const target=String(url);assert.ok([process.env.AI_API_URL,process.env.TRANSCRIPTION_API_URL+'/audio/transcriptions'].includes(target),'Synthetic access tests must never contact a real service: '+target);
 providerCalls.push({url:target,body:typeof options?.body==='string'?JSON.parse(options.body):null});
 return providerBehavior?providerBehavior(url,options):target.endsWith('/audio/transcriptions')?Response.json({text:'Transcrição sintética.'}):modelAnswer();
};
const {default:handler}=await import('../server.js');
const {get,run,closeDatabase}=await import('../src/db.js');
const {hashPassword}=await import('../src/auth.js');
const {ensureAgentChannels,writeChannelAgentConfig}=await import('../src/agent-channel-scope.js');
const {requireAgentKnowledgeAccess,isAgentKnowledgePath}=await import('../src/agent-knowledge-access.js');
const {privateCompanySlug}=await import('../src/private-company.js');
const {permissionKeys}=await import('../public/assets/role-permission-policy.js');
const handlers=new Set(),server=createServer((request,response)=>{const pending=Promise.resolve(handler(request,response));handlers.add(pending);pending.finally(()=>handlers.delete(pending)).catch(()=>{});});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;process.env.PUBLIC_URL=base;
after(async()=>{observed=null;server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await Promise.allSettled([...handlers]);globalThis.fetch=nativeFetch;for(const [name,original]of originals)statementPrototype[name]=original;closeDatabase();rmSync(directory,{recursive:true,force:true});});
let serial=0;const password='SyntheticAccess!2026',sentinel='AGENT_KNOWLEDGE_PRIVATE_SENTINEL';
function company(slug=`agent-access-${++serial}`){
 const id=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Synthetic agent access',?,'active')",[slug]).lastInsertRowid),a=String(920000+id*2),b=String(920001+id*2);
 const config={activePhoneNumberId:a,phoneNumberId:a,numbers:[a,b].map(phone=>({phoneNumberId:phone,displayPhoneNumber:'+551190000'+phone,accessToken:'synthetic-only-meta-token',appSecret:'synthetic-only-app-secret',verifyToken:'synthetic-only-verify',businessAccountId:'111222',connectedAt:'2026-11-01',webhooksSubscribed:true}))},iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY).digest(),iv),bytes=Buffer.concat([cipher.update(JSON.stringify(config)),cipher.final()]);
 run('INSERT INTO settings(key,value) VALUES(?,?)',[`integration:meta-whatsapp:${id}`,['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),bytes.toString('base64url')].join('.')]);ensureAgentChannels(id);
 for(const phone of [a,b])writeChannelAgentConfig(id,phone,{name:sentinel+'_'+phone});
 return{company:id,slug,a,b};
}
function member(f,role='agent',{master=false,membership=true}={}){
 const email=`actor-${++serial}@agent-access.fixture.test`,id=Number(run('INSERT INTO users(name,email,password_hash,role,is_master,is_active,active_company_id) VALUES(?,?,?,?,?,1,?)',['Synthetic '+role,email,hashPassword(password),role==='owner'?'admin':role,master?1:0,f.company]).lastInsertRowid);
 if(membership)run('INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,?,1)',[f.company,id,role]);
 return{...f,user:id,email,ip:'192.0.2.'+(20+serial)};
}
async function request(actor,method,path,body){
 const headers={origin:base,'content-type':'application/json','x-forwarded-for':actor?.ip||'192.0.2.1'};
 if(actor?.cookie)headers.cookie=actor.cookie;if(actor?.slug)headers['x-atenva-company']=actor.slug;if(actor?.csrf)headers['x-csrf-token']=actor.csrf;
 const response=await nativeFetch(base+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})}),text=await response.text();
 return{status:response.status,data:text?JSON.parse(text):null,headers:response.headers};
}
async function signed(actor){const result=await request(actor,'POST','/api/auth/login',{email:actor.email,password,company_slug:actor.slug});assert.equal(result.status,200,JSON.stringify(result.data));return{...actor,cookie:result.headers.get('set-cookie').split(';')[0],csrf:result.data.csrfToken};}
async function call(actor,method,path,body,status=200){const result=await request(actor,method,path,body);assert.equal(result.status,status,`${method} ${path}: ${JSON.stringify(result.data)}`);return result.data;}
const scoped=(path,phone)=>`${path}?phone_number_id=${phone}`;
const context=(actor,extra={})=>({user:{id:actor.user,companyId:actor.company,companySlug:actor.slug,role:'admin',companyRole:'owner',isMaster:true,isPlatformAdmin:true,isGeneralAdmin:true,permissions:Object.fromEntries(permissionKeys.map(key=>[key,true])),...extra}});
const denied=action=>assert.throws(action,error=>error.statusCode===403);
const deferred=()=>{let resolve;const promise=new Promise(yes=>{resolve=yes;});return{promise,resolve};};
async function bounded(promise,message){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),5000);})]);}finally{clearTimeout(timer);}}
async function withoutBusinessReads(action){const statements=[];observed=statements;try{await action();}finally{observed=null;}assert.deepEqual(statements,[],'Denied access must precede agent/knowledge/profile/activity queries.');}

test('the configurable access policy uses fresh database memberships and grants and never trusts elevated DTOs',()=>{
 const f=company(),actor=member(f,'agent');
 run('INSERT INTO settings(key,value) VALUES(?,?)',[`company-role-permissions:${f.company}`,JSON.stringify({revision:1,roles:{agent:Object.fromEntries(permissionKeys.map(key=>[key,!['agent.access','knowledge.access'].includes(key)]))}})]);
 denied(()=>requireAgentKnowledgeAccess(context(actor)));
 for(const role of ['owner','admin','manager']){run('UPDATE user_company_memberships SET role=? WHERE user_id=? AND company_id=?',[role,actor.user,f.company]);assert.doesNotThrow(()=>requireAgentKnowledgeAccess(context(actor,{role:'agent',companyRole:'agent',isMaster:false,isPlatformAdmin:false,isGeneralAdmin:false})));}
 run("UPDATE user_company_memberships SET role='agent' WHERE user_id=? AND company_id=?",[actor.user,f.company]);denied(()=>requireAgentKnowledgeAccess(context(actor)));
 run('UPDATE user_company_memberships SET is_active=0 WHERE user_id=? AND company_id=?',[actor.user,f.company]);denied(()=>requireAgentKnowledgeAccess(context(actor)));
 run('DELETE FROM user_company_memberships WHERE user_id=? AND company_id=?',[actor.user,f.company]);denied(()=>requireAgentKnowledgeAccess(context(actor)));
 denied(()=>requireAgentKnowledgeAccess(context(actor,{companyId:null})));denied(()=>requireAgentKnowledgeAccess(context(actor,{id:999999})));
 const support=member(f,'admin',{master:true,membership:false});assert.doesNotThrow(()=>requireAgentKnowledgeAccess(context(support)));
 denied(()=>requireAgentKnowledgeAccess(context(support,{isMaster:false,isPlatformAdmin:false,isGeneralAdmin:false})));
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',1)",[f.company,support.user]);denied(()=>requireAgentKnowledgeAccess(context(support)));
 run('UPDATE user_company_memberships SET is_active=0 WHERE user_id=? AND company_id=?',[support.user,f.company]);denied(()=>requireAgentKnowledgeAccess(context(support)));
 run('UPDATE user_company_memberships SET is_active=1 WHERE user_id=? AND company_id=?',[support.user,f.company]);
 run("UPDATE user_company_memberships SET role='manager' WHERE user_id=? AND company_id=?",[support.user,f.company]);assert.doesNotThrow(()=>requireAgentKnowledgeAccess(context(support)));
 run("UPDATE company_profiles SET status='suspended' WHERE id=?",[f.company]);denied(()=>requireAgentKnowledgeAccess(context(support)));
});

test('attendants receive 403 for every Agent and Knowledge HTTP surface before profile reads, mutations or provider calls',async()=>{
 const f=company(),admin=await signed(member(f,'admin')),agent=await signed(member(f,'agent'));
 run('INSERT INTO settings(key,value) VALUES(?,?)',[`company-role-permissions:${f.company}`,JSON.stringify({revision:1,roles:{agent:Object.fromEntries(permissionKeys.map(key=>[key,!['agent.access','knowledge.access'].includes(key)]))}})]);
 const document=await call(admin,'POST',scoped('/api/knowledge',f.a),{title:sentinel,content:sentinel}),session=await call(admin,'POST',scoped('/api/agent/command/sessions',f.a),{title:sentinel});
 const endpoints=[['GET','/api/agent'],['GET','/api/agent/channels'],['GET','/api/agent/config'],['PUT','/api/agent/config',{name:'Forbidden'}],['GET','/api/agent/workspace'],['GET','/api/agent/runs'],['GET','/api/agent/learning'],['POST','/api/agent/learning',{instruction:'Forbidden'}],['PATCH','/api/agent/learning/999999',{status:'approved'}],['DELETE','/api/agent/learning/999999'],['GET','/api/agent/command/sessions'],['POST','/api/agent/command/sessions',{title:'Forbidden'}],['GET',`/api/agent/command/sessions/${session.id}`],['POST',`/api/agent/command/sessions/${session.id}/messages`,{content:'Sempre use linguagem clara.'}],['POST','/api/agent/command/actions/999999/apply',{}],['POST','/api/agent/command/actions/999999/reject',{}],['POST','/api/agent/preview',{question:'Oi'}],['POST','/api/agent/transcriptions',{mime_type:'audio/wav',audio_base64:Buffer.from('RIFF0000WAVEsynthetic').toString('base64')}],['GET','/api/knowledge'],['POST','/api/knowledge',{title:'Forbidden',content:'Forbidden'}],['GET',`/api/knowledge/${document.id}`],['PUT',`/api/knowledge/${document.id}`,{title:'Forbidden',content:'Forbidden'}],['DELETE',`/api/knowledge/${document.id}`],['GET','/api/knowledge/conversation-learning'],['POST','/api/knowledge/conversation-learning',{}],['POST','/api/knowledge/conversation-learning/999999/process',{}],['GET','/api/agent/models'],['POST','/api/agent/uploads',{}],['GET','/api/agent/documents/999999/download'],['GET','/api/agent/media/999999'],['POST','/api/knowledge/uploads',{}],['GET','/api/knowledge/documents/999999/download'],['GET','/api/knowledge/media/999999']];
 const beforeCalls=providerCalls.length,beforeDocument={...get('SELECT * FROM knowledge_documents WHERE id=?',[document.id])},beforeSessions=get('SELECT COUNT(*) n FROM agent_command_sessions WHERE company_id=?',[f.company]).n;
 await withoutBusinessReads(async()=>{for(const [method,path,body]of endpoints)for(const selected of [false,true]){
  const result=await request(agent,method,selected?scoped(path,f.a):path,body);assert.equal(result.status,403,`${method} ${path}, selected=${selected}: ${JSON.stringify(result.data)}`);assert.doesNotMatch(JSON.stringify(result.data),new RegExp(sentinel));
 }});
 assert.equal(providerCalls.length,beforeCalls);assert.deepEqual({...get('SELECT * FROM knowledge_documents WHERE id=?',[document.id])},beforeDocument);assert.equal(get('SELECT COUNT(*) n FROM agent_command_sessions WHERE company_id=?',[f.company]).n,beforeSessions);assert.equal(get('SELECT COUNT(*) n FROM agent_command_messages WHERE session_id=?',[session.id]).n,0);
 const bootstrap=await call(agent,'GET','/api/workspace/bootstrap'),slot=bootstrap.reads.find(read=>read.path==='/api/agent/config');assert.equal(slot.status,403);assert.equal(Object.hasOwn(slot,'data'),false);assert.doesNotMatch(JSON.stringify(bootstrap),new RegExp(sentinel));
 await withoutBusinessReads(async()=>{const search=await call(agent,'GET','/api/search?q='+sentinel);assert.ok(search.results.every(row=>row.type!=='knowledge'));assert.doesNotMatch(JSON.stringify(search),new RegExp(sentinel));});
 assert.ok((await call(admin,'GET','/api/search?q='+sentinel)).results.some(row=>row.type==='knowledge'&&row.id===document.id));
});

test('owners, administrators and managers retain selected-channel HTTP reads, writes and model handlers',async()=>{
 for(const role of ['owner','admin','manager']){
  const actor=await signed(member(company(),role));
  assert.equal((await call(actor,'GET','/api/agent/channels')).channels.length,2);
  assert.equal((await call(actor,'GET',scoped('/api/agent/config',actor.a))).name,sentinel+'_'+actor.a);
  await call(actor,'PUT',scoped('/api/agent/config',actor.a),{name:'Authorized '+role});
  await call(actor,'GET',scoped('/api/agent/workspace',actor.a));await call(actor,'GET',scoped('/api/agent/runs',actor.a));await call(actor,'GET',scoped('/api/agent/learning',actor.a));
  const document=await call(actor,'POST',scoped('/api/knowledge',actor.a),{title:'Authorized '+role,content:'Synthetic source for '+role});
  assert.ok((await call(actor,'GET',scoped('/api/knowledge',actor.a))).some(row=>row.id===document.id));assert.deepEqual(await call(actor,'GET',scoped('/api/knowledge',actor.b)),[]);
  await call(actor,'PUT',scoped('/api/knowledge/'+document.id,actor.a),{title:'Updated '+role,content:'Synthetic updated source'});
  const preview=await call(actor,'POST',scoped('/api/agent/preview',actor.a),{question:'Oi'});assert.equal(preview.generation.live,true);
  const session=await call(actor,'POST',scoped('/api/agent/command/sessions',actor.a),{title:'Authorized command'}),command=await call(actor,'POST',scoped(`/api/agent/command/sessions/${session.id}/messages`,actor.a),{content:'Qual é a configuração atual?',client_request_id:randomUUID()});assert.equal(command.message.role,'assistant');
  await call(actor,'DELETE',scoped('/api/knowledge/'+document.id,actor.a));assert.equal(get('SELECT status FROM knowledge_documents WHERE id=?',[document.id]).status,'archived');
 }
 const actor=await signed(member(company(),'manager')),transcription=await call(actor,'POST',scoped('/api/agent/transcriptions',actor.b),{mime_type:'audio/wav',audio_base64:Buffer.from('RIFF0000WAVEsynthetic').toString('base64')});assert.equal(transcription.text,'Transcrição sintética.');assert.equal(transcription.phone_number_id,actor.b);
});

test('changing companies follows the destination membership and preserves phone and private-workspace isolation',async()=>{
 const origin=company(),destination=company(),foreign=company(),actor=await signed(member(origin,'manager'));
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',1)",[destination.company,actor.user]);
 const switched={...actor,...destination};await withoutBusinessReads(()=>call(switched,'GET',scoped('/api/agent/config',destination.a),undefined,403));
 run("UPDATE user_company_memberships SET role='manager' WHERE company_id=? AND user_id=?",[destination.company,actor.user]);assert.equal((await call(switched,'GET',scoped('/api/agent/config',destination.a))).name,sentinel+'_'+destination.a);
 await call(switched,'GET',scoped('/api/agent/config',origin.a),undefined,404);
 const excluded=await request({...actor,...foreign},'GET',scoped('/api/knowledge',foreign.a));assert.ok([401,403].includes(excluded.status));assert.doesNotMatch(JSON.stringify(excluded.data),new RegExp(sentinel));
 run('UPDATE user_company_memberships SET is_active=0 WHERE company_id=? AND user_id=?',[destination.company,actor.user]);const inactive=await request(switched,'GET','/api/agent/channels');assert.ok([401,403].includes(inactive.status));
 const support=await signed(member(origin,'admin',{master:true,membership:false}));assert.equal((await call({...support,...foreign},'GET','/api/agent/channels')).channels.length,2);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',1)",[foreign.company,support.user]);await withoutBusinessReads(()=>call({...support,...foreign},'GET','/api/agent/channels',undefined,403));
 const privateWorkspace=company(privateCompanySlug),privateOwner=member(privateWorkspace,'owner'),privateUser=get('SELECT created_at FROM users WHERE id=?',[privateOwner.user]);
 run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',['private-owner-identity:v1:padock-camiseteria',JSON.stringify({user_id:privateOwner.user,created_at:privateUser.created_at,bootstrap_email:'synthetic-private-owner@agent-access.fixture.test'})]);
 const privateActor=await signed(privateOwner);assert.equal((await call(privateActor,'GET','/api/agent/channels')).channels.length,2);
 denied(()=>requireAgentKnowledgeAccess(context(support,{companyId:privateWorkspace.company,companySlug:privateCompanySlug})));
 const privateDenied=await request({...support,...privateWorkspace},'GET','/api/agent/channels');assert.ok([401,403].includes(privateDenied.status));assert.doesNotMatch(JSON.stringify(privateDenied.data),new RegExp(sentinel));
});

test('a membership demotion immediately denies later requests and discards both pending preview and command model results',async()=>{
 for(const kind of ['preview','command']){
  const actor=await signed(member(company(),'manager')),session=kind==='command'?await call(actor,'POST',scoped('/api/agent/command/sessions',actor.a),{title:'Demotion fixture'}):null;
  const entered=deferred(),release=deferred();providerBehavior=async()=>{entered.resolve();await release.promise;return modelAnswer();};
  const endpoint=kind==='preview'?'/api/agent/preview':`/api/agent/command/sessions/${session.id}/messages`,body=kind==='preview'?{question:'Oi'}:{content:'Qual é a configuração atual?',client_request_id:randomUUID()},pending=request(actor,'POST',scoped(endpoint,actor.a),body);
  try{
   await bounded(Promise.race([entered.promise,pending.then(result=>{throw Error('Expected a pending model request: '+JSON.stringify(result));})]),'Model handler did not reach the synthetic provider.');
   run("UPDATE user_company_memberships SET role='agent' WHERE company_id=? AND user_id=?",[actor.company,actor.user]);
   await bounded(withoutBusinessReads(()=>call(actor,'GET','/api/agent/channels',undefined,403)),'Model latency held the authorization database lock.');
   release.resolve();const result=await bounded(pending,'Demoted model request did not finish.');assert.equal(result.status,403,JSON.stringify(result.data));assert.doesNotMatch(JSON.stringify(result.data),/SYNTHETIC_(?:COMMAND|PREVIEW)_REPLY/);
   if(session){assert.equal(get("SELECT COUNT(*) n FROM agent_command_messages WHERE session_id=? AND role='assistant'",[session.id]).n,0);assert.equal(get('SELECT COUNT(*) n FROM agent_action_proposals WHERE session_id=?',[session.id]).n,0);assert.equal(get('SELECT COUNT(*) n FROM agent_learning_rules WHERE company_id=?',[actor.company]).n,0);}
  }finally{release.resolve();await pending.catch(()=>{});providerBehavior=null;}
 }
});

test('the protected prefixes include unknown future descendants while runtime and conversation intelligence remain independent',()=>{
 for(const path of ['/api/agent','/api/agent/','/api/agent/channels','/api/agent/runs','/api/agent/models','/api/agent/uploads','/api/knowledge','/api/knowledge/','/api/knowledge/conversation-learning/1/process','/api/knowledge/documents/1/download','/api/knowledge/media/1'])assert.equal(isAgentKnowledgePath(path),true,path);
 for(const path of ['/api/agents','/api/knowledgeable','/api/company/intelligence','/api/conversations/1/summary','/api/conversations/1/messages','/api/conversations/1/messages/2/media','/api/padock/quotes/review','/api/webhooks/whatsapp','/api/webhooks/meta-client/fixture/whatsapp','/api/cron/automations','/api/cron/whatsapp','/api/search'])assert.equal(isAgentKnowledgePath(path),false,path);
});

async function configureGrants(admin,role,patch){
 const matrix=await call(admin,'GET','/api/company/role-permissions');Object.assign(matrix.roles[role],patch);
 return call(admin,'PUT','/api/company/role-permissions',{revision:matrix.revision,roles:matrix.roles});
}

test('administrators independently delegate Agent and Knowledge to existing attendant sessions without crossing channels or workspaces',async()=>{
 const f=company(),admin=await signed(member(f,'owner')),agent=await signed(member(f,'agent'));
 await configureGrants(admin,'agent',{'agent.access':true,'knowledge.access':false});
 assert.equal((await call(agent,'GET','/api/agent/channels')).channels.length,2);
 await call(agent,'GET',scoped('/api/agent/config',f.a));
 await call(agent,'PUT',scoped('/api/agent/config',f.a),{name:'Delegated agent'});
 await call(agent,'GET',scoped('/api/agent/workspace',f.a));
 const preview=await call(agent,'POST',scoped('/api/agent/preview',f.a),{question:'Oi'});assert.equal(preview.generation.live,true);
 const session=await call(agent,'POST',scoped('/api/agent/command/sessions',f.a),{title:'Delegated command'});
 const result=await call(agent,'POST',scoped(`/api/agent/command/sessions/${session.id}/messages`,f.a),{content:'Qual a configuração atual?',client_request_id:randomUUID()});assert.equal(result.message.role,'assistant');
 await call(agent,'POST',scoped('/api/agent/transcriptions',f.a),{mime_type:'audio/wav',audio_base64:Buffer.from('RIFF0000WAVEsynthetic').toString('base64')});
 await call(agent,'GET',scoped('/api/knowledge',f.a),undefined,403);
 await call(agent,'POST',scoped('/api/knowledge/extract',f.a),{filename:'playbook.txt',data_base64:Buffer.from('Forbidden upload').toString('base64')},403);
 await configureGrants(admin,'agent',{'agent.access':false,'knowledge.access':true});
 assert.equal((await call(agent,'GET','/api/agent/channels')).channels.length,2,'Knowledge-only access can select its number using metadata');
 for(const path of ['/api/agent/config','/api/agent/workspace','/api/agent/command/sessions'])await call(agent,'GET',scoped(path,f.a),undefined,403);
 const extracted=await call(agent,'POST',scoped('/api/knowledge/extract',f.a),{filename:'playbook.txt',data_base64:Buffer.from('A source only for this number.').toString('base64')});assert.equal(extracted.content,'A source only for this number.');assert.equal(extracted.phone_number_id,f.a);
 const doc=await call(agent,'POST',scoped('/api/knowledge',f.a),{title:'Delegated knowledge',content:extracted.content});
 assert.ok((await call(agent,'GET',scoped('/api/knowledge',f.a))).some(item=>item.id===doc.id));assert.deepEqual(await call(agent,'GET',scoped('/api/knowledge',f.b)),[]);
 await call(agent,'PUT',scoped('/api/knowledge/'+doc.id,f.a),{title:'Updated delegated knowledge',content:'Updated scoped source.'});
 await call(agent,'GET',scoped('/api/knowledge/conversation-learning',f.a));
 assert.ok((await call(agent,'GET','/api/search?q=Updated%20delegated%20knowledge')).results.some(item=>item.type==='knowledge'&&item.id===doc.id));
 await call(agent,'DELETE',scoped('/api/knowledge/'+doc.id,f.a));
 await configureGrants(admin,'agent',{'knowledge.access':false});
 await withoutBusinessReads(()=>call(agent,'GET',scoped('/api/knowledge',f.a),undefined,403));
 denied(()=>requireAgentKnowledgeAccess(context(agent),'knowledge'));
});

test('manager grants can be revoked and an in-flight attendant model response cannot commit after matrix revocation',async()=>{
 const f=company(),admin=await signed(member(f,'admin')),manager=await signed(member(f,'manager')),agent=await signed(member(f,'agent'));
 await configureGrants(admin,'manager',{'agent.access':false,'knowledge.access':false});
 await withoutBusinessReads(async()=>{await call(manager,'GET',scoped('/api/agent/config',f.a),undefined,403);await call(manager,'GET',scoped('/api/knowledge',f.a),undefined,403);});
 await configureGrants(admin,'agent',{'agent.access':true});
 const session=await call(agent,'POST',scoped('/api/agent/command/sessions',f.a),{title:'Pending grant revocation'}),entered=deferred(),release=deferred();
 providerBehavior=async()=>{entered.resolve();return release.promise;};
 const pending=request(agent,'POST',scoped(`/api/agent/command/sessions/${session.id}/messages`,f.a),{content:'Qual é a configuração atual?',client_request_id:randomUUID()});
 try{await bounded(entered.promise,'Synthetic model was not reached');await configureGrants(admin,'agent',{'agent.access':false});release.resolve(modelAnswer());const response=await bounded(pending,'Revoked response did not finish');assert.equal(response.status,403);}
 finally{release.resolve(modelAnswer());providerBehavior=null;await pending;}
 assert.equal(get("SELECT COUNT(*) n FROM agent_command_messages WHERE session_id=? AND role='assistant'",[session.id]).n,0);
 assert.equal(get('SELECT COUNT(*) n FROM agent_action_proposals WHERE session_id=?',[session.id]).n,0);
});

test('delegated contact-type actions are independent and allow only the catalog settings required by the current grant',async()=>{
 const f=company(),admin=await signed(member(f,'owner')),agent=await signed(member(f,'agent'));
 await configureGrants(admin,'agent',{'account.view':false,'contact_types.create':true,'contact_types.edit':false,'contact_types.delete':false,'contact_types.reorder':false});
 const workspace=await call(agent,'GET','/api/administration/workspace');assert.equal(workspace.capabilities.view_settings,true);assert.equal(workspace.capabilities.view_account_settings,false);assert.equal(workspace.capabilities.view_team,false);assert.equal(workspace.capabilities.view_permissions,false);assert.equal(workspace.capabilities.edit_profile,false);assert.equal(workspace.capabilities.manage_permissions,false);assert.deepEqual(workspace.capabilities.contact_types,{create:true,edit:false,delete:false,reorder:false});assert.equal(Object.hasOwn(workspace,'email'),false);
 for(const path of ['/api/company/intelligence','/api/company/role-permissions','/api/invitation-email/status'])await call(agent,'GET',path,undefined,403);
 const catalog=await call(agent,'POST','/api/contact-types',{label:'Delegated contact'}),type=catalog.find(item=>item.label==='Delegated contact');assert.ok(type);
 await call(agent,'PATCH','/api/contact-types/'+type.key,{label:'Denied rename'},403);await call(agent,'DELETE','/api/contact-types/'+type.key,undefined,403);
 await call(agent,'PUT','/api/contact-types/order',{keys:catalog.filter(item=>item.is_active).map(item=>item.key)},403);
 await configureGrants(admin,'agent',{'contact_types.create':false,'contact_types.edit':true,'contact_types.delete':true,'contact_types.reorder':true});
 await call(agent,'POST','/api/contact-types',{label:'Creation revoked'},403);
 const renamed=await call(agent,'PATCH','/api/contact-types/'+type.key,{label:'Renamed delegated contact'});assert.ok(renamed.some(item=>item.key===type.key&&item.label==='Renamed delegated contact'));
 const keys=renamed.filter(item=>item.is_active).map(item=>item.key).reverse();const ordered=await call(agent,'PUT','/api/contact-types/order',{keys});assert.deepEqual(ordered.filter(item=>item.is_active).map(item=>item.key),keys);
 await call(agent,'PATCH','/api/contact-types/lead',{label:'Permanent'},409);await call(agent,'DELETE','/api/contact-types/customer',undefined,409);
 const removed=await call(agent,'DELETE','/api/contact-types/'+type.key);assert.equal(removed.find(item=>item.key===type.key).retired,true);
 await configureGrants(admin,'agent',{'contact_types.edit':false,'contact_types.delete':false,'contact_types.reorder':false});
 await call(agent,'GET','/api/administration/workspace',undefined,403);await call(agent,'PATCH','/api/contact-types/lead',{label:'Stale UI cannot rename'},403);
});
