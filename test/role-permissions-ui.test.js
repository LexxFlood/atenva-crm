import test from 'node:test';
import assert from 'node:assert/strict';
import {openRolePermissions} from '../public/assets/role-permissions-ui.js';
import {defaultRolePermissions,accountWritePermissions} from '../public/assets/role-permission-policy.js';

function permissionDom(){
 const previous=globalThis.document,locked={checked:true,disabled:false};
 const content={innerHTML:'',querySelectorAll:()=>[locked]},status={},error={},reset={},save={};
 const dialog={querySelector:selector=>({'[data-matrix]':content,'[data-status]':status,'[data-error]':error,'[data-reset]':reset,'[data-save]':save}[selector]),querySelectorAll:selector=>selector==='button,input'?[reset,save,locked]:[],addEventListener(){},showModal(){},close(){this.closed=true;},remove(){},focus(){}};
 globalThis.document={createElement:()=>dialog,body:{append(){}}};
 return {dialog,content,status,error,reset,save,locked,restore(){globalThis.document=previous;}};
}
const roles=()=>({manager:defaultRolePermissions('manager'),agent:{...defaultRolePermissions('agent'),'account.view':true,'account.invite':true,'account.users.manage':true}});

test('attendant access management stays disabled and false across forged changes, save and reset',async()=>{
 const dom=permissionDom(),calls=[];
 try{
  await openRolePermissions({companyName:'Cliente <A>',api:async(path,options={})=>{calls.push({path,options});return {revision:1,roles:options.body?.roles||roles()};}});
  assert.match(dom.dialog.innerHTML,/administrador da empresa/);assert.doesNotMatch(dom.dialog.innerHTML,/Somente o Administrador Geral/);assert.match(dom.dialog.innerHTML,/Cliente &lt;A&gt;/);
  for(const key of accountWritePermissions){
   assert.match(dom.content.innerHTML,new RegExp(`data-role="agent" data-permission-key="${key.replaceAll('.','\\.')}"[^>]*data-fixed-permission disabled`));
   const forged={dataset:{role:'agent',permissionKey:key},checked:true};dom.content.onchange({target:forged});assert.equal(forged.checked,false);
  }
  dom.content.onchange({target:{dataset:{role:'agent',permissionKey:'tasks.delete'},checked:true}});
  await dom.save.onclick();const saved=calls.find(call=>call.options.method==='PUT').options.body.roles;
  assert.equal(saved.agent['account.view'],true);assert.equal(saved.agent['tasks.delete'],true);
  for(const key of accountWritePermissions){assert.equal(saved.agent[key],false);assert.equal(saved.manager[key],defaultRolePermissions('manager')[key]);}
  assert.equal(saved.manager['account.intelligence.manage'],false,'Only administrators can enable intelligence management for a manager');
  assert.equal(dom.locked.disabled,true);assert.equal(dom.locked.checked,false);
  dom.reset.onclick();await dom.save.onclick();
  const reset=calls.filter(call=>call.options.method==='PUT').at(-1).options.body.roles;
  assert.deepEqual(reset.agent,defaultRolePermissions('agent'));assert.equal(dom.locked.disabled,true);
 }finally{dom.restore();}
});

test('a stale company permission dialog cannot send its draft',async()=>{
 const dom=permissionDom(),calls=[];let current=true;
 try{
  await openRolePermissions({companyName:'Cliente',isCurrent:()=>current,api:async(path,options={})=>{calls.push({path,options});return {revision:1,roles:roles()};}});
  current=false;await dom.save.onclick();assert.equal(calls.length,1);
 }finally{dom.restore();}
});
