import test from 'node:test';
import assert from 'node:assert/strict';
import {mountWhatsAppNumbersAdmin} from '../public/assets/whatsapp-numbers-admin.js';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const clone=value=>structuredClone(value);
// Minimal DOM operations used by the real controller; no request or route logic is mocked here.
function dom(){
 const decode=value=>String(value).replace(/&(?:amp|lt|gt|quot|#39);/g,text=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&#39;':"'"}[text]));
 function node(tag='div',attributes={}){
  const events=new Map(),el={tag,attributes,parent:null,children:[],dataset:Object.fromEntries(Object.entries(attributes).filter(([key])=>key.startsWith('data-')).map(([key,value])=>[key.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase()),value])),disabled:Object.hasOwn(attributes,'disabled'),hidden:Object.hasOwn(attributes,'hidden'),inert:false,
   append(child){child.parent=this;this.children.push(child);},setAttribute(key,value){this.attributes[key]=String(value);},getAttribute(key){return this.attributes[key];},
   querySelectorAll(selector){return this.children.flatMap(child=>[...(matches(child,selector)?[child]:[]),...child.querySelectorAll(selector)]);},querySelector(selector){return this.querySelectorAll(selector)[0]||null;},
   addEventListener(type,handler){events.set(type,[...(events.get(type)||[]),handler]);},async dispatch(type){const event={currentTarget:this,target:this,preventDefault(){}};for(const handler of events.get(type)||[])await handler(event);await this['on'+type]?.(event);await tick();},
   setCustomValidity(text){this.validityMessage=text;},reportValidity(){this.reported=true;},remove(){if(this.parent){this.parent.children.splice(this.parent.children.indexOf(this),1);this.parent=null;}},replaceWith(next){const parent=this.parent,index=parent.children.indexOf(this);parent.children[index]=next;next.parent=parent;this.parent=null;}};
  el.classList={toggle(name,enabled){const values=new Set((el.attributes.class||'').split(' '));if(enabled)values.add(name);else values.delete(name);el.attributes.class=[...values].join(' ');}};
  Object.defineProperties(el,{isConnected:{get(){return this===document.head||this===root||Boolean(this.parent?.isConnected);}},textContent:{get(){return this.text??this.children.map(child=>child.textContent).join('');},set(value){this.text=String(value);this.children=[];}},value:{get(){if(this.tag==='select'){const options=this.querySelectorAll('option');return options.find(option=>option.attributes.selected!==undefined)?.attributes.value??options[0]?.attributes.value??'';}return this.attributes.value||'';},set(value){if(this.tag==='select')this.querySelectorAll('option').forEach(option=>{if(option.attributes.value===String(value))option.attributes.selected='';else delete option.attributes.selected;});else this.attributes.value=String(value);}},innerHTML:{get(){return this.markup||'';},set(value){this.text=undefined;this.markup=String(value);this.children=[];parse(String(value),this);if(this.tag==='template')this.content={firstElementChild:this.children[0]};}}});
  return el;
 }
 function matches(el,selector){const attr=selector.match(/\[([^\]]+)\]/)?.[1],tag=selector.match(/^[\w-]+/)?.[0],cls=selector.match(/\.([\w-]+)/)?.[1];return (!tag||tag===el.tag)&&(!attr||Object.hasOwn(el.attributes,attr))&&(!cls||(el.attributes.class||'').split(' ').includes(cls));}
 function parse(html,parent){let current=parent;for(const token of html.matchAll(/<(\/?)\s*([\w-]+)([^>]*)>|([^<]+)/g)){if(token[4]){const text=node('#text');text.text=decode(token[4]);current.append(text);continue;}if(token[1]){current=current.parent||parent;continue;}const attrs=Object.fromEntries([...token[3].matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(([,key,value])=>[key,decode(value||'')])),child=node(token[2],attrs);current.append(child);if(!['input','link','br','img'].includes(child.tag))current=child;}}
 const document={head:null,createElement:tag=>node(tag),querySelector(selector){return this.head.querySelector(selector)||root.querySelector(selector);}};document.head=node('head');const root=node();root.ownerDocument=document;
 return {root,document};
}
function data(){return {numbers:[{phone_number_id:'111',display_phone_number:'+55 11 1000-0001',verified_name:'Vendas <Leste>',connected:true,active:true,route:null,route_state:'default'},{phone_number_id:'222',display_phone_number:'+55 11 1000-0002',verified_name:'Segunda equipe',connected:true,active:false,route:{pipeline_id:20,stage_id:201},route_state:'configured'}],pipelines:[{id:10,name:'Comercial & entradas',stages:[{id:101,name:'Entrada inicial'},{id:102,name:'Qualificação'}]},{id:20,name:'Parcerias',stages:[{id:201,name:'Recepção'},{id:202,name:'Em análise'}]}]};}
function fixture({canManage=true,canConnect=true,initial=data()}={}){
 const {root,document}=dom(),calls=[],reads=[],writes=[];let active=true;
 const api=(path,options={})=>{calls.push({path,options});const pending=deferred();if(options.method)writes.push({path,options,pending});else reads.push({path,options,pending});return pending.promise;};
 const controller=mountWhatsAppNumbersAdmin(root,{api,document,isCurrent:()=>active,canManage,canConnect,icon:()=>'',openModal(){},closeModals(){}});
 const card=phone=>root.querySelectorAll('[data-whatsapp-phone]').find(node=>node.dataset.whatsappPhone===phone);
 return {root,document,calls,reads,writes,controller,card,invalidate(){active=false;},async ready(){reads[0].pending.resolve(clone(initial));await tick();},async choose(phone,pipelineId,stageId){const row=card(phone),pipeline=row.querySelector('[data-whatsapp-pipeline]');pipeline.value=String(pipelineId);await pipeline.dispatch('change');if(stageId){const stage=row.querySelector('[data-whatsapp-stage]');stage.value=String(stageId);await stage.dispatch('change');}}};
}

test('the real number controller loads locally, escapes labels and selects the first stage only after a pipeline change',async()=>{
 const f=fixture();assert.equal(f.calls.length,1);assert.equal(f.reads[0].path,'/api/administration/whatsapp');assert.match(f.root.innerHTML,/Carregando/);await f.ready();assert.match(f.root.innerHTML,/Vendas &lt;Leste&gt;/);assert.equal(f.root.querySelectorAll('script').length,0);const first=f.card('111');assert.equal(first.querySelector('[data-whatsapp-pipeline]').value,'');assert.equal(first.querySelector('[data-whatsapp-stage]').disabled,true);await f.choose('111',10);assert.equal(first.querySelector('[data-whatsapp-stage]').value,'101');assert.equal(f.writes.length,0);
});

test('each destination saves once without an extra GET or replacing another number draft',async()=>{
 const f=fixture();await f.ready();await f.choose('111',10,102);await f.choose('222',20,202);const second=f.card('222');await f.card('111').querySelector('[data-whatsapp-route-form]').dispatch('submit');await f.card('111').querySelector('[data-whatsapp-route-form]').dispatch('submit');assert.equal(f.writes.length,1);assert.deepEqual(f.writes[0].options.body,{pipeline_id:10,stage_id:102});const next=data();Object.assign(next.numbers[0],{route_state:'configured',route:{pipeline_id:10,stage_id:102}});f.writes[0].pending.resolve(next);await tick();assert.equal(f.reads.length,1);assert.equal(f.card('222'),second);assert.equal(second.querySelector('[data-whatsapp-stage]').value,'202');assert.match(f.card('111').querySelector('[data-whatsapp-route-message]').textContent,/Destino salvo/);
 await f.card('111').querySelector('[data-whatsapp-default]').dispatch('click');assert.deepEqual(f.writes[1].options.body,{pipeline_id:null,stage_id:null});f.writes[1].pending.resolve(data());await tick();assert.equal(f.card('111').querySelector('[data-whatsapp-pipeline]').value,'');assert.equal(f.card('222'),second);
});

test('concurrent route acknowledgements merge only their own persisted number',async()=>{
 const f=fixture();await f.ready();await f.choose('111',10,102);await f.choose('222',20,202);await f.card('111').querySelector('[data-whatsapp-route-form]').dispatch('submit');await f.card('222').querySelector('[data-whatsapp-route-form]').dispatch('submit');assert.equal(f.writes.length,2);const a=data(),b=data();a.numbers[0]={...a.numbers[0],route_state:'configured',route:{pipeline_id:10,stage_id:102}};b.numbers[1]={...b.numbers[1],route:{pipeline_id:20,stage_id:202}};f.writes[1].pending.resolve(b);await tick();f.writes[0].pending.resolve(a);await tick();await f.card('222').querySelector('[data-whatsapp-default]').dispatch('click');assert.equal(f.writes.length,3,'a stale snapshot for number A must not erase the saved state of B');assert.deepEqual(f.writes[2].options.body,{pipeline_id:null,stage_id:null});f.writes[2].pending.resolve(data());await tick();
});

test('failed reads are retryable and failed saves keep selections without a success message',async()=>{
 const f=fixture();f.reads[0].pending.reject(Error('Sem conexão <rede>'));await tick();assert.match(f.root.innerHTML,/Sem conexão &lt;rede&gt;/);await f.root.querySelector('[data-whatsapp-retry]').dispatch('click');f.reads[1].pending.resolve(data());await tick();await f.choose('111',10,102);await f.card('111').querySelector('[data-whatsapp-route-form]').dispatch('submit');f.writes[0].pending.reject(Error('Etapa indisponível'));await tick();assert.equal(f.card('111').querySelector('[data-whatsapp-stage]').value,'102');assert.equal(f.card('111').querySelector('[data-whatsapp-save]').disabled,false);assert.equal(f.card('111').querySelector('[data-whatsapp-route-message]').getAttribute('role'),'alert');assert.equal(f.reads.length,2);
});

test('obsolete company/navigation responses and read-only handlers cannot mutate the panel',async()=>{
 const stale=fixture();stale.invalidate();const loading=stale.root.innerHTML;stale.reads[0].pending.resolve(data());await tick();assert.equal(stale.root.innerHTML,loading);
 const f=fixture();await f.ready();await f.choose('111',10);await f.card('111').querySelector('[data-whatsapp-route-form]').dispatch('submit');const card=f.card('111');f.invalidate();f.writes[0].pending.resolve(data());await tick();assert.equal(f.card('111'),card);assert.match(card.querySelector('[data-whatsapp-route-message]').textContent,/Salvando/);await card.querySelector('[data-whatsapp-default]').dispatch('click');assert.equal(f.writes.length,1);
 const readonly=fixture({canManage:false,canConnect:false});await readonly.ready();assert.equal(readonly.card('111').querySelector('[data-whatsapp-pipeline]').disabled,true);assert.equal(readonly.root.querySelector('[data-whatsapp-connect]'),null);await readonly.card('222').querySelector('[data-whatsapp-sender]').dispatch('click');await readonly.card('111').querySelector('[data-whatsapp-route-form]').dispatch('submit');assert.equal(readonly.writes.length,0);
});

test('sender selection does not overwrite route drafts and refresh preserves unsaved selections',async()=>{
 const f=fixture();await f.ready();await f.choose('111',10,102);const first=f.card('111');await f.card('222').querySelector('[data-whatsapp-sender]').dispatch('click');assert.equal(f.writes[0].path,'/api/meta/whatsapp/numbers/active');f.writes[0].pending.resolve({});await tick();assert.equal(f.card('111'),first);assert.equal(first.querySelector('[data-whatsapp-stage]').value,'102');assert.equal(f.card('222').querySelector('.whatsapp-number-sender').hidden,false);await f.root.querySelector('[data-whatsapp-refresh]').dispatch('click');assert.equal(f.root.inert,true);f.reads[1].pending.resolve(data());await tick();assert.equal(f.root.inert,false);assert.equal(f.card('111').querySelector('[data-whatsapp-stage]').value,'102');assert.equal(f.card('111').querySelector('[data-whatsapp-save]').disabled,false);
});


test('friendly name saves independently with one request and keeps both destination drafts intact',async()=>{
 const f=fixture();await f.ready();await f.choose('111',10,102);await f.choose('222',20,202);const first=f.card('111'),second=f.card('222'),input=first.querySelector('[data-whatsapp-friendly-name]');input.value='Produtora <Comercial>';
 await first.querySelector('[data-whatsapp-name-form]').dispatch('submit');await first.querySelector('[data-whatsapp-name-form]').dispatch('submit');assert.equal(f.writes.length,1);assert.equal(f.writes[0].path,'/api/administration/whatsapp/numbers/111/name');assert.deepEqual(f.writes[0].options.body,{friendly_name:'Produtora <Comercial>'});assert.equal(input.disabled,true);
 const next=data();next.numbers[0].friendly_name='Produtora <Comercial>';f.writes[0].pending.resolve(next);await tick();assert.equal(input.disabled,false);assert.equal(first.querySelector('[data-whatsapp-number-title]').textContent,'Produtora <Comercial>');assert.match(first.querySelector('[data-whatsapp-number-secondary]').textContent,/55 11 1000-0001/);assert.equal(first.querySelector('[data-whatsapp-stage]').value,'102');assert.equal(second.querySelector('[data-whatsapp-stage]').value,'202');assert.equal(f.writes.length,1);assert.equal(f.reads.length,1);
 await first.querySelector('[data-whatsapp-name-form]').dispatch('submit');assert.equal(f.writes.length,1);
});

test('name failures preserve the typed label for retry, forbid readonly writes and discard late acknowledgements',async()=>{
 const f=fixture();await f.ready();const row=f.card('111'),input=row.querySelector('[data-whatsapp-friendly-name]');input.value='Atendimento';await row.querySelector('[data-whatsapp-name-form]').dispatch('submit');f.writes[0].pending.reject(Error('Conexão indisponível'));await tick();assert.equal(input.value,'Atendimento');assert.equal(input.disabled,false);assert.match(row.querySelector('[data-whatsapp-name-message]').textContent,/Conexão indisponível/);
 await row.querySelector('[data-whatsapp-name-form]').dispatch('submit');const heading=row.querySelector('[data-whatsapp-number-title]').textContent;f.invalidate();const next=data();next.numbers[0].friendly_name='Nome tardio';f.writes[1].pending.resolve(next);await tick();assert.equal(row.querySelector('[data-whatsapp-number-title]').textContent,heading);
 const readonly=fixture({canManage:false});await readonly.ready();const other=readonly.card('111');assert.equal(other.querySelector('[data-whatsapp-friendly-name]').disabled,true);await other.querySelector('[data-whatsapp-name-form]').dispatch('submit');assert.equal(readonly.writes.length,0);
});


test('saving a destination and refreshing never discard an independently unsaved number name',async()=>{
 const f=fixture();await f.ready();const initial=f.card('111'),input=initial.querySelector('[data-whatsapp-friendly-name]');input.value='Rascunho do Comercial';await input.dispatch('input');await f.choose('111',10,102);await initial.querySelector('[data-whatsapp-route-form]').dispatch('submit');const next=data();next.numbers[0].route={pipeline_id:10,stage_id:102};next.numbers[0].route_state='configured';f.writes[0].pending.resolve(next);await tick();const saved=f.card('111');assert.equal(saved.querySelector('[data-whatsapp-friendly-name]').value,'Rascunho do Comercial');assert.match(saved.querySelector('[data-whatsapp-name-message]').textContent,/não salva/);assert.equal(saved.querySelector('[data-whatsapp-stage]').value,'102');
 await f.root.querySelector('[data-whatsapp-refresh]').dispatch('click');f.reads[1].pending.resolve(next);await tick();assert.equal(f.card('111').querySelector('[data-whatsapp-friendly-name]').value,'Rascunho do Comercial');assert.equal(f.writes.length,1);assert.equal(f.writes[0].options.body.friendly_name,undefined);
});
