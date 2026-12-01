import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';
import {canAccessAgentKnowledge,isAgentKnowledgeView} from '../public/assets/agent-knowledge-access-policy.js';
const source=readFileSync(new URL('../public/relationships.js',import.meta.url),'utf8');
const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const contextSource=app.slice(app.indexOf('function lazyWorkspaceContext(')).split('\n')[0];
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const plain=value=>JSON.parse(JSON.stringify(value));
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function dom(){
 const fixed=new Map();let checkboxes=[],modalForm=null;
 function node(selector='',tag='div'){
  const attrs={},dataset={};const match=selector.match(/^\[([\w-]+)\]$/);if(match){attrs[match[1]]='';if(match[1].startsWith('data-'))dataset[match[1].slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]='';}
  let html='';const classes=new Set();return{selector,tagName:tag.toUpperCase(),isConnected:true,hidden:false,disabled:false,checked:false,value:'',textContent:'',attributes:attrs,dataset,classList:{add:name=>classes.add(name),remove:name=>classes.delete(name),contains:name=>classes.has(name),toggle(name,yes){if(yes)classes.add(name);else classes.delete(name);}},setAttribute(name,value){attrs[name]=String(value);},removeAttribute(name){delete attrs[name];},matches(value){return value===selector;},closest(value){return value==='button'&&tag==='button'?this:null;},focus(){},contains:()=>true,
   get innerHTML(){return html;},set innerHTML(value){html=String(value);if(selector==='[data-base-customer-list]')checkboxes=[...html.matchAll(/data-base-select="(\d+)"/g)].map(([,id])=>{const item=node('[data-base-select]','input');item.dataset.baseSelect=id;return item;});if(selector==='#detail-modal-content')modalForm=buildForm(html);},
   querySelector(value){if(selector==='#view-relationships'&&value==='.base-activations')return html.includes('class="base-activations"')?fixedNode(value):null;if(selector==='#detail-modal-content'&&value==='form')return modalForm;return fixedNode(value);},querySelectorAll(value){if(value==='[data-base-select]')return checkboxes;if(value==='[data-create-selection-cadence]')return[fixedNode(value,'button')];if(value==='[data-activation-purpose]')return['repurchase','loyalty','referral'].map(id=>{const item=node(value,'button');item.dataset.activationPurpose=id;return item;});return[];},insertAdjacentHTML(_position,value){html+=String(value);}};
 }
 function fixedNode(selector,tag){if(!fixed.has(selector))fixed.set(selector,node(selector,tag||(/button|create-selection|clear-base|enroll-base|relationship-page|cadence|retry/.test(selector)?'button':'div')));return fixed.get(selector);}
 function buildForm(html){
  const fields={name:{value:html.match(/name="name"[^>]*value="([^"]*)"/)?.[1]||''},description:{value:html.match(/name="description"[^>]*>(.*?)<\/textarea>/s)?.[1]||''},stop_on_reply:{checked:true},stop_on_outcome:{checked:true}};
  const rows=html.split('<div class="cadence-step" data-cadence-step>').slice(1).map(part=>{
   const controls={delay:{value:part.match(/name="delay"[^>]*value="([^"]*)"/)?.[1]||'0'},unit:{value:part.includes('value="1" selected')?'1':'24'},action:{value:part.includes('value="task" selected')?'task':'whatsapp'},message:{value:part.match(/name="message"[^>]*>(.*?)<\/textarea>/s)?.[1]||''},template_id:{value:''},task_title:{value:part.match(/name="task_title"[^>]*value="([^"]*)"/)?.[1]||''}};
   return{querySelector(selector){return controls[selector.match(/name=([^\]]+)/)[1]];},controls};
  });
  const fieldset=node('fieldset'),status=node('[data-cadence-result]'),review=node('[data-cadence-review]'),buttons=['close','review','submit'].map(key=>node(key,'button'));
  return{elements:fields,isConnected:true,rows,fieldset,status,buttons,querySelector(selector){return selector==='fieldset'?fieldset:selector==='[data-cadence-result]'?status:selector==='[data-cadence-review]'?review:fixedNode(selector);},querySelectorAll(selector){return selector==='[data-cadence-step]'?rows:selector==='.modal-actions button'?buttons:[];}};
 }
 const root=fixedNode('#view-relationships'),modal=fixedNode('#detail-modal'),modalHost=fixedNode('#detail-modal-content');modal.hidden=true;
 return{root,modal,modalHost,fixedNode,get form(){return modalForm;},get checkboxes(){return checkboxes;},document:{querySelector:selector=>selector==='#view-relationships'?root:selector==='#detail-modal-content'?modalHost:selector==='#detail-modal'?modal:null}};
}
const contacts=[{id:1,name:'Cliente A',display_name:'Cliente A',selection_token:'token-a',source_label:'WhatsApp',destination:'Clientes · Ativo',relationship_segment:'cliente_ativo'},{id:2,name:'Cliente B',display_name:'Cliente B',selection_token:'token-b',source_label:'Site',destination:'Clientes · Retorno',relationship_segment:'em_risco'}];
function fixture({allowed=true}={}){
 const view=dom(),reads=[],writes=[],toasts=[],timers=new Map();let timerId=0;
 const ctx={canAccessAgentKnowledge,isAgentKnowledgeView,state:{view:'automations',automationTab:'relationships',user:{id:9,companyId:1,role:allowed?'manager':'agent',permissions:{}},relationshipSelected:new Set(),relationshipFilter:'all'},csrfToken:'first-session',navigationToken:1,scope:'company-one',document:view.document,URLSearchParams,crypto:webcrypto,escapeHtml:escape,icon:()=>'<svg></svg>',money:String,relativeTime:()=> 'há pouco',initials:name=>name.slice(0,2),canUse:()=>allowed,openModal:()=>{view.modal.hidden=false;},closeModals:()=>{view.modal.hidden=true;},toast:(...args)=>toasts.push(args),setLoading(){view.root.innerHTML='Carregando';},setTimeout:(fn)=>{timers.set(++timerId,fn);return timerId;},clearTimeout:id=>timers.delete(id),scopedPreference:key=>`${ctx.scope}:${key}:${ctx.state.user?.id}`};
 ctx.api=async(path,options={})=>{if(options.method){const waiting=deferred();writes.push({path,options,waiting});return waiting.promise;}reads.push({path,options});if(ctx.read){const custom=ctx.read(path);if(custom!==undefined)return custom;}if(path==='/api/message-templates')return[{id:1,display_name:'Modelo Meta aprovado',status:'approved',source:'meta'},{id:2,display_name:'Modelo local oculto',status:'approved',source:'local'}];const url=new URL('http://local'+path),offset=Number(url.searchParams.get('offset')||0),q=url.searchParams.get('q')||'',filtered=q?contacts.filter(item=>item.name.includes(q)):contacts;return{overview:{contacts:filtered.slice(offset,offset+1),summary:{total:filtered.length,cliente_ativo:1,em_risco:1,inativo:0},offset,limit:1,total:filtered.length},cadences:[],pipelines:[{id:10,name:'Base de clientes',customer_count:2}],capabilities:{can_manage:allowed}};};
 const capture=runInNewContext(contextSource+'\nlazyWorkspaceContext',ctx);
 const factory=runInNewContext(source.replace('export function createRelationshipModule','function createRelationshipModule')+'\ncreateRelationshipModule',ctx);
 const module=factory({...ctx,captureContext:()=>capture('automations')});
 const button=attributes=>{const node=view.fixedNode('button-'+JSON.stringify(attributes),'button');Object.assign(node.dataset,attributes.dataset||{});node.hasAttribute=name=>Boolean(attributes[name]);return node;};
 const click=async attributes=>{view.root.onclick({target:button(attributes)});await tick();};
 const select=async id=>{const input=view.checkboxes.find(item=>Number(item.dataset.baseSelect)===id);assert.ok(input);input.checked=true;view.root.onchange({target:input});await tick();};
 const open=()=>click({'data-create-selection-cadence':true});
 return{ctx,view,module,reads,writes,toasts,click,select,open,async timers(){for(const fn of timers.values())fn();timers.clear();await tick();}};
}

test('the actual renderer preserves manual customer selection across pages, pipeline filters and search without acquisition-wide selection',async()=>{
 const f=fixture();await f.module.renderRelationships();await f.select(1);assert.deepEqual([...f.ctx.state.relationshipSelected],[1]);await f.click({dataset:{relationshipPage:'next'}});await f.select(2);assert.deepEqual([...f.ctx.state.relationshipSelected],[1,2]);assert.deepEqual([...f.ctx.state.relationshipSelected],[1,2]);assert.doesNotMatch(f.view.root.innerHTML,/data-base-selected-summary|data-base-selected-list|data-activation-purpose|data-base-segment/);assert.doesNotMatch(f.view.fixedNode('[data-base-customer-list]').innerHTML,/<th>Relacionamento<\/th>/);
 f.ctx.state.relationshipFilter='inativo';const filter=f.view.fixedNode('[data-base-pipeline]');filter.value='10';f.view.root.onchange({target:filter});await tick();assert.deepEqual([...f.ctx.state.relationshipSelected],[1,2]);assert.ok(f.reads.some(read=>read.path.includes('pipeline_id=10')));assert.equal(new URL('http://fixture'+f.reads.at(-1).path).searchParams.get('segment'),'all');
 const search=f.view.fixedNode('[data-base-search]');search.value='Cliente B';f.view.root.oninput({target:search});await f.timers();assert.deepEqual([...f.ctx.state.relationshipSelected],[1,2]);assert.match(f.reads.at(-1).path,/q=Cliente\+B/);assert.equal(f.writes.length,0);
});

test('the actual cadence editor sends one atomic selected-audience request, retains a failed draft and reuses its idempotency key on retry',async()=>{
 const f=fixture();await f.module.renderRelationships();await f.select(1);await f.open();const form=f.view.form;assert.ok(form);assert.match(f.view.modalHost.innerHTML,/Modelo Meta aprovado/);assert.doesNotMatch(f.view.modalHost.innerHTML,/Modelo local oculto/);
 form.elements.name.value='Fidelização específica';form.rows[0].controls.message.value='Olá, {{nome}}.';form.rows[1].controls.task_title.value='Acompanhar retorno';form.oninput();
 const event={preventDefault(){},currentTarget:form},saving=form.onsubmit(event);await form.onsubmit(event);assert.equal(f.writes.length,1);assert.equal(form.fieldset.disabled,true);
 const first=f.writes[0];assert.equal(first.path,'/api/cadences');assert.deepEqual(plain(first.options.body.contact_ids),[1]);assert.deepEqual(plain(first.options.body.contact_tokens),{'1':'token-a'});assert.equal(first.options.body.steps[1].delay_hours,48);assert.equal(first.options.body.steps[1].action_type,'task');assert.ok(first.options.headers['Idempotency-Key']);
 first.waiting.reject(Error('Sem conexão temporariamente'));await saving;assert.equal(form.elements.name.value,'Fidelização específica');assert.equal(form.rows[0].controls.message.value,'Olá, {{nome}}.');assert.equal(form.fieldset.disabled,false);assert.match(form.status.textContent,/Sem conexão/);assert.deepEqual([...f.ctx.state.relationshipSelected],[1]);
 const retry=form.onsubmit(event);assert.equal(f.writes[1].options.headers['Idempotency-Key'],first.options.headers['Idempotency-Key']);assert.deepEqual(plain(f.writes[1].options.body),plain(first.options.body));f.writes[1].waiting.resolve({cadence:{id:8},enrolled:1,skipped:0});await retry;assert.equal(f.ctx.state.relationshipSelected.size,0);assert.equal(f.view.modal.hidden,true);assert.equal(f.toasts.length,1);
});

test('readonly users cannot select or create and stale session, company or navigation responses cannot open a cadence editor',async()=>{
 const readonly=fixture({allowed:false});await readonly.module.renderRelationships();assert.equal(readonly.view.checkboxes[0].disabled,true);await readonly.open();assert.equal(readonly.view.form,null);assert.equal(readonly.writes.length,0);
 for(const change of [f=>f.ctx.csrfToken='another-session',f=>f.ctx.state.user.companyId=2,f=>f.ctx.navigationToken++]){const f=fixture();await f.module.renderRelationships();await f.select(1);const waiting=deferred();f.ctx.read=path=>path==='/api/message-templates'?waiting.promise:undefined;await f.open();change(f);waiting.resolve([]);await tick();assert.equal(f.view.form,null);assert.equal(f.writes.length,0);assert.equal(f.toasts.length,0);}
});
