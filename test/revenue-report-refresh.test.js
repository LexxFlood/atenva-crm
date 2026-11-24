import test from 'node:test';
import assert from 'node:assert/strict';
import {bindRevenueInsightBlocks} from '../public/assets/insights-revenue.js';

const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const data=(revenue=10000)=>({range:{start:'2026-11-01',end:'2026-11-24',pipeline:7,pipeline_name:'Comercial',currency:'BRL'},overview:{revenue_cents:revenue,sales:1,conversations:2,tracked_rate:50,average_ticket_cents:revenue,conversion_rate:50,qualified_leads:1,schedules:0,proposals:1},quality:{untracked:1,session_match_rate:null,export_health:{succeeded:0,pending:0},alerts:[]},sources:[],stage_transitions:[],team:[],notes:[]});
function fixture({hidden=false}={}){
 const requests=[],events=[],state={session:'current'},session=state.session;
 const nodes=['revenue-summary','revenue-sources'].map(id=>{
  const block={hidden,dataset:{presentationKind:id==='revenue-summary'?'mixed':'distribution'},presentationModel:null},writes=[];
  return {dataset:{revenueContent:id},block,writes,markup:'Inicial',get innerHTML(){return this.markup;},set innerHTML(value){this.markup=String(value);writes.push(this.markup);},closest:selector=>selector==='[data-insights-block]'?block:null};
 });
 const root=new EventTarget();root.isConnected=true;root.querySelectorAll=selector=>selector==='[data-revenue-content]'?nodes:[];root.addEventListener('presentation-model-updated',event=>events.push(event.type));
 const options={root,api:(path,requestOptions)=>{const response=deferred();requests.push({path,options:requestOptions,...response});return response.promise;},permissions:{view:true},isCurrent:()=>state.session===session,initialRange:{start:'2026-11-01',end:'2026-11-24',pipeline:7}};
 const controller=bindRevenueInsightBlocks(options);
 return {root,nodes,state,requests,events,options,controller};
}
const revenueModel=f=>f.nodes[0].block.presentationModel.rows[0].values[0];

test('visible optional revenue loads once, then explicit refresh fetches and paints a fresh scoped report',async()=>{
 const f=fixture();assert.equal(f.requests.length,0);f.controller.onVisibilityChange();assert.equal(f.requests.length,1);f.requests[0].resolve(data());await tick();
 assert.equal(revenueModel(f),10000);assert.equal(f.events.length,1);f.controller.onVisibilityChange();await tick();assert.equal(f.requests.length,1);
 const refreshed=f.controller.refresh();assert.equal(f.requests.length,2);assert.equal(f.requests[1].options.fresh,true);const url=new URL('http://fixture'+f.requests[1].path);assert.equal(url.pathname,'/api/revenue/analytics');assert.equal(url.searchParams.get('pipeline'),'7');assert.equal(url.searchParams.get('currency'),'BRL');assert.equal(url.searchParams.get('start'),'2026-11-01');assert.equal(url.searchParams.get('end'),'2026-11-24');
 f.requests[1].resolve(data(25000));await refreshed;assert.equal(revenueModel(f),25000);assert.equal(f.events.length,2);assert.match(f.nodes[0].innerHTML,/250,00/);f.controller.onVisibilityChange();assert.equal(f.requests.length,2);f.controller.destroy();
});

test('hidden optional blocks make no request; refresh invalidates old data for the next visible selection',async()=>{
 const f=fixture({hidden:true});f.controller.onVisibilityChange();await f.controller.refresh();assert.equal(f.requests.length,0);
 f.nodes[0].block.hidden=false;f.controller.onVisibilityChange();assert.equal(f.requests.length,1);f.requests[0].resolve(data());await tick();assert.equal(revenueModel(f),10000);
 f.nodes[0].block.hidden=true;await f.controller.refresh();assert.equal(f.requests.length,1);f.controller.onVisibilityChange();assert.equal(f.requests.length,1);
 f.nodes[1].block.hidden=false;f.controller.onVisibilityChange();assert.equal(f.requests.length,2);assert.equal(f.requests[1].options.fresh,true);f.requests[1].resolve(data(30000));await tick();assert.equal(revenueModel(f),30000);f.controller.destroy();
});

test('late superseded resolutions and rejections neither paint old data nor clear the newer pending request',async()=>{
 for(const outcome of ['resolve','reject'])for(const arrival of ['before-new','after-new']){
  const f=fixture();f.controller.onVisibilityChange();const refreshed=f.controller.refresh();assert.equal(f.requests.length,2);
  if(arrival==='after-new'){f.requests[1].resolve(data(40000));await refreshed;assert.equal(revenueModel(f),40000);}
  if(outcome==='resolve')f.requests[0].resolve(data(999999));else f.requests[0].reject(new Error('Falha de uma leitura antiga'));
  await tick();f.controller.onVisibilityChange();assert.equal(f.requests.length,2,`${outcome}/${arrival}: old finalizer cannot clear new pending or completed data`);
  if(arrival==='before-new'){assert.equal(f.events.length,0);assert.equal(f.nodes[0].innerHTML,'Inicial');assert.equal(f.nodes[0].block.presentationModel,null);f.requests[1].resolve(data(40000));await refreshed;}
  assert.equal(revenueModel(f),40000);assert.equal(f.events.length,1);assert.ok(!f.nodes[0].innerHTML.includes('Falha de uma leitura antiga'));assert.equal(f.nodes[0].writes.length,1);f.controller.destroy();
 }
});

test('destroyed, disconnected and changed-session controllers cannot paint late data or issue another request',async()=>{
 for(const invalidate of [f=>f.controller.destroy(),f=>{f.root.isConnected=false;},f=>{f.state.session='another-session';}])for(const outcome of ['resolve','reject']){
  const f=fixture();f.controller.onVisibilityChange();invalidate(f);if(outcome==='resolve')f.requests[0].resolve(data(999999));else f.requests[0].reject(new Error('Falha de uma sessão encerrada'));await tick();
  assert.equal(f.events.length,0);assert.equal(f.nodes[0].innerHTML,'Inicial');assert.equal(f.nodes[0].block.presentationModel,null);f.controller.onVisibilityChange();await f.controller.refresh();assert.equal(f.requests.length,1);f.controller.destroy();
 }
});

test('a hidden refresh cancels the older load and detached revenue content cannot trigger a request',async()=>{
 const f=fixture();f.controller.onVisibilityChange();f.nodes.forEach(node=>node.block.hidden=true);await f.controller.refresh();assert.equal(f.requests.length,1);f.requests[0].resolve(data(999999));await tick();assert.equal(f.events.length,0);assert.equal(f.nodes[0].innerHTML,'Inicial');
 f.nodes.forEach(node=>node.closest=()=>null);f.controller.onVisibilityChange();await f.controller.refresh();assert.equal(f.requests.length,1);assert.equal(f.nodes[0].block.presentationModel,null);f.controller.destroy();
});

test('replacing a binding ignores the old response and repeated old destruction leaves the new binding active',async()=>{
 const f=fixture();f.controller.onVisibilityChange();const next=bindRevenueInsightBlocks(f.options);next.onVisibilityChange();assert.equal(f.requests.length,2);f.controller.destroy();f.controller.destroy();f.requests[0].resolve(data(999999));await tick();assert.equal(f.events.length,0);
 f.requests[1].resolve(data(50000));await tick();assert.equal(revenueModel(f),50000);assert.equal(f.events.length,1);const refreshed=next.refresh();assert.equal(f.requests.length,3);f.requests[2].resolve(data(60000));await refreshed;assert.equal(revenueModel(f),60000);next.destroy();
});
