import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const directory=mkdtempSync(join(tmpdir(),'atenva-context-queue-'));
process.env.DATABASE_PATH=join(directory,'queue.sqlite');process.env.WHATSAPP_SIMULATE='true';
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY'])delete process.env[key];
const {db,all,get,run,now}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {applyPipelineWorkflowSchema}=await import('../src/pipeline-workflow-schema.js');
const {enqueueWorkflowContextEvent:enqueue,claimWorkflowContextJob:claim,validateWorkflowContextSnapshot:validate,finishWorkflowContextJob:finish,listPendingWorkflowContextJobs:list,setWorkflowContextJobListener:setListener,readWorkflowContextMessage:readMessage,latestWorkflowContextMessageId:latestMessage}=await import('../src/workflow-context-queue.js');
let serial=0;
const insert=(sql,params=[])=>Number(run(sql,params).lastInsertRowid);
function fixture({companyId=1,mode='automatic'}={}){
 const n=++serial,pipelineId=insert("INSERT INTO pipelines(company_id,name,kind) VALUES(?,?,'custom')",[companyId,`Context ${n}`]),position=get('SELECT MAX(position) AS p FROM pipeline_stages').p+1;
 const from=insert('INSERT INTO pipeline_stages(company_id,pipeline_id,name,position,local_position,color) VALUES(?,?,?,?,1,?)',[companyId,pipelineId,`Context ${n} entrada`,position,'#123456']),to=insert('INSERT INTO pipeline_stages(company_id,pipeline_id,name,position,local_position,color) VALUES(?,?,?,?,2,?)',[companyId,pipelineId,`Context ${n} proposta`,position+1,'#654321']);
 const contactId=insert("INSERT INTO contacts(company_id,phone,name,commercial_type,consent_status) VALUES(?,?,?,'lead','granted')",[companyId,`context:${n}`,`Pessoa ${n}`]),conversationId=insert("INSERT INTO conversations(contact_id,status,mode) VALUES(?,'open','human')",[contactId]),dealId=insert("INSERT INTO deals(contact_id,stage_id,title) VALUES(?,?,'Negócio real')",[contactId,from]);
 run("INSERT INTO workflow_pipeline_policies(pipeline_id,company_id,revision,enabled,enabled_at,updated_at,config) VALUES(?,?,3,1,datetime('now','-1 minute'),datetime('now','-1 minute'),?)",[pipelineId,companyId,JSON.stringify({context_analysis_enabled:true})]);
 const ruleId=insert("INSERT INTO workflow_rules(company_id,pipeline_id,from_stage_id,to_stage_id,event_type,mode,revision,config) VALUES(?,?,?,?,'CONTEXT_MATCHED',?,3,?)",[companyId,pipelineId,from,to,mode,JSON.stringify({natural_context:'O contato pediu uma proposta comercial.',context_managed:true})]);
 return {companyId,pipelineId,contactId,conversationId,dealId,from,to,ruleId};
}
function message(f,{direction='inbound',sender=direction==='inbound'?'contact':'human',status=direction==='inbound'?'received':'sent',type='text',content='Gostaria de receber uma proposta comercial.',metadata={},conversationId=f.conversationId}={}){return insert('INSERT INTO messages(conversation_id,direction,sender_type,sender_id,type,content,status,metadata) VALUES(?,?,?,?,?,?,?,?)',[conversationId,direction,sender,sender==='human'?1:null,type,content,status,JSON.stringify(metadata)]);}
function event(f,{type='MESSAGE_RECEIVED',source='WHATSAPP',messageId,evidence={},conversationId=f.conversationId,occurredAt=now(),...extra}={}){
 const deal=get('SELECT * FROM deals WHERE id=?',[f.dealId]);
 const id=insert('INSERT INTO workflow_events(company_id,contact_id,deal_id,conversation_id,event_type,source,source_event_id,evidence,deal_uuid,expected_version,expected_stage_id,occurred_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',[f.companyId,f.contactId,f.dealId,conversationId,type,source,randomUUID(),JSON.stringify({...evidence,...(messageId?{message_id:messageId}:{})}),deal.workflow_uuid,deal.workflow_version,deal.stage_id,occurredAt]);
 if(Object.keys(extra).length)for(const [key,value]of Object.entries(extra)){assert.ok(['deal_uuid','expected_version','expected_stage_id','contact_id'].includes(key));run(`UPDATE workflow_events SET ${key}=? WHERE id=?`,[value,id]);}
 return get('SELECT * FROM workflow_events WHERE id=?',[id]);
}
const native=(f,options={})=>event(f,{type:'MEETING_SCHEDULED',source:'TASK',...options});
after(()=>{setListener(null);db.close();rmSync(directory,{recursive:true,force:true});});

test('additive queue migration preserves old workflows and repeat application performs no data writes',()=>{
 const f=fixture(),before=get('SELECT * FROM workflow_rules WHERE id=?',[f.ruleId]),originalEvent=native(f);
 db.exec('DROP TABLE workflow_context_jobs');run("DELETE FROM settings WHERE key='workflow-context-schema:v1'");
 assert.equal(applyPipelineWorkflowSchema(db),true);assert.deepEqual(get('SELECT * FROM workflow_events WHERE id=?',[originalEvent.id]),originalEvent);assert.deepEqual(get('SELECT * FROM workflow_rules WHERE id=?',[f.ruleId]),before);
 const changes=get('SELECT total_changes() AS n').n;
 assert.equal(applyPipelineWorkflowSchema(db),false);assert.equal(get('SELECT total_changes() AS n').n,changes);assert.deepEqual(get('SELECT * FROM workflow_rules WHERE id=?',[f.ruleId]),before);
 assert.ok(get("SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_workflow_context_due'"));assert.deepEqual(all('PRAGMA foreign_key_check'),[]);
 const job=enqueue(native(f));assert.ok(job);run('DELETE FROM deals WHERE id=?',[f.dealId]);assert.equal(get('SELECT * FROM workflow_context_jobs WHERE id=?',[job.id]),undefined);
});

test('durable event/outbox floors admit new second-precision events and exclude the same-second backlog',()=>{
 const f=fixture(),oldEvent=native(f,{occurredAt:'2026-11-24 08:30:00'}),outboxFloor=get('SELECT seq FROM sqlite_sequence WHERE name=?',['workflow_native_outbox']).seq;
 run('UPDATE workflow_pipeline_policies SET config=?,enabled_at=?,updated_at=? WHERE pipeline_id=?',[JSON.stringify({context_analysis_enabled:true,context_event_floor_id:oldEvent.id,context_outbox_floor_id:outboxFloor}),'2026-11-24T08:30:00.123Z','2026-11-24T08:30:00.900Z',f.pipelineId]);
 assert.equal(enqueue(oldEvent),null);
 assert.ok(enqueue(native(f,{occurredAt:'2026-11-24 08:30:00'})));
 assert.equal(enqueue(native(f,{occurredAt:'2026-11-24 08:30:00',evidence:{source_outbox_id:outboxFloor}})),null);
 assert.ok(enqueue(native(f,{occurredAt:'2026-11-24 08:30:00',evidence:{source_outbox_id:outboxFloor+1}})));
 assert.equal(enqueue(native(f,{occurredAt:'2026-11-24 08:29:59',evidence:{source_outbox_id:outboxFloor+2}})),null);
 assert.equal(enqueue(native(f,{occurredAt:'2026-11-24 08:30:00',evidence:{source_outbox_id:'invalid'}})),null);
 // A previously queued outbound message becomes a real new event when sent.
 const id=message(f,{direction:'outbound',status:'queued'});run("UPDATE messages SET status='sent' WHERE id=?",[id]);
 assert.ok(enqueue(event(f,{type:'MESSAGE_SENT',messageId:id,occurredAt:'2026-11-24 08:30:00'})));
});

test('opt-in, future policy, exact deal version, company, visibility and all holds gate enqueue',()=>{
 for(const mutate of [
  f=>run('UPDATE workflow_pipeline_policies SET enabled=0 WHERE pipeline_id=?',[f.pipelineId]),
  f=>run("UPDATE workflow_pipeline_policies SET config='{}' WHERE pipeline_id=?",[f.pipelineId]),
  f=>run("UPDATE workflow_pipeline_policies SET updated_at=datetime('now','+1 minute') WHERE pipeline_id=?",[f.pipelineId]),
  f=>run("UPDATE workflow_pipeline_policies SET enabled_at=datetime('now','+1 minute') WHERE pipeline_id=?",[f.pipelineId]),
  f=>run("UPDATE workflow_rules SET mode='manual' WHERE id=?",[f.ruleId]),
  ...['from','to'].map(key=>f=>run('INSERT INTO workflow_stage_policies(stage_id,company_id,config) VALUES(?,?,?)',[f[key],f.companyId,JSON.stringify({automatic_transition_enabled:false})])),
  f=>run("UPDATE deals SET commercial_excluded=1 WHERE id=?",[f.dealId]),
  f=>run("UPDATE conversations SET status='closed' WHERE id=?",[f.conversationId]),
  f=>run("INSERT INTO pipeline_stage_settings(company_id,stage_id,display_name,local_position,is_visible) VALUES(?,?,'Oculta',1,0)",[f.companyId,f.from]),
  ...['permanent','deterministic','timed'].map(hold=>f=>run("INSERT INTO workflow_deal_controls(company_id,deal_id,hold_policy,hold_until) VALUES(?,?,?,datetime('now','+5 minutes'))",[f.companyId,f.dealId,hold]))
 ]){const f=fixture();mutate(f);assert.equal(enqueue(native(f)),null);}
 const f=fixture();for(const override of [{source:'AI'},{type:'FOLLOW_UP_SCHEDULED'},{type:'OWNER_ASSIGNED'},{expected_version:99},{deal_uuid:'stale-id'},{expected_stage_id:f.to}])assert.equal(enqueue(native(f,override)),null);
 const foreign=insert("INSERT INTO company_profiles(name,slug,status) VALUES('Outra empresa',?,'active')",[randomUUID()]),valid=native(f);run('UPDATE workflow_events SET company_id=? WHERE id=?',[foreign,valid.id]);assert.equal(enqueue(valid),null);
});

test('completed follow-up is a contextual fact while scheduling a follow-up never starts another analysis',()=>{
 const f=fixture();assert.equal(enqueue(native(f,{type:'FOLLOW_UP_SCHEDULED'})),null);
 const job=enqueue(native(f,{type:'FOLLOW_UP_COMPLETED'})),prepared=claim(1,job.id);assert.ok(prepared);assert.equal(prepared.event.event_type,'FOLLOW_UP_COMPLETED');assert.equal(prepared.event.source,'TASK');assert.equal(prepared.history.length,0);
});

test('usable message facts exclude reactions, system, pending, failure and media placeholders',()=>{
 const f=fixture();
 for(const options of [{type:'reaction'},{type:'system'},{sender:'system'},{direction:'internal',sender:'human'},{status:'failed'},{status:'queued'},{content:'   '},{type:'audio',content:'[Áudio enviado pelo atendente]'},{type:'image',content:'[image]'},{type:'audio',content:'fala válida',metadata:{audio_pending:true}},{type:'audio',content:'[Áudio sem transcrição] indisponível'}]){
  const id=message(f,options),type=options.direction==='outbound'?'MESSAGE_SENT':'MESSAGE_RECEIVED';assert.equal(enqueue(event(f,{messageId:id,type})),null,JSON.stringify(options));
 }
 for(const options of [{type:'image',content:'[image]',metadata:{media:{caption:'Preciso de uma proposta',id:'provider'}}},{type:'audio',content:'Gostaria da proposta',metadata:{transcribed:true,audio_data:'sensitive-bytes'}},{direction:'outbound',sender:'ai',status:'read'},{direction:'outbound',sender:'human',status:'delivered'}]){
  const id=message(f,options),job=enqueue(event(f,{messageId:id,type:options.direction==='outbound'?'MESSAGE_SENT':'MESSAGE_RECEIVED'}));assert.ok(job);const prepared=claim(1,job.id);assert.ok(prepared);assert.equal(prepared.history.at(-1).id,id);assert.ok(!JSON.stringify(prepared).includes('sensitive-bytes'));assert.equal(finish(job.id,prepared.job.claim_token,{status:'completed'}),true);
 }
 const captioned=message(f,{type:'document',content:'[document]',metadata:{attachment:{caption:'Proposta recebida',data:'private-bytes'}}});assert.equal(readMessage(captioned,f.conversationId).content,'Proposta recebida');assert.equal(readMessage(captioned,f.conversationId+100000),null);assert.equal(latestMessage(f.conversationId),captioned);assert.equal(readMessage('bad',f.conversationId),null);
});

test('dedup emits one notification and coalesces older pending work without duplicate claims',()=>{
 const f=fixture();let notified=0;setListener(()=>{notified++;throw new Error('scheduler unavailable');});
 const e=event(f,{messageId:message(f)}),first=enqueue(e);assert.equal(enqueue(e).id,first.id);assert.equal(notified,1);
 const newest=enqueue(event(f,{messageId:message(f)}));assert.equal(notified,2);setListener(null);
 assert.equal(get('SELECT status,error FROM workflow_context_jobs WHERE id=?',[first.id]).status,'skipped');assert.equal(claim(1,first.id),null);
 const prepared=claim(1,newest.id);assert.equal(prepared.job.id,newest.id);assert.equal(claim(1,newest.id),null);assert.equal(validate(prepared).valid,true);
 const third=enqueue(native(f));assert.ok(third);assert.equal(validate(prepared).reason,'superseded');
});

test('claim exposes only last twenty real messages with identity and rule policies, independently of sending autonomy',()=>{
 const f=fixture({mode:'suggest'});run('UPDATE company_agent_config SET enabled=0,autonomy_level=0 WHERE company_id=1');
 for(const id of [f.from,f.to])run('INSERT INTO workflow_stage_policies(stage_id,company_id,config) VALUES(?,1,?)',[id,JSON.stringify({ai_enabled:false,ai_can_classify:false,ai_can_reply:false,ai_can_move_deal:false})]);
 const ids=[];for(let n=0;n<26;n++)ids.push(message(f,{direction:n%2?'outbound':'inbound',content:`Fato real ${n}`}));
 const job=enqueue(event(f,{messageId:ids.at(-1),type:'MESSAGE_SENT'}));message(f,{type:'reaction',content:'👍'});message(f,{direction:'outbound',status:'queued'});
 const prepared=claim(1,job.id);assert.equal(prepared.history.length,20);assert.deepEqual(prepared.history.map(m=>m.id),ids.slice(-20));assert.equal(prepared.last_message_id,ids.at(-1));assert.equal(prepared.history.at(-1).sender_id,1);assert.equal(prepared.rules[0].mode,'suggest');assert.equal(prepared.rules[0].to_stage_name,`Context ${serial} proposta`);assert.equal(prepared.rules[0].from_policy.ai_enabled,false);assert.equal(validate(prepared).valid,true);
 run('UPDATE company_agent_config SET enabled=1,autonomy_level=2 WHERE company_id=1');
});

test('new unflushed messages make an older trigger obsolete while nonconversational artifacts do not',()=>{
 const f=fixture(),job=enqueue(event(f,{messageId:message(f)}));message(f);assert.equal(claim(1,job.id),null);assert.equal(get('SELECT error FROM workflow_context_jobs WHERE id=?',[job.id]).error,'newer_message');
 const next=enqueue(native(f)),prepared=claim(1,next.id);message(f,{type:'status'});assert.equal(validate(prepared).valid,true);message(f);assert.equal(validate(prepared).reason,'newer_message');
});

test('new pending voice invalidates stale analysis and first real transcription emits exactly one new eligible event',()=>{
 const f=fixture(),text=message(f),job=enqueue(event(f,{messageId:text})),prepared=claim(1,job.id);
 const audio=message(f,{type:'audio',content:'[audio]',metadata:{audio_pending:true,audio_data:'never-load-these-bytes'}});
 assert.equal(enqueue(event(f,{messageId:audio})),null);assert.equal(validate(prepared).reason,'awaiting_transcription');assert.equal(readMessage(audio,f.conversationId),null);
 assert.equal(get("SELECT COUNT(*) AS n FROM workflow_native_outbox WHERE source_event_id=?",[`transcription:${audio}`]).n,0);
 run('UPDATE messages SET content=?,metadata=? WHERE id=?',['Não quero uma proposta ainda.',JSON.stringify({audio_pending:false,transcribed:true,audio_data:'never-load-these-bytes'}),audio]);
 const outbox=get('SELECT * FROM workflow_native_outbox WHERE source_event_id=?',[`transcription:${audio}`]);assert.ok(outbox);assert.equal(outbox.company_id,1);assert.equal(outbox.conversation_id,f.conversationId);assert.equal(outbox.event_type,'MESSAGE_RECEIVED');assert.deepEqual(JSON.parse(outbox.evidence),{message_id:audio});
 const next=enqueue(event(f,{messageId:audio,evidence:{source_outbox_id:outbox.id},occurredAt:outbox.occurred_at})),current=claim(1,next.id);assert.ok(current);assert.equal(current.history.at(-1).content,'Não quero uma proposta ainda.');assert.equal(validate(current).valid,true);assert.ok(!JSON.stringify(current).includes('never-load-these-bytes'));
 run('UPDATE messages SET content=?,metadata=? WHERE id=?',['Texto revisado.',JSON.stringify({transcribed:true,audio_pending:false}),audio]);assert.equal(get('SELECT COUNT(*) AS n FROM workflow_native_outbox WHERE source_event_id=?',[`transcription:${audio}`]).n,1);
 for(const options of [{type:'audio',status:'failed'},{type:'audio',direction:'outbound'},{type:'audio',sender:'system'}]){const id=message(f,{...options,content:'[audio]',metadata:{audio_pending:true}});run('UPDATE messages SET content=?,metadata=? WHERE id=?',['Fala transcrita.',JSON.stringify({transcribed:true,audio_pending:false}),id]);assert.equal(get('SELECT COUNT(*) AS n FROM workflow_native_outbox WHERE source_event_id=?',[`transcription:${id}`]).n,0);}
});

test('older pending audio and failed newer audio do not block a newer usable text',()=>{
 const f=fixture();message(f,{type:'audio',content:'[audio]',metadata:{audio_pending:true}});
 const id=message(f),job=enqueue(event(f,{messageId:id}));message(f,{type:'audio',status:'failed',content:'[audio]',metadata:{audio_pending:true}});
 const prepared=claim(1,job.id);assert.ok(prepared);assert.equal(validate(prepared).valid,true);
});

test('conversation bindings isolate parallel businesses and unique native events can resolve a scoped conversation',()=>{
 const f=fixture(),other=insert("INSERT INTO deals(contact_id,stage_id,title) VALUES(?,?,'Segundo negócio')",[f.contactId,f.from]);assert.equal(enqueue(native(f)),null);
 run('INSERT INTO workflow_conversation_deals(company_id,conversation_id,deal_id,is_primary) VALUES(1,?,?,1)',[f.conversationId,other]);assert.equal(enqueue(event(f,{messageId:message(f)})),null);
 run('UPDATE workflow_conversation_deals SET deal_id=? WHERE conversation_id=?',[f.dealId,f.conversationId]);const job=enqueue(native(f,{conversationId:null}));assert.equal(job.conversation_id,f.conversationId);
 const prepared=claim(1,job.id);run('UPDATE workflow_conversation_deals SET deal_id=? WHERE conversation_id=?',[other,f.conversationId]);assert.equal(validate(prepared).reason,'conversation_changed');
 const unique=fixture();assert.equal(enqueue(native(unique,{conversationId:null})).conversation_id,unique.conversationId);
});

test('snapshot and claims reject changed versions, policies, holds, visibility and closed businesses',()=>{
 for(const change of [
  f=>run('UPDATE deals SET workflow_version=workflow_version+1 WHERE id=?',[f.dealId]),
  f=>run('UPDATE workflow_pipeline_policies SET revision=revision+1 WHERE pipeline_id=?',[f.pipelineId]),
  f=>run("INSERT INTO workflow_deal_controls(company_id,deal_id,hold_policy) VALUES(1,?,'deterministic')",[f.dealId]),
  f=>run("UPDATE deals SET commercial_excluded=1 WHERE id=?",[f.dealId]),
  f=>run("UPDATE deals SET status='lost' WHERE id=?",[f.dealId]),
  f=>run("UPDATE conversations SET status='closed' WHERE id=?",[f.conversationId]),
  f=>run("INSERT INTO pipeline_stage_settings(company_id,stage_id,display_name,local_position,is_visible) VALUES(1,?,'Oculta',2,0)",[f.to])
 ]){const f=fixture(),job=enqueue(native(f)),prepared=claim(1,job.id);assert.ok(prepared);change(f);assert.equal(validate(prepared).valid,false);}
});

test('claim lease recovery and completion use token CAS, bounded retry and never accept an expired worker',()=>{
 const f=fixture(),job=enqueue(native(f)),first=claim(1,job.id);assert.equal(finish(job.id,'wrong-token',{status:'completed'}),false);
 run("UPDATE workflow_context_jobs SET claimed_at=datetime('now','-121 seconds') WHERE id=?",[job.id]);assert.equal(validate(first).reason,'claim_expired');assert.equal(finish(job.id,first.job.claim_token,{status:'completed'}),false);
 assert.ok(list({companyId:1}).some(row=>row.id===job.id));const second=claim(1,job.id);assert.equal(second.job.attempts,2);assert.notEqual(second.job.claim_token,first.job.claim_token);assert.equal(finish(job.id,first.job.claim_token,{status:'completed'}),false);
 assert.equal(finish(job.id,second.job.claim_token,{status:'pending',retryAfterSeconds:1,error:'temporary'}),true);assert.equal(claim(1,job.id),null);run("UPDATE workflow_context_jobs SET available_at=datetime('now','-1 second') WHERE id=?",[job.id]);
 const third=claim(1,job.id);assert.equal(third.job.attempts,3);assert.equal(finish(job.id,third.job.claim_token,{status:'pending',result:{reason:'model unavailable'}}),true);assert.equal(get('SELECT status FROM workflow_context_jobs WHERE id=?',[job.id]).status,'failed');assert.equal(claim(1,job.id),null);
});

test('company and onlyId bounds never claim a foreign tenant job',()=>{
 const companyId=insert("INSERT INTO company_profiles(name,slug,status) VALUES('Isolada',?,'active')",[randomUUID()]),foreign=fixture({companyId}),job=enqueue(native(foreign));assert.ok(job);
 assert.equal(claim(1,job.id),null);assert.equal(list({companyId:1}).some(row=>row.id===job.id),false);assert.equal(claim(0,job.id),null);assert.deepEqual(list({companyId:'1 OR 1=1'}),[]);
 const prepared=claim(companyId,job.id);assert.equal(prepared.contact.company_id,companyId);assert.ok(prepared.rules.every(rule=>rule.company_id===companyId));assert.equal(validate(prepared).valid,true);
});
