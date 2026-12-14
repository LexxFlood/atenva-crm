import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const folder=mkdtempSync(join(tmpdir(),'conversation-learning-worker-'));
Object.assign(process.env,{DATABASE_PATH:join(folder,'fixture.sqlite'),NODE_ENV:'test',VERCEL:'1',ATENVA_SNAPSHOT_PROVIDER:'',ORACLE_SNAPSHOT_URL:'',SUPABASE_DELTA_URL:'',AI_API_URL:'https://model.worker.test/v1/chat/completions',AI_API_KEY:'synthetic-worker-key',AI_MODEL:'synthetic-model'});
delete process.env.AI_GATEWAY_API_KEY;delete process.env.VERCEL_OIDC_TOKEN;
const {db,run,get,transaction,closeDatabase}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {applyConversationLearningSchema}=await import('../src/conversation-learning-schema.js');applyConversationLearningSchema(db);
const learning=await import('../src/conversation-learning.js');
const {processConversationLearningJobs,requireConversationLearningAccess}=await import('../src/conversation-learning-worker.js');
const nativeFetch=globalThis.fetch;
after(()=>{globalThis.fetch=nativeFetch;closeDatabase();rmSync(folder,{recursive:true,force:true});});
let serial=0;
function fixture({messages=1}={}){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Worker fixture',?,'active')",[`learning-worker-${++serial}`]).lastInsertRowid);
 const owner=Number(run("INSERT INTO users(name,email,role) VALUES('Learning owner',?,'admin')",[`learning-worker-${++serial}@example.test`]).lastInsertRowid);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'admin',1)",[company,owner]);
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(?,'Pessoa Exemplar',?)",[company,`learning-worker-contact-${++serial}`]).lastInsertRowid),conversation=Number(run("INSERT INTO conversations(contact_id,mode) VALUES(?,'human')",[contact]).lastInsertRowid);
 for(let index=0;index<messages;index++)run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,status) VALUES(?,'outbound','human','text',?,'sent')",[conversation,`A equipe esclarece as necessidades antes da proposta. Parte ${index}.`]);
 const job=learning.startConversationLearning(company,owner);
 return {company,owner,contact,conversation,job};
}
function executor(){
 let writing=false;const phases=[];
 return {phases,get writing(){return writing;},read:async fn=>{assert.equal(writing,false);phases.push('read');return fn();},write:async fn=>{assert.equal(writing,false,'Writer reservations cannot overlap');writing=true;phases.push('write');try{const value=transaction(fn);assert.equal(typeof value?.then,'undefined','No provider promise may escape a writer callback');return value;}finally{writing=false;}}};
}
const modelAnswer=()=>Response.json({choices:[{message:{content:JSON.stringify({patterns:[{topic:'Atendimento',pattern:'A equipe esclarece as necessidades antes de apresentar alternativas.'}]})}}]});
const deferred=()=>{let resolve;const promise=new Promise(yes=>{resolve=yes;});return {promise,resolve};};

test('the actual worker releases the writer before provider latency and allows unrelated writes; another worker cannot claim the same batch',async()=>{
 const f=fixture(),e=executor(),entered=deferred(),provider=deferred();let calls=0;
 globalThis.fetch=async(url)=>{assert.equal(url,process.env.AI_API_URL);assert.equal(e.writing,false);calls++;entered.resolve();await provider.promise;assert.equal(e.writing,false);return modelAnswer();};
 const running=processConversationLearningJobs({...e,companyId:f.company});await entered.promise;
 await e.write(()=>run('INSERT INTO settings(key,value) VALUES(?,?)',[`learning-worker-unrelated:${f.company}`,'saved while model pending']));
 assert.equal(get('SELECT value FROM settings WHERE key=?',[`learning-worker-unrelated:${f.company}`]).value,'saved while model pending');
 const competing=await processConversationLearningJobs({...e,companyId:f.company,jobId:f.job.id});assert.equal(competing.busy,true);assert.equal(calls,1);
 provider.resolve();const result=await running;assert.equal(result.completed,1);assert.equal(result.processed,1);assert.equal(result.job.processed_messages,1);
 assert.equal(get('SELECT company_id FROM knowledge_documents WHERE id=?',[result.job.document_id]).company_id,f.company);
});

test('a failed provider leaves the exact cursor retryable and is not retried automatically by background polling',async()=>{
 const f=fixture(),e=executor();let calls=0;
 globalThis.fetch=async()=>{assert.equal(e.writing,false);calls++;throw Error('Bearer secret-provider-token body-private');};
 const failed=await processConversationLearningJobs({...e,companyId:f.company});assert.equal(failed.failed,1);assert.equal(failed.job.status,'failed');assert.equal(failed.job.cursor_message_id,0);assert.equal(failed.job.can_resume,true);assert.ok(!failed.job.error.includes('secret-provider'));
 const next=await processConversationLearningJobs({...e,companyId:f.company});assert.equal(next.processed,0);assert.equal(calls,1,'Failed batches require an explicit resume instead of a background retry loop');
 assert.equal(get('SELECT document_id FROM conversation_learning_jobs WHERE id=?',[f.job.id]).document_id,null);
});

test('revoking the creator or pausing the company prevents background reads from reaching the model',async()=>{
 for(const revoke of [f=>run('UPDATE user_company_memberships SET is_active=0 WHERE company_id=? AND user_id=?',[f.company,f.owner]),f=>run("UPDATE company_profiles SET status='suspended' WHERE id=?",[f.company])]){
  const f=fixture(),e=executor();revoke(f);globalThis.fetch=async()=>{throw Error('A paused job must never call the provider');};
  const result=await processConversationLearningJobs({...e,companyId:f.company});assert.equal(result.failed,1);const job=get('SELECT * FROM conversation_learning_jobs WHERE id=?',[f.job.id]);assert.equal(job.status,'failed');assert.equal(job.cursor_message_id,0);assert.equal(job.claim_token,null);assert.equal(job.document_id,null);
 }
});

test('revocation during model latency cannot publish knowledge and stale admin DTOs or foreign company claims do not authorize a job',async()=>{
 const f=fixture(),foreign=fixture(),e=executor(),entered=deferred(),provider=deferred();
 assert.throws(()=>requireConversationLearningAccess({user:{id:f.owner,companyId:foreign.company,role:'admin',companyRole:'admin'}}),error=>error.statusCode===403);
 globalThis.fetch=async()=>{assert.equal(e.writing,false);entered.resolve();await provider.promise;return modelAnswer();};
 const running=processConversationLearningJobs({...e,companyId:f.company});await entered.promise;
 await e.write(()=>run("UPDATE user_company_memberships SET role='agent' WHERE company_id=? AND user_id=?",[f.company,f.owner]));provider.resolve();
 await assert.rejects(running,error=>error.statusCode===403);const job=get('SELECT * FROM conversation_learning_jobs WHERE id=?',[f.job.id]);assert.equal(job.status,'failed');assert.equal(job.document_id,null);assert.equal(job.processed_messages,0);
 assert.throws(()=>requireConversationLearningAccess({user:{id:f.owner,companyId:f.company,role:'admin',companyRole:'admin'}}),error=>error.statusCode===403);
});
