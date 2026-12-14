import test,{beforeEach,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCipheriv,createHash,randomBytes} from 'node:crypto';
const folder=mkdtempSync(join(tmpdir(),'atenva-chatbot-agent-'));
for(const key of Object.keys(process.env))if(/^(ORACLE_|SUPABASE_|META_|WHATSAPP_|AI_)/.test(key))delete process.env[key];
Object.assign(process.env,{DATABASE_PATH:join(folder,'fixture.db'),NODE_ENV:'test',VERCEL:'',WHATSAPP_SIMULATE:'true',SESSION_SECRET:'synthetic-chatbot-agent-only',INTEGRATION_ENCRYPTION_KEY:'synthetic-chatbot-agent-vault',ATENVA_SNAPSHOT_PROVIDER:''});
const {get,run,all,closeDatabase,ensureCompanyPipelines}=await import('../src/db.js');const {seed}=await import('../src/seed.js');seed();
const {chatbotApi,claimChatbotJob,finishChatbotJob,conversationHasChatbot,conversationChatbotState}=await import('../src/chatbots.js');
const {queueInboundMessage,processInboundMessage,processPendingInboundMessagesWithDatabase,ensureCompanyAgentConfig}=await import('../src/agent.js');
const {generationBlockReason}=await import('../src/agent-runtime.js');
const {ensureAgentChannels,writeChannelAgentConfig}=await import('../src/agent-channel-scope.js');
const originalFetch=globalThis.fetch,other=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Other bot agent','other-bot-agent','active')").lastInsertRowid);ensureCompanyPipelines(other);
run("UPDATE users SET role='admin',is_active=1 WHERE id=1");
const phones=new Map([[1,'910001'],[other,'910002']]);
for(const companyId of [1,other]){
 ensureCompanyAgentConfig(companyId);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,1,'owner',1) ON CONFLICT(company_id,user_id) DO UPDATE SET role='owner',is_active=1",[companyId]);
 const pipeline=get("SELECT id FROM pipelines WHERE company_id=? AND kind='sales' ORDER BY id LIMIT 1",[companyId]);if(!get('SELECT 1 FROM pipeline_stages WHERE pipeline_id=?',[pipeline.id]))run("INSERT INTO pipeline_stages(name,display_name,position,local_position,company_id,pipeline_id) VALUES('Bot entry','Entrada',(SELECT COALESCE(MAX(position),0)+1 FROM pipeline_stages),1,?,?)",[companyId,pipeline.id]);
 const value={accessToken:'synthetic-only',phoneNumberId:phones.get(companyId),businessAccountId:'810001',apiVersion:'v26.0'},iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY).digest(),iv),bytes=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);run('INSERT INTO settings(key,value) VALUES(?,?)',[`integration:meta-whatsapp:${companyId}`,['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),bytes.toString('base64url')].join('.')]);
 ensureAgentChannels(companyId);
}
let serial=0;
const context=companyId=>({user:{id:1,role:'admin',companyRole:'owner',companyId}});
const call=(method,path,body={},companyId=1)=>chatbotApi(method,path,body,context(companyId),new URL('http://fixture'+path));
const node=(id,type,data={})=>({id,type,position:{x:0,y:0},data});
function graph(type='agent'){
 if(type==='options')return {version:1,start_node_id:'start',nodes:[node('start','start'),node('menu','options',{text:'Escolha um caminho',options:[{id:'continue',label:'Continuar'}]}),node('done','agent')],edges:[{source:'start',target:'menu'},{source:'menu',sourceHandle:'continue',target:'done'}]};
 if(type==='delay')return {version:1,start_node_id:'start',nodes:[node('start','start'),node('wait','delay',{seconds:60}),node('done','agent')],edges:[{source:'start',target:'wait'},{source:'wait',target:'done'}]};
 return {version:1,start_node_id:'start',nodes:[node('start','start'),node('done',type)],edges:[{source:'start',target:'done'}]};
}
function bot(type='agent',companyId=1){const pipeline=get("SELECT id FROM pipelines WHERE company_id=? AND kind='sales' ORDER BY id LIMIT 1",[companyId]);return call('POST','/api/chatbots',{name:`Synthetic bot ${++serial}`,phone_number_id:phones.get(companyId),pipeline_id:pipeline.id,enabled:true,graph:graph(type)},companyId);}
function thread(companyId=1,{audio=false}={}){const contact=Number(run("INSERT INTO contacts(company_id,name,phone,whatsapp_id,consent_status,commercial_type) VALUES(?,'Pessoa sintética',?,?,'granted','lead')",[companyId,`+551190${String(++serial).padStart(7,'0')}`,`551190${String(serial).padStart(7,'0')}`]).lastInsertRowid),id=Number(run("INSERT INTO conversations(contact_id,mode,customer_window_until) VALUES(?,'autopilot',?)",[contact,new Date(Date.now()+3600000).toISOString()]).lastInsertRowid),message=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,status,metadata) VALUES(?,'inbound','contact',?,?,'received',?)",[id,audio?'audio':'text',audio?'[Áudio em processamento] Transcrição pendente.':'Como funciona?',JSON.stringify({phone_number_id:phones.get(companyId),...(audio?{audio_pending:true,audio_data:'data:audio/ogg;base64,c3ludGhldGlj'}:{})})]).lastInsertRowid);return {companyId,id,contact,message};}
const start=(item,selected)=>call('POST',`/api/conversations/${item.id}/chatbot`,{bot_id:selected.id},item.companyId).run;
function model(hook){Object.assign(process.env,{AI_API_URL:'https://synthetic-chatbot-agent.invalid/model',AI_API_KEY:'fixture-only',AI_MODEL:'fixture-model'});globalThis.fetch=async(url,options)=>{assert.equal(String(url),process.env.AI_API_URL,'no WhatsApp or audio provider may be contacted');const value=await hook(JSON.parse(options.body));return Response.json({model:'fixture-model',choices:[{message:{content:JSON.stringify({response:value||'Resposta atual',analysis:{intent:'produto',confidence:.99},contact_updates:[],applied_rule_ids:[],source_ids:[]})}}]});};}
beforeEach(()=>{run('DELETE FROM chatbot_runs');run('DELETE FROM chatbots');run('UPDATE company_agent_config SET enabled=1,autonomy_level=1');for(const [companyId,phone]of phones)writeChannelAgentConfig(companyId,phone,{enabled:1,autonomy_level:1});for(const key of ['AI_API_URL','AI_API_KEY','AI_MODEL'])delete process.env[key];globalThis.fetch=async()=>assert.fail('no network is allowed in this test');});
after(()=>{globalThis.fetch=originalFetch;closeDatabase();rmSync(folder,{recursive:true,force:true});});

test('every active or uncertain chatbot state excludes AI queuing, transcription and generation',async()=>{
 const selected=bot('options'),item=thread(1,{audio:true}),started=start(item,selected);
 for(const status of ['running','sending','waiting','delayed','unknown','failed']){
  run('UPDATE chatbot_runs SET status=? WHERE id=?',[status,started.id]);assert.equal(conversationHasChatbot(1,item.id),true);assert.equal(queueInboundMessage(item.id,item.message),false);
  assert.equal(generationBlockReason(item.id,item.message),'chatbot_active');const result=await processInboundMessage(item.id,item.message);assert.equal(result.status,'chatbot');assert.equal(get('SELECT count(*) n FROM agent_runs WHERE conversation_id=?',[item.id]).n,0);
  assert.equal(JSON.parse(get('SELECT metadata FROM messages WHERE id=?',[item.message]).metadata).audio_pending,true);
 }
 assert.equal(conversationHasChatbot(other,item.id),false);const foreign=thread(other);assert.equal(conversationHasChatbot(1,foreign.id),false);assert.equal(queueInboundMessage(foreign.id,foreign.message),true);
});

test('a bot entering during a model read discards the old response without AI effects or provider retries',async()=>{
 const selected=bot('options'),item=thread();let calls=0;model(()=>{calls++;start(item,selected);return 'Não deve aparecer';});
 const result=await processInboundMessage(item.id,item.message);assert.equal(result.reason,'chatbot_active');assert.equal(calls,1);assert.equal(get("SELECT count(*) n FROM messages WHERE conversation_id=? AND sender_type='ai'",[item.id]).n,0);assert.equal(get('SELECT count(*) n FROM deals WHERE contact_id=?',[item.contact]).n,0);
});

test('a bot that starts and ends during a model read still invalidates the old generation',async()=>{
 const selected=bot('end'),item=thread();let calls=0;model(()=>{calls++;start(item,selected);claimChatbotJob({companyId:1,conversationId:item.id});return 'Texto antigo';});
 const result=await processInboundMessage(item.id,item.message);assert.equal(result.reason,'chatbot_changed');assert.equal(calls,1);assert.equal(conversationHasChatbot(1,item.id),false);assert.equal(conversationChatbotState(1,item.id).status,'completed');assert.equal(get("SELECT count(*) n FROM messages WHERE conversation_id=? AND sender_type='ai'",[item.id]).n,0);
});

test('an explicit bot-to-agent handoff requeues only a pre-send discarded processing job and produces exactly one fresh response',async()=>{
 const selected=bot('agent'),item=thread();assert.equal(queueInboundMessage(item.id,item.message),true);let calls=0;
 model(()=>{calls++;if(calls===1){start(item,selected);const state=claimChatbotJob({companyId:1,conversationId:item.id});assert.equal(state.kind,'state');assert.equal(state.handoffs[0].message_id,item.message);}return calls===1?'Texto antigo':'Texto fresco após chatbot';});
 const execute=()=>processPendingInboundMessagesWithDatabase(1,item.message,Date.now()+90000,async callback=>callback());
 const first=await execute();assert.equal(first.results[0].status,'retry_scheduled');assert.equal(first.results[0].agent.reason,'chatbot_changed');assert.equal(get('SELECT status FROM inbound_agent_jobs WHERE message_id=?',[item.message]).status,'pending');assert.equal(get("SELECT count(*) n FROM messages WHERE conversation_id=? AND sender_type='ai'",[item.id]).n,0);
 const second=await execute();assert.equal(second.results[0].agent.status,'suggested');assert.equal(calls,2);const messages=all("SELECT content FROM messages WHERE conversation_id=? AND sender_type='ai'",[item.id]);assert.equal(messages.length,1);assert.match(messages[0].content,/Texto fresco após chatbot/);assert.doesNotMatch(messages[0].content,/Texto antigo/);assert.equal((await execute()).processed,0);assert.equal(calls,2);
});

test('completed or human handoffs never reset a processing job for spontaneous replay',async()=>{
 for(const type of ['end','human']){const selected=bot(type),item=thread();assert.equal(queueInboundMessage(item.id,item.message),true);let calls=0;model(()=>{calls++;start(item,selected);claimChatbotJob({companyId:1,conversationId:item.id});return 'Não enviar';});
  const result=await processPendingInboundMessagesWithDatabase(1,item.message,Date.now()+90000,async callback=>callback());assert.equal(result.results[0].status,'completed');assert.equal(calls,1);assert.equal(get('SELECT status FROM inbound_agent_jobs WHERE message_id=?',[item.message]).status,'completed');assert.equal(get("SELECT count(*) n FROM messages WHERE conversation_id=? AND sender_type='ai'",[item.id]).n,0);call('PATCH',`/api/chatbots/${selected.id}`,{revision:selected.revision,enabled:false});}
});

test('handing off to an unavailable number agent returns the conversation to human without changing global activation',()=>{
 const selected=bot('agent'),item=thread();run('UPDATE company_agent_config SET enabled=0,autonomy_level=0 WHERE company_id=1');writeChannelAgentConfig(1,phones.get(1),{enabled:0,autonomy_level:0});start(item,selected);const state=claimChatbotJob({companyId:1,conversationId:item.id});assert.deepEqual(state.handoffs,[]);assert.deepEqual({...get('SELECT enabled,autonomy_level FROM company_agent_config WHERE company_id=1')},{enabled:0,autonomy_level:0});assert.equal(get('SELECT mode FROM conversations WHERE id=?',[item.id]).mode,'human');assert.equal(queueInboundMessage(item.id,item.message),false);
});

test('waiting option lists and delayed transitions retain exclusive ownership until the flow releases it',()=>{
 const selected=bot('options'),item=thread();start(item,selected);const job=claimChatbotJob({companyId:1,conversationId:item.id});assert.equal(job.kind,'options');finishChatbotJob(job,{status:'sent',delivery:{id:'wamid.synthetic-menu',status:'sent',simulated:true}});assert.equal(conversationChatbotState(1,item.id).status,'waiting');assert.equal(queueInboundMessage(item.id,item.message),false);
 call('PATCH',`/api/chatbots/${selected.id}`,{revision:selected.revision,enabled:false});const delayed=bot('delay'),otherItem=thread();start(otherItem,delayed);claimChatbotJob({companyId:1,conversationId:otherItem.id});assert.equal(conversationChatbotState(1,otherItem.id).status,'delayed');assert.equal(queueInboundMessage(otherItem.id,otherItem.message),false);
});
