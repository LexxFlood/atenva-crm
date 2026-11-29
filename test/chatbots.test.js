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
  const f=tenant(),g={version:1,start_node_id:'s',nodes:[node('s','start'),node('a','agent')],edges:[{source:'s',target:'a'}]},b=bot(f,g),c=conversation(f);run('INSERT INTO company_agent_config(company_id,name,company_name,enabled,autonomy_level) VALUES(?,?,?, ?,?)',[f.company,'Agent','Fixture',enabled?1:0,enabled?2:0]);start(f,b,c);const result=claim(f,c);assert.equal(result.kind,'state');assert.equal(result.handoffs.length,enabled?1:0);assert.equal(core.conversationChatbotState(f.company,c.id).status,enabled?'handoff_ai':'handoff_human');assert.equal(get('SELECT mode FROM conversations WHERE id=?',[c.id]).mode,enabled?'autopilot':'human');const queued=get('SELECT * FROM inbound_agent_jobs WHERE message_id=?',[c.message]);assert.equal(Boolean(queued),enabled);if(enabled){assert.equal(queued.status,'pending');assert.ok(get('SELECT julianday(next_attempt_at)<=julianday(\'now\',\'+1 second\') AS due FROM inbound_agent_jobs WHERE message_id=?',[c.message]).due);}assert.equal(get('SELECT enabled FROM company_agent_config WHERE company_id=?',[f.company]).enabled,enabled?1:0);
 }
});
test('fresh consent, blocking, company state, human takeover and cross-tenant claim proof stop unsent jobs',()=>{
 for(const change of ['consent','blocked','company','human']){
  const f=tenant(),b=bot(f),c=conversation(f);start(f,b,c);const p=claim(f,c);
  if(change==='consent')run("UPDATE contacts SET consent_status='revoked' WHERE id=?",[c.contact]);if(change==='blocked')run('INSERT INTO settings(key,value) VALUES(?,?)',[`inbox-block:${f.company}:${c.contact}`,'true']);if(change==='company')run("UPDATE company_profiles SET status='suspended' WHERE id=?",[f.company]);if(change==='human')run("INSERT INTO messages(conversation_id,direction,sender_type,content,status) VALUES(?,'outbound','human','Assumi','sent')",[c.id]);assert.equal(core.validateChatbotJob(p),false);assert.equal(core.validateChatbotJob({...p,company_id:f.company+99999}),false);core.finishChatbotJob(p,{status:'skipped'});assert.equal(core.conversationChatbotState(f.company,c.id).status,'canceled');assert.equal(claim(f,c),null);
 }
 assert.deepEqual(all('PRAGMA foreign_key_check'),[]);
});
