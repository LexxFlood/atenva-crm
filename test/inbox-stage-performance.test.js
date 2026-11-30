import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareInboxStageChange} from '../public/assets/inbox-stage-transition.js';

const business={id:7,workflow_uuid:'selected-business',workflow_version:4,stage_id:11,pipeline_id:2,status:'open'};
const stages=[{id:11,pipeline_id:2,type:'NORMAL'},{id:12,pipeline_id:2,type:'NORMAL'},{id:13,pipeline_id:2,type:'WON'},{id:14,pipeline_id:2,type:'LOST'},{id:15,pipeline_id:2,type:'ARCHIVED'}];
const payload=stageId=>({deal_id:7,expected_deal_uuid:business.workflow_uuid,expected_version:'selected-business:4',expected_deal_updated_at:'2026-11-24T16:00:00Z',commercial_type:'lead',expected_contact_type:'lead',stage_id:stageId,deal_title:'Nome preservado',lead_source_id:9,lead_temperature:'hot'});

test('an editor with the selected business version prepares every stage with no preliminary request',async()=>{
 for(const status of ['open','lost'])for(const [stageId,outcome] of [[12,'open'],[13,'won'],[14,'lost'],[15,'lost']]){
  let reads=0;const input=payload(stageId),result=await prepareInboxStageChange({deal:{...business,status},stages,stageId,payload:input,requestLoss:async()=>({lost_reason_id:9,recovery_strategy:'arquivar'}),api:async()=>{reads++;throw new Error('unexpected workflow read');}});
  assert.equal(reads,0);assert.equal(result.status,outcome);assert.equal(result.reopen,status!=='open'&&outcome==='open');assert.equal(result.workflow_expected_version,'selected-business:4');
  for(const [key,value] of Object.entries(input))assert.equal(result[key],value,`retain ${key}`);
  assert.equal('override' in result,false);assert.equal('reason' in result,false);assert.equal('lost_reason_id' in result,outcome==='lost');
 }
});

test('version-only metadata still avoids a read; the guarded server resolves terminal stages',async()=>{
 let reads=0;const input=payload(13),result=await prepareInboxStageChange({deal:business,stageId:13,payload:input,api:async()=>{reads++;}});
 assert.equal(reads,0);assert.equal(result.expected_deal_uuid,business.workflow_uuid);assert.equal(result.expected_version,'selected-business:4');assert.equal(result.status,'open');
});

test('mismatched versions and hidden or unknown local targets fail before any request',async()=>{
 let reads=0;const api=async()=>{reads++;};
 for(const extra of [{expected_version:'selected-business:3'},{expected_deal_uuid:'another-business'},{workflow_expected_version:'selected-business:5'}])await assert.rejects(()=>prepareInboxStageChange({deal:business,stages,stageId:12,payload:{...payload(12),...extra},api}),/mudou/);
 for(const local of [stages.filter(stage=>stage.id!==12),stages.map(stage=>({...stage,...(stage.id===12?{is_visible:false}:{})}))])await assert.rejects(()=>prepareInboxStageChange({deal:business,stages:local,stageId:12,payload:payload(12),api}),/não está disponível/);
 assert.equal(reads,0);
});

test('legacy metadata performs just one guarded fallback and keeps the exact business',async()=>{
 const reads=[],legacy={id:7,workflow_uuid:business.workflow_uuid,status:'open'},detail={deal:business,etag:'selected-business:4',stages};
 const result=await prepareInboxStageChange({deal:legacy,stageId:12,payload:{deal_id:7,stage_id:12,expected_deal_uuid:business.workflow_uuid},api:async(path,options)=>{reads.push({path,options});return structuredClone(detail);}});
 assert.deepEqual(reads,[{path:'/api/deals/7/workflow',options:{fresh:true}}]);assert.equal(result.expected_version,detail.etag);assert.equal(result.workflow_expected_version,detail.etag);assert.equal(result.status,'open');
 for(const changed of [{...detail,deal:{...business,id:8}},{...detail,deal:{...business,workflow_uuid:'recycled'}},{...detail,etag:'selected-business:3'}])await assert.rejects(()=>prepareInboxStageChange({deal:legacy,stageId:12,payload:{deal_id:7,stage_id:12},api:async()=>changed}),/mudou/);
});

test('navigation or account changes before or during fallback never prepare a write',async()=>{
 let reads=0;const api=async()=>{reads++;throw new Error('must not read');};
 assert.equal(await prepareInboxStageChange({deal:business,stageId:12,payload:payload(12),isCurrent:()=>false,api}),null);assert.equal(reads,0);
 let current=true;assert.equal(await prepareInboxStageChange({deal:{id:7},stageId:12,payload:{},isCurrent:()=>current,api:async()=>{current=false;return {deal:business,etag:'selected-business:4',stages};}}),null);
});
