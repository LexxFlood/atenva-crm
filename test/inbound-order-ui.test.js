import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {sortInboundActivity,mergeInboundOrder,createScopedWrites} from '../public/assets/inbound-order.js';
import {createWorkspaceIntentReads} from '../public/assets/workspace-intent-reads.js';
const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8'),fn=name=>app.match(new RegExp(`function ${name}\\([^]*?\\n}`))[0];
const deal=(id,ms)=>({id,contact_id:id,workflow_uuid:`business-${id}`,stage_id:10,status:'open',last_inbound_at:`2026-11-23T12:00:${String(ms).padStart(2,'0')}Z`,last_inbound_id:id,inbound_sort_ms:ms});
const row=item=>Object.fromEntries(['id','contact_id','workflow_uuid','record_version','stage_id','status','last_inbound_at','last_inbound_id','inbound_sort_ms','deleted_archive_id'].filter(key=>key in item).map(key=>[key,item[key]]));

test('incoming activity alone controls ordering, including creation fallback and stable ties',()=>{
 const items=[{...deal(1,10),updated_at:'2099-01-01',last_message_at:'2099-01-01',inbox_preferences:{pinned:true}},deal(2,20),{id:3,created_at:'1970-01-01T00:00:00.015Z',last_message_at:'2099-01-01'},{...deal(4,20),last_inbound_id:99},{...deal(5,20),last_inbound_id:99}];
 assert.deepEqual(sortInboundActivity(items).map(item=>item.id),[5,4,2,3,1]);assert.equal(items[0].id,1);
 assert.deepEqual(sortInboundActivity([{id:1,last_inbound_at:'2026-11-23 12:00:00'},{id:2,last_inbound_at:'2026-11-23T10:00:00-03:00'}]).map(item=>item.id),[2,1]);
 assert.deepEqual(sortInboundActivity([{...deal(1,10),deleted_archive_id:3},{...deal(1,10),deleted_archive_id:8}]).map(item=>item.deleted_archive_id),[8,3]);
});
test('merging received order retains card data, removes nonmatching records and hydrates new entries',()=>{
 const old=[{...deal(1,10),title:'Preserved',owner_name:'Ana'},deal(2,5)],order=[row(deal(3,30)),row({...deal(1,20),stage_id:11})],next=mergeInboundOrder(old,order,[{...deal(3,30),title:'New'}]);
 assert.deepEqual(next.map(item=>item.id),[3,1]);assert.equal(next[1].owner_name,'Ana');assert.equal(next[1].title,'Preserved');assert.equal(next[1].stage_id,11);assert.equal(old[0].stage_id,10);
});
test('write counters are isolated by company/user/session and late completions cannot decrement another scope',()=>{
 const writes=createScopedWrites(),endA=writes.start('companyA:user1:session1');assert.equal(writes.pending('companyB:user1:session2'),0);const endB=writes.start('companyB:user1:session2');endA();endA();assert.equal(writes.pending('companyB:user1:session2'),1);assert.equal(writes.pending('companyA:user1:session1'),0);endB();assert.equal(writes.pending('companyB:user1:session2'),0);
});
test('the actual API write guard isolates a pending old-company mutation and invalidates at begin and finish',async()=>{
 const state={view:'pipeline',user:{id:1,companyId:1}},writes=createScopedWrites(),finish=[];
 const context={state,requestPool:{intentReads:createWorkspaceIntentReads()},pipelineLiveRevision:0,pipelineWrites:writes,pipelineWriteScope:()=>`${state.user.companyId}:${state.user.id}`,apiRequest:()=>new Promise(resolve=>finish.push(resolve))};
 const api=runInNewContext(`(${fn('api')})`,context),old=api('/api/deals/1',{method:'PATCH',body:{owner_id:2}});assert.equal(context.pipelineLiveRevision,1);assert.equal(writes.pending('1:1'),1);
 state.user={id:2,companyId:2};assert.equal(writes.pending('2:2'),0);const current=api('/api/deals/2',{method:'PATCH',body:{owner_id:3}});assert.equal(context.pipelineLiveRevision,2);finish[0]({id:1});await old;assert.equal(writes.pending('2:2'),1);assert.equal(context.pipelineLiveRevision,2,'The old scope completion cannot invalidate the new company');finish[1]({id:2});await current;assert.equal(writes.pending('2:2'),0);assert.equal(context.pipelineLiveRevision,3);
});
function subject(){
 const calls=[],success=[],failure=[],context={state:{user:{id:1,companyId:1},view:'pipeline',pipeline:{deals:[deal(1,10),deal(2,5)],stages:[{id:10},{id:11}]}},pipelineLivePending:false,pipelineLiveRevision:0,pipelineRenderVersion:1,pipelineLiveKey:'',pipelineOrderVersion:'',pipelineFilter:{status:'open'},scope:'companyA:user1:session1',path:'/api/pipeline?pipeline_id=1&status=open&include=workspace',pipelineWrites:createScopedWrites(),pipelineSelected:new Set([1,2]),document:{hidden:false,body:{classList:{contains:()=>false}},querySelector:()=>null},navigator:{onLine:true},AbortController,URLSearchParams,sortInboundActivity,mergeInboundOrder,reconciles:0,reloads:0,schedulePipelineLive(){},pipelinePolling:{success:changed=>success.push(changed),failure:error=>failure.push(error)}};
 context.pipelineWriteScope=()=>context.scope;context.pipelineLiveContext=()=>context.scope+':'+context.path;context.pipelineReadPath=()=>context.path;
 context.reconcilePipelineOrder=()=>context.reconciles++;context.renderPipeline=async options=>{assert.equal(options.preserve,true);assert.equal(options.fresh,true,'A changed batch/archive cursor must never accept an older cached full collection');context.reloads++;context.pipelineLiveRevision++;context.pipelineRenderVersion++;};
 context.api=async(path,options)=>{calls.push({path,options});return context.result;};
 const refresh=runInNewContext(`(async ${fn('refreshPipelineLive')})`,context);return {context,calls,success,failure,refresh};
}
test('live contact or owner metadata hydrates only its changed card and preserves received order and selection',async()=>{
 const s=subject(),previous={...deal(1,10),record_version:'before',owner_name:'Responsável anterior',contact_name:'Nome anterior'},other={...deal(2,5),record_version:'unchanged'};
 s.context.state.pipeline.deals=[previous,other];
 const fresh={...previous,record_version:'after',owner_name:'Nova gestora',contact_name:'Nome atualizado'};
 s.context.api=async path=>{s.calls.push(path);return path.startsWith('/api/deals/')?fresh:{order_version:'metadata-change',order:[row(fresh),row(other)]};};
 await s.refresh();assert.equal(s.calls.length,2);assert.equal(s.calls[1],'/api/deals/1');assert.equal(s.context.reloads,0);assert.equal(s.context.state.pipeline.deals[0].owner_name,'Nova gestora');assert.equal(s.context.state.pipeline.deals[0].contact_name,'Nome atualizado');assert.deepEqual(s.context.state.pipeline.deals.map(item=>item.id),[1,2]);assert.deepEqual([...s.context.pipelineSelected],[1,2]);
});
test('live promotion uses only lightweight order reads and unchanged cursors do not rebuild the UI',async()=>{
 const s=subject();s.context.result={order_version:'inbound1',order:[row(deal(2,20)),row(deal(1,10))]};await s.refresh();assert.deepEqual(s.context.state.pipeline.deals.map(item=>item.id),[2,1]);assert.equal(s.context.reconciles,1);assert.equal(s.context.reloads,0);assert.deepEqual([...s.context.pipelineSelected],[1,2],'Incoming activity for the same business preserves bulk selection');assert.equal(s.calls.length,1);assert.match(s.calls[0].path,/order_only=1/);assert.equal(s.calls[0].options.fresh,true);
 s.context.result={order_version:'inbound1',order:null};await s.refresh();assert.equal(s.context.reconciles,1);assert.match(s.calls[1].path,/order_version=inbound1/);assert.deepEqual(s.success,[true,false]);
});
test('late polls cannot paint another company/user/filter/view or interrupt a drag or bulk action',async()=>{
 for(const invalidate of [c=>c.scope='companyB:user1:session2',c=>c.scope='companyA:user2:session1',c=>c.path+='&start=2026-11-01&end=2026-11-02',c=>c.state.view='contacts',c=>c.document.hidden=true,c=>c.pipelineLiveRevision++,c=>c.pipelineRenderVersion++,c=>c.document.body.classList.contains=()=>true,c=>c.document.querySelector=()=>({dataset:{busy:true}})]){
  const s=subject();let finish;s.context.api=()=>new Promise(resolve=>finish=resolve);const pending=s.refresh();invalidate(s.context);finish({order_version:'old',order:[row(deal(2,99)),row(deal(1,10))]});await pending;assert.deepEqual(s.context.state.pipeline.deals.map(item=>item.id),[1,2]);assert.equal(s.context.reconciles,0);assert.equal(s.context.pipelineOrderVersion,'');
 }
});
test('an old company poll and write do not block the new company poll or clear its cursor',async()=>{
 const s=subject(),endWrite=s.context.pipelineWrites.start('oldCompany:user:session0');let oldFinish,newFinish;
 s.context.api=()=>new Promise(resolve=>oldFinish=resolve);const old=s.refresh();s.context.scope='newCompany:user:session1';s.context.api=()=>new Promise(resolve=>newFinish=resolve);const next=s.refresh();assert.equal(typeof newFinish,'function');endWrite();newFinish({order_version:'new',order:null});await next;oldFinish({order_version:'old',order:[row(deal(2,99))]});await old;assert.equal(s.context.pipelineOrderVersion,'new');assert.equal(s.context.state.pipeline.deals.length,2);
});
test('local writes pause polling and invalidate a poll that started before the edit',async()=>{
 const s=subject(),finish=s.context.pipelineWrites.start(s.context.scope);await s.refresh();assert.equal(s.calls.length,0);finish();let receive;s.context.api=()=>new Promise(resolve=>receive=resolve);const pending=s.refresh();s.context.pipelineLiveRevision++;receive({order_version:'beforeEdit',order:[row(deal(2,99))]});await pending;assert.equal(s.context.reconciles,0);
});
test('batch and archived changes use one preserved refresh and retain the accepted cursor',async()=>{
 for(const archived of [false,true]){const s=subject();s.context.pipelineFilter.status=archived?'deleted':'open';s.context.result={order_version:'batch',order:archived?[{...row(deal(1,30)),deleted_archive_id:1},{...row(deal(1,30)),deleted_archive_id:2}]:Array.from({length:8},(_,i)=>row(deal(i+10,50-i)))};await s.refresh();assert.equal(s.context.reloads,1);assert.equal(s.calls.length,1);assert.equal(s.context.pipelineOrderVersion,'batch');s.context.result={order_version:'batch',order:null};await s.refresh();assert.equal(s.context.reloads,1);}
});
test('new cards hydrate once while existing cards only merge sparse received fields',async()=>{
 const s=subject();s.context.api=async path=>{s.calls.push(path);return path.startsWith('/api/deals/')?{...deal(3,30),title:'Hydrated'}:{order_version:'newCard',order:[row(deal(3,30)),row(deal(1,10)),row(deal(2,5))]};};await s.refresh();assert.deepEqual(s.calls.map(path=>path.split('?')[0]),['/api/pipeline','/api/deals/3']);assert.equal(s.context.state.pipeline.deals[0].title,'Hydrated');assert.equal(s.context.reloads,0);
});
test('a reused business PK hydrates its new contact or UUID instead of retaining the previous card identity',async()=>{
 for(const identity of [{contact_id:9,workflow_uuid:'replacement'},{contact_id:1,workflow_uuid:'new-business-for-same-contact'}]){const s=subject(),replacement={...deal(1,10),...identity,title:'New entity'};s.context.api=async path=>{s.calls.push(path);return path.startsWith('/api/deals/')?replacement:{order_version:'recreated',order:[row(replacement),row(deal(2,5))]};};await s.refresh();assert.equal(s.context.state.pipeline.deals[0].title,'New entity');assert.equal(s.context.state.pipeline.deals[0].workflow_uuid,identity.workflow_uuid);assert.equal(s.context.state.pipeline.deals[0].contact_id,identity.contact_id);assert.deepEqual([...s.context.pipelineSelected],[2],'Bulk selection cannot transfer to a replacement business');assert.equal(s.calls.length,2);}
});
test('a business replaced again while hydrating cannot mix two identities',async()=>{
 const s=subject(),replacement={...deal(1,10),workflow_uuid:'replacement'};s.context.api=async path=>path.startsWith('/api/deals/')?{...replacement,workflow_uuid:'replaced-again'}:{order_version:'recreated',order:[row(replacement),row(deal(2,5))]};await s.refresh();assert.equal(s.context.state.pipeline.deals[0].workflow_uuid,'business-1');assert.equal(s.context.pipelineOrderVersion,'');assert.equal(s.context.reconciles,0);
});
test('archived pagination bypasses id-keyed reconciliation with a preserved local render',async()=>{
 let options;const reconcile=runInNewContext(`(${fn('reconcilePipelineOrder')})`,{pipelineFilter:{status:'deleted'},renderPipeline:async value=>{options=value;},toast(){}});reconcile();await Promise.resolve();assert.equal(options.reuse,true);assert.equal(options.preserve,true);
});
