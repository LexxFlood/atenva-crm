import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCipheriv,createHash,randomBytes,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';

const folder=mkdtempSync(join(tmpdir(),'atenva-chatbots-'));
Object.assign(process.env,{DATABASE_PATH:join(folder,'db'),NODE_ENV:'test',INTEGRATION_ENCRYPTION_KEY:'chatbots-synthetic-encryption-key',WHATSAPP_SIMULATE:'true'});
for(const key of ['ATENVA_SNAPSHOT_PROVIDER','ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','SUPABASE_DELTA_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY'])delete process.env[key];
const database=await import('../src/db.js'),{run,get,all,ensureCompanyPipelines}=database;
const {seed}=await import('../src/seed.js');seed();
const core=await import('../src/chatbots.js');
const {applyChatbotSchema}=await import('../src/chatbot-schema.js');
const {bufferTextReceipt}=await import('../src/text-receipts.js');
const {deletePlatformUser}=await import('../src/platform-administration.js');
const {ensureAgentChannels,writeChannelAgentConfig}=await import('../src/agent-channel-scope.js');
const {saveWhatsAppNumberRoute}=await import('../src/whatsapp-number-routing.js');
const {generationBlockReason}=await import('../src/agent-runtime.js');
after(()=>{database.closeDatabase();rmSync(folder,{recursive:true,force:true});});
let serial=0;
function tenant(){
 const n=++serial,company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",[`Chatbot company ${n}`,`chatbots-${n}`]).lastInsertRowid);ensureCompanyPipelines(company);
 const user=Number(run("INSERT INTO users(name,email,role,is_active,active_company_id) VALUES(?,?,'admin',1,?)",[`Person ${n}`,`chatbots-${n}@fixture.test`,company]).lastInsertRowid);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'owner',1)",[company,user]);
 const phone=String(810000+company),otherPhone=String(910000+company),ready={accessToken:'synthetic-only-token',appSecret:'synthetic-only-app',verifyToken:'synthetic-only-verify',businessAccountId:'600001',connectedAt:'2026-11-01 12:00:00',webhooksSubscribed:true,apiVersion:'v26.0'},numbers=[{...ready,phoneNumberId:phone},{...ready,phoneNumberId:otherPhone}],iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY).digest(),iv),bytes=Buffer.concat([cipher.update(JSON.stringify({...numbers[1],numbers,activePhoneNumberId:otherPhone})),cipher.final()]);
 run('INSERT INTO settings(key,value) VALUES(?,?)',[`integration:meta-whatsapp:${company}`,['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),bytes.toString('base64url')].join('.')]);
 const pipeline=get("SELECT id FROM pipelines WHERE company_id=? AND kind='sales' ORDER BY is_default DESC,id LIMIT 1",[company]).id;
 return {company,user,phone,otherPhone,pipeline,context:{user:{id:user,companyId:company,role:'admin',companyRole:'owner'}}};
}
const node=(id,type,data={})=>({id,type,position:{x:100,y:100},data});
const graph=(text='Olá')=>({version:1,start_node_id:'s',nodes:[node('s','start'),node('t','text',{text}),node('e','end')],edges:[{source:'s',target:'t'},{source:'t',target:'e'}]});
function bot(f,flow=graph(),fields={}){let result=core.chatbotApi('POST','/api/chatbots',{name:'Bot fixture',phone_number_id:f.phone,pipeline_id:f.pipeline,graph:flow,...fields},f.context);return core.chatbotApi('PATCH',`/api/chatbots/${result.id}`,{revision:result.revision,enabled:true},f.context);}
function conversation(f,{phone=f.phone,window=true,status='open',deal=true}={}){
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone,whatsapp_id) VALUES(?,'Fixture contact',?,?)",[f.company,`55119${String(++serial).padStart(8,'0')}`,`55119${String(serial).padStart(8,'0')}`]).lastInsertRowid),id=Number(run("INSERT INTO conversations(contact_id,mode,status,customer_window_until) VALUES(?,'human',?,?)",[contact,status,window?new Date(Date.now()+3600000).toISOString():'2020-01-01']).lastInsertRowid);
 const message=inbound(f,id,'Olá',{phone});
 if(deal){const stage=get('SELECT id FROM pipeline_stages WHERE company_id=? AND pipeline_id=? AND is_closed=0 ORDER BY local_position,id LIMIT 1',[f.company,f.pipeline]).id;run("INSERT INTO deals(contact_id,stage_id,title) VALUES(?,?,'Fixture business')",[contact,stage]);}
 return {id,contact,message};
}
function inbound(f,id,content='Olá',{phone=f.phone,metadata={}}={}){return Number(run("INSERT INTO messages(conversation_id,whatsapp_message_id,direction,sender_type,content,metadata,status) VALUES(?,?,'inbound','contact',?,?,'received')",[id,`inbound-${randomUUID()}`,content,JSON.stringify({phone_number_id:phone,...metadata})]).lastInsertRowid);}
function start(f,b,c){return core.chatbotApi('POST',`/api/conversations/${c.id}/chatbot`,{bot_id:b.id},f.context).run;}
const claim=(f,c)=>core.claimChatbotJob({companyId:f.company,conversationId:c.id});
function sent(prepared,id=`wamid-${randomUUID()}`){return core.finishChatbotJob(prepared,{status:'sent',delivery:{id,status:'sent',phone_number_id:prepared.phone_number_id}});}
const rejects=(fn,status=400)=>assert.throws(fn,error=>error.statusCode===status);

test('pure additive schema applies idempotently to a pre-feature hydrated database',()=>{
 const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT); CREATE TABLE company_profiles(id INTEGER PRIMARY KEY);CREATE TABLE users(id INTEGER PRIMARY KEY);CREATE TABLE pipelines(id INTEGER PRIMARY KEY);CREATE TABLE conversations(id INTEGER PRIMARY KEY);CREATE TABLE contacts(id INTEGER PRIMARY KEY);CREATE TABLE messages(id INTEGER PRIMARY KEY)');applyChatbotSchema(db);applyChatbotSchema(db);assert.deepEqual(db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name LIKE 'chatbot%' ORDER BY name").all().map(row=>row.name),['chatbot_jobs','chatbot_runs','chatbots']);assert.equal(db.prepare("SELECT count(*) n FROM chatbots").get().n,0);db.close();
});
test('graph validation keeps drafts incomplete, rejects cycles/dangling/duplicate ports and enforces complete activation',()=>{
 assert.equal(core.validateChatbotGraph({version:1,nodes:[],edges:[]}).start_node_id,'');rejects(()=>core.validateChatbotGraph({version:1,nodes:[],edges:[]},{complete:true}));
 for(const change of [g=>g.edges.push({source:'t',target:'s'}),g=>g.edges.push({source:'t',target:'missing'}),g=>g.nodes.push(node('t','end')),g=>g.edges.push({source:'t',target:'e'}),g=>g.nodes.push(node('stranded','human'))]){const g=graph();change(g);rejects(()=>core.validateChatbotGraph(g,{complete:true}));}
 const g={version:1,start_node_id:'s',nodes:[node('s','start'),node('hours','hours',{days:[1,2,3,4,5],timezone:'America/Sao_Paulo',start:'09:00',end:'18:00'}),node('o','options',{text:'Escolha',options:[{id:'a',label:'Atendimento'},{id:'b',label:'Encerrar'}]}),node('h','human'),node('e','end')],edges:[{source:'s',target:'hours'},{source:'hours',target:'o',sourceHandle:'open'},{source:'hours',target:'e',sourceHandle:'closed'},{source:'o',target:'h',sourceHandle:'a'},{source:'o',target:'e',sourceHandle:'b'}]};assert.equal(core.validateChatbotGraph(g,{complete:true}).nodes.length,5);
 for(const change of [g=>g.nodes[1].data.days=[0],g=>g.nodes[1].data.timezone='invalid-zone',g=>g.nodes[1].data.end='08:00',g=>g.nodes[2].data.options[0].label='a'.repeat(25)]){const copy=structuredClone(g);change(copy);rejects(()=>core.validateChatbotGraph(copy,{complete:true}));}
});
test('tenant CRUD is fresh-scoped, revision-guarded and single-active per number/funnel',()=>{
 const f=tenant(),other=tenant(),draft=core.chatbotApi('POST','/api/chatbots',{name:'Rascunho',phone_number_id:f.phone,pipeline_id:f.pipeline,graph:graph()},f.context);assert.equal(draft.enabled,false);
 const b=core.chatbotApi('PATCH',`/api/chatbots/${draft.id}`,{revision:draft.revision,enabled:true},f.context);rejects(()=>core.chatbotApi('PATCH',`/api/chatbots/${b.id}`,{revision:draft.revision,name:'Stale'},f.context),409);
 rejects(()=>core.chatbotApi('GET',`/api/chatbots/${b.id}`,null,other.context),404);rejects(()=>bot(f),409);rejects(()=>core.chatbotApi('POST','/api/chatbots',{name:'Foreign',phone_number_id:other.phone,pipeline_id:f.pipeline,graph:graph()},f.context));
 rejects(()=>core.chatbotApi('POST','/api/chatbots',{name:'Foreign',phone_number_id:f.phone,pipeline_id:other.pipeline,graph:graph()},f.context));const catalog=core.chatbotApi('GET','/api/chatbots',null,f.context);assert.ok(catalog.bots.every(item=>get('SELECT company_id FROM chatbots WHERE id=?',[item.id]).company_id===f.company));assert.ok(!JSON.stringify(catalog).includes('synthetic-only'));
 run('UPDATE user_company_memberships SET role=\'agent\' WHERE company_id=? AND user_id=?',[f.company,f.user]);rejects(()=>core.chatbotApi('PATCH',`/api/chatbots/${b.id}`,{revision:b.revision,name:'Forged admin'},f.context),403);
 run('UPDATE user_company_memberships SET is_active=0 WHERE company_id=? AND user_id=?',[f.company,f.user]);rejects(()=>core.chatbotApi('GET','/api/chatbots',null,f.context),403);
});
test('manual start requires original-number inbound, open window, active definition; read-only overview remains scoped',()=>{
 const f=tenant(),b=bot(f),c=conversation(f);assert.equal(start(f,b,c).status,'running');rejects(()=>start(f,b,c),409);
 const prepared=claim(f,c);assert.equal(prepared.kind,'text');assert.equal(prepared.phone_number_id,f.phone);assert.notEqual(prepared.phone_number_id,f.otherPhone);assert.equal(core.validateChatbotJob(prepared),true);
 core.cancelConversationChatbot(f.company,c.id);const other=conversation(f,{phone:f.otherPhone}),closed=conversation(f,{window:false});rejects(()=>start(f,b,other),409);rejects(()=>start(f,b,closed),409);
 const group=conversation(f);run("UPDATE contacts SET whatsapp_id='120363123456789@g.us' WHERE id=?",[group.contact]);rejects(()=>start(f,b,group),409);assert.equal(core.onChatbotInbound({companyId:f.company,conversationId:group.id,messageId:group.message,phoneNumberId:f.phone,isNewConversation:true}).handled,false);
 run("UPDATE user_company_memberships SET role='agent' WHERE company_id=? AND user_id=?",[f.company,f.user]);assert.equal(core.chatbotApi('GET',`/api/conversations/${c.id}/chatbot`,null,f.context).run.status,'canceled');
 run("UPDATE user_company_memberships SET is_active=0 WHERE company_id=? AND user_id=?",[f.company,f.user]);rejects(()=>core.chatbotApi('GET',`/api/conversations/${c.id}/chatbot`,null,f.context),403);
});
test('auto start is only a trusted new matching conversation and never recreates a stopped/existing run',()=>{
 const f=tenant(),b=bot(f),c=conversation(f),input={companyId:f.company,conversationId:c.id,messageId:c.message,phoneNumberId:f.phone};assert.equal(core.onChatbotInbound(input).handled,false);assert.equal(core.onChatbotInbound({...input,isNewConversation:true}).handled,true);assert.equal(core.onChatbotInbound({...input,isNewConversation:true}).handled,true);assert.equal(get('SELECT count(*) n FROM chatbot_runs WHERE conversation_id=?',[c.id]).n,1);
 core.cancelConversationChatbot(f.company,c.id);const next=inbound(f,c.id);assert.equal(core.onChatbotInbound({...input,messageId:next}).handled,false);assert.equal(core.onChatbotInbound({...input,isNewConversation:true}).handled,false);assert.equal(get('SELECT count(*) n FROM chatbot_runs WHERE conversation_id=?',[c.id]).n,1);
 const other=conversation(f,{phone:f.otherPhone});assert.equal(core.onChatbotInbound({...input,conversationId:other.id,messageId:other.message,phoneNumberId:f.otherPhone,isNewConversation:true}).handled,false);
});
test('durable send claim is unique, provider confirmation reconciles early receipts/echo and completes without resending',()=>{
 const f=tenant(),b=bot(f),c=conversation(f);start(f,b,c);const before=core.conversationChatbotVersion(f.company,c.id),prepared=claim(f,c);assert.equal(claim(f,c),null);assert.notEqual(core.conversationChatbotVersion(f.company,c.id),before);
 const provider='receipt-'+randomUUID();bufferTextReceipt(f.company,{externalId:provider,raw:{timestamp:Math.floor(Date.now()/1000)}},'read');const result=sent(prepared,provider);assert.equal(result.applied,true);const message=get('SELECT * FROM messages WHERE whatsapp_message_id=?',[provider]);assert.equal(message.status,'read');assert.equal(message.sender_type,'system');assert.equal(JSON.parse(message.metadata).chatbot.name,b.name);assert.equal(JSON.parse(message.metadata).phone_number_id,f.phone);assert.equal(sent(prepared,provider).applied,false);
 assert.equal(claim(f,c).kind,'state');assert.equal(core.conversationChatbotState(f.company,c.id).status,'completed');assert.equal(core.conversationHasChatbot(f.company,c.id),false);assert.equal(claim(f,c),null);assert.equal(all("SELECT * FROM messages WHERE conversation_id=? AND direction='outbound'",[c.id]).length,1);
});
test('pause/takeover while provider is in flight records an accepted message once and does not advance',()=>{
 const f=tenant(),b=bot(f),c=conversation(f);start(f,b,c);const prepared=claim(f,c);core.chatbotApi('PATCH',`/api/chatbots/${b.id}`,{revision:b.revision,enabled:false},f.context);assert.equal(core.validateChatbotJob(prepared),false);const provider='late-'+randomUUID();assert.equal(sent(prepared,provider).applied,true);assert.equal(core.conversationChatbotState(f.company,c.id).status,'canceled');assert.equal(get('SELECT count(*) n FROM messages WHERE whatsapp_message_id=?',[provider]).n,1);assert.equal(claim(f,c),null);assert.equal(sent(prepared,provider).applied,false);
});
test('deleting an author preserves chatbot definitions, execution history and the recorded bot name',()=>{
 const f=tenant(),b=bot(f),c=conversation(f);const started=start(f,b,c),prepared=claim(f,c),provider='author-history-'+randomUUID();sent(prepared,provider);claim(f,c);
 const botBefore=get('SELECT * FROM chatbots WHERE id=?',[b.id]),runBefore=get('SELECT * FROM chatbot_runs WHERE id=?',[started.id]),jobsBefore=all('SELECT * FROM chatbot_jobs WHERE run_id=? ORDER BY id',[started.id]),messageBefore=get('SELECT * FROM messages WHERE whatsapp_message_id=?',[provider]);
 assert.equal(botBefore.created_by,f.user);assert.equal(runBefore.started_by,f.user);assert.equal(runBefore.status,'completed');assert.equal(JSON.parse(messageBefore.metadata).chatbot.name,b.name);
 const replacement=Number(run("INSERT INTO users(name,email,role,is_active,active_company_id) VALUES('Replacement administrator',?,'admin',1,?)",[`replacement-${randomUUID()}@fixture.test`,f.company]).lastInsertRowid);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'admin',1)",[f.company,replacement]);
 const staff=Number(run("INSERT INTO users(name,email,role,is_active,is_master,active_company_id) VALUES('Platform operator',?,'admin',1,1,NULL)",[`operator-${randomUUID()}@fixture.test`]).lastInsertRowid);
 assert.deepEqual(deletePlatformUser({user:{id:staff,companyId:null,isMaster:true,isPlatformAdmin:true}},f.user),{deleted:true});assert.equal(get('SELECT id FROM users WHERE id=?',[f.user]),undefined);
 assert.deepEqual({...get('SELECT * FROM chatbots WHERE id=?',[b.id])},{...botBefore,created_by:null});assert.deepEqual({...get('SELECT * FROM chatbot_runs WHERE id=?',[started.id])},{...runBefore,started_by:null});assert.deepEqual(all('SELECT * FROM chatbot_jobs WHERE run_id=? ORDER BY id',[started.id]),jobsBefore);assert.deepEqual(get('SELECT * FROM messages WHERE whatsapp_message_id=?',[provider]),messageBefore);
 assert.equal(core.conversationChatbotState(f.company,c.id).bot_name,b.name);assert.deepEqual(all('PRAGMA foreign_key_check'),[]);
});
test('manual starts after past human replies and only a new human message interrupts that run',()=>{
 const f=tenant(),b=bot(f),c=conversation(f),oldHuman=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,content,status) VALUES(?,'outbound','human','Resposta anterior ao início','sent')",[c.id]).lastInsertRowid);assert.ok(oldHuman>c.message);
 const started=start(f,b,c),stored=get('SELECT start_message_id,last_input_id FROM chatbot_runs WHERE id=?',[started.id]);assert.equal(stored.start_message_id,oldHuman);assert.equal(stored.last_input_id,c.message);
 const prepared=claim(f,c);assert.equal(prepared.kind,'text');assert.equal(core.validateChatbotJob(prepared),true);assert.equal(core.conversationChatbotState(f.company,c.id).status,'sending');
 const takeover=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,content,status) VALUES(?,'outbound','human','Resposta posterior ao início','sent')",[c.id]).lastInsertRowid);assert.ok(takeover>oldHuman);assert.equal(core.validateChatbotJob(prepared),false);core.finishChatbotJob(prepared,{status:'skipped'});assert.equal(core.conversationChatbotState(f.company,c.id).status,'canceled');assert.equal(claim(f,c),null);
});
test('unknown and expired provider outcomes never become automatic retries, but accepted late receipts remain auditable',()=>{
 const f=tenant(),b=bot(f),c=conversation(f);start(f,b,c);const prepared=claim(f,c);core.finishChatbotJob(prepared,{status:'unknown',error:{code:'DELIVERY_UNKNOWN'}});assert.equal(core.conversationChatbotState(f.company,c.id).status,'unknown');assert.equal(core.conversationHasChatbot(f.company,c.id),true);assert.equal(claim(f,c),null);
 assert.equal(sent(prepared,'late-known-'+randomUUID()).applied,true);assert.equal(core.conversationChatbotState(f.company,c.id).status,'unknown');assert.equal(claim(f,c),null);
 core.cancelConversationChatbot(f.company,c.id);const second=conversation(f);start(f,b,second);const p=claim(f,second);run("UPDATE chatbot_jobs SET claim_until='2000-01-01' WHERE id=?",[p.job.id]);assert.equal(claim(f,second),null);assert.equal(core.conversationChatbotState(f.company,second.id).status,'unknown');assert.equal(sent(p).applied,true);assert.equal(core.conversationChatbotState(f.company,second.id).status,'unknown');
});
test('options accept only current-run callbacks, reject spoofed titles/context and advance each inbound once',()=>{
 const f=tenant(),g={version:1,start_node_id:'s',nodes:[node('s','start'),node('o','options',{text:'Qual opção?',options:[{id:'one',label:'Falar com equipe'},{id:'two',label:'Sair'}]}),node('h','human'),node('e','end')],edges:[{source:'s',target:'o'},{source:'o',target:'h',sourceHandle:'one'},{source:'o',target:'e',sourceHandle:'two'}]},b=bot(f,g),c=conversation(f);start(f,b,c);const p=claim(f,c),provider='list-'+randomUUID();sent(p,provider);assert.equal(core.conversationChatbotState(f.company,c.id).status,'waiting');
 const act=metadata=>{const messageId=inbound(f,c.id,'Falar com equipe',{metadata});return core.onChatbotInbound({companyId:f.company,conversationId:c.id,messageId,phoneNumberId:f.phone});};
 for(const metadata of [{interactive_reply:{id:'cb:old:one',title:'Falar com equipe'}},{interactive_reply:{id:p.options[0].id,title:'Falar com equipe'},reply_to_provider_id:'other-provider'}]){assert.equal(act(metadata).handled,true);assert.equal(core.conversationChatbotState(f.company,c.id).status,'waiting');}
 assert.equal(act({interactive_reply:{id:p.options[0].id,title:'Falar com equipe'},reply_to_provider_id:provider}).handled,true);assert.equal(claim(f,c).kind,'state');assert.equal(core.conversationChatbotState(f.company,c.id).status,'handoff_human');assert.equal(get('SELECT mode FROM conversations WHERE id=?',[c.id]).mode,'human');
});
test('running definitions are pinned across edits; original-number change cancels rather than reroutes',()=>{
 const f=tenant(),b=bot(f),c=conversation(f);start(f,b,c);core.chatbotApi('PATCH',`/api/chatbots/${b.id}`,{revision:b.revision,graph:graph('Texto novo')},f.context);const p=claim(f,c);assert.equal(p.text,'Olá');sent(p);const next=inbound(f,c.id,'Nova origem',{phone:f.otherPhone});core.onChatbotInbound({companyId:f.company,conversationId:c.id,messageId:next,phoneNumberId:f.otherPhone});assert.equal(core.conversationChatbotState(f.company,c.id).status,'canceled');assert.equal(claim(f,c),null);
});
test('delays are persisted due times and hours branch locally without a sleeping worker',()=>{
 const f=tenant(),g={version:1,start_node_id:'s',nodes:[node('s','start'),node('d','delay',{seconds:60}),node('hours','hours',{timezone:'UTC',days:[1,2,3,4,5,6,7],start:'00:00',end:'23:59'}),node('e','end'),node('h','human')],edges:[{source:'s',target:'d'},{source:'d',target:'hours'},{source:'hours',target:'e',sourceHandle:'open'},{source:'hours',target:'h',sourceHandle:'closed'}]},b=bot(f,g),c=conversation(f);start(f,b,c);assert.equal(claim(f,c),null);assert.equal(core.conversationChatbotState(f.company,c.id).status,'delayed');assert.ok(Date.parse(core.nextChatbotJobDue({companyId:f.company,conversationId:c.id}))>Date.now());run("UPDATE chatbot_jobs SET available_at='2000-01-01' WHERE run_id=? AND status='pending'",[core.conversationChatbotState(f.company,c.id).id]);assert.equal(claim(f,c).kind,'state');assert.ok(['completed','handoff_human'].includes(core.conversationChatbotState(f.company,c.id).status));
});
test('AI handoff respects disabled autonomy and atomically queues an allowed transfer with its terminal state',()=>{
 for(const enabled of [false,true]){
  const f=tenant(),g={version:1,start_node_id:'s',nodes:[node('s','start'),node('a','agent')],edges:[{source:'s',target:'a'}]},b=bot(f,g),c=conversation(f);run('INSERT INTO company_agent_config(company_id,name,company_name,enabled,autonomy_level) VALUES(?,?,?, ?,?)',[f.company,'Agent','Fixture',enabled?1:0,enabled?2:0]);ensureAgentChannels(f.company);writeChannelAgentConfig(f.company,f.phone,{enabled:enabled?1:0,autonomy_level:enabled?2:0});start(f,b,c);const result=claim(f,c);assert.equal(result.kind,'state');assert.equal(result.handoffs.length,enabled?1:0);assert.equal(core.conversationChatbotState(f.company,c.id).status,enabled?'handoff_ai':'handoff_human');assert.equal(get('SELECT mode FROM conversations WHERE id=?',[c.id]).mode,enabled?'autopilot':'human');const queued=get('SELECT * FROM inbound_agent_jobs WHERE message_id=?',[c.message]);assert.equal(Boolean(queued),enabled);if(enabled){assert.equal(queued.status,'pending');assert.ok(get('SELECT julianday(next_attempt_at)<=julianday(\'now\',\'+1 second\') AS due FROM inbound_agent_jobs WHERE message_id=?',[c.message]).due);}assert.equal(get('SELECT enabled FROM company_agent_config WHERE company_id=?',[f.company]).enabled,enabled?1:0);
 }
});
test('fresh consent, blocking, company state, human takeover and cross-tenant claim proof stop unsent jobs',()=>{
 for(const change of ['consent','blocked','company','human']){
  const f=tenant(),b=bot(f),c=conversation(f);start(f,b,c);const p=claim(f,c);
  if(change==='consent')run("UPDATE contacts SET consent_status='revoked' WHERE id=?",[c.contact]);if(change==='blocked')run('INSERT INTO settings(key,value) VALUES(?,?)',[`inbox-block:${f.company}:${c.contact}`,'true']);if(change==='company')run("UPDATE company_profiles SET status='suspended' WHERE id=?",[f.company]);if(change==='human')run("INSERT INTO messages(conversation_id,direction,sender_type,content,status) VALUES(?,'outbound','human','Assumi','sent')",[c.id]);assert.equal(core.validateChatbotJob(p),false);assert.equal(core.validateChatbotJob({...p,company_id:f.company+99999}),false);core.finishChatbotJob(p,{status:'skipped'});assert.equal(core.conversationChatbotState(f.company,c.id).status,'canceled');assert.equal(claim(f,c),null);
 }
 assert.deepEqual(all('PRAGMA foreign_key_check'),[]);
});

function extraOwner(f,name='Responsável do fluxo'){
 const id=Number(run("INSERT INTO users(name,email,role,is_active,active_company_id) VALUES(?,?,'agent',1,?)",[name,`flow-owner-${randomUUID()}@fixture.test`,f.company]).lastInsertRowid);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',1)",[f.company,id]);return id;
}
function extraEntry(f){
 const pipeline=Number(run("INSERT INTO pipelines(company_id,name,kind,color) VALUES(?,'Outro fluxo do número','custom','#246044')",[f.company]).lastInsertRowid),position=get('SELECT COALESCE(MAX(position),0)+1 n FROM pipeline_stages').n;
 const stage=Number(run("INSERT INTO pipeline_stages(company_id,pipeline_id,name,display_name,color,position,local_position,is_closed) VALUES(?,?,?,'Entrada alternativa','#246044',?,1,0)",[f.company,pipeline,`${pipeline}:custom-entry`,position]).lastInsertRowid);return {pipeline,stage};
}
function ownerFlow(ownerId,signature=true,body='Mensagem do responsável'){
 return {version:1,start_node_id:'s',nodes:[node('s','start'),node('owner','owner',{owner_id:ownerId,signature_enabled:signature}),node('t','text',{text:body}),node('e','end')],edges:[{source:'s',target:'owner'},{source:'owner',target:'t'},{source:'t',target:'e'}]};
}

test('the Start number is canonical, its current entry route is derived and no business is manufactured for a contact without a card',()=>{
 const f=tenant(),flow=graph(),entry=extraEntry(f);flow.nodes[0].data.phone_number_id=f.phone;
 let b=core.chatbotApi('POST','/api/chatbots',{name:'Somente número',enabled:true,graph:flow},f.context);assert.equal(b.phone_number_id,f.phone);assert.equal(b.pipeline_id,f.pipeline);
 const before=JSON.stringify(get('SELECT * FROM chatbots WHERE id=?',[b.id]));
 rejects(()=>core.chatbotApi('PATCH',`/api/chatbots/${b.id}`,{revision:b.revision,phone_number_id:f.otherPhone,graph:flow},f.context));
 rejects(()=>core.chatbotApi('PATCH',`/api/chatbots/${b.id}`,{revision:b.revision,pipeline_id:entry.pipeline,graph:flow},f.context));assert.equal(JSON.stringify(get('SELECT * FROM chatbots WHERE id=?',[b.id])),before);
 saveWhatsAppNumberRoute(f.company,f.phone,{pipeline_id:entry.pipeline,stage_id:entry.stage});
 const listed=core.chatbotApi('GET','/api/chatbots',null,f.context);assert.equal(listed.bots[0].pipeline_id,entry.pipeline);assert.equal(listed.numbers.find(number=>number.phone_number_id===f.phone).entry_pipeline_id,entry.pipeline);
 const c=conversation(f,{deal:false});run("UPDATE contacts SET commercial_type='customer',lifecycle='customer',qualification='customer' WHERE id=?",[c.contact]);const count=get('SELECT count(*) n FROM deals').n;
 const received=core.onChatbotInbound({companyId:f.company,conversationId:c.id,messageId:c.message,phoneNumberId:f.phone,isNewConversation:true});assert.equal(received.handled,true);assert.equal(get('SELECT pipeline_id,deal_id FROM chatbot_runs WHERE id=?',[received.run.id]).pipeline_id,entry.pipeline);assert.equal(get('SELECT deal_id FROM chatbot_runs WHERE id=?',[received.run.id]).deal_id,null);assert.equal(claim(f,c).text,'Olá');assert.equal(get('SELECT count(*) n FROM deals').n,count);
});

test('owner blocks validate current organization membership and cannot attach a signature to an unassigned flow',()=>{
 const f=tenant(),other=tenant(),own=extraOwner(f),foreign=extraOwner(other),flow=ownerFlow(own);
 const saved=bot(f,flow);assert.deepEqual(saved.graph.nodes.find(node=>node.type==='owner').data,{owner_id:own,signature_enabled:true});
 const catalog=core.chatbotApi('GET','/api/chatbots',null,f.context);assert.ok(catalog.owners.some(person=>person.id===own));assert.ok(!catalog.owners.some(person=>person.id===foreign));
 rejects(()=>core.chatbotApi('POST','/api/chatbots',{name:'Foreign responsible',phone_number_id:f.otherPhone,graph:ownerFlow(foreign)},f.context));
 for(const data of [{owner_id:null,signature_enabled:true},{owner_id:'1',signature_enabled:false},{owner_id:true},{owner_id:own,signature_enabled:'true'}]){const invalid=ownerFlow(own);invalid.nodes[1].data=data;rejects(()=>core.validateChatbotGraph(invalid,{complete:true}));}
 run('UPDATE user_company_memberships SET is_active=0 WHERE user_id=? AND company_id=?',[own,f.company]);const c=conversation(f);start(f,saved,c);assert.equal(claim(f,c).kind,'state');assert.equal(core.conversationChatbotState(f.company,c.id).reason,'responsible_unavailable');assert.equal(get("SELECT count(*) n FROM messages WHERE conversation_id=? AND direction='outbound'",[c.id]).n,0);
});

test('responsible and signature changes stay on the current number conversation, pinned business and matching pending tasks',()=>{
 const f=tenant(),a=extraOwner(f,'Ana Fluxo'),b=extraOwner(f,'Bruno Outro Canal'),entry=extraEntry(f);saveWhatsAppNumberRoute(f.company,f.otherPhone,{pipeline_id:entry.pipeline,stage_id:entry.stage});
 const flow=ownerFlow(a),definition=bot(f,flow),c=conversation(f),business=get('SELECT id,workflow_version FROM deals WHERE contact_id=?',[c.contact]),otherConversation=Number(run("INSERT INTO conversations(contact_id,phone_number_id,assigned_to,mode,customer_window_until) VALUES(?,?,?,'human','2099-01-01')",[c.contact,f.otherPhone,b]).lastInsertRowid);
 inbound(f,otherConversation,'Outro canal',{phone:f.otherPhone});const otherDeal=Number(run("INSERT INTO deals(contact_id,stage_id,owner_id,title) VALUES(?,?,?,'Negócio do outro número')",[c.contact,entry.stage,b]).lastInsertRowid);
 const task=Number(run("INSERT INTO tasks(company_id,contact_id,conversation_id,deal_id,assigned_to,title) VALUES(?,?,?,?,?,'Tarefa do fluxo')",[f.company,c.contact,c.id,business.id,b]).lastInsertRowid),otherTask=Number(run("INSERT INTO tasks(company_id,contact_id,conversation_id,deal_id,assigned_to,title) VALUES(?,?,?,?,?,'Tarefa do outro número')",[f.company,c.contact,otherConversation,otherDeal,b]).lastInsertRowid);
 const started=start(f,definition,c);assert.equal(get('SELECT deal_id FROM chatbot_runs WHERE id=?',[started.id]).deal_id,business.id);const prepared=claim(f,c);assert.equal(prepared.text,'*Ana Fluxo:*\n\nMensagem do responsável');assert.equal(core.validateChatbotJob(prepared),true);
 assert.equal(get('SELECT assigned_to FROM conversations WHERE id=?',[c.id]).assigned_to,a);assert.equal(get('SELECT owner_id FROM deals WHERE id=?',[business.id]).owner_id,a);assert.equal(get('SELECT workflow_version FROM deals WHERE id=?',[business.id]).workflow_version,business.workflow_version+1);assert.equal(get('SELECT assigned_to FROM tasks WHERE id=?',[task]).assigned_to,a);
 assert.equal(get('SELECT assigned_to FROM conversations WHERE id=?',[otherConversation]).assigned_to,b);assert.equal(get('SELECT owner_id FROM deals WHERE id=?',[otherDeal]).owner_id,b);assert.equal(get('SELECT assigned_to FROM tasks WHERE id=?',[otherTask]).assigned_to,b);
 const receipt='signed-'+randomUUID();sent(prepared,receipt);const message=get('SELECT content,metadata FROM messages WHERE whatsapp_message_id=?',[receipt]);assert.equal(message.content,prepared.text);assert.deepEqual(JSON.parse(message.metadata).chatbot.signature,{owner_id:a,name:'Ana Fluxo'});
});

test('an explicit unassigned block clears only this flow and stops adding signatures to subsequent nodes',()=>{
 const f=tenant(),owner=extraOwner(f,'Ana Fluxo'),flow=ownerFlow(owner);flow.nodes.splice(3,0,node('clear','owner',{owner_id:null,signature_enabled:false}),node('unsigned','text',{text:'Mensagem sem assinatura'}));flow.edges=[{source:'s',target:'owner'},{source:'owner',target:'t'},{source:'t',target:'clear'},{source:'clear',target:'unsigned'},{source:'unsigned',target:'e'}];
 const definition=bot(f,flow),c=conversation(f);start(f,definition,c);const first=claim(f,c);assert.match(first.text,/^\*Ana Fluxo:\*/);sent(first);const next=claim(f,c);assert.equal(next.text,'Mensagem sem assinatura');assert.equal(next.signature,null);assert.equal(get('SELECT assigned_to FROM conversations WHERE id=?',[c.id]).assigned_to,null);assert.equal(get('SELECT owner_id FROM deals WHERE contact_id=?',[c.contact]).owner_id,null);
});

test('signature formatting is bounded for texts and option lists and stale identity or ownership cannot authorize an unsent prepared message',()=>{
 for(const list of [false,true]){
  const f=tenant(),owner=extraOwner(f,'Responsável de nome confirmado'),flow=ownerFlow(owner,true,'x'.repeat(list?1024:4000));
  if(list){flow.nodes[2]=node('t','options',{text:'x'.repeat(1024),options:[{id:'ok',label:'Continuar'}]});flow.edges[2].sourceHandle='ok';}
  const definition=bot(f,flow),c=conversation(f);start(f,definition,c);const prepared=claim(f,c);assert.equal(prepared.text.length,list?1024:4000);assert.match(prepared.text,/^\*Responsável de nome confirmado:\*\n\n/);assert.equal(core.validateChatbotJob(prepared),true);assert.equal(core.validateChatbotJob({...prepared,text:'Forged unsigned body'}),false);
  const receipt='limit-'+randomUUID();sent(prepared,receipt);const persisted=get('SELECT content,metadata FROM messages WHERE whatsapp_message_id=?',[receipt]);assert.ok(persisted.content.startsWith(prepared.text));if(list)assert.equal(JSON.parse(persisted.metadata).interactive.body.text,prepared.text);
 }
 for(const mutation of ['name','inactive','assignment']){
  const f=tenant(),owner=extraOwner(f),definition=bot(f,ownerFlow(owner)),c=conversation(f);start(f,definition,c);const prepared=claim(f,c);
  if(mutation==='name')run("UPDATE users SET name='Nome atualizado' WHERE id=?",[owner]);if(mutation==='inactive')run('UPDATE users SET is_active=0 WHERE id=?',[owner]);if(mutation==='assignment')run('UPDATE conversations SET assigned_to=NULL WHERE id=?',[c.id]);assert.equal(core.validateChatbotJob(prepared),false,mutation);
 }
});

test('legacy duplicate active bots remain visible for repair and never select an arbitrary automatic graph',()=>{
 const f=tenant(),first=bot(f),entry=extraEntry(f),duplicate=Number(run('INSERT INTO chatbots(company_id,name,enabled,phone_number_id,pipeline_id,graph,created_by,created_at,updated_at) SELECT company_id,\'Legacy duplicate\',1,phone_number_id,?,graph,created_by,created_at,updated_at FROM chatbots WHERE id=?',[entry.pipeline,first.id]).lastInsertRowid);
 applyChatbotSchema(database.db);const rows=core.chatbotApi('GET','/api/chatbots',null,f.context).bots;assert.equal(rows.length,2);for(const row of rows){assert.equal(row.enabled,true);assert.equal(row.activation_conflict,true);assert.match(row.activation_error,/Pause/);}
 const c=conversation(f),input={companyId:f.company,conversationId:c.id,messageId:c.message,phoneNumberId:f.phone,isNewConversation:true};assert.equal(core.onChatbotInbound(input).reason,'ambiguous_chatbot');assert.equal(core.conversationChatbotState(f.company,c.id),null);
 rejects(()=>core.chatbotApi('PATCH',`/api/chatbots/${first.id}`,{revision:first.revision,enabled:true},f.context),409);core.chatbotApi('PATCH',`/api/chatbots/${duplicate}`,{revision:1,enabled:false},f.context);assert.equal(core.onChatbotInbound(input).handled,true);
});

test('End is terminal and releases the current conversation to human without changing the number agent or replaying its pending input',()=>{
 const f=tenant(),flow={version:1,start_node_id:'s',nodes:[node('s','start'),node('e','end')],edges:[{source:'s',target:'e'}]},definition=bot(f,flow),c=conversation(f);ensureAgentChannels(f.company);writeChannelAgentConfig(f.company,f.phone,{enabled:1,autonomy_level:2});run("UPDATE conversations SET mode='autopilot' WHERE id=?",[c.id]);run("INSERT INTO inbound_agent_jobs(message_id,conversation_id,status) VALUES(?,?,'pending')",[c.message,c.id]);start(f,definition,c);claim(f,c);
 assert.equal(core.conversationChatbotState(f.company,c.id).status,'completed');assert.equal(get('SELECT mode FROM conversations WHERE id=?',[c.id]).mode,'human');assert.equal(get('SELECT status FROM inbound_agent_jobs WHERE message_id=?',[c.message]).status,'completed');const next=inbound(f,c.id,'Outra mensagem após encerrar');assert.equal(core.onChatbotInbound({companyId:f.company,conversationId:c.id,messageId:next,phoneNumberId:f.phone,isNewConversation:false}).handled,false);assert.equal(generationBlockReason(c.id,next),'human_takeover');assert.equal(JSON.parse(get('SELECT config_json FROM agent_channel_configs WHERE company_id=? AND phone_number_id=?',[f.company,f.phone]).config_json).enabled,1);
});

test('hydrated legacy run rows gain responsible fields without deletion or rewriting their state',()=>{
 const db=new DatabaseSync(':memory:');db.exec("CREATE TABLE company_profiles(id INTEGER PRIMARY KEY);CREATE TABLE users(id INTEGER PRIMARY KEY);CREATE TABLE pipelines(id INTEGER PRIMARY KEY);CREATE TABLE conversations(id INTEGER PRIMARY KEY);CREATE TABLE contacts(id INTEGER PRIMARY KEY);CREATE TABLE messages(id INTEGER PRIMARY KEY);CREATE TABLE deals(id INTEGER PRIMARY KEY);CREATE TABLE chatbot_runs(id INTEGER PRIMARY KEY,company_id INTEGER,conversation_id INTEGER,status TEXT,marker TEXT);INSERT INTO chatbot_runs VALUES(77,1,9,'completed','historical state')");
 applyChatbotSchema(db);applyChatbotSchema(db);assert.deepEqual({...db.prepare('SELECT * FROM chatbot_runs WHERE id=77').get()},{id:77,company_id:1,conversation_id:9,status:'completed',marker:'historical state',owner_id:null,signature_enabled:0,deal_id:null,deal_uuid:null});db.close();
});

test('responsible blocks never transfer a replacement business or its tasks when a numeric deal ID is recycled',()=>{
 for(const restoreStaleLink of [false,true]){
  const f=tenant(),selected=extraOwner(f,'Pessoa do fluxo original'),other=extraOwner(f,'Pessoa do negócio novo'),definition=bot(f,ownerFlow(selected)),c=conversation(f),original=get('SELECT id,stage_id,workflow_uuid FROM deals WHERE contact_id=?',[c.contact]);
  const started=start(f,definition,c);assert.equal(get('SELECT deal_uuid FROM chatbot_runs WHERE id=?',[started.id]).deal_uuid,original.workflow_uuid);
  run('DELETE FROM deals WHERE id=?',[original.id]);const replacementUuid=randomUUID();run("INSERT INTO deals(id,workflow_uuid,contact_id,stage_id,owner_id,title) VALUES(?,?,?,?,?,'Negócio novo com ID reciclado')",[original.id,replacementUuid,c.contact,original.stage_id,other]);
  // Normal deletions clear the FK. A hydrated legacy snapshot may preserve
  // only the numeric link, so exercise that stale-link shape as well.
  if(restoreStaleLink)run('UPDATE chatbot_runs SET deal_id=? WHERE id=?',[original.id,started.id]);
  const task=Number(run("INSERT INTO tasks(company_id,contact_id,conversation_id,deal_id,assigned_to,title) VALUES(?,?,?,?,?,'Tarefa do negócio novo')",[f.company,c.contact,c.id,original.id,other]).lastInsertRowid),before=get('SELECT * FROM deals WHERE id=?',[original.id]);
  const prepared=claim(f,c);assert.match(prepared.text,/^\*Pessoa do fluxo original:\*/);assert.equal(get('SELECT assigned_to FROM conversations WHERE id=?',[c.id]).assigned_to,selected);
  assert.deepEqual(get('SELECT * FROM deals WHERE id=?',[original.id]),before);assert.equal(get('SELECT assigned_to FROM tasks WHERE id=?',[task]).assigned_to,other);assert.equal(get('SELECT workflow_uuid FROM deals WHERE id=?',[original.id]).workflow_uuid,replacementUuid);
 }
});

test('a chatbot can be saved, activated and renamed without an open funnel and its owner block does not assign archived fallback businesses',()=>{
 const f=tenant(),owner=extraOwner(f,'Pessoa do atendimento'),priorOwner=extraOwner(f,'Pessoa do histórico'),c=conversation(f),historical=get('SELECT id FROM deals WHERE contact_id=?',[c.contact]);
 run('UPDATE deals SET owner_id=? WHERE id=?',[priorOwner,historical.id]);const task=Number(run("INSERT INTO tasks(company_id,contact_id,conversation_id,deal_id,assigned_to,title) VALUES(?,?,?,?,?,'Tarefa do histórico arquivado')",[f.company,c.contact,c.id,historical.id,priorOwner]).lastInsertRowid);
 run("UPDATE pipelines SET archived_at='2026-12-04T00:00:00Z' WHERE company_id=?",[f.company]);const originalPipelines=all('SELECT * FROM pipelines WHERE company_id=? ORDER BY id',[f.company]),flow=ownerFlow(owner);flow.nodes[0].data.phone_number_id=f.phone;
 let definition=core.chatbotApi('POST','/api/chatbots',{name:'Atendimento independente',enabled:true,graph:flow},f.context);assert.equal(definition.enabled,true);assert.equal(definition.pipeline_id,null);
 definition=core.chatbotApi('PATCH',`/api/chatbots/${definition.id}`,{revision:definition.revision,name:'Nome atualizado sem funil'},f.context);assert.equal(definition.name,'Nome atualizado sem funil');assert.equal(definition.pipeline_id,null);
 const catalog=core.chatbotApi('GET','/api/chatbots',null,f.context);assert.equal(catalog.pipelines.length,0);assert.equal(catalog.numbers.find(number=>number.phone_number_id===f.phone).entry_pipeline_id,null);assert.ok(core.chatbotApi('GET',`/api/conversations/${c.id}/chatbot`,null,f.context).bots.some(bot=>bot.id===definition.id));
 const started=start(f,definition,c);assert.equal(get('SELECT deal_id FROM chatbot_runs WHERE id=?',[started.id]).deal_id,null);const prepared=claim(f,c);assert.equal(prepared.text,'*Pessoa do atendimento:*\n\nMensagem do responsável');assert.equal(core.validateChatbotJob(prepared),true);assert.equal(get('SELECT assigned_to FROM conversations WHERE id=?',[c.id]).assigned_to,owner);
 assert.equal(get('SELECT owner_id FROM deals WHERE id=?',[historical.id]).owner_id,priorOwner);assert.equal(get('SELECT assigned_to FROM tasks WHERE id=?',[task]).assigned_to,priorOwner);sent(prepared);claim(f,c);assert.equal(core.conversationChatbotState(f.company,c.id).status,'completed');assert.deepEqual(all('SELECT * FROM pipelines WHERE company_id=? ORDER BY id',[f.company]),originalPipelines);
});

test('archiving every funnel during a chatbot delay does not cancel its pending message or resurrect a funnel',()=>{
 const f=tenant(),flow=graph('Mensagem após a espera');flow.nodes.splice(1,0,node('wait','delay',{seconds:60}));flow.edges=[{source:'s',target:'wait'},{source:'wait',target:'t'},{source:'t',target:'e'}];const definition=bot(f,flow),c=conversation(f,{deal:false});start(f,definition,c);assert.equal(claim(f,c),null);assert.equal(core.conversationChatbotState(f.company,c.id).status,'delayed');
 run("UPDATE pipelines SET archived_at='2026-12-04T00:00:00Z' WHERE company_id=?",[f.company]);const originalPipelines=all('SELECT * FROM pipelines WHERE company_id=? ORDER BY id',[f.company]);run("UPDATE chatbot_jobs SET available_at='2000-01-01' WHERE run_id=? AND status='pending'",[core.conversationChatbotState(f.company,c.id).id]);const prepared=claim(f,c);
 assert.equal(prepared.kind,'text');assert.equal(prepared.text,'Mensagem após a espera');assert.equal(core.validateChatbotJob(prepared),true);sent(prepared);claim(f,c);assert.equal(core.conversationChatbotState(f.company,c.id).status,'completed');assert.deepEqual(all('SELECT * FROM pipelines WHERE company_id=? ORDER BY id',[f.company]),originalPipelines);
});

test('having no open entry stage does not prevent an independent number chatbot from starting or being paused',()=>{
 const f=tenant(),flow=graph();flow.nodes[0].data.phone_number_id=f.phone;run('UPDATE pipeline_stages SET is_closed=1 WHERE company_id=?',[f.company]);const originalStages=all('SELECT * FROM pipeline_stages WHERE company_id=? ORDER BY id',[f.company]),definition=core.chatbotApi('POST','/api/chatbots',{name:'Sem etapa aberta',graph:flow,enabled:true},f.context),c=conversation(f,{deal:false});assert.equal(definition.pipeline_id,null);
 const started=core.onChatbotInbound({companyId:f.company,conversationId:c.id,messageId:c.message,phoneNumberId:f.phone,isNewConversation:true});assert.equal(started.handled,true);assert.equal(claim(f,c).kind,'text');const paused=core.chatbotApi('PATCH',`/api/chatbots/${definition.id}`,{revision:definition.revision,enabled:false},f.context);assert.equal(paused.enabled,false);assert.equal(core.conversationChatbotState(f.company,c.id).status,'canceled');assert.deepEqual(all('SELECT * FROM pipeline_stages WHERE company_id=? ORDER BY id',[f.company]),originalStages);
});
