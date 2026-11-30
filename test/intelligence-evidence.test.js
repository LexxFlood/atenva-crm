import test,{after,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const directory=mkdtempSync(join(tmpdir(),'atenva-intelligence-evidence-'));
for(const name of Object.keys(process.env))if(/^(?:AI_|ORACLE_|SUPABASE_|SNAPSHOT_|WHATSAPP_)/.test(name)||name==='ATENVA_SNAPSHOT_PROVIDER'||name==='VERCEL_OIDC_TOKEN')delete process.env[name];
Object.assign(process.env,{DATABASE_PATH:join(directory,'fixture.db'),NODE_ENV:'test',WHATSAPP_SIMULATE:'true',AI_API_URL:'https://intelligence-evidence.fixture.invalid/v1/chat/completions',AI_API_KEY:'synthetic-evidence-key',AI_MODEL:'synthetic-evidence-model'});
const {db,run,get,all,transaction,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {leadSources}=await import('../src/lead-sources.js');
const {intelligenceSettings,saveIntelligenceSettings}=await import('../src/platform-intelligence.js');
const {flushIntelligenceEvidence,registerIntelligenceQualificationRefresh}=await import('../src/intelligence-evidence.js');
const {processPendingConversationSummaries}=await import('../src/conversation-summary-jobs.js');
const {processChannelIntelligence}=await import('../src/channel-intelligence-worker.js');
const {conversationSummary}=await import('../src/conversation-summary.js');
const {platformIntelligenceRuntime}=await import('../src/intelligence-status.js');
const originalFetch=globalThis.fetch;let serial=0,phase=null,calls=[],refreshes=[];
const read=async callback=>{assert.equal(phase,null);phase='read';try{return callback();}finally{phase=null;}};
const write=async callback=>{assert.equal(phase,null);phase='write';try{return callback();}finally{phase=null;}};
beforeEach(()=>{calls=[];refreshes=[];registerIntelligenceQualificationRefresh((company,conversation)=>refreshes.push({company,conversation}));globalThis.fetch=async()=>{throw Error('Unexpected external access in evidence fixture');};});
after(()=>{registerIntelligenceQualificationRefresh(null);globalThis.fetch=originalFetch;db.close();rmSync(directory,{recursive:true,force:true});});
function fixture({summary=true,channel=true}={}){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",['Evidence '+(++serial),'evidence-'+serial]).lastInsertRowid);ensureCompanyPipelines(company);const sources=leadSources(company);
 const current=intelligenceSettings(company);saveIntelligenceSettings(company,null,{...current,conversation_summary:{...current.conversation_summary,enabled:summary},channel_attribution:{...current.channel_attribution,enabled:channel}});
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type,source) VALUES(?,?,?,'lead','whatsapp')",[company,'Pessoa de evidência '+serial,'evidence-person-'+serial]).lastInsertRowid),conversation=Number(run("INSERT INTO conversations(contact_id,mode,next_action) VALUES(?,'human','Ação operacional preservada')",[contact]).lastInsertRowid),stage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE s.company_id=? AND p.kind='sales' ORDER BY s.id LIMIT 1",[company]).id;
 const source=code=>sources.find(item=>item.code===code),deal=Number(run("INSERT INTO deals(contact_id,stage_id,title,lead_source_id,lead_source_manual) VALUES(?,?,'Negócio de evidência',?,0)",[contact,stage,source('whatsapp').id]).lastInsertRowid);
 return {company,contact,conversation,deal,source};
}
const message=(f,text,{direction='inbound',sender='contact',status='received',type='text',metadata={}}={})=>Number(run('INSERT INTO messages(conversation_id,direction,sender_type,status,type,content,metadata) VALUES(?,?,?,?,?,?,?)',[f.conversation,direction,sender,status,type,text,JSON.stringify(metadata)]).lastInsertRowid);
const outbox=f=>get('SELECT * FROM intelligence_evidence_outbox WHERE conversation_id=?',[f.conversation]);
const job=(f,kind)=>{const row=get('SELECT value FROM settings WHERE key=?',[`${kind==='summary'?'conversation-summary-job:v1:':'channel-intelligence-job:v1:'}${f.company}:${f.conversation}`]);return row?JSON.parse(row.value):null;};
const saveJob=(f,kind,value)=>run('UPDATE settings SET value=? WHERE key=?',[JSON.stringify(value),`${kind==='summary'?'conversation-summary-job:v1:':'channel-intelligence-job:v1:'}${f.company}:${f.conversation}`]);
const flush=f=>flushIntelligenceEvidence({companyId:f.company,conversationId:f.conversation,limit:100});
function provider(f){globalThis.fetch=async(url,options)=>{
 assert.equal(url,process.env.AI_API_URL);assert.equal(phase,null,'Inference must execute outside database read/write reservations');const body=JSON.parse(options.body),input=JSON.parse(body.messages[1].content);calls.push(input);let result;
 if(input.type==='channel_attribution_evidence'){const evidence=input.messages.find(item=>item.text.includes('Instagram'));result=evidence?{source_id:f.source('instagram').id,confidence:.99,evidence:[{message_id:evidence.id,quote:evidence.text}],reason:'O contato declara a origem.'}:{source_id:null,confidence:0,evidence:[],reason:'Sem evidência explícita de origem.'};}
 else{assert.equal(input.type,'conversation_summary_evidence');result={summary:input.messages.some(item=>item.text.includes('Instagram'))?'O contato chegou pelo Instagram e solicitou orçamento.':'Houve atendimento com mensagens disponíveis para análise.',next_action:'Conferir o próximo passo do atendimento com base nas mensagens.',evidence_message_ids:[input.messages.at(-1).id]};}
 return Response.json({choices:[{message:{content:JSON.stringify(result)}}]});
};}
const summarize=f=>processPendingConversationSummaries({read,write,companyId:f.company,maxBatches:2,limit:10});
const attribute=f=>processChannelIntelligence({read,write,companyId:f.company,maxBatches:2,limit:10});

test('committed SQL evidence queues both independent intelligence workers and produces a real summary/source without replying',async()=>{
 const f=fixture();message(f,'Vim pelo Instagram e gostaria de um orçamento.');const pending=outbox(f);assert.equal(pending.company_id,f.company);assert.equal(pending.summary_pending,1);assert.equal(pending.channel_pending,1);
 assert.deepEqual(flush(f),{processed:1,failed:0});assert.equal(outbox(f),undefined);assert.equal(job(f,'summary').status,'queued');assert.equal(job(f,'channel').status,'queued');assert.deepEqual(refreshes,[{company:f.company,conversation:f.conversation}]);
 const before=all('SELECT * FROM messages WHERE conversation_id=?',[f.conversation]);provider(f);assert.equal((await summarize(f)).completed,1);assert.equal((await attribute(f)).applied,1);
 const summary=conversationSummary(f.company,f.conversation);assert.equal(summary.summary_method,'model');assert.equal(summary.summary_progress.complete,true);assert.match(summary.summary,/Instagram/);assert.equal(get('SELECT source FROM contacts WHERE id=?',[f.contact]).source,'instagram');assert.equal(get('SELECT lead_source_id FROM deals WHERE id=?',[f.deal]).lead_source_id,f.source('instagram').id);
 assert.deepEqual(all('SELECT * FROM messages WHERE conversation_id=?',[f.conversation]),before);assert.equal(get('SELECT mode,next_action FROM conversations WHERE id=?',[f.conversation]).mode,'human');assert.equal(get('SELECT next_action FROM conversations WHERE id=?',[f.conversation]).next_action,'Ação operacional preservada');assert.equal(calls.length,2);
});

test('delivery/read receipts do not replay intelligence, while older edits, deletes and audio transcription refresh snapshots',()=>{
 const f=fixture(),older=message(f,'Mensagem original antiga.'),newer=message(f,'Mensagem mais recente.');flush(f);
 const outbound=message(f,'Resposta humana confirmada.',{direction:'outbound',sender:'human',status:'sent'});flush(f);const summaryBefore=job(f,'summary'),channelBefore=job(f,'channel'),refreshCount=refreshes.length;
 for(const status of ['delivered','read'])run('UPDATE messages SET status=?,metadata=? WHERE id=?',[status,JSON.stringify({delivery_times:{[status]:'2026-11-30T12:00:00Z'}}),outbound]);
 assert.equal(outbox(f),undefined);assert.deepEqual(flush(f),{processed:0,failed:0});assert.deepEqual(job(f,'summary'),summaryBefore);assert.deepEqual(job(f,'channel'),channelBefore);assert.equal(refreshes.length,refreshCount);
 saveJob(f,'channel',{...channelBefore,cursor:{index:2,offset:0}});
 run("UPDATE messages SET content='A mensagem antiga foi corrigida.' WHERE id=?",[older]);assert.equal(outbox(f).reset_summary,1);assert.equal(outbox(f).reset_channel,1);flush(f);assert.ok(job(f,'summary').revision>summaryBefore.revision);assert.ok(job(f,'channel').revision>channelBefore.revision);assert.equal(job(f,'channel').cursor.index,0);
 const prior=job(f,'summary').revision;run('DELETE FROM messages WHERE id=?',[older]);assert.equal(outbox(f).reset_summary,1);flush(f);assert.ok(job(f,'summary').revision>prior);assert.ok(get('SELECT id FROM messages WHERE id=?',[newer]));
 const audio=message(f,'[Áudio em processamento]',{type:'audio'});flush(f);const audioPrior=job(f,'channel').revision;run('UPDATE messages SET metadata=? WHERE id=?',[JSON.stringify({transcribed:true,transcript:'Vim pelo Instagram e preciso de proposta.'}),audio]);assert.equal(outbox(f).reset_channel,1);flush(f);assert.ok(job(f,'channel').revision>audioPrior);assert.equal(job(f,'channel').cursor.index,0);
});

test('outbound-only evidence updates the summary, never channel attribution or qualification-from-inbound',async()=>{
 const f=fixture();message(f,'Resposta de uma pessoa.',{direction:'outbound',sender:'human',status:'sent'});assert.equal(outbox(f).summary_pending,1);assert.equal(outbox(f).channel_pending,0);flush(f);assert.equal(job(f,'channel'),null);assert.deepEqual(refreshes,[]);
 provider(f);assert.equal((await summarize(f)).completed,1);assert.equal((await attribute(f)).attempted,0);assert.equal(calls.length,1);
});

test('disabled, suspended and foreign scopes never start a worker or consume another company durable marker',async()=>{
 const off=fixture({summary:false,channel:false});message(off,'Vim pelo Instagram.');flush(off);assert.equal(job(off,'summary'),null);assert.equal(job(off,'channel'),null);assert.equal(intelligenceSettings(off.company).channel_attribution.enabled,false);
 const paused=fixture();run("UPDATE company_profiles SET status='suspended' WHERE id=?",[paused.company]);message(paused,'Não deve executar enquanto a empresa está suspensa.');assert.deepEqual(flush(paused),{processed:0,failed:0});assert.ok(outbox(paused));assert.equal(job(paused,'summary'),null);assert.equal(job(paused,'channel'),null);
 const own=fixture(),foreign=fixture();message(foreign,'Mensagem isolada da outra organização.');assert.deepEqual(flushIntelligenceEvidence({companyId:own.company,conversationId:foreign.conversation}),{processed:0,failed:0});assert.ok(outbox(foreign));assert.equal(job(own,'summary'),null);assert.equal(job(foreign,'summary'),null);
 globalThis.fetch=async()=>assert.fail('Disabled/suspended scopes must not contact inference');await summarize(off);await attribute(off);await summarize(paused);await attribute(paused);assert.equal(calls.length,0);
});

test('a bridge failure rolls back partial work and retains the durable marker for a successful recovery',()=>{
 const f=fixture();message(f,'Nova evidência com recuperação.');const before=outbox(f);let attempts=0;registerIntelligenceQualificationRefresh(()=>{attempts++;if(attempts===1)throw Error('Synthetic transient refresh failure');});
 assert.deepEqual(flush(f),{processed:0,failed:1});assert.deepEqual(outbox(f),before);assert.equal(job(f,'summary'),null);assert.equal(job(f,'channel'),null);
 assert.deepEqual(flush(f),{processed:1,failed:0});assert.equal(attempts,2);assert.equal(outbox(f),undefined);assert.equal(job(f,'summary').status,'queued');assert.equal(job(f,'channel').status,'queued');assert.deepEqual(flush(f),{processed:0,failed:0});
});

test('status inspection never consumes evidence and rollback never leaves a phantom durable marker',()=>{
 const f=fixture();message(f,'Evidência ainda não distribuída.');const pending=outbox(f),changes=get('SELECT total_changes() n').n;platformIntelligenceRuntime(f.company);assert.deepEqual(outbox(f),pending);assert.equal(job(f,'summary'),null);assert.equal(job(f,'channel'),null);assert.equal(get('SELECT total_changes() n').n,changes);
 const fresh=fixture(),before=get('SELECT COUNT(*) n FROM messages WHERE conversation_id=?',[fresh.conversation]).n,priorMarker=outbox(fresh);assert.throws(()=>transaction(()=>{message(fresh,'Mensagem abortada.');throw Error('Abort fixture mutation');}),/Abort fixture/);assert.deepEqual(outbox(fresh),priorMarker);assert.equal(get('SELECT COUNT(*) n FROM messages WHERE conversation_id=?',[fresh.conversation]).n,before);
});

test('contact and operational context edits refresh the summary without manufacturing channel evidence',()=>{
 const f=fixture();message(f,'Conversa existente.');flush(f);const channelBefore=job(f,'channel'),revision=job(f,'summary').revision,refreshCount=refreshes.length;
 run("UPDATE contacts SET name='Nome atualizado' WHERE id=?",[f.contact]);assert.equal(outbox(f).reset_summary,1);assert.equal(outbox(f).channel_pending,0);flush(f);assert.ok(job(f,'summary').revision>revision);assert.deepEqual(job(f,'channel'),channelBefore);assert.equal(refreshes.length,refreshCount);
 const next=job(f,'summary').revision;run("UPDATE conversations SET next_action='Confirmar proposta' WHERE id=?",[f.conversation]);flush(f);assert.ok(job(f,'summary').revision>next);assert.deepEqual(job(f,'channel'),channelBefore);
});
