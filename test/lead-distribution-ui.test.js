import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../public/assets/sales-automation.js',import.meta.url),'utf8');
const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const plain=value=>JSON.parse(JSON.stringify(value));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const data={config:{distribution_enabled:true,seller_ids:[7],followup_enabled:true,delays_hours:[24,72]},sellers:[{id:7,name:'Alice & Equipe'},{id:8,name:'Bruno <plantão>'}]};

function fixture(initial=data){
 const writes=[],toasts=[],fieldset={disabled:false},status={textContent:''},nodes=new Map();let current=true;
 const detail=()=>({textContent:'',hidden:false,classList:{toggle(){},add(){},remove(){}}});for(const selector of ['[data-distribution-count]','[data-distribution-summary]','[data-distribution-badge]','[data-distribution-search]','[data-distribution-all]','[data-distribution-clear]','[data-distribution-no-results]'])nodes.set(selector,detail());
 const form={fields:[['distribution','on'],['seller','7'],['seller','8']],attributes:{},querySelector:()=>fieldset,setAttribute(key,value){this.attributes[key]=value;}};
 const section={innerHTML:'',querySelector:selector=>selector==='form'?form:selector==='[data-sales-status]'?status:nodes.get(selector)||null,querySelectorAll:()=>[]},host={replaceChildren(node){this.child=node;}};
 const document={createElement:()=>section};
 const FormData=class{constructor(node){this.fields=fieldset.disabled?[]:node.fields;}has(name){return this.fields.some(([key])=>key===name);}getAll(name){return this.fields.filter(([key])=>key===name).map(([,value])=>value);}};
 const render=runInNewContext(source.replace('export function renderSalesAutomation','function renderSalesAutomation')+'\nrenderSalesAutomation',{document,FormData});
 render(host,initial,{api:(path,options)=>{const waiting=deferred();writes.push({path,options,waiting});return waiting.promise;},toast:(...args)=>toasts.push(args),isCurrent:()=>current});
 return {section,host,form,fieldset,status,nodes,writes,toasts,stale(){current=false;},change:()=>form.onchange(),submit:()=>form.onsubmit({preventDefault(){},currentTarget:form})};
}

test('the actual distribution renderer names participants and saves only the shift, without hidden follow-up changes',async()=>{
 const f=fixture();assert.match(f.section.innerHTML,/Alice &amp; Equipe/);assert.match(f.section.innerHTML,/Bruno &lt;plantão&gt;/);assert.match(f.section.innerHTML,/Ativar distribuição automática/);assert.doesNotMatch(f.section.innerHTML,/name="followup"|name="delays"|Criar tarefas/);
 const saving=f.submit();assert.equal(f.fieldset.disabled,true);assert.equal(f.form.attributes['aria-busy'],'true');await f.submit();assert.equal(f.writes.length,1,'Repeated save clicks share one mutation');
 assert.deepEqual(plain(f.writes[0].options),{method:'PUT',body:{distribution_enabled:true,seller_ids:[7,8]}});
 f.writes[0].waiting.resolve(data);await saving;assert.equal(f.fieldset.disabled,false);assert.match(f.status.textContent,/próximos novos leads/);assert.equal(f.toasts.length,1);
});

test('empty selection is validated and failed saves retain the selected shift for a real retry',async()=>{
 const f=fixture();f.form.fields=[['distribution','on']];await f.submit();assert.equal(f.writes.length,0);assert.match(f.status.textContent,/Selecione ao menos um/);
 f.form.fields.push(['seller','8']);const saving=f.submit();f.writes[0].waiting.reject(Error('Conexão indisponível'));await saving;assert.equal(f.fieldset.disabled,false);assert.match(f.status.textContent,/Conexão indisponível/);assert.deepEqual(f.form.fields,[['distribution','on'],['seller','8']]);
 const retry=f.submit();assert.equal(f.writes.length,2);f.writes[1].waiting.resolve(data);await retry;
 const empty=fixture({...data,sellers:[]});assert.match(empty.section.innerHTML,/Nenhum atendente ativo/);
});

test('stale session or company cannot submit or paint a late save confirmation',async()=>{
 const f=fixture();const saving=f.submit();f.stale();f.writes[0].waiting.resolve(data);await saving;assert.equal(f.toasts.length,0);assert.equal(f.status.textContent,'Salvando…');await f.submit();assert.equal(f.writes.length,1);
});

test('the distribution roster summarizes the current shift and shows unsaved edits without altering distribution rules',async()=>{
 const f=fixture();assert.equal(f.nodes.get('[data-distribution-count]').textContent,'2 de 2');assert.match(f.nodes.get('[data-distribution-summary]').textContent,/Alice.*Bruno/);assert.equal(f.nodes.get('[data-distribution-badge]').textContent,'Alterações pendentes');
 f.form.fields=[['seller','8']];f.change();assert.equal(f.nodes.get('[data-distribution-count]').textContent,'1 de 2');assert.equal(f.nodes.get('[data-distribution-summary]').textContent,'Bruno <plantão>');assert.match(f.status.textContent,/não salvas/);
 const saving=f.submit();assert.deepEqual(plain(f.writes[0].options.body),{distribution_enabled:false,seller_ids:[8]});f.writes[0].waiting.resolve(data);await saving;assert.equal(f.nodes.get('[data-distribution-badge]').textContent,'Distribuição pausada');
 const guarded=fixture({...data,sellers:[{id:7,name:'Alice'},{id:8,name:'Inativo',is_active:0},{id:9,name:'Inativo booleano',is_active:false}]});assert.doesNotMatch(guarded.section.innerHTML,/Inativo/);const guardedSaving=guarded.submit();assert.deepEqual(plain(guarded.writes[0].options.body),{distribution_enabled:true,seller_ids:[7]});guarded.writes[0].waiting.resolve({});await guardedSaving;
});

function hub({allowed=true,tab='relationships'}={}){
 const nodes=new Map(),buttons=new Map(),requests=[],renders=[],tabs=['relationships','campaigns','distribution','pipelines','outcomes','chatbots'];let current=true;
 const node=()=>({isConnected:true,hidden:false,innerHTML:'',querySelector:selector=>selector==='[data-retry-distribution]'?retry:null});
 const retry={};for(const id of ['view-relationships','view-campaigns','view-lead-distribution','view-pipeline-automations','view-outcome-automations','view-chatbots'])nodes.set('#'+id,node());
 for(const value of tabs)buttons.set(value,{dataset:{automationTab:value},classList:{toggle(){}},setAttribute(){},addEventListener(_name,fn){this.click=fn;}});
 const host={innerHTML:'',querySelector:selector=>nodes.get(selector),querySelectorAll:()=>[...buttons.values()]};
 const state={view:'automations',automationTab:tab,user:{id:1,companyId:1}};
 const context={chatbotsWorkspaceController:null,state,document:{querySelector:()=>host},canUse:()=>allowed,escapeHtml:escape,toast(){},renderRelationships:async()=>{},renderCampaigns:async()=>{},renderPipelineAutomations:async()=>{},renderOutcomeAutomations:async()=>{},lazyWorkspaceContext:()=>({isCurrent:()=>current,toast(){},api:path=>{const waiting=deferred();requests.push({path,waiting});return waiting.promise;}}),loadModule:async()=>({renderSalesAutomation:(...args)=>renders.push(args)})};
 const start=app.indexOf('async function renderAutomations(){'),end=app.indexOf('\n}',start)+2;
 const render=runInNewContext(app.slice(start,end).replaceAll('import(','loadModule(')+'\nrenderAutomations',context);
 return {render,state,requests,renders,buttons,nodes,host,retry,stale(){current=false;}};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('the actual hub gives distribution its own lazy tab and keeps a late catalog usable after switching tabs',async()=>{
 const f=hub();await f.render();assert.equal(f.requests.length,0);assert.match(f.host.innerHTML,/data-automation-tab="distribution"/);
 const opening=f.buttons.get('distribution').click();await tick();assert.equal(f.requests.length,1);assert.equal(f.requests[0].path,'/api/sales-automation');
 await f.buttons.get('campaigns').click();f.requests[0].waiting.resolve(data);await opening;
 assert.equal(f.renders.length,1,'A valid response can finish mounting its hidden tab without being lost');assert.equal(f.renders[0][2].isCurrent(),false);await f.buttons.get('distribution').click();assert.equal(f.renders[0][2].isCurrent(),true);assert.equal(f.requests.length,1);
 const denied=hub({allowed:false,tab:'distribution'});await denied.render();assert.equal(denied.requests.length,0);assert.match(denied.nodes.get('#view-lead-distribution').innerHTML,/Solicite ao administrador/);
});

test('catalog failures offer retry and stale navigation cannot mount a distribution control',async()=>{
 const f=hub({tab:'distribution'}),opening=f.render();await tick();f.requests[0].waiting.reject(Error('Catálogo indisponível'));await opening;assert.match(f.nodes.get('#view-lead-distribution').innerHTML,/Tentar novamente/);f.retry.onclick();await tick();assert.equal(f.requests.length,2);f.stale();f.requests[1].waiting.resolve(data);await tick();assert.equal(f.renders.length,0);
});
