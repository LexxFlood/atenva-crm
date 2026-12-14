import test from 'node:test';
import assert from 'node:assert/strict';
import {mergePipelineMovement} from '../public/assets/pipeline-movement.js';
import {workflowMoveGuard} from '../public/assets/workflow-move.js';

const lead={id:7,contact_id:1,workflow_uuid:'stable-business',workflow_version:3,stage_id:10,status:'open',commercial_type:'lead',created_at:'2026-11-02T10:00:00Z',title:'Keep title',owner_name:'Maria'},other={...lead,id:8,contact_id:2,workflow_uuid:'other-business'};
const board=()=>({pipeline:{id:1},stages:[{id:10},{id:11},{id:12}],deals:[{...lead},{...other}]});
const saved=change=>({...lead,pipeline_id:1,stage_id:11,workflow_version:4,...change});

test('a guarded move uses the visible business identity and version without a workflow read',()=>{
 const body=workflowMoveGuard(lead,{stage_id:11,title:'Retain extra fields'});
 assert.equal(body.workflow_expected_version,'stable-business:3');assert.equal(body.expected_deal_uuid,lead.workflow_uuid);assert.equal(body.expected_version,body.workflow_expected_version);assert.equal(body.status,'open');assert.equal(body.title,'Retain extra fields');
 assert.equal(workflowMoveGuard({...lead,status:'lost'},{stage_id:10}).reopen,true);
 assert.equal(workflowMoveGuard(lead,{status:'won'}).status,'won');
 for(const value of [null,undefined,'',-1,1.5,'broken'])assert.equal(workflowMoveGuard({...lead,workflow_version:value},{stage_id:11}),null);
 for(const fields of [{expected_deal_uuid:'reused-id'},{expected_version:'stable-business:2'},{workflow_expected_version:'stable-business:4'}])assert.throws(()=>workflowMoveGuard(lead,{stage_id:11,...fields}),/mudou/);
});

test('confirmed stage changes and batches update only those businesses and retain the other board records',()=>{
 const b=board(),rows=mergePipelineMovement(b,[saved({})],{status:'open'});
 assert.equal(rows.length,2);assert.equal(rows[0].stage_id,11);assert.equal(rows[0].title,lead.title);assert.equal(rows[0].owner_name,'Maria');assert.deepEqual(rows[1],other);assert.equal(b.deals[0].stage_id,10);
 const batch=mergePipelineMovement(b,[saved({}),{...other,pipeline_id:1,stage_id:12,workflow_version:5}],{status:'all'});
 assert.deepEqual(batch.map(row=>row.stage_id),[11,12]);
});

test('confirmed loss removes an open row and respects the active period when showing closed results',()=>{
 const loss=saved({status:'lost',closed_at:'2026-11-12T12:00:00Z'});
 assert.deepEqual(mergePipelineMovement(board(),[loss],{status:'open'}).map(row=>row.id),[8]);
 assert.deepEqual(mergePipelineMovement(board(),[loss],{status:'all',start:'2026-11-01',end:'2026-11-10'}).map(row=>row.id),[8]);
 assert.equal(mergePipelineMovement(board(),[loss],{status:'all',start:'2026-11-01',end:'2026-11-30'})[0].status,'lost');
});

test('classification cascades, changed UUIDs, foreign stages and older replies require an authoritative refresh',()=>{
 for(const change of [{commercial_type:'customer'},{commercial_excluded:1},{workflow_uuid:'reused-numeric-id'},{workflow_version:2},{contact_id:99},{pipeline_id:2},{stage_id:999},{status:'deleted'}])assert.equal(mergePipelineMovement(board(),[saved(change)],{status:'all'}),null);
 assert.equal(mergePipelineMovement(board(),[saved({}),saved({})],{status:'all'}),null);
});
