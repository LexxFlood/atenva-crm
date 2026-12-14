import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const folder=mkdtempSync(join(tmpdir(),'workflow-context-policy-'));
Object.assign(process.env,{DATABASE_PATH:join(folder,'db'),NODE_ENV:'test'});
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,get,all,run,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {workflowPipeline,saveWorkflowPolicy,workflowEventLabels}=await import('../src/pipeline-workflow-policy.js');
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
let serial=0;
function fixture(kind='custom'){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Context policy',?,'active')",[`context-policy-${++serial}`]).lastInsertRowid);ensureCompanyPipelines(company);
 const pipeline=Number(run('INSERT INTO pipelines(company_id,name,kind) VALUES(?,?,?)',[company,`Processo ${serial}`,kind]).lastInsertRowid),stages=[];
 for(const [index,name] of ['Entrada livre','Contato realizado','Ganho'].entries())stages.push(Number(run("INSERT INTO pipeline_stages(company_id,pipeline_id,name,display_name,position,local_position,color) VALUES(?,?,?,?,?,?, '#326B46')",[company,pipeline,`context-stage-${++serial}`,name,get('SELECT COALESCE(MAX(position),0)+1 AS n FROM pipeline_stages').n,index+1]).lastInsertRowid));
 return {company,pipeline,stages};
}
const natural=(f,extra={})=>({from_stage_id:f.stages[0],to_stage_id:f.stages[1],event_type:'CONTEXT_MATCHED',mode:'automatic',natural_context:'Cliente explicou a necessidade e pediu uma proposta.',context_managed:true,...extra});
const read=f=>workflowPipeline(f.company,f.pipeline);
const save=(f,values={})=>{const previous=read(f);return saveWorkflowPolicy(f.company,f.pipeline,1,{revision:previous.revision,enabled:previous.enabled,config:previous.config,rules:previous.rules,...values});};
const snapshot=(f,revision)=>get('SELECT snapshot FROM workflow_pipeline_versions WHERE company_id=? AND pipeline_id=? AND revision=?',[f.company,f.pipeline,revision])?.snapshot;
const invalid=callback=>assert.throws(callback,error=>error.statusCode===400);

test('all pipeline kinds expose context analysis disabled by default without changing data on read',()=>{
 assert.equal(workflowEventLabels.CONTEXT_MATCHED,'Contexto da conversa atendido');
 for(const kind of ['sales','custom','customers']){const f=fixture(kind),changes=get('SELECT total_changes() AS n').n,policy=read(f);assert.equal(policy.config.context_analysis_enabled,false);assert.equal(policy.config.context_event_floor_id,0);assert.equal(policy.config.context_outbox_floor_id,0);assert.equal(policy.enabled,false);assert.deepEqual(policy.rules,[]);assert.equal(get('SELECT total_changes() AS n').n,changes);}
});

test('natural context and managed task markers round-trip through persisted policy and immutable revision snapshots',()=>{
 const f=fixture(),context='  Quando o cliente pedir orçamento.\nConsidere a necessidade declarada.  ',task={action:'CREATE_TASK',title:'Retornar proposta',due_in_minutes:60,type:'followup',context_managed:true};
 const first=save(f,{enabled:true,config:{context_analysis_enabled:true,manual_policy:'none',legacy_metadata:{unit:'Comercial'}},rules:[natural(f,{natural_context:context})],stages:{[f.stages[1]]:{on_enter:[task]}}});
 assert.equal(first.config.context_analysis_enabled,true);assert.equal(first.rules[0].natural_context,context.trim());assert.equal(first.rules[0].context_managed,true);assert.deepEqual(first.stages.find(stage=>stage.id===f.stages[1]).policy.on_enter,[task]);assert.equal(JSON.parse(get('SELECT config FROM workflow_rules WHERE id=?',[first.rules[0].id]).config).natural_context,context.trim());
 const old=snapshot(f,first.revision),nextContext='O cliente confirmou o interesse e pediu detalhes do serviço.',second=save(f,{config:{context_analysis_enabled:false},rules:[{...first.rules[0],natural_context:nextContext,mode:'suggest'}]});
 assert.equal(second.revision,first.revision+1);assert.equal(second.rules[0].revision,second.revision);assert.equal(second.rules[0].id,first.rules[0].id);assert.equal(second.rules[0].natural_context,nextContext);assert.equal(second.config.context_analysis_enabled,false);assert.deepEqual(second.config.legacy_metadata,{unit:'Comercial'});assert.equal(snapshot(f,first.revision),old);assert.equal(JSON.parse(old).rules[0].natural_context,context.trim());assert.equal(JSON.parse(snapshot(f,second.revision)).rules[0].mode,'suggest');
 assert.throws(()=>saveWorkflowPolicy(f.company,f.pipeline,1,{revision:first.revision,enabled:true,rules:first.rules}),error=>error.statusCode===409);assert.equal(read(f).revision,second.revision);
});

test('context validation rejects malformed, short, oversized and invalid-mode rules atomically, accepting exact bounds',()=>{
 const f=fixture(),prior=read(f);
 for(const value of [undefined,null,42,true,{},[], '', '  1234567  ','x'.repeat(3001)]){invalid(()=>save(f,{rules:[natural(f,{natural_context:value})]}));assert.equal(read(f).revision,prior.revision);assert.equal(snapshot(f,prior.revision),undefined);}
 for(const value of [null,0,1,'true',{}])invalid(()=>save(f,{config:{context_analysis_enabled:value},rules:[natural(f)]}));
 for(const value of [null,1,'true',{}])invalid(()=>save(f,{rules:[natural(f,{context_managed:value})]}));
 invalid(()=>save(f,{rules:[natural(f,{mode:'silently_move'})]}));
 const first=save(f,{rules:[natural(f,{natural_context:'12345678',mode:'manual',context_managed:false})]});assert.equal(first.enabled,false);assert.equal(first.config.context_analysis_enabled,false);assert.equal(first.rules[0].natural_context,'12345678');assert.equal(first.rules[0].context_managed,false);
 const last=save(f,{rules:[{...first.rules[0],natural_context:'á'.repeat(3000)}]});assert.equal(last.rules[0].natural_context.length,3000);
});

test('context transitions only advance, never reopen, while native backward/reopen policies remain valid',()=>{
 const f=fixture();invalid(()=>save(f,{rules:[natural(f,{from_stage_id:f.stages[1],to_stage_id:f.stages[0]})]}));invalid(()=>save(f,{rules:[natural(f,{allow_reopen:true})]}));invalid(()=>save(f,{rules:[natural(f,{to_stage_id:f.stages[2]})]}));
 const terminal=save(f,{rules:[natural(f,{to_stage_id:f.stages[2],allow_skip:true})]});assert.equal(terminal.stages.find(stage=>stage.id===f.stages[2]).policy.critical,true);
 const native=save(f,{rules:[{from_stage_id:f.stages[1],to_stage_id:f.stages[0],event_type:'FOLLOW_UP_COMPLETED',mode:'automatic',allow_reopen:true}]});assert.equal(native.rules[0].allow_reopen,true);assert.equal(native.rules[0].natural_context,'');assert.equal(native.rules[0].context_managed,false);
});

test('foreign rules and stages cannot be imported into a context policy',()=>{
 const own=fixture(),other=fixture(),foreign=save(other,{rules:[natural(other)]});
 assert.throws(()=>save(own,{rules:[natural(own,{id:foreign.rules[0].id})]}),error=>error.statusCode===404);invalid(()=>save(own,{rules:[natural(own,{to_stage_id:other.stages[1]})]}));assert.throws(()=>workflowPipeline(other.company,own.pipeline),error=>error.statusCode===404);assert.deepEqual(read(own).rules,[]);
});

test('each policy revision records server-controlled event and durable outbox floors, ignoring supplied watermarks',()=>{
 const f=fixture(),event=()=>Number(run("INSERT INTO workflow_events(company_id,event_type,source,source_event_id) VALUES(?,'MESSAGE_RECEIVED','WHATSAPP',?)",[f.company,`policy-floor-event-${++serial}`]).lastInsertRowid),outbox=()=>Number(run("INSERT INTO workflow_native_outbox(company_id,event_type,source,source_event_id) VALUES(?,'MESSAGE_RECEIVED','WHATSAPP',?)",[f.company,`policy-floor-outbox-${++serial}`]).lastInsertRowid);
 const firstEvent=event(),firstOutbox=outbox();run('DELETE FROM workflow_native_outbox WHERE id=?',[firstOutbox]);
 assert.equal(get("SELECT seq FROM sqlite_sequence WHERE name='workflow_events'"),undefined);
 const first=save(f,{config:{context_analysis_enabled:true,context_event_floor_id:0,context_outbox_floor_id:-1},rules:[natural(f)]});
 assert.equal(first.config.context_event_floor_id,firstEvent);assert.equal(first.config.context_outbox_floor_id,firstOutbox);assert.equal(get('SELECT COUNT(*) AS n FROM workflow_native_outbox WHERE id=?',[firstOutbox]).n,0);
 const firstSnapshot=snapshot(f,first.revision),nextEvent=event(),nextOutbox=outbox();
 const second=save(f,{config:{context_event_floor_id:Number.MAX_SAFE_INTEGER,context_outbox_floor_id:'forged-watermark'}});
 assert.equal(second.config.context_event_floor_id,nextEvent);assert.equal(second.config.context_outbox_floor_id,nextOutbox);assert.equal(snapshot(f,first.revision),firstSnapshot);assert.equal(JSON.parse(firstSnapshot).config.context_event_floor_id,firstEvent);assert.equal(JSON.parse(firstSnapshot).config.context_outbox_floor_id,firstOutbox);
 const last=save(f,{config:{context_event_floor_id:null,context_outbox_floor_id:null}});assert.equal(last.config.context_event_floor_id,nextEvent);assert.equal(last.config.context_outbox_floor_id,nextOutbox);assert.equal(last.revision,second.revision+1);
});

test('a hidden existing rule survives unchanged but new or altered hidden transitions remain forbidden',()=>{
 const f=fixture(),first=save(f,{rules:[{from_stage_id:f.stages[0],to_stage_id:f.stages[1],event_type:'LEAD_QUALIFIED',mode:'automatic',conditions:[{field:'profile.need',operator:'exists'}],priority:10}]});
 run("INSERT INTO pipeline_stage_settings(company_id,stage_id,display_name,local_position,is_visible) VALUES(?,?,'Contato ocultado',2,0)",[f.company,f.stages[1]]);
 const kept=save(f,{enabled:true,config:{context_analysis_enabled:true},rules:first.rules});assert.equal(kept.rules[0].id,first.rules[0].id);assert.deepEqual(kept.rules[0].conditions,[{field:'profile.need',operator:'exists',value:null}]);assert.equal(kept.rules[0].to_stage_id,f.stages[1]);
 for(const change of [{priority:11},{event_type:'MESSAGE_RECEIVED'},{mode:'suggest'},{conditions:[]},{from_stage_id:f.stages[2]},{to_stage_id:f.stages[2]}])invalid(()=>save(f,{rules:[{...kept.rules[0],...change}]}));
 invalid(()=>save(f,{rules:[{...kept.rules[0],id:undefined}]}));assert.equal(read(f).revision,kept.revision);
});

test('unchanged inactive legacy actions and owner references survive adding a managed task, but changed/new invalid actions reject',()=>{
 const f=fixture(),owner=Number(run("INSERT INTO users(name,email,role,is_active) VALUES('Policy owner',?,'agent',1)",[`context-owner-${++serial}@fixture.test`]).lastInsertRowid);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',1)",[f.company,owner]);
 const template=Number(run("INSERT INTO message_templates(company_id,meta_name,display_name,category,body,status,source) VALUES(?,?,?,'utility','Modelo legado','approved','meta')",[f.company,`context-template-${serial}`,'Modelo legado']).lastInsertRowid),type={id:'legacy_context_type',name:'Tipo legado',icon:'check',color:'#326B46',is_active:true,position:0};run('INSERT INTO settings(key,value) VALUES(?,?)',[`task-types:${f.company}`,JSON.stringify([type])]);
 const first=save(f,{rules:[natural(f)],stages:{[f.stages[1]]:{assignment_strategy:'fixed',default_owner_id:owner,eligible_owner_ids:[owner],entry_conditions:[{field:'profile.need',operator:'exists'}],on_enter:[{action:'CREATE_TASK',title:'Tarefa anterior',type:type.id,due_in_minutes:10},{action:'SEND_MESSAGE',template_id:template,delay_minutes:30},{action:'ASSIGN_OWNER',strategy:'fixed',owner_id:owner}]}}});
 run('UPDATE users SET is_active=0 WHERE id=?',[owner]);run("UPDATE message_templates SET status='rejected' WHERE id=?",[template]);run('UPDATE settings SET value=? WHERE key=?',[JSON.stringify([{...type,is_active:false}]),`task-types:${f.company}`]);
 const previous=first.stages.find(stage=>stage.id===f.stages[1]).policy,managed={action:'CREATE_TASK',title:'Acompanhar novo contexto',type:'followup',due_in_minutes:45,context_managed:true};
 const kept=save(f,{config:{context_analysis_enabled:true},stages:{[f.stages[1]]:{on_enter:[...previous.on_enter,managed]}}}),policy=kept.stages.find(stage=>stage.id===f.stages[1]).policy;
 assert.equal(policy.default_owner_id,owner);assert.deepEqual(policy.eligible_owner_ids,[owner]);assert.deepEqual(policy.on_enter.slice(0,3),previous.on_enter);assert.deepEqual(policy.on_enter[3],managed);assert.deepEqual(policy.entry_conditions,previous.entry_conditions);
 invalid(()=>save(f,{stages:{[f.stages[1]]:{on_enter:[{...previous.on_enter[0],title:'Nova ação com tipo desativado'}]}}}));invalid(()=>save(f,{stages:{[f.stages[1]]:{on_enter:[{...previous.on_enter[1],delay_minutes:31}]}}}));invalid(()=>save(f,{stages:{[f.stages[1]]:{on_enter:[{...previous.on_enter[2],strategy:'round_robin'}]}}}));
 for(const inactive of previous.on_enter)invalid(()=>save(f,{stages:{[f.stages[1]]:{on_enter:[...policy.on_enter,inactive]}}}));
 for(const value of ['true',null,1])invalid(()=>save(f,{stages:{[f.stages[0]]:{on_enter:[{...managed,context_managed:value}]}}}));assert.equal(read(f).revision,kept.revision);
});
