import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCipheriv,createHash,randomBytes} from 'node:crypto';

const workerSource=readFileSync(new URL('../src/chatbot-worker.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace('export function processChatbotJobs','function processChatbotJobs');
const plain=value=>JSON.parse(JSON.stringify(value));
const job=(id,extra={})=>({kind:'text',job:{id,claim_token:`claim-${id}`},run:{id,version:1},company_id:2,conversation_id:20,contact_id:200,to:'5561999990001',text:`Mensagem ${id}`,phone_number_id:'7654321',...extra});
const wait=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(jobs,{send=async()=>({id:'wamid.test',status:'sent',simulated:false}),valid=()=>true,beforePersist=async()=>{},nextDue=null}={}){
 const events=[],finishes=[],claimed=new Set(),committed=new Set();let phase=null,writes=0;
 const core={
  claimChatbotJob(scope){
   assert.equal(phase,'write');
   const index=jobs.findIndex(item=>(scope.companyId===null||item.company_id===scope.companyId)&&(scope.conversationId===null||item.conversation_id===scope.conversationId));
   if(index<0)return null;const value=jobs.splice(index,1)[0];if(value.job)claimed.add(value.job.id);events.push(['claim',value.job?.id]);return value;
  },
  validateChatbotJob(value){assert.equal(phase,'read');assert.ok(committed.has(value.job.id),'claim must be durable before preparing the provider');return valid(value);},
  finishChatbotJob(value,outcome){assert.equal(phase,'write');assert.ok(committed.has(value.job.id));finishes.push({id:value.job.id,...plain(outcome)});events.push(['finish',value.job.id,outcome.status]);return {applied:true,handoffs:[]};},
  nextChatbotJobDue(){assert.equal(phase,'read');return nextDue;}
 };
 const prepare=(to,payload,companyId,options)=>{
  assert.equal(phase,'read');events.push(['prepare',to,plain(payload),companyId,plain(options)]);
  return async()=>{assert.equal(phase,null,'provider must never run under a SQLite reservation');events.push(['provider',payload]);return send({to,payload,companyId,options});};
 };
 const process=vm.runInNewContext(workerSource+'\nprocessChatbotJobs',{...core,prepareWhatsAppTextDelivery:prepare,prepareWhatsAppListDelivery:prepare});
 const read=async callback=>{assert.equal(phase,null);phase='read';try{const value=callback();assert.equal(typeof value?.then,'undefined');return value;}finally{phase=null;}};
 const write=async callback=>{
  assert.equal(phase,null);phase='write';const number=++writes;
  try{const value=callback();assert.equal(typeof value?.then,'undefined','write callbacks stay synchronous');await beforePersist({number,value,events});for(const id of claimed)committed.add(id);return value;}finally{phase=null;}
 };
 return {process,read,write,events,finishes,core,run:options=>process({read,write,companyId:2,conversationId:20,...options})};
}

test('text and interactive jobs prepare the original number after a durable claim and run providers outside every database phase',async()=>{
 let providerId=0;
 const f=fixture([job(1),job(2,{kind:'options',text:'Escolha um serviço',options:[{id:'cb:run:n:a',title:'Orçamento'}]})],{send:async()=>({id:`wamid.${++providerId}`,status:'sent',simulated:false,raw:{secret:'never persist provider response'}})});
 const result=await f.run();assert.equal(result.sent,2);assert.equal(result.processed,2);
 const preparations=f.events.filter(event=>event[0]==='prepare');assert.equal(preparations.length,2);
 for(const item of preparations){assert.equal(item[1],'5561999990001');assert.equal(item[3],2);assert.deepEqual(item[4],{conversationId:20,phoneNumberId:'7654321'});}
 assert.deepEqual(preparations[1][2],{text:'Escolha um serviço',options:[{id:'cb:run:n:a',title:'Orçamento'}],button:'Ver opções'});
 assert.deepEqual(f.finishes.map(item=>item.delivery.id),['wamid.1','wamid.2']);
 for(const item of f.finishes){assert.equal(item.delivery.phone_number_id,'7654321');assert.equal('raw' in item.delivery,false);}
});

test('concurrent invocations of the same scope coalesce while provider latency leaves reads available',async()=>{
 const started=Promise.withResolvers(),gate=Promise.withResolvers();let sends=0;
 const f=fixture([job(1)],{send:async()=>{sends++;started.resolve();await gate.promise;return {id:'wamid.slow',status:'sent'};}});
 const one=f.run();await started.promise;const two=f.run();assert.equal(one,two);
 assert.equal(await f.read(()=>42),42);assert.equal(sends,1);gate.resolve();
 const result=await one;assert.equal(result.sent,1);assert.equal((await two).sent,1);assert.equal(sends,1);
});

test('claim persistence and completion persistence both precede the next provider, and a rejected claim never sends',async()=>{
 const claimed=Promise.withResolvers(),commit=Promise.withResolvers(),finishing=Promise.withResolvers(),finishCommit=Promise.withResolvers();let sends=0;
 const f=fixture([job(1),job(2)],{send:async()=>({id:`wamid.${++sends}`,status:'sent'}),beforePersist:async({number})=>{
  if(number===1){claimed.resolve();await commit.promise;}if(number===2){finishing.resolve();await finishCommit.promise;}
 }});
 const operation=f.run();await claimed.promise;assert.equal(sends,0);commit.resolve();await finishing.promise;assert.equal(sends,1);finishCommit.resolve();assert.equal((await operation).sent,2);
 const denied=fixture([job(3)],{send:async()=>assert.fail('uncommitted claim cannot send'),beforePersist:async()=>{throw Error('snapshot refused');}});
 await assert.rejects(denied.run(),/snapshot refused/);assert.equal(denied.events.some(event=>event[0]==='provider'),false);
});

test('pause, removal, takeover or revoked consent discovered on the fresh read prevent unsent jobs',async()=>{
 const stale=fixture([job(1)],{valid:()=>false,send:async()=>assert.fail('stale job must not send')});
 const result=await stale.run();assert.equal(result.skipped,1);assert.equal(stale.finishes[0].status,'skipped');
 const blocked=fixture([job(2)],{valid:()=>{throw Object.assign(Error('blocked'),{code:'WHATSAPP_WINDOW_CLOSED'});},send:async()=>assert.fail('blocked window must not send')});
 assert.equal((await blocked.run()).failed,1);assert.equal(blocked.finishes[0].error.code,'WHATSAPP_WINDOW_CLOSED');
 const noOrigin=fixture([job(3,{phone_number_id:undefined})],{send:async()=>assert.fail('an unpinned job must not use the active number')});
 assert.equal((await noOrigin.run()).failed,1);assert.equal(noOrigin.finishes[0].error.code,'CHATBOT_ORIGIN_REQUIRED');
});

test('ambiguous provider results become reconciliation holds without retrying, while explicit rejection is failed',async()=>{
 let calls=0;
 const f=fixture([job(1),job(2),job(3)],{send:async()=>{
  calls++;if(calls===1)throw Object.assign(Error('timeout with sensitive recipient'),{code:'DELIVERY_UNKNOWN'});
  if(calls===2)throw Object.assign(Error('access token in upstream message'),{upstreamStatus:400,code:'WHATSAPP_PROVIDER_ERROR'});
  throw Object.assign(Error('gateway may have accepted'),{upstreamStatus:503,code:'WHATSAPP_PROVIDER_ERROR'});
 }});
 const result=await f.run();assert.equal(calls,3);assert.equal(result.unknown,2);assert.equal(result.failed,1);
 assert.deepEqual(f.finishes.map(item=>item.status),['unknown','failed','unknown']);
 assert.equal(JSON.stringify(f.finishes).includes('sensitive recipient'),false);assert.equal(JSON.stringify(f.finishes).includes('access token'),false);
});

test('a provider-accepted message is never replayed after uncertain final persistence',async()=>{
 let sends=0,refuseOnce=true;
 const f=fixture([job(1),job(2)],{send:async()=>({id:`wamid.accepted-${++sends}`,status:'sent'}),beforePersist:async({value})=>{if(value?.applied&&refuseOnce){refuseOnce=false;throw Error('commit acknowledgement lost');}}});
 const result=await f.run();assert.equal(sends,1);assert.equal(result.unknown,1);assert.equal(result.sent,0);
 assert.deepEqual(f.finishes.map(item=>item.status),['sent','unknown']);assert.equal(f.finishes[1].delivery.id,'wamid.accepted-1');assert.equal(f.finishes[1].error.code,'CHATBOT_PERSISTENCE_PENDING');
});

test('durable timers return a due timestamp without sleeping and handoffs remain bounded to the requested scope',async()=>{
 const due=new Date(Date.now()+120000).toISOString();
 const values=[{company_id:2,conversation_id:20,message_id:7},{company_id:2,conversation_id:20,message_id:7},{company_id:3,conversation_id:20,message_id:8},{company_id:2,conversation_id:21,message_id:9},{company_id:2,conversation_id:20,message_id:0}];
 const f=fixture([{kind:'state',company_id:2,conversation_id:20,handoffs:values}],{nextDue:due,send:async()=>assert.fail('timer and handoff have no provider')});
 const result=await f.run();assert.equal(result.next_due_at,due);assert.deepEqual(plain(result.handoffs),[values[0]]);assert.equal(result.sent,0);
 const short=fixture([job(1)],{nextDue:due});assert.equal((await short.run({deadline:Date.now()+1000})).processed,0);assert.equal(short.events.length,0);
});

test('step limits bound immediate chains and a failure does not poison the local execution slot',async()=>{
 const f=fixture([job(1),job(2)]);assert.equal((await f.run({maxSteps:1})).sent,1);assert.equal((await f.run({maxSteps:1})).sent,1);
 assert.throws(()=>f.run({companyId:0}),/inválido/);assert.throws(()=>f.run({maxSteps:101}),/inválido/);
 await wait();assert.equal((await f.run()).processed,0);
 let failOnce=true;
 const recovery=fixture([job(3),job(4)],{beforePersist:async()=>{if(failOnce){failOnce=false;throw Error('temporary snapshot failure');}}});
 await assert.rejects(recovery.run(),/temporary snapshot failure/);assert.equal((await recovery.run()).sent,1);
});

const whatsappSource=readFileSync(new URL('../src/whatsapp.js',import.meta.url),'utf8');
const listSource=whatsappSource.slice(whatsappSource.indexOf('export function prepareWhatsAppListDelivery'),whatsappSource.indexOf('export async function sendWhatsAppReaction')).replace('export function','function');
function listFixture(){
 const calls=[],validations=[];let connected=true;
 const prepare=vm.runInNewContext(listSource+'\nprepareWhatsAppListDelivery',{
  validateRecipient:(...values)=>validations.push(values),config:(_company,options)=>({connected,token:'synthetic-number-key',phoneNumberId:options.phoneNumberId,apiVersion:'v26.0'}),
  metaTestRecipient:value=>value,simulationOrThrow:()=>({id:'simulation-only',simulated:true,status:'queued'}),
  providerRequest:async(url,options)=>{calls.push({url,options});return {id:'wamid.list',status:'sent'};}
 });
 return {prepare,calls,validations,disconnect:()=>{connected=false;}};
}
test('the actual list provider emits Cloud API payloads with immutable IDs, correct number and strict official field bounds',async()=>{
 const f=listFixture(),items=Array.from({length:10},(_,index)=>({id:`cb:run:node:${index}`,title:'T'.repeat(24),description:'D'.repeat(72)}));
 const send=f.prepare('5561999990001',{text:'X'.repeat(1024),button:'B'.repeat(20),options:items},2,{conversationId:20,phoneNumberId:'origin-number'});
 assert.equal(f.calls.length,0);items[0].title='changed after preparation';assert.equal((await send()).id,'wamid.list');
 const call=f.calls[0];assert.match(call.url,/\/v26\.0\/origin-number\/messages$/);assert.equal(call.options.headers.Authorization,'Bearer synthetic-number-key');
 const payload=JSON.parse(call.options.body);assert.equal(payload.type,'interactive');assert.equal(payload.interactive.type,'list');assert.equal(payload.interactive.action.sections[0].rows[0].title,'T'.repeat(24));assert.equal(payload.interactive.action.sections[0].rows.length,10);
 assert.equal(f.validations[0][1],2);assert.equal(f.validations[0][2].phoneNumberId,'origin-number');
 for(const list of [
  {text:'x',options:Array(11).fill({id:'a',title:'a'})},{text:'x',options:[{id:'a',title:'a'},{id:'a',title:'b'}]},
  {text:'x',options:[{id:'a',title:'x'.repeat(25)}]},{text:'x',options:[{id:'a',title:'a',description:'x'.repeat(73)}]},
  {text:'x'.repeat(1025),options:[{id:'a',title:'a'}]},{text:'x',button:'x'.repeat(21),options:[{id:'a',title:'a'}]},
  {text:'x',options:[{id:'x'.repeat(201),title:'a'}]}
 ])assert.throws(()=>f.prepare('5561999990001',list,2,{phoneNumberId:'origin-number'}),error=>error.code==='WHATSAPP_INVALID_LIST');
 assert.equal(f.calls.length,1);f.disconnect();assert.equal((await f.prepare('5561999990001',{text:'x',options:[{id:'a',title:'a'}]},2,{phoneNumberId:'origin-number'})()).simulated,true);
});

test('the imported worker, real SQLite graph and real provider preparers send a pinned text/list chain and finish the selected branch',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'chatbot-worker-integration-')),originalFetch=globalThis.fetch;
 for(const key of Object.keys(process.env))if(/^(ORACLE_|SUPABASE_|META_|WHATSAPP_)/.test(key))delete process.env[key];
 Object.assign(process.env,{DATABASE_PATH:join(directory,'fixture.sqlite'),NODE_ENV:'test',ATENVA_SNAPSHOT_PROVIDER:'',SNAPSHOT_SYNC_KEY:'',WHATSAPP_SIMULATE:'false',INTEGRATION_ENCRYPTION_KEY:'synthetic-chatbot-worker-vault',ADMIN_EMAIL:'synthetic@worker.test',ADMIN_PASSWORD:'SyntheticWorker!2026',PLATFORM_PRIMARY_ADMIN_EMAIL:'synthetic@worker.test',BOOTSTRAP_MASTER_EMAILS:''});
 let database;
 try{
  database=await import('../src/db.js');const {run,get,all,ensureCompanyPipelines}=database;
  const {seed}=await import('../src/seed.js');seed();
  const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Worker fixture','chatbot-worker-fixture','active')").lastInsertRowid);ensureCompanyPipelines(company);
  const user=Number(run("INSERT INTO users(name,email,password_hash,role,is_active,active_company_id) VALUES('Fixture','worker-owner@fixture.test','synthetic-unused-hash','admin',1,?)",[company]).lastInsertRowid);
  run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'owner',1)",[company,user]);
  const ready={accessToken:'synthetic-worker-number-key',appSecret:'synthetic-worker-app-secret',verifyToken:'synthetic-worker-verify',businessAccountId:'7654321',connectedAt:'2026-11-01T00:00:00Z',webhooksSubscribed:true,apiVersion:'v26.0'},numbers=['111','222'].map(phoneNumberId=>({...ready,phoneNumberId})),config={...ready,...numbers[1],activePhoneNumberId:'222',numbers};
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY).digest(),iv),encrypted=Buffer.concat([cipher.update(JSON.stringify(config)),cipher.final()]);
  run('INSERT INTO settings(key,value) VALUES(?,?)',[`integration:meta-whatsapp:${company}`,['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),encrypted.toString('base64url')].join('.')]);
  const contact=Number(run("INSERT INTO contacts(company_id,name,phone,whatsapp_id,consent_status,commercial_type) VALUES(?,'Fixture contact','5561999990001','5561999990001','granted','lead')",[company]).lastInsertRowid);
  const conversation=Number(run("INSERT INTO conversations(contact_id,mode,customer_window_until) VALUES(?,'human',?)",[contact,new Date(Date.now()+3600000).toISOString()]).lastInsertRowid);
  run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,status,metadata) VALUES(?,'inbound','contact','text','Olá','received',?)",[conversation,JSON.stringify({phone_number_id:'111'})]);
  const pipeline=get("SELECT id FROM pipelines WHERE company_id=? AND kind='sales' ORDER BY id LIMIT 1",[company]).id,context={user:{id:user,companyId:company,role:'admin',companyRole:'owner'}};
  const {chatbotApi,onChatbotInbound,conversationChatbotState}=await import('../src/chatbots.js');
  const graph={version:1,start_node_id:'s',nodes:[{id:'s',type:'start',data:{}},{id:'t',type:'text',data:{text:'Bem-vindo'}},{id:'o',type:'options',data:{text:'O que deseja?',options:[{id:'sales',label:'Vendas'}]}},{id:'e',type:'end',data:{}}],edges:[{source:'s',target:'t'},{source:'t',target:'o'},{source:'o',sourceHandle:'sales',target:'e'}]};
  let bot=chatbotApi('POST','/api/chatbots',{name:'Worker integration',phone_number_id:'111',pipeline_id:pipeline,graph},context);
  bot=chatbotApi('PATCH',`/api/chatbots/${bot.id}`,{revision:bot.revision,enabled:true},context);
  chatbotApi('POST',`/api/conversations/${conversation}/chatbot`,{bot_id:bot.id},context);
  let phase=null;const calls=[];
  globalThis.fetch=async(url,options)=>{assert.equal(phase,null,'network cannot hold a database phase');assert.equal(new URL(url).hostname,'graph.facebook.com');assert.match(new URL(url).pathname,/\/111\/messages$/);calls.push(JSON.parse(options.body));return Response.json({messages:[{id:`wamid.worker-integration-${calls.length}`}]});};
  const read=async callback=>{assert.equal(phase,null);phase='read';try{return callback();}finally{phase=null;}},write=async callback=>{assert.equal(phase,null);phase='write';try{const value=callback();assert.equal(typeof value?.then,'undefined');return value;}finally{phase=null;}};
  const {processChatbotJobs}=await import('../src/chatbot-worker.js'),result=await processChatbotJobs({read,write,companyId:company,conversationId:conversation});
  assert.equal(result.sent,2);assert.equal(calls[0].type,'text');assert.equal(calls[1].type,'interactive');assert.equal(calls[1].interactive.action.sections[0].rows[0].title,'Vendas');
  assert.equal(conversationChatbotState(company,conversation).status,'waiting');
  const messages=all("SELECT sender_type,type,metadata FROM messages WHERE conversation_id=? AND direction='outbound' ORDER BY id",[conversation]);assert.equal(messages.length,2);for(const message of messages){assert.equal(message.sender_type,'system');assert.equal(JSON.parse(message.metadata).phone_number_id,'111');}
  const option=calls[1].interactive.action.sections[0].rows[0],reply=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,status,metadata) VALUES(?,'inbound','contact','interactive','Vendas','received',?)",[conversation,JSON.stringify({phone_number_id:'111',interactive_reply:{type:'list_reply',id:option.id,title:'Vendas'},reply_to_provider_id:'wamid.worker-integration-2'})]).lastInsertRowid);
  assert.equal(onChatbotInbound({companyId:company,conversationId:conversation,messageId:reply,phoneNumberId:'111'}).handled,true);
  const ended=await processChatbotJobs({read,write,companyId:company,conversationId:conversation});assert.equal(ended.sent,0);assert.equal(ended.handoffs.length,0);assert.equal(ended.next_due_at,null);assert.equal(conversationChatbotState(company,conversation).status,'completed');assert.equal(calls.length,2);
 }finally{globalThis.fetch=originalFetch;database?.closeDatabase();rmSync(directory,{recursive:true,force:true});}
});
