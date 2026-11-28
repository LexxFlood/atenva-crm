import test from 'node:test';
import assert from 'node:assert/strict';
import {openCompanyCatalog} from '../public/assets/company-catalog-editor.js';
import {openLossReasonManager} from '../public/assets/loss-reasons.js';

// The harness exercises the actual dialog handlers without a browser dependency.
// Markup remains observable, while only the DOM methods used by these handlers
// are supplied here. Browser QA separately verifies the rendered layout.
function catalogDom(){
 const previous={document:globalThis.document,FormData:globalThis.FormData};
 const node=()=>({hidden:false,disabled:false,textContent:'',querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){},focus(){document.activeElement=this;}});
 const list=node(),status=node(),error=node(),create=node(),listeners=new Map();
 const form=(name,id,appearance={})=>({dataset:id===undefined?{}:{catalogId:String(id)},elements:{name:{value:name,focus(){document.activeElement=this;}}},values:{name,...appearance},hasAttribute:key=>key==='data-catalog-create'&&id===undefined});
 const dialog={...node(),dataset:{},isConnected:false,innerHTML:'',addEventListener:(type,handler)=>listeners.set(type,handler),querySelector:selector=>({'[data-catalog-list]':list,'[data-catalog-status]':status,'[data-catalog-error]':error,'[data-catalog-create]':create}[selector]||null),querySelectorAll:()=>[],showModal(){},contains:()=>false,close(){this.closed=true;this.onclose?.();listeners.get('close')?.();},remove(){this.isConnected=false;}};
 globalThis.document={activeElement:null,createElement:()=>dialog,body:{append(value){value.isConnected=true;}}};
 globalThis.FormData=class{constructor(value){this.value=value;}*[Symbol.iterator](){yield*Object.entries({...this.value.values,name:this.value.elements.name.value});}};
 return {dialog,list,status,error,create,form,submit:target=>listeners.get('submit')({target,preventDefault(){}}),restore(){Object.assign(globalThis,previous);}};
}
const options={title:'Motivos de perda',singular:'motivo',description:'Gerencie os motivos.',defaultIcon:'flag',defaultColor:'#B65353'};
const allPermissions={create:true,edit:true,delete:true,reorder:true};

test('name-only catalog creates and renames with name payloads, preserving appearance metadata',async()=>{
 const dom=catalogDom(),calls=[];let items=[{id:7,name:'Preço',icon:'star',color:'#123456',usage_count:2}];
 try{
  await openCompanyCatalog({...options,appearance:false,load:async()=>items,mutate:async(action,body)=>{calls.push({action,body});if(action==='edit')items=items.map(item=>item.id===body.id?{...item,...body}:item);}});
  assert.equal(dom.dialog.dataset.catalogAppearance,'name-only');
  assert.doesNotMatch(dom.dialog.innerHTML+dom.list.innerHTML,/name="(?:icon|color)"|preference-icon-picker|--catalog-color/);
  assert.match(dom.list.innerHTML,/2 registro\(s\)/);assert.match(dom.list.innerHTML,/data-move/);assert.match(dom.list.innerHTML,/data-delete/);
  await dom.submit(dom.form('Preço revisto',7,{icon:'mail',color:'#ffffff'}));
  assert.deepEqual(calls[0],{action:'edit',body:{name:'Preço revisto',id:7}});
  assert.deepEqual(items[0],{id:7,name:'Preço revisto',icon:'star',color:'#123456',usage_count:2});
  const create=dom.form('Sem retorno',undefined,{icon:'mail',color:'#ffffff'});await dom.submit(create);
  assert.deepEqual(calls[1],{action:'create',body:{name:'Sem retorno'}});assert.equal(create.elements.name.value,'');
 }finally{dom.restore();}
});

test('other catalogs retain icon/color controls and submit their configured appearance',async()=>{
 const dom=catalogDom(),calls=[];
 try{
  await openCompanyCatalog({...options,title:'Tipos de tarefa',singular:'tipo',load:async()=>[{id:'call',name:'Ligação',icon:'phone',color:'#456789'}],mutate:async(action,body)=>calls.push({action,body})});
  assert.equal(dom.dialog.dataset.catalogAppearance,'full');
  assert.match(dom.dialog.innerHTML,/name="icon"/);assert.match(dom.dialog.innerHTML,/name="color"/);
  assert.match(dom.list.innerHTML,/name="icon"/);assert.match(dom.list.innerHTML,/name="color"/);
  await dom.submit(dom.form('Ligação comercial','call',{icon:'phone',color:'#456789'}));
  assert.deepEqual(calls[0],{action:'edit',body:{name:'Ligação comercial',icon:'phone',color:'#456789',id:'call'}});
 }finally{dom.restore();}
});

test('name-only handlers enforce action permissions and reject a stale company scope',async()=>{
 const dom=catalogDom(),calls=[];let current=true;
 try{
  await openCompanyCatalog({...options,appearance:false,permissions:{...allPermissions,create:false,edit:false},isCurrent:()=>current,load:async()=>[{id:7,name:'Preço'}],mutate:async(...args)=>calls.push(args)});
  assert.equal(dom.create.hidden,true);
  await dom.submit(dom.form('Proibido'));await dom.submit(dom.form('Proibido',7));assert.deepEqual(calls,[]);
  dom.dialog.close();
  await openCompanyCatalog({...options,appearance:false,isCurrent:()=>current,load:async()=>[{id:7,name:'Preço'}],mutate:async(...args)=>calls.push(args)});
  current=false;await dom.submit(dom.form('Outra empresa',7));assert.deepEqual(calls,[]);assert.equal(dom.dialog.closed,true);
 }finally{dom.restore();}
});

test('loss reason manager selects name-only editing while retaining the existing API contract',async()=>{
 const dom=catalogDom(),calls=[];let changed;
 try{
  await openLossReasonManager({onClose:value=>{changed=value;},api:async(path,request={})=>{calls.push({path,request});return [{id:7,name:'Preço',icon:'star',color:'#123456'}];}});
  assert.equal(dom.dialog.dataset.catalogAppearance,'name-only');assert.match(dom.dialog.innerHTML,/<h2>Motivos de perda<\/h2>/);
  await dom.submit(dom.form('Preço revisto',7));
  const mutation=calls.find(call=>call.request.method==='PATCH');
  assert.equal(mutation.path,'/api/loss-reasons/7');assert.deepEqual(mutation.request.body,{id:7,name:'Preço revisto'});
  dom.dialog.close();assert.equal(changed,true);
 }finally{dom.restore();}
});

test('explicit read-only loss manager cannot mutate despite supplied write permissions',async()=>{
 const dom=catalogDom(),calls=[];
 try{
  await openLossReasonManager({readOnly:true,permissions:allPermissions,api:async(path,request={})=>{calls.push({path,request});return [{id:7,name:'Preço'}];}});
  assert.equal(dom.create.hidden,true);await dom.submit(dom.form('Novo'));await dom.submit(dom.form('Renomeado',7));
  assert.equal(calls.length,1);assert.equal(calls[0].request.fresh,true);
 }finally{dom.restore();}
});
