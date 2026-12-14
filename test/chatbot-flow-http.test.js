import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCipheriv,createHash,createHmac,randomBytes} from 'node:crypto';

const directory=mkdtempSync(join(tmpdir(),'chatbot-flow-http-'));
for(const key of Object.keys(process.env))if(/^(ORACLE_|SUPABASE_|SNAPSHOT_|META_|WHATSAPP_|AI_|OPENAI_|GOOGLE_|GMAIL_|RESEND_)/.test(key))delete process.env[key];
Object.assign(process.env,{DATABASE_PATH:join(directory,'fixture.sqlite'),NODE_ENV:'test',VERCEL:'1',SESSION_SECRET:'synthetic-chatbot-flow-session',ADMIN_EMAIL:'primary@chatbot-flow.test',ADMIN_PASSWORD:'ChatbotFlow!2026',PLATFORM_PRIMARY_ADMIN_EMAIL:'primary@chatbot-flow.test',BOOTSTRAP_MASTER_EMAILS:'',INTEGRATION_ENCRYPTION_KEY:'synthetic-chatbot-flow-vault',ATENVA_SNAPSHOT_PROVIDER:'',SNAPSHOT_SYNC_KEY:'',WHATSAPP_SIMULATE:'false',TRUST_PROXY:'true',RESEND_API_KEY:'',CRON_SECRET:'synthetic-chatbot-flow-cron',AI_API_URL:'https://chatbot-flow-model.invalid/model',AI_API_KEY:'synthetic-model-key',AI_MODEL:'synthetic-flow-model'});

const nativeFetch=globalThis.fetch,nativeError=console.error,providerCalls=[],modelCalls=[],unexpected=[],background=[];
const contextSymbol=Symbol.for('@vercel/request-context'),previousContext=globalThis[contextSymbol];
globalThis[contextSymbol]={get:()=>({waitUntil:promise=>background.push(promise)})};
globalThis.fetch=async(input,options={})=>{
 const url=new URL(String(input));
 if(url.origin==='https://graph.facebook.com'&&/^\/v\d+\.\d+\/\d+\/messages$/.test(url.pathname)){
  assert.equal(options.method,'POST');const body=JSON.parse(options.body),id='wamid.synthetic-flow-'+(providerCalls.length+1);
  providerCalls.push({phone:url.pathname.split('/')[2],body,id});return Response.json({messages:[{id}]});
 }
 if(url.href===process.env.AI_API_URL){modelCalls.push(JSON.parse(options.body));return Response.json({choices:[{message:{content:JSON.stringify({response:'Olá! Como posso ajudar?',analysis:{intent:'produto',confidence:.99},contact_updates:[],applied_rule_ids:[],source_ids:[]})}}]});}
 unexpected.push(url.origin+url.pathname);throw Error('Unexpected external network in isolated chatbot HTTP fixture');
};
console.error=(error,...args)=>{if(error?.statusCode>=400&&error.statusCode<500)return;nativeError(error,...args);};

const {db,run,get,all,ensureCompanyPipelines,closeDatabase}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
run('UPDATE company_agent_config SET enabled=0,autonomy_level=0');
const {hashPassword}=await import('../src/auth.js');
const {ensureAgentChannels,writeChannelAgentConfig}=await import('../src/agent-channel-scope.js');
const {default:handler}=await import('../server.js');
const handlers=new Set(),server=createServer((request,response)=>{
 const operation=Promise.resolve(handler(request,response));handlers.add(operation);operation.finally(()=>handlers.delete(operation)).catch(()=>{});
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;process.env.PUBLIC_URL=base;
const password='ChatbotFlow!2026',secret='synthetic-chatbot-flow-app-secret';let serial=0,requestId=0;
const id=result=>Number(result.lastInsertRowid);
function company(label){
 const companyId=id(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",['Flow '+label,'flow-'+label]));ensureCompanyPipelines(companyId);
 const phones=[String(930000+companyId*2),String(930001+companyId*2)],common={accessToken:'synthetic-flow-token',appSecret:secret,verifyToken:'synthetic-flow-verify',businessAccountId:String(920000+companyId),connectedAt:new Date().toISOString(),webhooksSubscribed:true,apiVersion:'v26.0'},numbers=phones.map((phoneNumberId,index)=>({...common,phoneNumberId,verifiedName:'Synthetic channel '+index,displayPhoneNumber:'+55 11 91000-000'+index}));
 const payload={...numbers[1],activePhoneNumberId:phones[1],numbers},iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY).digest(),iv),bytes=Buffer.concat([cipher.update(JSON.stringify(payload)),cipher.final()]);
 run('INSERT INTO settings(key,value) VALUES(?,?)',[`integration:meta-whatsapp:${companyId}`,['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),bytes.toString('base64url')].join('.')]);
 ensureAgentChannels(companyId);for(const phone of phones)writeChannelAgentConfig(companyId,phone,{enabled:0,autonomy_level:0});
 return {id:companyId,slug:'flow-'+label,phones,waba:common.businessAccountId};
}
function person(company,name,role='agent'){
 const email='user-'+(++serial)+'@chatbot-flow.test',userId=id(run('INSERT INTO users(name,email,password_hash,role,is_active,active_company_id) VALUES(?,?,?,?,1,?)',[name,email,hashPassword(password),role,company.id]));
 run('INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,?,1)',[company.id,userId,role==='admin'?'owner':role]);return {id:userId,email,name,company};
}
const a=company('aurora'),b=company('boreal'),administrator=person(a,'Admin Aurora','admin'),alice=person(a,'Alice Fluxo'),bob=person(a,'Bruno Fluxo'),foreign=person(b,'Outro responsável','admin');
async function request(path,{actor,method='GET',body,headers={}}={}){
 const response=await nativeFetch(base+path,{method,headers:{origin:base,'content-type':'application/json','x-forwarded-for':`192.0.2.${++requestId%240+1}`,...(actor?{cookie:actor.cookie,'x-csrf-token':actor.csrfToken,'x-atenva-company':actor.company.slug}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
 return {status:response.status,data:await response.json(),headers:response.headers};
}
async function signIn(person){const result=await request('/api/auth/login',{method:'POST',body:{email:person.email,password,company_slug:person.company.slug}});assert.equal(result.status,200);return {...person,cookie:result.headers.get('set-cookie').split(';')[0],csrfToken:result.data.csrfToken};}
let sessions;const actors=()=>sessions||=Promise.all([administrator,foreign].map(signIn)).then(([owner,foreign])=>({owner,foreign}));
async function api(actor,method,path,body,status=200){const result=await request(path,{actor,method,body});assert.equal(result.status,status,path+': '+(result.data.error||result.status));return result.data;}
const botOf=result=>result.bot||result;
const node=(id,type,data={})=>({id,type,position:{x:40,y:40},data});
const edge=(source,target,sourceHandle)=>({source,target,...(sourceHandle?{sourceHandle}:{})});
function graph(phone,nodes,edges){return {version:1,start_node_id:'start',nodes:[node('start','start',{phone_number_id:phone}),...nodes],edges:[edge('start',nodes[0].id),...edges]};}
async function publish(actor,flow,name){return botOf(await api(actor,'POST','/api/chatbots',{name,graph:flow,enabled:true}));}
async function disable(actor,bot){return api(actor,'PATCH','/api/chatbots/'+bot.id,{revision:bot.revision,enabled:false});}
function cleanupBot(t,actor,bot){t.after(async()=>{const fresh=botOf(await api(actor,'GET','/api/chatbots/'+bot.id));if(fresh.enabled)await disable(actor,fresh);});}
function contact(company,number){return get('SELECT * FROM contacts WHERE company_id=? AND whatsapp_id=?',[company.id,number]);}
function conversation(company,number,phone){const person=contact(company,number);assert.ok(person);const thread=get('SELECT * FROM conversations WHERE contact_id=? AND phone_number_id=?',[person.id,phone]);assert.ok(thread);return thread;}
function currentRun(thread){return get('SELECT * FROM chatbot_runs WHERE conversation_id=? ORDER BY id DESC LIMIT 1',[thread.id]);}
async function drain(){for(let index=0;index<8;index++){const work=background.splice(0);if(!work.length)return;await Promise.all(work);}assert.fail('Chatbot background did not settle');}
async function inbound(company,{phone=company.phones[0],number='551191'+String(++serial).padStart(7,'0'),messageId='wamid.flow-in-'+(++serial),text='Olá',interactive,badSignature=false}={}){
 const payload={object:'whatsapp_business_account',entry:[{id:company.waba,changes:[{field:'messages',value:{messaging_product:'whatsapp',metadata:{phone_number_id:phone},contacts:[{wa_id:number,profile:{name:'Pessoa sintética'}}],messages:[{id:messageId,from:number,timestamp:String(Math.floor(Date.now()/1000)),type:interactive?'interactive':'text',...(interactive?{interactive}:{text:{body:text}})}]}}]}]},raw=JSON.stringify(payload);
 const response=await nativeFetch(base+'/api/webhooks/whatsapp',{method:'POST',headers:{'content-type':'application/json','x-forwarded-for':`192.0.2.${++requestId%240+1}`,'x-hub-signature-256':'sha256='+createHmac('sha256',badSignature?'wrong-synthetic-secret':secret).update(raw).digest('hex')},body:raw});
 const result={status:response.status,data:await response.json(),phone,number,messageId};await drain();return result;
}
function hours(open=true){
 const timezone=new Date().getUTCHours()===23?'America/Sao_Paulo':'UTC',parts=new Intl.DateTimeFormat('en-US',{timeZone:timezone,weekday:'short'}).formatToParts(new Date()),day={Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6,Sun:7}[parts.find(part=>part.type==='weekday').value];
 return {timezone,days:[open?day:day%7+1],start:'00:00',end:'23:59'};
}
after(async()=>{
 await drain();server.closeAllConnections();await Promise.allSettled([...handlers]);await new Promise(resolve=>server.close(resolve));
 globalThis.fetch=nativeFetch;console.error=nativeError;if(previousContext===undefined)delete globalThis[contextSymbol];else globalThis[contextSymbol]=previousContext;
 closeDatabase();rmSync(directory,{recursive:true,force:true});assert.deepEqual(unexpected,[]);
});

test('signed webhook executes Start → responsible/signature → hours → options, then the durable cron resumes delay and completes exactly once',async t=>{
 const {owner}=await actors(),phone=a.phones[0],flow=graph(phone,[node('owner','owner',{owner_id:alice.id,signature_enabled:true}),node('hours','hours',hours()),node('menu','options',{text:'Qual caminho você prefere?',options:[{id:'continue',label:'Continuar'},{id:'person',label:'Pessoa'}]}),node('wait','delay',{seconds:3600}),node('answer','text',{text:'Sua escolha foi registrada.'}),node('closed','text',{text:'Retornaremos no próximo horário.'}),node('human','human'),node('end','end')],[edge('owner','hours'),edge('hours','menu','open'),edge('hours','closed','closed'),edge('menu','wait','continue'),edge('menu','human','person'),edge('wait','answer'),edge('answer','end'),edge('closed','end')]);
 writeChannelAgentConfig(a.id,phone,{enabled:1,autonomy_level:2});t.after(()=>writeChannelAgentConfig(a.id,phone,{enabled:0,autonomy_level:0}));
 const bot=await publish(owner,flow,'Fluxo Aurora assinado');cleanupBot(t,owner,bot);assert.equal(bot.phone_number_id,phone);assert.ok(bot.pipeline_id);
 const catalog=await api(owner,'GET','/api/chatbots');for(const person of [alice,bob])assert.ok(catalog.owners.some(candidate=>candidate.id===person.id));assert.ok(!catalog.owners.some(candidate=>candidate.id===foreign.id));
 const firstCount=providerCalls.length,bad=await inbound(a,{phone,badSignature:true});assert.equal(bad.status,401);assert.equal(providerCalls.length,firstCount);assert.equal(contact(a,bad.number),undefined);
 const incoming=await inbound(a,{phone}),thread=conversation(a,incoming.number,phone),started=currentRun(thread);assert.equal(started.status,'waiting');assert.equal(thread.assigned_to,alice.id);
 assert.equal(providerCalls.length,firstCount+1);const menu=providerCalls.at(-1);assert.equal(menu.phone,phone);assert.equal(menu.body.type,'interactive');assert.equal(menu.body.interactive.body.text,`*${alice.name}:*\n\nQual caminho você prefere?`);
 const workflowDeal=get('SELECT * FROM deals WHERE contact_id=? AND stage_id IN(SELECT id FROM pipeline_stages WHERE pipeline_id=?)',[thread.contact_id,bot.pipeline_id]);assert.ok(workflowDeal);assert.equal(workflowDeal.owner_id,alice.id);
 await inbound(a,{phone,number:incoming.number,messageId:incoming.messageId});assert.equal(currentRun(thread).id,started.id);assert.equal(providerCalls.length,firstCount+1);assert.equal(get('SELECT count(*) n FROM inbound_agent_jobs WHERE conversation_id=?',[thread.id]).n,0);assert.equal(modelCalls.length,0);
 const option=menu.body.interactive.action.sections[0].rows[0],reply=await inbound(a,{phone,number:incoming.number,interactive:{type:'list_reply',list_reply:{id:option.id,title:'Continuar'}}});assert.equal(reply.status,200);assert.equal(currentRun(thread).status,'delayed');assert.equal(providerCalls.length,firstCount+1);
 assert.equal((await request('/api/cron/scheduled-messages')).status,401);
 run("UPDATE chatbot_jobs SET available_at='2000-01-01T00:00:00Z' WHERE run_id=? AND status='pending'",[started.id]);
 const resumed=await request('/api/cron/scheduled-messages',{headers:{authorization:'Bearer '+process.env.CRON_SECRET}});assert.equal(resumed.status,200);assert.equal(resumed.data.chatbots.sent,1);assert.equal(currentRun(thread).status,'completed');
 assert.equal(providerCalls.length,firstCount+2);const answer=providerCalls.at(-1);assert.equal(answer.phone,phone);assert.equal(answer.body.text.body,`*${alice.name}:*\n\nSua escolha foi registrada.`);
 const stored=get('SELECT * FROM messages WHERE whatsapp_message_id=?',[answer.id]);assert.equal(stored.content,answer.body.text.body);assert.equal(stored.conversation_id,thread.id);
 assert.deepEqual(all('SELECT * FROM inbound_agent_jobs WHERE conversation_id=?',[thread.id]),[],'Agent jobs already exist before the completed receipt is replayed');
 // A later operator mode change cannot make an old chatbot receipt a new AI trigger.
 run("UPDATE conversations SET mode='autopilot' WHERE id=?",[thread.id]);
 const modelsBeforeReplay=modelCalls.length;
 await inbound(a,{phone,number:incoming.number,messageId:reply.messageId,interactive:{type:'list_reply',list_reply:{id:option.id,title:'Continuar'}}});assert.equal(providerCalls.length,firstCount+2);assert.equal(get('SELECT count(*) n FROM inbound_agent_jobs WHERE conversation_id=?',[thread.id]).n,0);assert.equal(modelCalls.length,modelsBeforeReplay);
 const originalMetadata=get('SELECT metadata FROM messages WHERE whatsapp_message_id=?',[reply.messageId]).metadata;
 for(const legacyMetadata of ['{}','null']){
  run('UPDATE messages SET metadata=? WHERE whatsapp_message_id=?',[legacyMetadata,reply.messageId]);
  assert.equal((await inbound(a,{phone,number:incoming.number,messageId:reply.messageId,interactive:{type:'list_reply',list_reply:{id:option.id,title:'Continuar'}}})).status,200);
  assert.equal(providerCalls.length,firstCount+2);assert.equal(get('SELECT count(*) n FROM inbound_agent_jobs WHERE conversation_id=?',[thread.id]).n,0);assert.equal(modelCalls.length,modelsBeforeReplay);
 }
 run('UPDATE messages SET metadata=? WHERE whatsapp_message_id=?',[originalMetadata,reply.messageId]);
 await disable(owner,bot);
});

test('one person on two routed numbers keeps separate responsible/signature scopes; leave open clears only the second channel before human transfer',async t=>{
 const {owner}=await actors(),[firstPhone,secondPhone]=a.phones,first=graph(firstPhone,[node('owner','owner',{owner_id:alice.id,signature_enabled:true}),node('message','text',{text:'Canal primeiro.'}),node('end','end')],[edge('owner','message'),edge('message','end')]);
 const firstBot=await publish(owner,first,'Canal primeiro');cleanupBot(t,owner,firstBot);const catalog=await api(owner,'GET','/api/administration/whatsapp'),otherPipeline=catalog.pipelines.find(pipeline=>pipeline.id!==firstBot.pipeline_id&&pipeline.stages?.length);
 assert.ok(otherPipeline,'The fixture needs another valid routed sales pipeline');
 await api(owner,'PUT',`/api/administration/whatsapp/numbers/${secondPhone}/route`,{pipeline_id:otherPipeline.id,stage_id:otherPipeline.stages[0].id});
 const second=graph(secondPhone,[node('owner','owner',{owner_id:bob.id,signature_enabled:true}),node('signed','text',{text:'Canal segundo assinado.'}),node('open','owner',{owner_id:null,signature_enabled:false}),node('unsigned','text',{text:'Sem responsável definido.'}),node('human','human')],[edge('owner','signed'),edge('signed','open'),edge('open','unsigned'),edge('unsigned','human')]),secondBot=await publish(owner,second,'Canal segundo');cleanupBot(t,owner,secondBot);
 const firstIncoming=await inbound(a,{phone:firstPhone}),firstThread=conversation(a,firstIncoming.number,firstPhone),before=providerCalls.length;
 await inbound(a,{phone:secondPhone,number:firstIncoming.number});const secondThread=conversation(a,firstIncoming.number,secondPhone);assert.notEqual(firstThread.id,secondThread.id);assert.equal(currentRun(secondThread).status,'handoff_human');assert.equal(secondThread.mode,'human');assert.equal(secondThread.assigned_to,null);
 assert.equal(get('SELECT assigned_to FROM conversations WHERE id=?',[firstThread.id]).assigned_to,alice.id);
 const messages=providerCalls.slice(before);assert.equal(messages.length,2);assert.ok(messages.every(item=>item.phone===secondPhone));assert.equal(messages[0].body.text.body,`*${bob.name}:*\n\nCanal segundo assinado.`);assert.equal(messages[1].body.text.body,'Sem responsável definido.');
 const firstDeal=get('SELECT d.* FROM deals d JOIN pipeline_stages s ON s.id=d.stage_id WHERE d.contact_id=? AND s.pipeline_id=?',[firstThread.contact_id,firstBot.pipeline_id]),secondDeal=get('SELECT d.* FROM deals d JOIN pipeline_stages s ON s.id=d.stage_id WHERE d.contact_id=? AND s.pipeline_id=?',[secondThread.contact_id,secondBot.pipeline_id]);assert.equal(firstDeal.owner_id,alice.id);assert.equal(secondDeal.owner_id,null);assert.equal(get('SELECT count(*) n FROM inbound_agent_jobs WHERE conversation_id IN(?,?)',[firstThread.id,secondThread.id]).n,0);
 await disable(owner,firstBot);await disable(owner,secondBot);
});

test('closed hours chooses the closed branch; agent transfer is terminal and follows the selected number availability instead of another channel',async t=>{
 const {owner}=await actors(),phone=a.phones[0],flow=graph(phone,[node('hours','hours',hours(false)),node('open','text',{text:'Não deve ser enviado.'}),node('closed','text',{text:'Fora do horário.'}),node('agent','agent')],[edge('hours','open','open'),edge('hours','closed','closed'),edge('open','agent'),edge('closed','agent')]);
 writeChannelAgentConfig(a.id,a.phones[1],{enabled:1,autonomy_level:2});t.after(()=>writeChannelAgentConfig(a.id,a.phones[1],{enabled:0,autonomy_level:0}));
 const bot=await publish(owner,flow,'Agente indisponível deste canal');cleanupBot(t,owner,bot);const before=providerCalls.length,modelsBefore=modelCalls.length,incoming=await inbound(a,{phone}),thread=conversation(a,incoming.number,phone);
 assert.equal(providerCalls.length,before+1);assert.equal(providerCalls.at(-1).body.text.body,'Fora do horário.');assert.equal(currentRun(thread).status,'handoff_human');assert.equal(thread.mode,'human');assert.equal(get('SELECT count(*) n FROM inbound_agent_jobs WHERE conversation_id=?',[thread.id]).n,0);assert.equal(modelCalls.length,modelsBefore);
 const invalid=graph(phone,[node('agent','agent'),node('after','text',{text:'Não pode continuar após uma transferência.'}),node('end','end')],[edge('agent','after'),edge('after','end')]);
 await api(owner,'PATCH','/api/chatbots/'+bot.id,{revision:bot.revision,graph:invalid,enabled:true},400);
 await disable(owner,bot);writeChannelAgentConfig(a.id,a.phones[1],{enabled:0,autonomy_level:0});
});

test('an explicit Agent terminal releases chatbot ownership and queues only its one selected-number trigger',async t=>{
 const {owner}=await actors(),phone=a.phones[0],flow=graph(phone,[node('agent','agent')],[]),number='551198'+String(++serial).padStart(7,'0');
 writeChannelAgentConfig(a.id,phone,{enabled:1,autonomy_level:2});t.after(()=>writeChannelAgentConfig(a.id,phone,{enabled:0,autonomy_level:0}));
 run("INSERT INTO contacts(company_id,name,phone,whatsapp_id,consent_status,commercial_type) VALUES(?,'Pessoa autorizada do agente',?,?,'granted','lead')",[a.id,'+'+number,number]);
 const bot=await publish(owner,flow,'Transferir explicitamente para Agente');cleanupBot(t,owner,bot);
 const incoming=await inbound(a,{phone,number}),thread=conversation(a,number,phone),state=currentRun(thread),jobs=all('SELECT * FROM inbound_agent_jobs WHERE conversation_id=?',[thread.id]);
 assert.equal(state.status,'handoff_ai');assert.equal(thread.mode,'autopilot');assert.equal(jobs.length,1);assert.equal(jobs[0].message_id,state.last_input_id);assert.equal(jobs[0].conversation_id,thread.id);
 const queuedId=jobs[0].message_id,modelsBefore=modelCalls.length,sendsBefore=providerCalls.length;await inbound(a,{phone,number,messageId:incoming.messageId});
 const afterReplay=all('SELECT * FROM inbound_agent_jobs WHERE conversation_id=?',[thread.id]);assert.equal(afterReplay.length,1);assert.equal(afterReplay[0].message_id,queuedId);assert.equal(modelCalls.length,modelsBefore);assert.equal(providerCalls.length,sendsBefore);
 await disable(owner,bot);
});

test('another organization runs numeric option paths for non-Leads without AI, active funnels or commercial cards',async t=>{
 const {foreign:operator}=await actors(),phone=b.phones[0],flow=graph(phone,[node('owner','owner',{owner_id:foreign.id,signature_enabled:true}),node('menu','options',{text:'Escolha como continuar.',options:[{id:'continue',label:'Continuar'},{id:'human',label:'Atendente'}]}),node('answer','text',{text:'Resposta do fluxo Boreal.'}),node('end','end'),node('human','human')],[edge('owner','menu'),edge('menu','answer','continue'),edge('menu','human','human'),edge('answer','end')]);
 run('INSERT INTO company_agent_config(company_id,enabled,autonomy_level) VALUES(?,0,0) ON CONFLICT(company_id) DO UPDATE SET enabled=0,autonomy_level=0',[b.id]);for(const number of b.phones)writeChannelAgentConfig(b.id,number,{enabled:0,autonomy_level:0});
 const pipelineIds=all('SELECT id FROM pipelines WHERE company_id=? ORDER BY id',[b.id]).map(item=>item.id);run('UPDATE pipelines SET archived_at=? WHERE company_id=?',[new Date().toISOString(),b.id]);
 let bot=await publish(operator,flow,'Fluxo sem IA da Boreal');cleanupBot(t,operator,bot);assert.equal(bot.pipeline_id,null);bot=botOf(await api(operator,'PATCH','/api/chatbots/'+bot.id,{revision:bot.revision,name:'Fluxo Boreal independente do funil'}));assert.equal(bot.pipeline_id,null);
 const otherRuns=get('SELECT count(*) n FROM chatbot_runs WHERE company_id=?',[a.id]).n,modelsBefore=modelCalls.length;
 for(const [type,choice,status] of [['staff','1','completed'],['customer','2','handoff_human']]){
  const number='551197'+String(++serial).padStart(7,'0'),personId=id(run('INSERT INTO contacts(company_id,name,phone,whatsapp_id,consent_status,commercial_type,lifecycle,qualification) VALUES(?,?,?,?,?,?,?,?)',[b.id,'Contato '+type,'+'+number,number,'granted',type,type==='customer'?'customer':'lead',type==='customer'?'customer':'lead'])),before=providerCalls.length;
  assert.equal((await inbound(b,{phone,number})).status,200);const thread=conversation(b,number,phone),started=currentRun(thread);assert.equal(started.status,'waiting');assert.equal(started.deal_id,null);assert.equal(thread.assigned_to,foreign.id);assert.equal(providerCalls.length,before+1);assert.equal(providerCalls.at(-1).phone,phone);assert.equal(providerCalls.at(-1).body.interactive.body.text,`*${foreign.name}:*\n\nEscolha como continuar.`);
  await inbound(b,{phone,number,text:'9'});assert.equal(currentRun(thread).status,'waiting');assert.equal(providerCalls.length,before+1);
  await inbound(b,{phone,number,text:choice});assert.equal(currentRun(thread).status,status);assert.equal(get('SELECT mode FROM conversations WHERE id=?',[thread.id]).mode,'human');assert.equal(get('SELECT count(*) n FROM deals WHERE contact_id=?',[personId]).n,0);assert.equal(get('SELECT commercial_type FROM contacts WHERE id=?',[personId]).commercial_type,type);assert.equal(get('SELECT count(*) n FROM inbound_agent_jobs WHERE conversation_id=?',[thread.id]).n,0);
  if(choice==='1'){assert.equal(providerCalls.length,before+2);assert.equal(providerCalls.at(-1).body.text.body,`*${foreign.name}:*\n\nResposta do fluxo Boreal.`);}else assert.equal(providerCalls.length,before+1);
 }
 assert.equal(modelCalls.length,modelsBefore);assert.equal(get('SELECT count(*) n FROM chatbot_runs WHERE company_id=?',[a.id]).n,otherRuns);assert.equal(get('SELECT enabled FROM company_agent_config WHERE company_id=?',[b.id]).enabled,0);assert.equal(get('SELECT count(*) n FROM pipelines WHERE company_id=? AND archived_at IS NULL',[b.id]).n,0);assert.deepEqual(all('SELECT id FROM pipelines WHERE company_id=? ORDER BY id',[b.id]).map(item=>item.id),pipelineIds);await disable(operator,bot);
});

test('an early cron does not bypass a durable delay and a manual stop prevents late cron delivery or automatic restart',async t=>{
 const {foreign:operator}=await actors(),phone=b.phones[1],flow=graph(phone,[node('wait','delay',{seconds:3600}),node('message','text',{text:'Esta mensagem foi cancelada antes do prazo.'}),node('end','end')],[edge('wait','message'),edge('message','end')]),bot=await publish(operator,flow,'Espera cancelável Boreal');cleanupBot(t,operator,bot);
 const number='551196'+String(++serial).padStart(7,'0');run("INSERT INTO contacts(company_id,name,phone,whatsapp_id,consent_status,commercial_type) VALUES(?,'Lead sem card para espera',?,?,'granted','lead')",[b.id,'+'+number,number]);
 const before=providerCalls.length,incoming=await inbound(b,{phone,number}),thread=conversation(b,incoming.number,phone),started=currentRun(thread);assert.equal(started.status,'delayed');assert.equal(started.deal_id,null);assert.equal(get('SELECT count(*) n FROM deals WHERE contact_id=?',[thread.contact_id]).n,0);assert.equal(providerCalls.length,before);
 const early=await request('/api/cron/scheduled-messages',{headers:{authorization:'Bearer '+process.env.CRON_SECRET}});assert.equal(early.status,200);assert.equal(early.data.chatbots.sent,0);assert.equal(currentRun(thread).status,'delayed');assert.equal(providerCalls.length,before);
 const stopped=await api(operator,'DELETE',`/api/conversations/${thread.id}/chatbot`);assert.equal(stopped.run.status,'canceled');
 run("UPDATE chatbot_jobs SET available_at='2000-01-01T00:00:00Z' WHERE run_id=?",[started.id]);const late=await request('/api/cron/scheduled-messages',{headers:{authorization:'Bearer '+process.env.CRON_SECRET}});assert.equal(late.status,200);assert.equal(late.data.chatbots.sent,0);assert.equal(providerCalls.length,before);assert.equal(currentRun(thread).status,'canceled');
 await inbound(b,{phone,number:incoming.number,text:'Outra mensagem depois da pausa.'});assert.equal(currentRun(thread).id,started.id);assert.equal(currentRun(thread).status,'canceled');assert.equal(providerCalls.length,before);assert.equal(get('SELECT count(*) n FROM pipelines WHERE company_id=? AND archived_at IS NULL',[b.id]).n,0);await disable(operator,bot);
});
