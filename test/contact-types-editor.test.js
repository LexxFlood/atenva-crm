import test from 'node:test';
import assert from 'node:assert/strict';
import {openContactTypes} from '../public/assets/contact-types-editor.js';

function editorDom(){
 const previous=globalThis.document,list={innerHTML:'',querySelector:()=>null,querySelectorAll:()=>[]},status={textContent:''},error={hidden:true,textContent:''},create={elements:{label:{value:'',focus(){}}},querySelectorAll:()=>[]},listeners=new Map();
 const dialog={dataset:{},isConnected:false,innerHTML:'',querySelector:selector=>({'[data-contact-type-list]':list,'[data-contact-type-status]':status,'[data-contact-type-error]':error,'[data-contact-type-create]':create}[selector]||null),querySelectorAll:()=>[],addEventListener:(name,listener)=>listeners.set(name,listener),showModal(){},close(){this.closed=true;this.onclose?.();},remove(){this.isConnected=false;}};
 globalThis.document={createElement:()=>dialog,body:{append(value){value.isConnected=true;}}};
 const form=(key,label,removal=false)=>({dataset:{[removal?'contactTypeRemove':'contactTypeEdit']:key},elements:{label:{value:label},replacement_key:{value:label}}});
 const button=(data,value)=>({dataset:{[data]:value},hasAttribute:name=>name==='data-cancel-remove'&&data==='cancelRemove',closest(){return this;}});
 return {dialog,list,status,error,create,form,button,submit:target=>listeners.get('submit')({target,preventDefault(){}}),click:target=>listeners.get('click')({target}),restore(){globalThis.document=previous;}};
}
const catalog=()=>[{key:'lead',label:'Lead',protected:true,usage_count:3},{key:'customer',label:'Cliente',protected:true,usage_count:1},{key:'custom:1',label:'Fornecedor <VIP>',protected:false,usage_count:2}];
const deferred=()=>{let resolve,reject;const promise=new Promise((done,fail)=>{resolve=done;reject=fail;});return {promise,resolve,reject};};

test('contact type editor escapes labels and creates/renames through the company catalog API',async()=>{
 const dom=editorDom(),calls=[],changes=[];let items=catalog();
 try{
  await openContactTypes({api:async(path,options={})=>{calls.push({path,options});if(options.method==='PATCH')items=items.map(item=>item.key==='lead'?{...item,label:options.body.label}:item);return items;},onChange:items=>changes.push(items)});
  assert.deepEqual(calls[0],{path:'/api/contact-types',options:{fresh:true}});assert.match(dom.list.innerHTML,/Fornecedor &lt;VIP&gt;/);assert.doesNotMatch(dom.list.innerHTML,/value="Fornecedor <VIP>"/);assert.match(dom.list.innerHTML,/3 contato\(s\) · Tipo permanente/);assert.doesNotMatch(dom.list.innerHTML,/data-remove-type="(?:lead|customer)"/);
  await dom.submit(dom.form('lead','Oportunidade'));
  assert.deepEqual(calls.find(call=>call.options.method==='PATCH'),{path:'/api/contact-types/lead',options:{method:'PATCH',body:{label:'Oportunidade'}}});assert.equal(changes[0][0].label,'Oportunidade');
  dom.create.elements.label.value='Representante';await dom.submit(dom.create);
  assert.deepEqual(calls.find(call=>call.options.method==='POST'),{path:'/api/contact-types',options:{method:'POST',body:{label:'Representante'}}});assert.equal(dom.create.elements.label.value,'');
 }finally{dom.restore();}
});

test('removal requires an existing replacement and protected identities reject forged deletion handlers',async()=>{
 const dom=editorDom(),writes=[];
 try{
  await openContactTypes({api:async(path,options={})=>{if(options.method)writes.push({path,...options});return catalog();}});
  dom.click(dom.button('removeType','lead'));assert.doesNotMatch(dom.list.innerHTML,/data-contact-type-remove=/);
  await dom.submit(dom.form('lead','customer',true));assert.equal(writes.length,0);
  dom.click(dom.button('removeType','custom:1'));assert.match(dom.list.innerHTML,/data-contact-type-remove="custom:1"/);assert.match(dom.list.innerHTML,/negócios e históricos serão preservados/);assert.match(dom.list.innerHTML,/name="replacement_key" required/);assert.match(dom.list.innerHTML,/value="lead"/);assert.doesNotMatch(dom.list.innerHTML,/<option value="custom:1"/);
  for(const invalid of ['', 'custom:1', 'foreign-type'])await dom.submit(dom.form('custom:1',invalid,true));assert.equal(writes.length,0);
  await dom.submit(dom.form('custom:1','customer',true));assert.deepEqual(writes,[{path:'/api/contact-types/custom%3A1',method:'DELETE',body:{replacement_key:'customer'}}]);assert.doesNotMatch(dom.list.innerHTML,/data-contact-type-remove=/);
 }finally{dom.restore();}
});

test('read-only permissions apply to actual create, edit and delete handlers',async()=>{
 const dom=editorDom(),writes=[];
 try{
  await openContactTypes({permissions:{create:false,edit:false,delete:false},api:async(path,options={})=>{if(options.method)writes.push({path,options});return catalog();}});
  assert.equal(dom.create.hidden,true);assert.doesNotMatch(dom.list.innerHTML,/data-remove-type=|type="submit"/);
  dom.create.elements.label.value='Novo';await dom.submit(dom.create);await dom.submit(dom.form('custom:1','Novo nome'));await dom.submit(dom.form('custom:1','customer',true));dom.click(dom.button('removeType','custom:1'));
  assert.deepEqual(writes,[]);assert.doesNotMatch(dom.list.innerHTML,/data-contact-type-remove=/);
 }finally{dom.restore();}
});

test('scope changes stop stale actions and ignore late mutation responses and errors',async()=>{
 for(const failed of [false,true]){
  const dom=editorDom(),pending=deferred(),changes=[],writes=[];let current=true;
  try{
   await openContactTypes({isCurrent:()=>current,onChange:items=>changes.push(items),api:async(path,options={})=>{if(options.method){writes.push(path);return pending.promise;}return catalog();}});
   const save=dom.submit(dom.form('lead','Novo lead'));current=false;if(failed)pending.reject(Error('Erro de outra empresa'));else pending.resolve({});await save;
   assert.equal(writes.length,1);assert.equal(changes.length,0);assert.equal(dom.error.hidden,true);assert.equal(dom.dialog.closed,true);
  }finally{dom.restore();}
 }
 const dom=editorDom(),writes=[];let current=true;
 try{await openContactTypes({isCurrent:()=>current,api:async(path,options={})=>{if(options.method)writes.push(path);return catalog();}});current=false;await dom.submit(dom.form('lead','Outro contexto'));assert.deepEqual(writes,[]);assert.equal(dom.dialog.closed,true);}finally{dom.restore();}
});

test('failed saves leave an honest error and allow a retry without duplicate in-flight writes',async()=>{
 const dom=editorDom(),pending=deferred(),writes=[];let attempt=0;
 try{
  await openContactTypes({api:async(path,options={})=>{if(!options.method)return catalog();writes.push(path);if(++attempt===1)return pending.promise;return {};}});
  const first=dom.submit(dom.form('lead','Novo lead'));await dom.submit(dom.form('lead','Segundo clique'));assert.equal(writes.length,1);pending.reject(Error('Sem conexão'));await first;
  assert.equal(dom.error.hidden,false);assert.equal(dom.error.textContent,'Sem conexão');await dom.submit(dom.form('lead','Novo lead'));assert.equal(writes.length,2);assert.equal(dom.error.hidden,true);assert.match(dom.status.textContent,/salvos para esta empresa/);
 }finally{dom.restore();}
});
