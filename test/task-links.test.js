import test from 'node:test';
import assert from 'node:assert/strict';
import {bindTaskLinks,taskDealPeople} from '../public/assets/task-links.js';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve};};
const deal={id:41,contact_id:7,title:'Proposta da Acme',contact_name:'Ana',people:[{id:7,name:'Ana',is_primary:true},{id:8,name:'Bárbara',email:'barbara@example.test'}]};
function fixture({values={},api=async()=>deal}={}){
 const document=new EventTarget(),form={elements:Object.fromEntries(['deal_id','contact_id','conversation_id'].map(key=>[key,{value:String(values[key]||'')}]))};let html='',fields=new Map(),current=true;
 const host={ownerDocument:document,isConnected:true,get innerHTML(){return html;},set innerHTML(value){html=value;fields=new Map();for(const [,key] of html.matchAll(/<details data-task-link="([^"]+)"/g)){
  const status={textContent:''},results={innerHTML:''},detail={dataset:{taskLink:key},open:false,contains:target=>target===detail||target?.detail===detail};
  const picker={detail,querySelector:selector=>selector===':scope>small'?status:selector==='[data-task-link-results]'?results:null,querySelectorAll:()=>buttons(key)};
  const input={detail,dataset:{taskLinkSearch:key},value:'',closest:selector=>selector==='.task-link-picker'?picker:null,focus(){document.activeElement=input;},setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end;}};detail.querySelector=selector=>selector==='[data-task-link-search]'?input:null;fields.set(key,{detail,picker,input,status,results});
 }},querySelector(selector){return fields.get(selector.match(/data-task-link="([^"]+)"/)?.[1])?.picker||null;},querySelectorAll:()=>[...fields.values()].map(field=>field.detail)};
 function buttons(key){const field=fields.get(key);return [...field.results.innerHTML.matchAll(/<button[^>]*data-task-link-result="([^"]+)"[^>]*data-task-link-kind="([^"]+)"[^>]*><strong>(.*?)<\/strong>/g)].map(([,id,kind,title])=>{
  const button={detail:field.detail,dataset:{taskLinkResult:id,taskLinkKind:kind},disabled:false,querySelector:()=>({textContent:title}),closest:selector=>selector==='[data-task-link-result]'?button:selector==='.task-link-picker'?field.picker:null};return button;
 });}
 const cleanup=bindTaskLinks({host,form,api,isCurrent:()=>current});
 return {host,form,document,fields:()=>fields,buttons,cleanup,setCurrent:value=>current=value,click:(key,id)=>{const button=buttons(key).find(button=>button.dataset.taskLinkResult===String(id));assert.ok(button,`choice ${key}:${id} is available`);host.onclick({target:button});},input:(key,value)=>{const input=fields.get(key).input;input.value=value;host.oninput({target:input});}};
}

test('business people are unique, primary first, and include older records with no people list',()=>{
 const people=taskDealPeople({...deal,people:[deal.people[1],deal.people[0],deal.people[0]]});assert.deepEqual(people.map(person=>person.id),['7','8']);assert.equal(people[0].is_primary,true);
 assert.deepEqual(taskDealPeople({contact_id:7,contact_name:'Ana'}).map(person=>person.name),['Ana']);
});

test('prefilled business loads both people, preserves a chosen secondary and changes contact without losing the business',async()=>{
 const reads=[],f=fixture({values:{deal_id:41,contact_id:8,conversation_id:23},api:async path=>{reads.push(path);return deal;}});await tick();
 assert.deepEqual(reads,['/api/deals/41']);assert.ok(f.host.innerHTML.indexOf('data-task-link="deal_id"')<f.host.innerHTML.indexOf('data-task-link="contact_id"'));assert.equal(f.form.elements.contact_id.value,'8');assert.equal(f.form.elements.conversation_id.value,'23');assert.deepEqual(f.buttons('contact_id').map(button=>button.dataset.taskLinkResult),['7','8']);
 f.input('contact_id','barbara');assert.deepEqual(f.buttons('contact_id').map(button=>button.dataset.taskLinkResult),['8']);assert.equal(reads.length,1,'linked people are filtered without a global contact search');
 f.input('contact_id','');f.click('contact_id',7);assert.equal(f.form.elements.deal_id.value,'41');assert.equal(f.form.elements.contact_id.value,'7');assert.equal(f.form.elements.conversation_id.value,'');f.cleanup();
});

test('loading people for a prefilled business keeps an already opened contact picker and its search',async()=>{
 const pending=deferred(),f=fixture({values:{deal_id:41,contact_id:7},api:()=>pending.promise});f.fields().get('contact_id').detail.open=true;f.input('contact_id','barbara');f.fields().get('contact_id').input.focus();f.fields().get('contact_id').input.setSelectionRange(3,5);pending.resolve(deal);await tick();
 assert.equal(f.fields().get('contact_id').detail.open,true);assert.equal(f.fields().get('contact_id').input.value,'barbara');assert.equal(f.document.activeElement,f.fields().get('contact_id').input);assert.equal(f.fields().get('contact_id').input.selectionStart,3);assert.equal(f.fields().get('contact_id').input.selectionEnd,5);assert.deepEqual(f.buttons('contact_id').map(button=>button.dataset.taskLinkResult),['8']);f.cleanup();
});

test('loading people cannot reopen a contact picker the user closed while the request was pending',async()=>{
 const pending=deferred(),f=fixture({values:{deal_id:41,contact_id:7},api:()=>pending.promise});f.fields().get('contact_id').detail.open=true;f.document.dispatchEvent(new Event('pointerdown'));pending.resolve(deal);await tick();assert.equal(f.fields().get('contact_id').detail.open,false);f.cleanup();
});

test('global Tasks searches businesses, then offers linked people while standalone contact search remains available',async()=>{
 const reads=[],f=fixture({api:async path=>{reads.push(path);if(path.startsWith('/api/search?'))return {results:[{type:'deal',id:41,title:deal.title},{type:'contact',id:99,title:'Outra pessoa'}]};return deal;}});
 f.input('deal_id','Acme');await new Promise(resolve=>setTimeout(resolve,230));assert.deepEqual(f.buttons('deal_id').map(button=>button.dataset.taskLinkResult),['41']);f.click('deal_id',41);await tick();
 assert.equal(f.form.elements.deal_id.value,'41');assert.equal(f.form.elements.contact_id.value,'7');assert.deepEqual(f.buttons('contact_id').map(button=>button.dataset.taskLinkResult),['7','8']);f.click('contact_id',8);assert.equal(f.form.elements.deal_id.value,'41');assert.equal(f.form.elements.contact_id.value,'8');f.cleanup();
 const standalone=fixture({api:async()=>({results:[{type:'contact',id:99,title:'Outra pessoa'}]})});standalone.input('contact_id','Outra');await new Promise(resolve=>setTimeout(resolve,230));standalone.click('contact_id',99);assert.equal(standalone.form.elements.contact_id.value,'99');assert.equal(standalone.form.elements.deal_id.value,'');standalone.cleanup();
});

test('outside clicks and Escape close selectors and disposal removes listeners',()=>{
 const f=fixture();for(const field of f.fields().values())field.detail.open=true;
 const inside=new Event('pointerdown');Object.defineProperty(inside,'target',{value:f.fields().get('contact_id').input});f.document.dispatchEvent(inside);assert.equal(f.fields().get('deal_id').detail.open,false);assert.equal(f.fields().get('contact_id').detail.open,true);
 f.document.dispatchEvent(new Event('click'));assert.equal(f.fields().get('contact_id').detail.open,false);
 f.fields().get('deal_id').detail.open=true;const escape=new Event('keydown');Object.defineProperty(escape,'key',{value:'Escape'});f.document.dispatchEvent(escape);assert.equal(f.fields().get('deal_id').detail.open,false);
 f.cleanup();f.fields().get('deal_id').detail.open=true;f.document.dispatchEvent(new Event('click'));assert.equal(f.fields().get('deal_id').detail.open,true);
});

test('a late deal response cannot change associations after company/session changes or modal disposal',async()=>{
 for(const invalidate of [f=>f.setCurrent(false),f=>f.cleanup()]){
  const pending=deferred(),f=fixture({values:{deal_id:41,contact_id:8},api:()=>pending.promise});const previous=f.host.innerHTML;invalidate(f);pending.resolve(deal);await tick();assert.equal(f.host.innerHTML,previous);assert.equal(f.form.elements.contact_id.value,'8');
 }
});
