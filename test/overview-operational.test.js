import test from 'node:test';
import assert from 'node:assert/strict';
import {overviewDefaultMetrics,overviewMetrics,overviewOperationalBlocks,overviewMetricSelection,normalizeOverviewLayout} from '../public/assets/overview-layout-model.js';
import {createOverviewSaveQueue} from '../public/assets/overview-layout.js';

test('overview catalog is operational and legacy analytical preferences do not discard operational customization',()=>{
 assert.equal(overviewMetrics.length,16);assert.deepEqual(overviewDefaultMetrics,['new_contacts','open_conversations','unanswered_conversations','response_minutes','pending_tasks','sales_value_cents']);for(const key of ['pipeline_value','funnel','loss_reasons','won_deals','active_leads','mqls','sqls','handoffs'])assert.equal(overviewOperationalBlocks.includes(key),false);for(const key of ['traffic','operations','conversations','activity','tasks','automation'])assert.equal(overviewOperationalBlocks.includes(key),true);
 assert.deepEqual(overviewMetricSelection(['mqls','response_minutes','response_minutes']),['response_minutes']);assert.deepEqual(overviewMetricSelection(['mqls','sqls']),overviewDefaultMetrics);assert.deepEqual(overviewMetricSelection(null),overviewDefaultMetrics);
 const previous={traffic:{span:37,height:380,title:'Conversas da equipe',presentation:'line'},mqls:{hidden:false,title:'Indicador antigo'},loss_reasons:{hidden:false,order:2}};assert.deepEqual(normalizeOverviewLayout(previous),previous);
});
test('overview autosave serializes snapshots and Finish waits for edits made during an in-flight save',async()=>{
 let layout={traffic:{title:'Primeiro nome'}},resolve;const writes=[],statuses=[],queue=createOverviewSaveQueue({read:()=>layout,onSave:value=>{writes.push(value);return new Promise(done=>resolve=done);},onStatus:value=>statuses.push(value),delay:60000});
 queue.change();const first=queue.flush();await Promise.resolve();layout={traffic:{title:'Último nome',span:40,height:330}};queue.change();const finish=queue.flush();resolve();await new Promise(done=>setImmediate(done));assert.equal(writes.length,2);assert.deepEqual(writes[0],{traffic:{title:'Primeiro nome'}});assert.deepEqual(writes[1],layout);assert.equal(queue.isDirty(),true);resolve();assert.equal(await first,true);assert.equal(await finish,true);assert.equal(queue.isDirty(),false);assert.equal(statuses.at(-1),'Personalização salva');queue.dispose();
});
test('failed layout saves retain the draft, require a retry and do not loop or report stale-scope errors',async()=>{
 let fail=true,active=true,calls=0;const errors=[],queue=createOverviewSaveQueue({read:()=>({tasks:{hidden:false}}),onSave:async()=>{calls++;if(fail)throw new Error('Falha temporária');},onError:value=>errors.push(value),isCurrent:()=>active,delay:60000});queue.change();assert.equal(await queue.flush(),false);assert.equal(calls,1);assert.equal(queue.isDirty(),true);assert.deepEqual(errors,['Falha temporária']);active=false;assert.equal(await queue.flush(),false);assert.equal(calls,1);active=true;fail=false;assert.equal(await queue.flush(),true);assert.equal(calls,2);queue.change();queue.dispose();assert.equal(await queue.flush(),false);assert.equal(calls,2);
});
