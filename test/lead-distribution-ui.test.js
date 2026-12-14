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
 const writes=[],toasts=[],fieldset={disabled:false},status={textContent:''},nodes=new Map();let current=true,alive=true;
 const detail=()=>({textContent:'',innerHTML:'',value:'',disabled:false,hidden:false,classList:{toggle(){},add(){},remove(){}}});for(const selector of ['[data-distribution-count]','[data-distribution-summary]','[data-distribution-badge]','[data-distribution-search]','[data-distribution-all]','[data-distribution-clear]','[data-distribution-no-results]','[data-distribution-order]','[data-distribution-example]','[data-distribution-results]','[type=submit]'])nodes.set(selector,detail());
 const form={fields:[['distribution','on'],['seller','7'],['seller','8']],attributes:{},querySelector:()=>fieldset,setAttribute(key,value){this.attributes[key]=value;}};
 const cards=(initial.sellers||[]).filter(person=>person.is_active===undefined||Number(person.is_active)===1).map(person=>{const state=detail(),input={name:'seller',value:String(person.id),get checked(){return form.fields.some(([key,value])=>key==='seller'&&Number(value)===Number(person.id));},set checked(value){form.fields=form.fields.filter(([key,id])=>key!=='seller'||Number(id)!==Number(person.id));if(value)form.fields.push(['seller',String(person.id)]);}};return {hidden:false,dataset:{sellerName:String(person.name).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()},classList:{toggle(){}},querySelector:selector=>selector==='input'?input:state};});
 const section={innerHTML:'',querySelector:selector=>selector==='form'?form:selector==='[data-sales-status]'?status:nodes.get(selector)||null,querySelectorAll:selector=>selector==='[data-distribution-seller]'?cards:selector==='[name=seller]'?cards.map(card=>card.querySelector('input')):[]},host={replaceChildren(node){this.child=node;}};
 const document={createElement:()=>section};
 const FormData=class{constructor(node){this.fields=fieldset.disabled?[]:node.fields;}has(name){return this.fields.some(([key])=>key===name);}getAll(name){return this.fields.filter(([key])=>key===name).map(([,value])=>value);}};
 const render=runInNewContext(source.replace('export function renderSalesAutomation','function renderSalesAutomation')+'\nrenderSalesAutomation',{document,FormData});
 render(host,initial,{api:(path,options)=>{const waiting=deferred();writes.push({path,options,waiting});return waiting.promise;},toast:(...args)=>toasts.push(args),isCurrent:()=>current&&alive,isAlive:()=>alive});
 return {section,host,form,fieldset,status,nodes,cards,writes,toasts,stale(){alive=false;},hide(){current=false;},show(){current=true;},change:target=>form.onchange({target}),accept(index=0,config={}){writes[index].waiting.resolve({config:{...initial.config,...writes[index].options.body,...config},sellers:initial.sellers});},submit:()=>form.onsubmit({preventDefault(){},currentTarget:form})};
}

test('the actual distribution renderer names participants and saves only the shift, without hidden follow-up changes',async()=>{
 const f=fixture();assert.match(f.section.innerHTML,/Alice &amp; Equipe/);assert.match(f.section.innerHTML,/Bruno &lt;plantão&gt;/);assert.match(f.section.innerHTML,/Ativar distribuição automática/);assert.doesNotMatch(f.section.innerHTML,/name="followup"|name="delays"|Criar tarefas/);
 const saving=f.submit();assert.equal(f.fieldset.disabled,true);assert.equal(f.form.attributes['aria-busy'],'true');await f.submit();assert.equal(f.writes.length,1,'Repeated save clicks share one mutation');
 assert.deepEqual(plain(f.writes[0].options),{method:'PUT',body:{distribution_enabled:true,seller_ids:[7,8]}});
 f.accept();await saving;assert.equal(f.fieldset.disabled,false);assert.match(f.status.textContent,/próximos novos leads/);assert.equal(f.toasts.length,1);
});

test('empty selection is validated and failed saves retain the selected shift for a real retry',async()=>{
 const f=fixture();f.form.fields=[['distribution','on']];await f.submit();assert.equal(f.writes.length,0);assert.match(f.status.textContent,/Selecione ao menos um/);
 f.form.fields.push(['seller','8']);const saving=f.submit();f.writes[0].waiting.reject(Error('Conexão indisponível'));await saving;assert.equal(f.fieldset.disabled,false);assert.match(f.status.textContent,/Conexão indisponível/);assert.deepEqual(f.form.fields,[['distribution','on'],['seller','8']]);
 const retry=f.submit();assert.equal(f.writes.length,2);f.accept(1);await retry;
 const empty=fixture({...data,sellers:[]});assert.match(empty.section.innerHTML,/Nenhum atendente ativo/);
});

test('stale session or company cannot submit or paint a late save confirmation',async()=>{
 const f=fixture();const saving=f.submit();f.stale();f.accept();await saving;assert.equal(f.toasts.length,0);assert.equal(f.status.textContent,'Salvando distribuição…');await f.submit();assert.equal(f.writes.length,1);
});

test('the distribution roster summarizes the current shift and shows unsaved edits without altering distribution rules',async()=>{
 const f=fixture();assert.equal(f.nodes.get('[data-distribution-count]').textContent,'2');assert.match(f.nodes.get('[data-distribution-order]').innerHTML,/Alice.*Bruno/);assert.equal(f.nodes.get('[data-distribution-badge]').textContent,'Alterações não salvas');
 f.form.fields=[['seller','8']];f.change();assert.equal(f.nodes.get('[data-distribution-count]').textContent,'1');assert.equal(f.nodes.get('[data-distribution-order]').innerHTML,'<li>Bruno &lt;plantão&gt;</li>');assert.match(f.status.textContent,/não salvas/);
 const saving=f.submit();assert.deepEqual(plain(f.writes[0].options.body),{distribution_enabled:false,seller_ids:[8]});f.accept();await saving;assert.equal(f.nodes.get('[data-distribution-badge]').textContent,'Distribuição pausada');
 const guarded=fixture({...data,sellers:[{id:7,name:'Alice'},{id:8,name:'Inativo',is_active:0},{id:9,name:'Inativo booleano',is_active:false}]});assert.doesNotMatch(guarded.section.innerHTML,/Inativo/);await guarded.submit();assert.equal(guarded.writes.length,0,'Unavailable participants cannot turn an unchanged shift into a write');guarded.form.fields=[['seller','7']];const guardedSaving=guarded.submit();assert.deepEqual(plain(guarded.writes[0].options.body),{distribution_enabled:false,seller_ids:[7]});guarded.writes[0].waiting.resolve({});await guardedSaving;
});

test('an unconfigured shift explains how to activate it and previews the repeating lead sequence without enabling it',()=>{
 const f=fixture({...data,config:{distribution_enabled:false,seller_ids:[]}});f.form.fields=[];f.change();assert.equal(f.nodes.get('[data-distribution-badge]').textContent,'Distribuição pausada');assert.match(f.nodes.get('[data-distribution-summary]').textContent,/Selecione os atendentes.*ative.*Salvar distribuição/);assert.equal(f.nodes.get('[data-distribution-example]').hidden,true);
 f.form.fields=[['seller','7'],['seller','8']];f.change();assert.match(f.nodes.get('[data-distribution-summary]').textContent,/Ative a distribuição e salve/);assert.equal(f.nodes.get('[data-distribution-example]').textContent,'Exemplo do rodízio: lead 1 → Alice & Equipe; lead 2 → Bruno <plantão>; lead 3 → Alice & Equipe; lead 4 → Bruno <plantão>.');assert.equal(f.writes.length,0);
});

test('search only changes visibility, selecting results keeps hidden participants, and saved shifts do not write again',async()=>{
 const f=fixture();f.form.fields=[['distribution','on'],['seller','7']];f.change();await f.submit();assert.equal(f.writes.length,0);assert.equal(f.nodes.get('[type=submit]').disabled,true);
 const search=f.nodes.get('[data-distribution-search]');search.value='Brúno';search.oninput();assert.equal(f.cards[0].hidden,true);assert.equal(f.cards[1].hidden,false);assert.equal(f.nodes.get('[data-distribution-all]').textContent,'Selecionar resultados');f.nodes.get('[data-distribution-all]').onclick();assert.deepEqual(f.form.fields,[['distribution','on'],['seller','7'],['seller','8']]);assert.equal(f.nodes.get('[data-distribution-count]').textContent,'2');
 search.value='Ninguém';search.oninput();assert.equal(f.nodes.get('[data-distribution-no-results]').hidden,false);assert.equal(f.nodes.get('[data-distribution-all]').disabled,true);assert.deepEqual(f.form.fields,[['distribution','on'],['seller','7'],['seller','8']]);
 f.nodes.get('[data-distribution-clear]').onclick();assert.equal(f.nodes.get('[data-distribution-count]').textContent,'0');await f.submit();assert.equal(f.writes.length,0);assert.match(f.status.textContent,/Selecione ao menos um/);
});

test('the order preview follows the existing numeric rotation rather than catalog alphabetical order',()=>{
 const f=fixture({config:{distribution_enabled:true,seller_ids:[17,3]},sellers:[{id:17,name:'Ana'},{id:3,name:'Zélia'}]});f.form.fields=[['distribution','on'],['seller','17'],['seller','3']];f.change();assert.equal(f.nodes.get('[data-distribution-order]').innerHTML,'<li>Zélia</li><li>Ana</li>');assert.equal(f.nodes.get('[data-distribution-badge]').textContent,'Distribuição ativa');
});

test('select-all and direct changes respect the server limit of one hundred participants',()=>{
 const f=fixture({config:{distribution_enabled:true,seller_ids:[1]},sellers:Array.from({length:105},(_,i)=>({id:i+1,name:'Pessoa '+i}))});f.form.fields=[['distribution','on'],['seller','1']];f.change();f.nodes.get('[data-distribution-all]').onclick();assert.equal(f.form.fields.filter(([key])=>key==='seller').length,100);
 const extra=f.cards[100].querySelector('input');extra.checked=true;f.change(extra);assert.equal(extra.checked,false);assert.match(f.status.textContent,/até 100/);assert.equal(f.form.fields.filter(([key])=>key==='seller').length,100);
});

test('a valid save completes while its tab is hidden and controls work on return without a second request',async()=>{
 const f=fixture(),saving=f.submit();f.hide();f.accept();await saving;assert.equal(f.fieldset.disabled,false);assert.equal(f.form.attributes['aria-busy'],'false');assert.equal(f.toasts.length,0);f.show();assert.equal(f.nodes.get('[data-distribution-badge]').textContent,'Distribuição ativa');await f.submit();assert.equal(f.writes.length,1);f.form.fields=[['seller','8']];f.change();const next=f.submit();assert.equal(f.writes.length,2);f.accept(1);await next;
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
