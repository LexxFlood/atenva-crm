import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {workflowMoveFields,workflowMoveGuard} from '../public/assets/workflow-move.js';
import {prepareInboxStageChange} from '../public/assets/inbox-stage-transition.js';

const deal={id:7,stage_id:10,status:'open',workflow_uuid:'fixture-deal',workflow_version:3};
const detail=(enabled=true)=>({enabled,etag:'fixture-deal:3',deal:{...deal},stages:[{id:10,type:'NORMAL'},{id:11,type:'NORMAL'},{id:12,type:'WON'},{id:13,type:'LOST'},{id:14,type:'ARCHIVED'}]});
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const apiSource=source.slice(source.indexOf('async function apiRequest('),source.indexOf('\nfunction showLogin('));
const prepareSource=source.slice(source.indexOf('async function prepareWorkflowMutation('),source.indexOf('\nasync function openBusinessWorkflow('));
const plain=value=>JSON.parse(JSON.stringify(value));

test('manual movement metadata is immediate for every stage and preserves version and reopening',()=>{
 for(const enabled of [true,false])for(const [stage,status] of [[11,'open'],[12,'won'],[13,'lost'],[14,'lost']]){
  assert.deepEqual(workflowMoveFields({detail:detail(enabled),toStageId:stage}),{workflow_expected_version:'fixture-deal:3',status,reopen:false});
 }
 const closed=detail();closed.deal.status='lost';
 assert.equal(workflowMoveFields({detail:closed,toStageId:11}).reopen,true);
 assert.equal(workflowMoveFields({detail:detail(),toStageId:12,status:'open'}).status,'won');
 const noTerminal=detail();noTerminal.stages=noTerminal.stages.slice(0,2);
 assert.equal(workflowMoveFields({detail:noTerminal,status:'won'}).status,'won');
 assert.equal(workflowMoveFields({detail:noTerminal,status:'lost'}).status,'lost');
 assert.equal(workflowMoveFields({detail:detail(),toStageId:11,isCurrent:()=>false}),null);
 assert.throws(()=>workflowMoveFields({detail:detail(),toStageId:999}),/não está disponível/);
 assert.throws(()=>workflowMoveFields({detail:{...detail(),stages:[{id:11,type:'NORMAL',is_visible:0}]},toStageId:11}),/não está disponível/);
});

test('the real Inbox preparer preserves immediate metadata and requests a reason for terminal loss stages',async()=>{
 for(const enabled of [true,false])for(const stageId of [11,12,13,14]){
  const reads=[],payload={deal_id:7,stage_id:stageId,deal_title:'Same business'},result=await prepareInboxStageChange({deal,stages:detail(enabled).stages,stageId,payload,requestLoss:async()=>({lost_reason_id:9,lost_reason_details:'Motivo informado',recovery_strategy:'arquivar'}),api:async(path,options)=>{reads.push({path,options});return detail(enabled);}});
  assert.deepEqual(reads,[]);
  assert.equal(result.workflow_expected_version,'fixture-deal:3');assert.equal(result.deal_title,payload.deal_title);
  assert.equal(Object.hasOwn(result,'workflow_reason'),false);assert.equal(Object.hasOwn(result,'workflow_override'),false);
  assert.equal(Object.hasOwn(result,'lost_reason_id'),[13,14].includes(stageId));
 }
 const incomplete={...deal,workflow_version:undefined};let current=true;
 assert.equal(await prepareInboxStageChange({deal:incomplete,stageId:11,payload:{},isCurrent:()=>current,api:async()=>{current=false;return detail();}}),null);
});

function apiFixture({workflowEnabled=true,currentDetail=detail(),cachedDeal=deal}={}){
 const calls=[],reads=[],state={user:{id:3,companyId:1},pipeline:{workflow_enabled:workflowEnabled,deals:[{...cachedDeal},{...deal,id:8,workflow_uuid:'other-deal',workflow_version:4}]}};
 const context={state,csrfToken:'session-one',workflowMoveFields,workflowMoveGuard,AbortController,AbortSignal,crypto,setTimeout,clearTimeout,
  workflowContext:()=>({api:async(path,options)=>{reads.push({path,options});return currentDetail;},isCurrent:()=>true}),
  companyRequestHeaders:()=>({'X-Atenva-Company':'fixture'}),invalidateViewData(){},
  confirm:()=>assert.fail('Movement cannot ask for confirmation'),document:{createElement:()=>assert.fail('Movement cannot create a dialog')},
  fetch:async(path,options)=>{calls.push({path,options,body:JSON.parse(options.body)});return Response.json({updated:true});}};
 runInNewContext(`${prepareSource}\n${apiSource}\nthis.request=apiRequest;`,context);
 return {context,calls,reads};
}
test('the actual global PATCH preparation moves directly with captured version and idempotency',async()=>{
 const f=apiFixture();await f.context.request('/api/deals/7',{method:'PATCH',body:{stage_id:11}});
 assert.equal(f.calls.length,1);assert.equal(f.reads.length,0);assert.equal(f.calls[0].body.workflow_expected_version,'fixture-deal:3');
 assert.equal(f.calls[0].body.stage_id,11);assert.equal(f.calls[0].body.status,'open');assert.ok(f.calls[0].options.headers['Idempotency-Key']);
 assert.equal(Object.hasOwn(f.calls[0].body,'workflow_reason'),false);assert.equal(Object.hasOwn(f.calls[0].body,'workflow_override'),false);
 const conflict=apiFixture();conflict.context.fetch=async()=>Response.json({error:'O negócio mudou. Atualize a lista.'},{status:409});
 await assert.rejects(()=>conflict.context.request('/api/deals/7',{method:'PATCH',body:{stage_id:11}}),error=>error.status===409);assert.equal(conflict.reads.length,0);
 const fallback=apiFixture({cachedDeal:{...deal,workflow_version:undefined}});await fallback.context.request('/api/deals/7',{method:'PATCH',body:{stage_id:11}});assert.equal(fallback.reads.length,1);assert.equal(fallback.calls.length,1);assert.equal(fallback.calls[0].body.workflow_expected_version,'fixture-deal:3');
});
test('the actual stage preparation reopens an eligible closed business even in the same normal stage',async()=>{
 for(const workflowEnabled of [true,false]){
  const closed={...deal,status:'lost'},currentDetail={...detail(workflowEnabled),deal:closed},f=apiFixture({workflowEnabled,currentDetail,cachedDeal:closed});
  await f.context.request('/api/deals/7',{method:'PATCH',body:{stage_id:deal.stage_id}});
  assert.equal(f.reads.length,0);assert.equal(f.calls.length,1);assert.equal(f.calls[0].body.status,'open');assert.equal(f.calls[0].body.reopen,true);
  assert.equal(f.calls[0].body.workflow_expected_version,'fixture-deal:3');
 }
});
test('a cached direct move cannot post after the captured login is replaced',async()=>{
 const f=apiFixture();let current=true;f.context.workflowContext=()=>({isCurrent:()=>current});
 const pending=f.context.request('/api/deals/7',{method:'PATCH',body:{stage_id:11}});current=false;
 await assert.rejects(pending,error=>error.staleRequest===true);assert.equal(f.calls.length,0);assert.equal(f.reads.length,0);
});
test('the actual bulk preparation has no confirmation and retains each version even without workflow',async()=>{
 for(const workflowEnabled of [true,false])for(const action of ['stage','won','lost']){
  const f=apiFixture({workflowEnabled}),body={action,ids:[7,8],...(action==='stage'?{stage_id:11}:{})};
  await f.context.request('/api/deals/bulk',{method:'POST',headers:{'Idempotency-Key':'stable-operation-key'},body});
  assert.equal(f.calls.length,1);assert.equal(f.reads.length,0);assert.equal(f.calls[0].options.headers['Idempotency-Key'],'stable-operation-key');
  assert.deepEqual(plain(f.calls[0].body.workflow_versions),{'7':'fixture-deal:3','8':'other-deal:4'});
  assert.equal(Object.hasOwn(f.calls[0].body,'workflow_reason'),false);assert.equal(Object.hasOwn(f.calls[0].body,'workflow_override'),false);
 }
});
test('a workflow read from a replaced login cannot submit a movement for the same user and company',async()=>{
 const workflowSource=source.slice(source.indexOf('function workflowContext('),source.indexOf('\nasync function prepareWorkflowMutation('));
 for(const replaceUser of [false,true]){
  const gate=Promise.withResolvers(),calls=[],state={user:{id:3,companyId:1}};
  const context={state,csrfToken:'old-session',scopedPreference:key=>`${key}:1:3`,companyRequestHeaders:()=>({'X-Atenva-Company':'fixture'}),api:async(...args)=>{calls.push(args);return gate.promise;}};
  runInNewContext(`${workflowSource}\nthis.capture=workflowContext;`,context);
  const captured=context.capture(),reading=captured.api('/api/deals/7/workflow');
  if(replaceUser)state.user={...state.user};else context.csrfToken='new-session';
  gate.resolve(detail());await assert.rejects(reading,error=>error.staleRequest===true);
  await assert.rejects(()=>captured.api('/api/deals/7/move',{method:'POST',body:{to_stage_id:11}}),error=>error.staleRequest===true);
  assert.equal(calls.length,1);assert.equal(captured.isCurrent(),false);
 }
});


test('the Inbox loss preparer accepts stage_type catalog metadata and cancellation never creates a write',async()=>{
 let asked=0;const input={deal,stages:[{id:13,stage_type:'LOST'}],stageId:13,payload:{deal_id:7,stage_id:13},api:async()=>assert.fail('No preliminary read')};assert.equal(await prepareInboxStageChange({...input,requestLoss:async()=>{asked++;return null;}}),null);assert.equal(asked,1);const result=await prepareInboxStageChange({...input,requestLoss:async()=>({lost_reason_id:9,lost_reason_details:'Projeto suspenso'})});assert.equal(result.status,'lost');assert.equal(result.lost_reason_id,9);assert.equal(result.lost_reason_details,'Projeto suspenso');
});
