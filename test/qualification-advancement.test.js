import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const folder=mkdtempSync(join(tmpdir(),'atenva-qualification-runtime-'));
process.env.DATABASE_PATH=join(folder,'db');process.env.WHATSAPP_SIMULATE='true';
for(const key of Object.keys(process.env))if(/^(ORACLE_|SUPABASE_|SNAPSHOT_)/.test(key)||key==='ATENVA_SNAPSHOT_PROVIDER')delete process.env[key];
const {db,get,all,run,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {saveQualificationConfig,recalculateContactQualification,recalculateQualifications,qualificationAdvancementCandidate}=await import('../src/qualification.js');
const {refreshContactLeadScores}=await import('../src/lead-scoring.js');
const {workflowPipeline,saveWorkflowPolicy}=await import('../src/pipeline-workflow-policy.js');
const {applyQualificationWorkflowTransition,workflowDeal,workflowEtag,setWorkflowControl,moveWorkflowDeal,reviewWorkflowSuggestion}=await import('../src/pipeline-workflow.js');
const {registerQualificationAdvancementHandler,flushQualificationAdvancement,qualificationRuntimeStatus}=await import('../src/qualification-advancement.js');
const {refreshConversationQualification}=await import('../src/conversation-qualification.js');
registerQualificationAdvancementHandler(applyQualificationWorkflowTransition);
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
let serial=0;
function fixture({enabled=true,auto_move=true,mode='automatic',rules=true,required=[],conditions=[],stages={}}={}){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Qualification runtime',?,'active')",['qualification-runtime-'+ ++serial]).lastInsertRowid);ensureCompanyPipelines(company);
 const pipeline=Number(run("INSERT INTO pipelines(company_id,name,kind) VALUES(?,'Funil de critérios','custom')",[company]).lastInsertRowid),ids=[];
 for(let i=0;i<3;i++){const position=get('SELECT COALESCE(MAX(position),0)+1 AS n FROM pipeline_stages').n;const id=Number(run('INSERT INTO pipeline_stages(company_id,pipeline_id,name,display_name,position,local_position,color) VALUES(?,?,?,?,?,?,?)',[company,pipeline,'qualification-runtime-stage-'+ ++serial,['Entrada','MQL','SQL'][i],position,i+1,'#246044']).lastInsertRowid);run('INSERT INTO pipeline_stage_settings(company_id,stage_id,display_name,local_position) VALUES(?,?,?,?)',[company,id,['Entrada','MQL','SQL'][i],i+1]);ids.push(id);}
 const config={mql_min_score:50,sql_min_score:80,mql_stage_id:ids[1],sql_stage_id:ids[2],required_fields:['phone','company'],sql_required_fields:['need'],score_weights:{phone:25,company:75},auto_move};saveQualificationConfig(config,company);
 const policy=saveWorkflowPolicy(company,pipeline,1,{revision:workflowPipeline(company,pipeline).revision,enabled,config:{manual_policy:'none'},stages:{[ids[1]]:{on_enter:[{action:'CREATE_TASK',type:'followup',title:'Atender cliente qualificado',due_in_minutes:15}]},...stages},rules:rules?[{from_stage_id:ids[0],to_stage_id:ids[1],event_type:'LEAD_QUALIFIED',mode,required_evidence:required,conditions},{from_stage_id:ids[1],to_stage_id:ids[2],event_type:'QUALIFICATION_COMPLETED',mode}]:[]});
 return {company,pipeline,ids,config,policy};
}
function person(f,{company=null,need=null,type='lead',status='open',excluded=0}={}){
 const contact=Number(run('INSERT INTO contacts(company_id,name,phone,company,commercial_type,custom_fields) VALUES(?,?,?,?,?,?)',[f.company,'Pessoa real','+55119'+String(++serial).padStart(8,'0'),company,type,JSON.stringify(need?{commercial:{need:{value:need}}}:{})]).lastInsertRowid);
 const deal=Number(run("INSERT INTO deals(contact_id,stage_id,title,status,commercial_excluded) VALUES(?,?,'Negócio de qualificação',?,?)",[contact,f.ids[0],status,['lead','prospect'].includes(type)?excluded:1]).lastInsertRowid);return {contact,deal};
}
function evaluate(f,item){refreshContactLeadScores(item.contact,{companyId:f.company});return recalculateContactQualification(item.contact);}

test('profile fit, MQL and SQL criteria produce real sequential workflow moves, tasks and immutable history exactly once',()=>{
 const f=fixture(),item=person(f);assert.equal(evaluate(f,item),'lead');assert.equal(get('SELECT score FROM deals WHERE id=?',[item.deal]).score,25);assert.equal(flushQualificationAdvancement({companyId:f.company}).processed,0);
 run("UPDATE contacts SET company='Empresa confirmada' WHERE id=?",[item.contact]);assert.equal(evaluate(f,item),'mql');assert.equal(qualificationRuntimeStatus(f.company).pending_count,1);
 const first=flushQualificationAdvancement({companyId:f.company});assert.equal(first.completed,1);assert.equal(workflowDeal(f.company,item.deal).stage_id,f.ids[1]);assert.equal(get('SELECT COUNT(*) AS n FROM tasks WHERE deal_id=?',[item.deal]).n,1);
 run('UPDATE contacts SET custom_fields=? WHERE id=?',[JSON.stringify({commercial:{need:{value:'Organizar meu atendimento'}}}),item.contact]);assert.equal(evaluate(f,item),'sql');assert.equal(flushQualificationAdvancement({companyId:f.company}).completed,1);assert.equal(workflowDeal(f.company,item.deal).stage_id,f.ids[2]);
 evaluate(f,item);assert.equal(flushQualificationAdvancement({companyId:f.company}).processed,0);assert.equal(get('SELECT COUNT(*) AS n FROM workflow_stage_history WHERE deal_id=? AND from_stage_id IS NOT NULL',[item.deal]).n,2);
 const complete=person(f,{company:'Empresa completa',need:'Preciso de atendimento'});assert.equal(evaluate(f,complete),'sql');assert.equal(flushQualificationAdvancement({companyId:f.company}).completed,2,'One drain processes both eligible configured stages without recursion.');assert.equal(workflowDeal(f.company,complete.deal).stage_id,f.ids[2]);
 const state=qualificationRuntimeStatus(f.company);assert.equal(state.status,'completed');assert.ok(state.last_completed_at);assert.ok(state.last_evaluated_at);assert.equal(state.pending_count,0);
});

test('auto_move off still scores and classifies; disabled workflows and missing legal rules expose blocked prerequisites',()=>{
 const off=fixture({auto_move:false}),item=person(off,{company:'Empresa real',need:'Melhorar as vendas'});assert.equal(evaluate(off,item),'sql');assert.equal(get('SELECT score FROM deals WHERE id=?',[item.deal]).score,100);assert.equal(flushQualificationAdvancement({companyId:off.company}).processed,0);assert.equal(workflowDeal(off.company,item.deal).stage_id,off.ids[0]);assert.equal(qualificationRuntimeStatus(off.company).reason,'auto_move_disabled');
 for(const options of [{enabled:false},{rules:false}]){const f=fixture(options),personItem=person(f,{company:'Empresa real'});evaluate(f,personItem);assert.equal(flushQualificationAdvancement({companyId:f.company}).blocked,1);assert.equal(workflowDeal(f.company,personItem.deal).stage_id,f.ids[0]);assert.equal(qualificationRuntimeStatus(f.company).blocked_count,1);assert.equal(qualificationRuntimeStatus(f.company).reason,options.enabled===false?'workflow_disabled':'no_eligible_rules');}
});

test('configured suggestions require human review and human pauses and required evidence remain effective',()=>{
 const suggested=fixture({mode:'suggest'}),item=person(suggested,{company:'Empresa real'});evaluate(suggested,item);assert.equal(flushQualificationAdvancement({companyId:suggested.company}).suggested,1);assert.equal(workflowDeal(suggested.company,item.deal).stage_id,suggested.ids[0]);assert.equal(qualificationRuntimeStatus(suggested.company).suggested_count,1);
 const suggestion=get("SELECT * FROM workflow_suggestions WHERE company_id=? AND deal_id=? AND status='pending'",[suggested.company,item.deal]);assert.ok(suggestion);reviewWorkflowSuggestion(suggested.company,suggestion.id,1,{action:'approve',reason:'Dados conferidos pelo responsável.',expected_version:workflowEtag(workflowDeal(suggested.company,item.deal))});assert.equal(workflowDeal(suggested.company,item.deal).stage_id,suggested.ids[1]);
 const paused=fixture(),held=person(paused,{company:'Empresa real'});setWorkflowControl(paused.company,held.deal,1,{expected_version:workflowEtag(workflowDeal(paused.company,held.deal)),hold_policy:'permanent',reason:'Aguardar atendimento humano.'});evaluate(paused,held);assert.equal(flushQualificationAdvancement({companyId:paused.company}).blocked,1);assert.equal(qualificationRuntimeStatus(paused.company).reason,'qualification_paused');assert.equal(workflowDeal(paused.company,held.deal).stage_id,paused.ids[0]);
 const required=fixture({required:['signed_contract']}),unproven=person(required,{company:'Empresa real'});evaluate(required,unproven);assert.equal(flushQualificationAdvancement({companyId:required.company}).blocked,1);assert.equal(workflowDeal(required.company,unproven.deal).stage_id,required.ids[0]);
});

test('stale profile/config/deal proofs, foreign records, noncommercial and closed deals cannot authorize movement',()=>{
 const f=fixture(),foreign=fixture(),item=person(f,{company:'Empresa real'}),other=person(foreign,{company:'Empresa estrangeira'});evaluate(f,item);const candidate=qualificationAdvancementCandidate(f.company,item.contact,item.deal);assert.ok(candidate);assert.equal(qualificationAdvancementCandidate(foreign.company,item.contact,item.deal),null);
 run("UPDATE contacts SET company=NULL WHERE id=?",[item.contact]);assert.equal(applyQualificationWorkflowTransition(candidate).status,'stale');assert.equal(flushQualificationAdvancement({companyId:f.company}).stale,1);assert.equal(workflowDeal(f.company,item.deal).stage_id,f.ids[0]);assert.equal(workflowDeal(foreign.company,other.deal).stage_id,foreign.ids[0]);
 run("UPDATE contacts SET company='Empresa restaurada' WHERE id=?",[item.contact]);evaluate(f,item);const stale=qualificationAdvancementCandidate(f.company,item.contact,item.deal);moveWorkflowDeal(f.company,item.deal,1,{to_stage_id:f.ids[1],expected_version:workflowEtag(workflowDeal(f.company,item.deal)),reason:'Atualização humana da etapa.'});assert.equal(applyQualificationWorkflowTransition(stale).status,'stale');
 for(const options of [{type:'staff'},{type:'partner'},{type:'customer'},{status:'won'},{status:'lost'},{excluded:1}]){const ignored=person(f,{...options,company:'Empresa real',need:'Necessidade real'});evaluate(f,ignored);assert.equal(qualificationAdvancementCandidate(f.company,ignored.contact,ignored.deal),null);}
 saveQualificationConfig({...f.config,auto_move:false},f.company);assert.equal(flushQualificationAdvancement({companyId:f.company}).processed,0);
});

test('runtime status is read-only, failed jobs roll back mutations and explicit recalculation retries them',()=>{
 const f=fixture(),item=person(f,{company:'Empresa real'});evaluate(f,item);const before=get('SELECT total_changes() AS n').n;qualificationRuntimeStatus(f.company);qualificationRuntimeStatus(foreignSafeCompany());assert.equal(get('SELECT total_changes() AS n').n,before);
 registerQualificationAdvancementHandler(candidate=>{run("UPDATE deals SET title='Partial erroneous mutation' WHERE id=?",[candidate.deal_id]);throw Error('Simulated unexpected failure');});assert.equal(flushQualificationAdvancement({companyId:f.company}).failed,1);assert.equal(get('SELECT title FROM deals WHERE id=?',[item.deal]).title,'Negócio de qualificação');assert.equal(qualificationRuntimeStatus(f.company).status,'failed');assert.ok(qualificationRuntimeStatus(f.company).last_failed_at);
 registerQualificationAdvancementHandler(applyQualificationWorkflowTransition);recalculateQualifications(f.company);assert.equal(flushQualificationAdvancement({companyId:f.company}).completed,1);assert.equal(workflowDeal(f.company,item.deal).stage_id,f.ids[1]);
 function foreignSafeCompany(){return Number(get('SELECT id FROM company_profiles WHERE id<>? ORDER BY id LIMIT 1',[f.company]).id);}
});

test('configured stages alone cannot manufacture eligibility, fields and tenant targets are validated',()=>{
 const f=fixture(),foreign=fixture(),item=person(f);run('UPDATE deals SET stage_id=?,score=100 WHERE id=?',[f.ids[1],item.deal]);assert.equal(recalculateContactQualification(item.contact),'lead');assert.equal(qualificationAdvancementCandidate(f.company,item.contact,item.deal),null,'Stored fit and a later stage do not supply missing required profile facts.');
 assert.throws(()=>saveQualificationConfig({...f.config,required_fields:['made_up_field']},f.company),error=>error.statusCode===400);assert.throws(()=>saveQualificationConfig({...f.config,mql_stage_id:foreign.ids[1]},f.company),error=>error.statusCode===400);
 run('UPDATE pipeline_stage_settings SET is_visible=0 WHERE company_id=? AND stage_id=?',[f.company,f.ids[1]]);assert.throws(()=>saveQualificationConfig(f.config,f.company),error=>error.statusCode===400);
});

test('actual incoming customer statements update fit and qualification with the reply agent off, idempotently and within the tenant',()=>{
 const f=fixture(),foreign=fixture(),item=person(f),conversation=Number(run("INSERT INTO conversations(contact_id,status,mode) VALUES(?,'open','human')",[item.contact]).lastInsertRowid);
 run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,status) VALUES(?,'outbound','human','text','Minha empresa é Empresa inventada pelo atendente','sent')",[conversation]);
 run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,status) VALUES(?,'inbound','contact','text','Não preciso de um novo sistema. Meu cargo é desconhecido','received')",[conversation]);
 assert.equal(refreshConversationQualification(foreign.company,conversation),null);assert.deepEqual(refreshConversationQualification(f.company,conversation).collected_fields,['decision_role']);assert.equal(get('SELECT company FROM contacts WHERE id=?',[item.contact]).company,null);
 const message=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,status) VALUES(?,'inbound','contact','text',?,'received')",[conversation,'Minha empresa é Empresa confirmada\nNecessidade: organizar as vendas\nPrazo: neste mês\nCargo: diretora\nOrçamento: R$ 1500']).lastInsertRowid),result=refreshConversationQualification(f.company,conversation);
 assert.equal(result.score,100);assert.equal(result.qualification,'sql');assert.deepEqual(new Set(result.collected_fields),new Set(['company','need','timeframe','decision_role','budget']));assert.equal(flushQualificationAdvancement({companyId:f.company}).completed,2);
 const profile=JSON.parse(get('SELECT custom_fields FROM contacts WHERE id=?',[item.contact]).custom_fields);assert.equal(profile.commercial.need.message_id,message);assert.ok(profile.commercial.need.evidence.includes('organizar as vendas'));
 const before=get('SELECT total_changes() AS n').n;const repeated=refreshConversationQualification(f.company,conversation);assert.equal(repeated.examined_messages,0);assert.deepEqual(repeated.collected_fields,[]);assert.equal(get('SELECT total_changes() AS n').n,before);
 const audio=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,status,metadata) VALUES(?,'inbound','contact','audio','Áudio recebido','received',?)",[conversation,JSON.stringify({audio_pending:true})]).lastInsertRowid);assert.equal(refreshConversationQualification(f.company,conversation).examined_messages,0);
 run('UPDATE messages SET content=?,metadata=? WHERE id=?',['Meu prazo é próxima semana',JSON.stringify({audio_pending:false,transcribed:true,transcript:'Meu prazo é próxima semana'}),audio]);assert.deepEqual(refreshConversationQualification(f.company,conversation).collected_fields,['timeframe']);
 run("UPDATE messages SET content='Prazo: declaração anterior corrigida' WHERE id=?",[message]);refreshConversationQualification(f.company,conversation);assert.equal(JSON.parse(get('SELECT custom_fields FROM contacts WHERE id=?',[item.contact]).custom_fields).commercial.timeframe.message_id,audio,'An old edited/transcribed message cannot overwrite a newer customer statement.');
});

test('suspended, deleted and expired-trial organizations cannot collect facts, queue or execute qualification moves',()=>{
 for(const values of [{status:'suspended'},{status:'trial',trial_ends_at:'2000-01-01T00:00:00Z'},{deleted_at:'2026-01-01T00:00:00Z'}]){
  const f=fixture(),item=person(f,{company:'Empresa real'});evaluate(f,item);const candidate=qualificationAdvancementCandidate(f.company,item.contact,item.deal),conversation=Number(run('INSERT INTO conversations(contact_id) VALUES(?)',[item.contact]).lastInsertRowid);run("INSERT INTO messages(conversation_id,direction,sender_type,content,status) VALUES(?,'inbound','contact','Necessidade: um sistema novo','received')",[conversation]);for(const [field,value]of Object.entries(values))run(`UPDATE company_profiles SET ${field}=? WHERE id=?`,[value,f.company]);
  const before=get('SELECT total_changes() AS n').n;assert.equal(qualificationAdvancementCandidate(f.company,item.contact,item.deal),null);assert.equal(applyQualificationWorkflowTransition(candidate).status,'blocked');assert.equal(refreshConversationQualification(f.company,conversation),null);assert.equal(flushQualificationAdvancement({companyId:f.company}).processed,0);assert.equal(qualificationRuntimeStatus(f.company).status,'unavailable');assert.equal(qualificationRuntimeStatus(f.company).reason,'company_inactive');assert.equal(get('SELECT total_changes() AS n').n,before);assert.equal(workflowDeal(f.company,item.deal).stage_id,f.ids[0]);
 }
});

test('edits, revocations and deleted source messages invalidate machine facts before moving, while human corrections are preserved',()=>{
 const f=fixture(),item=person(f),conversation=Number(run('INSERT INTO conversations(contact_id) VALUES(?)',[item.contact]).lastInsertRowid),insert=text=>Number(run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,status) VALUES(?,'inbound','contact','text',?,'received')",[conversation,text]).lastInsertRowid);
 const first=insert('Minha empresa é Empresa da fonte\nNecessidade: organizar minhas vendas');refreshConversationQualification(f.company,conversation);const candidate=qualificationAdvancementCandidate(f.company,item.contact,item.deal);assert.ok(candidate);
 run("UPDATE messages SET type='revoke' WHERE id=?",[first]);assert.equal(qualificationAdvancementCandidate(f.company,item.contact,item.deal),null,'Even before the cleanup worker runs, revoked evidence cannot provide fit or required facts.');assert.equal(applyQualificationWorkflowTransition(candidate).status,'stale');const revoked=refreshConversationQualification(f.company,conversation);assert.deepEqual(new Set(revoked.invalidated_fields),new Set(['company','need']));assert.equal(revoked.score,25);assert.equal(revoked.qualification,'lead');assert.equal(flushQualificationAdvancement({companyId:f.company}).processed,0);
 const edited=insert('Minha empresa é Empresa atualizada\nNecessidade: organizar as tarefas');refreshConversationQualification(f.company,conversation);run("UPDATE messages SET content='Mensagem corrigida sem os dados anteriores' WHERE id=?",[edited]);assert.deepEqual(new Set(refreshConversationQualification(f.company,conversation).invalidated_fields),new Set(['company','need']));assert.equal(get('SELECT company FROM contacts WHERE id=?',[item.contact]).company,null);
 const last=insert('Minha empresa é Empresa temporária\nMeu e-mail é fonte@empresa.example\nNecessidade: melhorar o atendimento');refreshConversationQualification(f.company,conversation);const contact=get('SELECT * FROM contacts WHERE id=?',[item.contact]),custom=JSON.parse(contact.custom_fields);custom.commercial.need.value='Necessidade corrigida manualmente';run('UPDATE contacts SET email=?,custom_fields=? WHERE id=?',['manual@empresa.example',JSON.stringify(custom),item.contact]);run('DELETE FROM messages WHERE id=?',[last]);const deleted=refreshConversationQualification(f.company,conversation);assert.deepEqual(deleted.invalidated_fields,['company']);const preserved=get('SELECT * FROM contacts WHERE id=?',[item.contact]);assert.equal(preserved.email,'manual@empresa.example');assert.equal(JSON.parse(preserved.custom_fields).commercial.need.value,'Necessidade corrigida manualmente');
});

test('queued/failed notifications, message mutations and unconfirmed audio never become profile evidence',()=>{
 const f=fixture(),item=person(f),conversation=Number(run('INSERT INTO conversations(contact_id) VALUES(?)',[item.contact]).lastInsertRowid);
 for(const type of ['edit','revoke','status','reaction','internal','system','unsupported'])run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,status) VALUES(?,'inbound','contact',?,'Minha empresa é Empresa inexistente. Necessidade: teste inválido','received')",[conversation,type]);
 for(const status of ['queued','failed'])run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,status) VALUES(?,'inbound','contact','text','Minha empresa é Empresa não recebida',?)",[conversation,status]);
 run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,status) VALUES(?,'inbound','contact','audio','Minha empresa é Transcrição não confirmada','received')",[conversation]);assert.deepEqual(refreshConversationQualification(f.company,conversation).collected_fields,[]);assert.equal(get('SELECT company FROM contacts WHERE id=?',[item.contact]).company,null);
 run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,status,metadata) VALUES(?,'inbound','contact','audio','[Áudio recebido]','received',?)",[conversation,JSON.stringify({transcribed:true,transcript:'Minha empresa é Empresa da transcrição\nNecessidade: atender melhor'})]);assert.deepEqual(new Set(refreshConversationQualification(f.company,conversation).collected_fields),new Set(['company','need']));assert.equal(get('SELECT score FROM deals WHERE id=?',[item.deal]).score,100);
});

test('changed factual values with the same fit and matched fields retry a blocked conditional transition using a new proof',()=>{
 const f=fixture({conditions:[{field:'profile.need',operator:'contains',value:'software'}]}),item=person(f,{company:'Empresa real',need:'Consultoria comercial'});evaluate(f,item);const previous=qualificationAdvancementCandidate(f.company,item.contact,item.deal);assert.equal(flushQualificationAdvancement({companyId:f.company}).blocked,1);
 run('UPDATE contacts SET custom_fields=? WHERE id=?',[JSON.stringify({commercial:{need:{value:'Software para organizar as vendas'}}}),item.contact]);evaluate(f,item);const current=qualificationAdvancementCandidate(f.company,item.contact,item.deal);assert.equal(current.score,previous.score);assert.deepEqual(current.matched_fields,previous.matched_fields);assert.notEqual(current.profile_version,previous.profile_version);assert.equal(applyQualificationWorkflowTransition(previous).status,'stale');assert.equal(flushQualificationAdvancement({companyId:f.company}).completed,2);assert.equal(workflowDeal(f.company,item.deal).stage_id,f.ids[2]);
});

test('explicitly releasing a pause and a timed pause expiring both resume qualification without bypassing its workflow',()=>{
 for(const timed of [false,true]){const f=fixture(),item=person(f,{company:'Empresa real'});setWorkflowControl(f.company,item.deal,1,{expected_version:workflowEtag(workflowDeal(f.company,item.deal)),hold_policy:timed?'timed':'permanent',minutes:1,reason:'Aguardar confirmação humana.'});evaluate(f,item);assert.equal(flushQualificationAdvancement({companyId:f.company}).blocked,1);if(timed){assert.ok(qualificationRuntimeStatus(f.company).next_retry_at);run("UPDATE workflow_deal_controls SET hold_until='2000-01-01T00:00:00Z' WHERE deal_id=?",[item.deal]);run("UPDATE settings SET value=json_set(value,'$.next_retry_at','2000-01-01T00:00:00Z') WHERE key LIKE ?",[`qualification-advance:${f.company}:%`]);}else setWorkflowControl(f.company,item.deal,1,{expected_version:workflowEtag(workflowDeal(f.company,item.deal)),hold_policy:'none',reason:'Retomar o fluxo da qualificação.'});assert.equal(flushQualificationAdvancement({companyId:f.company}).completed,1);assert.equal(workflowDeal(f.company,item.deal).stage_id,f.ids[1]);assert.equal(get('SELECT COUNT(*) AS n FROM tasks WHERE deal_id=?',[item.deal]).n,1);}
});
