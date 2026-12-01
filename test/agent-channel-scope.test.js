import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCipheriv,createHash,randomBytes,randomUUID} from 'node:crypto';
const folder=mkdtempSync(join(tmpdir(),'agent-channel-scope-'));
Object.assign(process.env,{DATABASE_PATH:join(folder,'db'),INTEGRATION_ENCRYPTION_KEY:'synthetic-channel-only-key',WHATSAPP_SIMULATE:'true',NODE_ENV:'test'});
for(const name of Object.keys(process.env))if(/^(?:ORACLE_|SUPABASE_|SNAPSHOT_)/.test(name)||name==='ATENVA_SNAPSHOT_PROVIDER')delete process.env[name];
const {db,run,get,all,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {selectWhatsAppNumber}=await import('../src/integrations.js');
const {applyAgentChannelSchema}=await import('../src/agent-channel-schema.js');
const {agentChannelCatalog,resolveAgentChannel,legacyAgentChannel,ensureAgentChannels,readChannelAgentConfig,writeChannelAgentConfig,channelSettingKey,agentChannelStorageId,agentChannelRowSql,messageAgentPhoneSql,conversationAgentChannel,conversationAgentChannels}=await import('../src/agent-channel-scope.js');
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
let serial=0;
function tenant(){const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Channel company',?,'active')",['channel-scope-'+ ++serial]).lastInsertRowid);ensureCompanyPipelines(company);run("INSERT INTO company_agent_config(company_id,name,tone,enabled) VALUES(?,'Original agent','Original tone',1)",[company]);return {company,a:String(company*100+11),b:String(company*100+12)};}
function credentials(f,{phones=[f.a,f.b],active=f.a}={}){
 const numbers=phones.map(phone=>({phoneNumberId:phone,displayPhoneNumber:'+5500'+phone,accessToken:'synthetic-token',appSecret:'synthetic-app',verifyToken:'synthetic-verify',businessAccountId:'12345'})),payload={...numbers.find(n=>n.phoneNumberId===active),numbers,activePhoneNumberId:active};
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY).digest(),iv),encrypted=Buffer.concat([cipher.update(JSON.stringify(payload)),cipher.final()]);
 run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[`integration:meta-whatsapp:${f.company}`,['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),encrypted.toString('base64url')].join('.')]);
}
function contact(f){return Number(run('INSERT INTO contacts(company_id,name,phone) VALUES(?,?,?)',[f.company,'Synthetic person',randomUUID()]).lastInsertRowid);}
function conversation(f,phone=''){return Number(run('INSERT INTO conversations(contact_id,phone_number_id) VALUES(?,?)',[contact(f),phone]).lastInsertRowid);}
function message(id,phone,time,{direction='inbound',sender=direction==='inbound'?'contact':'human'}={}){return Number(run("INSERT INTO messages(conversation_id,direction,sender_type,content,status,metadata,created_at) VALUES(?,?,?,'Synthetic message',?,?,?)",[id,direction,sender,direction==='inbound'?'received':'sent',JSON.stringify(phone?{phone_number_id:phone}:{}),time]).lastInsertRowid);}
const docs=(f,phone)=>all(`SELECT d.* FROM knowledge_documents d WHERE d.company_id=? AND ${agentChannelRowSql(f.company,phone,'d')} ORDER BY d.id`,[f.company]);

test('stable number profiles preserve the original agent and never follow a global sending-number switch',()=>{
 const f=tenant(),document=Number(run("INSERT INTO knowledge_documents(company_id,title,content) VALUES(?,'Original knowledge','Original source')",[f.company]).lastInsertRowid);
 run("INSERT INTO settings(key,value) VALUES(?,?)",[`agent-behavior:${f.company}`,JSON.stringify({tone:'formal'})]);
 run("INSERT INTO settings(key,value) VALUES(?,?)",[`agent-communication:${f.company}`,JSON.stringify({message_length:'short'})]);
 credentials(f);ensureAgentChannels(f.company);
 assert.equal(legacyAgentChannel(f.company),f.a);assert.equal(resolveAgentChannel(f.company),f.a);
 assert.equal(get('SELECT phone_number_id FROM knowledge_documents WHERE id=?',[document]).phone_number_id,f.a);
 assert.equal(readChannelAgentConfig(f.company,f.a).enabled,1);assert.equal(readChannelAgentConfig(f.company,f.b).enabled,0);
 assert.equal(get('SELECT value FROM settings WHERE key=?',[channelSettingKey('agent-behavior',f.company,f.a)]).value,JSON.stringify({tone:'formal'}));
 assert.equal(get('SELECT value FROM settings WHERE key=?',[channelSettingKey('agent-communication',f.company,f.a)]).value,JSON.stringify({message_length:'short'}));assert.equal(get('SELECT value FROM settings WHERE key=?',[channelSettingKey('agent-communication',f.company,f.b)]),undefined);
 writeChannelAgentConfig(f.company,f.a,{tone:'Agent A',enabled:1});writeChannelAgentConfig(f.company,f.b,{tone:'Agent B',enabled:1});
 selectWhatsAppNumber(f.company,f.b);
 assert.equal(resolveAgentChannel(f.company),f.a);assert.equal(readChannelAgentConfig(f.company,f.a).tone,'Agent A');assert.equal(readChannelAgentConfig(f.company,f.b).tone,'Agent B');assert.equal(readChannelAgentConfig(f.company,null).tone,'Original tone');
 assert.deepEqual(docs(f,f.a).map(row=>row.id),[document]);assert.equal(docs(f,f.b).length,0);
 const before=get('SELECT total_changes() count').count;agentChannelCatalog(f.company);readChannelAgentConfig(f.company,f.a);resolveAgentChannel(f.company,f.b);assert.equal(get('SELECT total_changes() count').count,before,'Reads must not initialize or migrate data.');
});

test('foreign and removed numbers fail closed while a returning original number retains its own data',()=>{
 const f=tenant(),foreign=tenant();credentials(f);credentials(foreign);ensureAgentChannels(f.company);ensureAgentChannels(foreign.company);
 assert.throws(()=>resolveAgentChannel(f.company,foreign.a),e=>e.statusCode===404);assert.throws(()=>writeChannelAgentConfig(f.company,foreign.a,{tone:'Wrong'}),e=>e.statusCode===404);assert.throws(()=>resolveAgentChannel(f.company,'1 OR 1=1'),e=>e.statusCode===400);
 writeChannelAgentConfig(f.company,f.a,{tone:'Preserved original'});credentials(f,{phones:[f.b],active:f.b});ensureAgentChannels(f.company);
 assert.throws(()=>resolveAgentChannel(f.company,f.a),e=>e.statusCode===404);assert.equal(resolveAgentChannel(f.company),f.b);assert.equal(legacyAgentChannel(f.company),f.a);assert.equal(readChannelAgentConfig(f.company,f.b).enabled,0);
 credentials(f);ensureAgentChannels(f.company);assert.equal(readChannelAgentConfig(f.company,f.a).tone,'Preserved original');
});

test('historical messages retain their own number including untagged replies and mixed threads cannot choose a last-active agent',()=>{
 const f=tenant();credentials(f);ensureAgentChannels(f.company);const cv=conversation(f);
 const a=message(cv,f.a,'2026-12-01T12:00:00Z'),replyA=message(cv,null,'2026-12-01T12:01:00Z',{direction:'outbound'}),b=message(cv,f.b,'2026-12-01T12:02:00Z'),replyB=message(cv,null,'2026-12-01T12:03:00Z',{direction:'outbound'});
 assert.equal(conversationAgentChannel(f.company,cv,a),f.a);assert.equal(conversationAgentChannel(f.company,cv,b),f.b);assert.throws(()=>conversationAgentChannel(f.company,cv),e=>e.statusCode===409);
 assert.deepEqual(all(`SELECT m.id,${messageAgentPhoneSql(f.company)} phone FROM messages m WHERE conversation_id=? ORDER BY m.id`,[cv]).map(row=>[row.id,row.phone]),[[a,f.a],[replyA,f.a],[b,f.b],[replyB,f.b]]);
 ensureAgentChannels(f.company);assert.equal(get('SELECT phone_number_id FROM conversations WHERE id=?',[cv]).phone_number_id,'');
 const pinned=conversation(f,f.a),wrong=message(pinned,f.b,'2026-12-01T12:05:00Z');assert.throws(()=>conversationAgentChannel(f.company,pinned,wrong),e=>e.statusCode===409);
 const unknown=message(cv,'99999999999','2026-12-01T12:06:00Z');assert.throws(()=>conversationAgentChannel(f.company,cv,unknown),e=>e.statusCode===404);
 const uncertain=message(cv,null,'invalid-time',{direction:'outbound'});assert.equal(get(`SELECT ${messageAgentPhoneSql(f.company)} phone FROM messages m WHERE id=?`,[uncertain]).phone,null);assert.throws(()=>conversationAgentChannel(f.company,cv,uncertain),e=>e.statusCode===409);
 const pure=conversation(f);message(pure,f.b,'2026-12-01T13:00:00Z');ensureAgentChannels(f.company);assert.equal(get('SELECT phone_number_id FROM conversations WHERE id=?',[pure]).phone_number_id,f.b);
});

test('initial legacy Instagram sources are preserved once without sharing later WhatsApp rules or edits',()=>{
 const f=tenant(),cv=conversation(f);run("INSERT INTO instagram_bindings(conversation_id,company_id,instagram_id,sender_id,last_inbound_at) VALUES(?,?,'synthetic-ig','synthetic-sender',CURRENT_TIMESTAMP)",[cv,f.company]);
 const document=Number(run("INSERT INTO knowledge_documents(company_id,title,category,content) VALUES(?,'Legacy document','general','Original shared knowledge')",[f.company]).lastInsertRowid);
 run('INSERT INTO settings(key,value) VALUES(?,?)',[`conversation-learning-document:${f.company}:${document}`,'synthetic-generated-fingerprint']);
 run("INSERT INTO conversation_learning_jobs(company_id,status,watermark_id,messages_total,conversations_total,document_id,patterns) VALUES(?,'completed',0,0,0,?,'[]')",[f.company,document]);
 run("INSERT INTO agent_learning_rules(company_id,instruction,status) VALUES(?,'Original shared rule','approved')",[f.company]);
 credentials(f);ensureAgentChannels(f.company);
 const ig=docs(f,null);assert.equal(ig.length,1);assert.notEqual(ig[0].id,document);assert.equal(ig[0].phone_number_id,'__legacy_instagram__');assert.equal(docs(f,f.a).length,1);assert.equal(docs(f,f.b).length,0);
 assert.equal(get("SELECT document_id FROM conversation_learning_jobs WHERE company_id=? AND phone_number_id='__legacy_instagram__'",[f.company]).document_id,ig[0].id);
 assert.equal(get('SELECT value FROM settings WHERE key=?',[`conversation-learning-document:${f.company}:${ig[0].id}`]).value,'synthetic-generated-fingerprint');
 run("UPDATE knowledge_documents SET content='New WhatsApp instruction' WHERE id=?",[document]);run("INSERT INTO knowledge_documents(company_id,phone_number_id,title,content) VALUES(?,?,'New WA source','Only WA')",[f.company,f.a]);ensureAgentChannels(f.company);
 assert.equal(docs(f,null).length,1);assert.equal(docs(f,null)[0].content,'Original shared knowledge');assert.equal(docs(f,f.a).length,2);
 assert.equal(agentChannelStorageId(f.company,null),'__legacy_instagram__');assert.equal(conversationAgentChannel(f.company,cv),null);
 const id=message(cv,null,'2026-12-01T14:00:00Z');assert.equal(get(`SELECT ${messageAgentPhoneSql(f.company)} phone FROM messages m WHERE id=?`,[id]).phone,'__legacy_instagram__');
 const before=get('SELECT COUNT(*) count FROM knowledge_documents WHERE company_id=?',[f.company]).count;applyAgentChannelSchema(db);assert.equal(get('SELECT COUNT(*) count FROM knowledge_documents WHERE company_id=?',[f.company]).count,before,'Schema reload must not clone snapshots again.');
});

test('profile initialization snapshots a complete baseline even before the legacy company agent exists',()=>{
 const f=tenant();run('DELETE FROM company_agent_config WHERE company_id=?',[f.company]);credentials(f);ensureAgentChannels(f.company);
 const first=readChannelAgentConfig(f.company,f.a),second=readChannelAgentConfig(f.company,f.b);assert.equal(first.enabled,1);assert.equal(second.enabled,0);
 run("UPDATE company_agent_config SET tone='Changed legacy Instagram tone' WHERE company_id=?",[f.company]);
 assert.equal(readChannelAgentConfig(f.company,f.a).tone,first.tone);assert.equal(readChannelAgentConfig(f.company,f.b).tone,second.tone);
 assert.equal(get('SELECT value FROM settings WHERE key=?',[channelSettingKey('agent-behavior',f.company,f.a)]),undefined,'An absent old behavior remains absent rather than inheriting later edits.');
});

test('bulk inbox channel lookup matches individual ownership and history checks',()=>{
 const f=tenant(),foreign=tenant();credentials(f);credentials(foreign);ensureAgentChannels(f.company);
 const pinned=conversation(f,f.b),unbound=conversation(f),mixed=conversation(f),incorrect=conversation(f,f.a),
  instagram=conversation(f),outside=conversation(foreign,foreign.a);
 for(const [id,phone] of [[pinned,f.b],[mixed,f.a],[mixed,f.b],[incorrect,f.b]])message(id,phone,'2026-12-01T12:00:00Z');
 run("INSERT INTO instagram_bindings(conversation_id,company_id,instagram_id,sender_id,last_inbound_at) VALUES(?,?,'synthetic-inbox-ig','synthetic-sender',CURRENT_TIMESTAMP)",[instagram,f.company]);
 const ids=[pinned,unbound,mixed,incorrect,instagram,outside];
 const expected=new Map();
 for(const id of ids){
  try{expected.set(id,conversationAgentChannel(f.company,id));}
  catch(error){assert.ok([404,409].includes(error.statusCode));}
 }
 assert.deepEqual(conversationAgentChannels(f.company,ids),expected);
 assert.deepEqual(expected,new Map([[pinned,f.b],[unbound,f.a],[instagram,null]]));
 credentials(f,{phones:[f.a],active:f.a});
 assert.equal(conversationAgentChannels(f.company,ids).has(pinned),false);
});
