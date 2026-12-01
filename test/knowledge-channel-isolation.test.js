import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCipheriv,createHash,randomBytes} from 'node:crypto';

const folder=mkdtempSync(join(tmpdir(),'knowledge-channel-'));
for(const key of Object.keys(process.env))if(/^(ORACLE_|SUPABASE_|SNAPSHOT_|AI_|WHATSAPP_)/.test(key)||key==='ATENVA_SNAPSHOT_PROVIDER'||key==='VERCEL_OIDC_TOKEN')delete process.env[key];
Object.assign(process.env,{DATABASE_PATH:join(folder,'db'),NODE_ENV:'test',VERCEL:'1',INTEGRATION_ENCRYPTION_KEY:'synthetic-knowledge-channel-key',AI_API_URL:'https://knowledge-channel.fixture.test/v1/chat/completions',AI_API_KEY:'synthetic-model-key',AI_MODEL:'fixture-model'});
const {db,get,run,transaction,closeDatabase}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {ensureAgentChannels,legacyAgentChannel,agentChannelStorageId}=await import('../src/agent-channel-scope.js');
const knowledge=await import('../src/knowledge-channel.js');
const learning=await import('../src/conversation-learning.js');
const {processConversationLearningJobs}=await import('../src/conversation-learning-worker.js');
const originalFetch=globalThis.fetch;let requests=[];
function model(){globalThis.fetch=async(url,options)=>{
 assert.equal(url,process.env.AI_API_URL);assert.equal(options.method,'POST');const request=JSON.parse(options.body);requests.push(request);
 const input=JSON.parse(request.messages[1].content),alpha=JSON.stringify(input).includes('ALPHA_HUMAN_STYLE_ONLY');
 return Response.json({choices:[{message:{content:JSON.stringify({patterns:[{topic:'Estilo de comunicação',pattern:alpha?'Usa uma pergunta por vez e confirma o próximo passo com clareza.':'Apresenta alternativas de forma consultiva e organizada.'}]})}}]});
};}
model();
after(()=>{globalThis.fetch=originalFetch;closeDatabase();rmSync(folder,{recursive:true,force:true});});
let serial=0;
function vault(company,active,a,b){
 const payload={activePhoneNumberId:active,phoneNumberId:active,numbers:[a,b].map((phone,index)=>({phoneNumberId:phone,displayPhoneNumber:`+55 11 90000-000${index}`,verifiedName:`Canal ${index}`,accessToken:'synthetic-unused-meta-token',businessAccountId:'111222',appSecret:'synthetic-unused-app-secret',verifyToken:'synthetic-unused-verify',connectedAt:'2026-11-01',webhooksSubscribed:true}))};
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY).digest(),iv),bytes=Buffer.concat([cipher.update(JSON.stringify(payload)),cipher.final()]);
 run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[`integration:meta-whatsapp:${company}`,['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),bytes.toString('base64url')].join('.')]);
}
function fixture({legacy=false}={}){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Knowledge channel',?,'active')",[`knowledge-channel-${++serial}`]).lastInsertRowid),a=String(800000+company*2),b=String(800001+company*2);
 const user=Number(run("INSERT INTO users(name,email,role,is_active) VALUES('Canal administrador',?,'admin',1)",[`knowledge-channel-${++serial}@fixture.test`]).lastInsertRowid);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'admin',1)",[company,user]);
 const old=legacy?Number(run("INSERT INTO knowledge_documents(company_id,title,category,content,is_authoritative,priority) VALUES(?,'Playbook original','Playbook','Orientação oficial anterior aos canais.',1,90)",[company]).lastInsertRowid):null;
 vault(company,a,a,b);ensureAgentChannels(company);
 return {company,user,a,b,old};
}
function thread(f,{instagram=false}={}){
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(?,'Pessoa sintética',?)",[f.company,`knowledge-contact-${++serial}`]).lastInsertRowid),conversation=Number(run("INSERT INTO conversations(contact_id,mode) VALUES(?,'human')",[contact]).lastInsertRowid);
 if(instagram)run('INSERT INTO instagram_bindings(conversation_id,company_id,instagram_id,sender_id,last_inbound_at) VALUES(?,?,?,?,?)',[conversation,f.company,`ig-${++serial}`,`sender-${serial}`,'2026-11-01T10:00:00Z']);
 return conversation;
}
function message(conversation,text,{phone=null,sender='human',minute=0}={}){
 return Number(run('INSERT INTO messages(conversation_id,direction,sender_type,content,status,metadata,created_at) VALUES(?,?,?,?,?,?,?)',[conversation,sender==='contact'?'inbound':'outbound',sender,text,sender==='contact'?'received':'sent',JSON.stringify(phone?{phone_number_id:phone}:{}),`2026-11-01T10:${String(minute).padStart(2,'0')}:00Z`]).lastInsertRowid);
}
async function drain(f,id,phone){
 for(let index=0;index<20;index++){
  const prepared=learning.claimConversationLearningBatch(f.company,id,phone);if(prepared.done)return prepared.status;
  assert.ok(!prepared.busy);const generated=await learning.completeConversationLearningBatch(prepared),result=learning.applyConversationLearningBatch(f.company,id,prepared,generated,phone);
  if(result.status==='completed')return result;
 }
 throw Error('Synthetic channel learning did not complete');
}

test('knowledge CRUD and conflict counts stay with the selected owned number and stable legacy origin',()=>{
 const f=fixture({legacy:true}),foreign=fixture();assert.equal(legacyAgentChannel(f.company),f.a);
 assert.ok(knowledge.knowledgeDocuments(f.company,f.a).some(row=>row.id===f.old));assert.equal(knowledge.knowledgeDocuments(f.company,f.b).length,0);
 const a=knowledge.createKnowledgeDocument(f.company,f.user,{title:'Política oficial',category:'Regras',content:'Regra apenas do canal alfa.',is_authoritative:true},f.a);
 const b=knowledge.createKnowledgeDocument(f.company,f.user,{title:'Política oficial',category:'Regras',content:'Regra apenas do canal beta.',is_authoritative:true},f.b);
 assert.equal(knowledge.knowledgeDocuments(f.company,f.a).find(row=>row.id===a.id).conflict_count,0);
 knowledge.createKnowledgeDocument(f.company,f.user,{title:'Política oficial',category:'Regras',content:'Outro texto do mesmo canal alfa.'},f.a);
 assert.equal(knowledge.knowledgeDocuments(f.company,f.a).find(row=>row.id===a.id).conflict_count,1);
 assert.equal(knowledge.knowledgeDocuments(f.company,f.b).find(row=>row.id===b.id).conflict_count,0);
 for(const action of [()=>knowledge.knowledgeDocument(f.company,b.id,f.a),()=>knowledge.updateKnowledgeDocument(f.company,f.user,b.id,{title:'Errado',content:'Não deve gravar.'},f.a),()=>knowledge.archiveKnowledgeDocument(f.company,b.id,f.a),()=>knowledge.knowledgeDocument(foreign.company,a.id,foreign.a),()=>knowledge.knowledgeDocuments(f.company,foreign.a)])assert.throws(action,error=>error.statusCode===404);
 assert.equal(get('SELECT content FROM knowledge_documents WHERE id=?',[b.id]).content,'Regra apenas do canal beta.');
 const updated=knowledge.updateKnowledgeDocument(f.company,f.user,b.id,{title:'Beta revisado',content:'Nova regra beta.',priority:0},f.b);assert.equal(updated.version,2);assert.equal(updated.priority,0);assert.equal(updated.phone_number_id,f.b);
 vault(f.company,f.b,f.a,f.b);ensureAgentChannels(f.company);
 assert.equal(knowledge.knowledgeDocuments(f.company).some(row=>row.id===a.id),true,'Changing the sending number cannot change the knowledge default.');
 assert.ok(!knowledge.knowledgeDocuments(f.company).some(row=>row.id===b.id));
 knowledge.archiveKnowledgeDocument(f.company,b.id,f.b);assert.equal(get('SELECT status FROM knowledge_documents WHERE id=?',[b.id]).status,'archived');assert.equal(get('SELECT status FROM knowledge_documents WHERE id=?',[a.id]).status,'active');
});

test('parallel learning jobs isolate mixed historical message channels, immutable watermarks and completed style documents',async()=>{
 const f=fixture(),foreign=fixture(),conversation=thread(f),other=thread(foreign);
 const alpha=[message(conversation,'ALPHA_CUSTOMER_CONTEXT_ONLY',{phone:f.a,sender:'contact'}),message(conversation,'ALPHA_HUMAN_STYLE_ONLY',{minute:1}),message(conversation,'ALPHA_EXPLICIT_OUTBOUND_ONLY',{phone:f.a,minute:4})];
 // Inserted out of order: channel attribution follows message chronology.
 const beta=[message(conversation,'BETA_CUSTOMER_CONTEXT_ONLY',{phone:f.b,sender:'contact',minute:2}),message(conversation,'BETA_HUMAN_STYLE_ONLY',{minute:3})];
 message(other,'FOREIGN_PRIVATE_HUMAN',{phone:foreign.a});
 const a=learning.startConversationLearning(f.company,f.user,f.a),b=learning.startConversationLearning(f.company,f.user,f.b);
 assert.notEqual(a.id,b.id);assert.equal(a.messages_total,3);assert.equal(b.messages_total,2);assert.equal(a.conversations_total,1);assert.equal(b.conversations_total,1);
 assert.equal(learning.startConversationLearning(f.company,f.user,f.a).id,a.id);assert.equal(learning.conversationLearningStatus(f.company,f.b).job.id,b.id);
 assert.throws(()=>learning.claimConversationLearningBatch(f.company,b.id,f.a),error=>error.statusCode===404);
 message(conversation,'AFTER_ALPHA_WATERMARK',{phone:f.a,minute:5});requests=[];
 const doneA=await drain(f,a.id,f.a),seenA=requests.flatMap(request=>JSON.parse(request.messages[1].content).messages.map(row=>row.message));
 assert.deepEqual(seenA,[...alpha].sort((x,y)=>x-y));assert.ok(!JSON.stringify(requests).includes('BETA_'));assert.ok(!JSON.stringify(requests).includes('FOREIGN_'));assert.ok(!JSON.stringify(requests).includes('AFTER_ALPHA_WATERMARK'));
 assert.equal(learning.conversationLearningStatus(f.company,f.b).job.processed_messages,0);assert.equal(learning.learnedConversationKnowledge(f.company,f.a).length,1);assert.equal(learning.learnedConversationKnowledge(f.company,f.b).length,0);
 assert.equal(get('SELECT phone_number_id FROM knowledge_documents WHERE id=?',[doneA.document_id]).phone_number_id,f.a);
 requests=[];const result=await processConversationLearningJobs({companyId:f.company,jobId:b.id,phoneNumberId:f.b,read:async fn=>fn(),write:async fn=>transaction(fn)});
 assert.equal(result.completed,1);assert.equal(result.job.phone_number_id,f.b);assert.deepEqual(requests.flatMap(request=>JSON.parse(request.messages[1].content).messages.map(row=>row.message)),beta);
 assert.ok(!JSON.stringify(requests).includes('ALPHA_'));const doneB=learning.conversationLearningStatus(f.company,f.b).job;
 assert.notEqual(doneA.document_id,doneB.document_id);assert.deepEqual(knowledge.knowledgeDocuments(f.company,f.a).filter(row=>row.status==='active').map(row=>row.id),[doneA.document_id]);assert.deepEqual(knowledge.knowledgeDocuments(f.company,f.b).filter(row=>row.status==='active').map(row=>row.id),[doneB.document_id]);
 const preserved={...get('SELECT * FROM knowledge_documents WHERE id=?',[doneB.document_id])};
 const refreshed=await drain(f,learning.startConversationLearning(f.company,f.user,f.a).id,f.a);assert.equal(refreshed.document_id,doneA.document_id);assert.deepEqual({...get('SELECT * FROM knowledge_documents WHERE id=?',[doneB.document_id])},preserved);assert.equal(learning.learnedConversationKnowledge(f.company,f.b).length,1);
});

test('a failed or stale learning callback from one number cannot block or publish into another number',async()=>{
 const f=fixture(),aThread=thread(f),bThread=thread(f);message(aThread,'ALPHA_HUMAN_STYLE_ONLY',{phone:f.a});message(bThread,'BETA_HUMAN_STYLE_ONLY',{phone:f.b});
 const a=learning.startConversationLearning(f.company,f.user,f.a),b=learning.startConversationLearning(f.company,f.user,f.b),prepared=learning.claimConversationLearningBatch(f.company,a.id,f.a);
 globalThis.fetch=async()=>{throw Error('Synthetic provider failure');};await assert.rejects(learning.completeConversationLearningBatch(prepared),error=>error.code==='LEARNING_MODEL_TIMEOUT');
 const failed=learning.failConversationLearningBatch(f.company,a.id,prepared.job.claim_token);assert.equal(failed.status,'failed');assert.equal(failed.processed_messages,0);assert.equal(failed.document_id,null);
 model();const doneB=await drain(f,b.id,f.b);assert.ok(doneB.document_id);assert.equal(learning.conversationLearningStatus(f.company,f.a).job.status,'failed');
 const retry=learning.claimConversationLearningBatch(f.company,a.id,f.a);assert.notEqual(retry.job.claim_token,prepared.job.claim_token);const stale=learning.applyConversationLearningBatch(f.company,a.id,prepared,{patterns:[]},f.a);assert.equal(stale.processed_messages,0);
 assert.throws(()=>learning.applyConversationLearningBatch(f.company,a.id,{...retry,job:{...retry.job,phone_number_id:f.b}},{patterns:[]},f.a),error=>error.code==='LEARNING_CONTEXT_CHANGED');
 assert.equal(knowledge.knowledgeDocuments(f.company,f.a).length,0);assert.deepEqual(knowledge.knowledgeDocuments(f.company,f.b).map(row=>row.id),[doneB.document_id]);
});

test('legacy Instagram knowledge and style remain isolated after WhatsApp numbers are configured',async()=>{
 const f=fixture({legacy:true}),instagram=thread(f,{instagram:true}),wa=thread(f);
 message(instagram,'INSTAGRAM_HUMAN_STYLE_ONLY');message(wa,'ALPHA_HUMAN_STYLE_ONLY',{phone:f.a});
 const ig=knowledge.createKnowledgeDocument(f.company,f.user,{title:'Apenas Instagram',content:'IG_PRIVATE_KNOWLEDGE_ONLY'},null);
 assert.equal(ig.phone_number_id,agentChannelStorageId(f.company,null));assert.equal(ig.phone_number_id,'__legacy_instagram__');
 assert.ok(knowledge.knowledgeDocuments(f.company,null).some(row=>row.id===ig.id));assert.ok(!knowledge.knowledgeDocuments(f.company,f.a).some(row=>row.id===ig.id));
 const job=learning.startConversationLearning(f.company,f.user,null);assert.equal(job.phone_number_id,null);assert.equal(job.messages_total,1);requests=[];
 const done=await processConversationLearningJobs({companyId:f.company,jobId:job.id,phoneNumberId:null,read:async fn=>fn(),write:async fn=>transaction(fn)});
 assert.equal(done.completed,1);assert.equal(done.job.phone_number_id,null);assert.ok(!JSON.stringify(requests).includes('ALPHA_'));assert.ok(JSON.stringify(requests).includes('INSTAGRAM_HUMAN_STYLE_ONLY'));
 assert.equal(learning.learnedConversationKnowledge(f.company,null).length,1);assert.equal(learning.learnedConversationKnowledge(f.company,f.a).length,0);assert.equal(learning.conversationLearningStatus(f.company,f.a).job,null);
});
