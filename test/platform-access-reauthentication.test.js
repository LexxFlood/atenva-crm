import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const actual=app.slice(app.indexOf('function finishOwnAccessChange('),app.indexOf('let platformAdministrationWorkspace;'));

test('the real own-access handoff opens login with the saved email, no password draft and an honest success message',()=>{
 for(const [emailChanged,passwordChanged,expected]of [[true,false,'senha atual'],[false,true,'nova senha'],[true,true,'novos dados']]){
  const state={user:{id:1,email:'before@example.test'}},events=[],password={value:'SyntheticDraft123!',type:'text',focus(){events.push('password-focus');}},email={value:'before@example.test'},success={hidden:true,textContent:''},form={elements:{email,password}};
  const document={querySelector:selector=>selector==='#login-form'?form:success};
  const context={state,document,closeModals:()=>events.push('closed'),showLogin(){state.user=null;events.push('login');},passwordVisibility:{reset(target){assert.equal(target,form);password.type='password';events.push('masked');}}};
  vm.runInNewContext(actual+'\nfinishOwnAccessChange({email:"after@example.test",emailChanged:'+emailChanged+',passwordChanged:'+passwordChanged+'});',context);
  assert.equal(state.user,null);assert.equal(email.value,'after@example.test');assert.equal(password.value,'');assert.equal(password.type,'password');assert.equal(success.hidden,false);assert.ok(success.textContent.includes(expected));assert.deepEqual(events,['closed','login','masked','password-focus']);
 }
});
