import test from 'node:test';
import assert from 'node:assert/strict';
import {createPasswordRecovery} from '../public/assets/password-recovery.js';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const genericSuccess='Se houver um acesso ativo para este e-mail, você receberá uma senha temporária. Use-a para entrar e definir sua nova senha.';
function fixture(){
 const nodes=new Map(),requests=[],backs=[],completions=[];let scope='company-a:anonymous',available=true,focused=null;
 function element(id,options={}){
  const events=new Map(),node={id,tagName:options.tagName||'INPUT',hidden:options.hidden??false,isConnected:true,value:options.value||'',defaultValue:'',disabled:false,readOnly:false,textContent:'',dataset:{},type:options.type||'',name:options.name||'',
   focus(){focused=this;},setAttribute(name,value){this[name]=String(value);},removeAttribute(name){delete this[name];},setCustomValidity(value){this.validationMessage=value;},reportValidity(){this.reported=true;return !this.validationMessage;},
   checkValidity(){return this.type!=='email'||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.value);},addEventListener(type,handler){events.set(type,[...(events.get(type)||[]),handler]);},
   async dispatch(type){const event={currentTarget:this,target:this,preventDefault(){}};for(const handler of events.get(type)||[])await handler(event);await this['on'+type]?.(event);await tick();}};
  if(id)nodes.set(id,node);return node;
 }
 function form(id,names,hidden){const node=element(id,{hidden,tagName:'FORM'}),fields=Object.fromEntries(names.map(name=>[name,element('',{name,type:name==='email'?'email':name.includes('password')?'password':'text'})])),submit=element('',{type:'submit',tagName:'BUTTON'});node.extraControls=[];node.elements={...fields,namedItem:name=>fields[name]};node.fields=fields;node.submitButton=submit;node.resetCount=0;node.reset=()=>{node.resetCount++;Object.values(fields).forEach(field=>{field.value=field.defaultValue;field.validationMessage='';});};node.querySelector=selector=>selector.includes('type=submit')||selector.includes('type="submit"')?submit:fields[selector.match(/name=["']?([\w_]+)/)?.[1]]||null;node.querySelectorAll=selector=>selector==='input[type=password]'?Object.values(fields).filter(field=>field.type==='password'):selector==='input'?Object.values(fields):selector.includes('button')?[...Object.values(fields),submit,...node.extraControls]:Object.values(fields);return node;}
 const login=form('login-form',['email','password'],false),register=form('register-form',['name','email','password'],true),invite=form('invite-accept-form',['name','email','password'],true),forgot=form('forgot-password-form',['email'],true),reset=form('reset-password-form',['email','password','password_confirmation'],true);
 const forgotError=element('forgot-password-error',{hidden:true,tagName:'P'}),forgotSuccess=element('forgot-password-success',{hidden:true,tagName:'P'}),resetError=element('reset-password-error',{hidden:true,tagName:'P'}),forgotBack=element('forgot-password-back',{tagName:'BUTTON',type:'button'}),resetBack=element('reset-password-back',{tagName:'BUTTON',type:'button'});forgot.extraControls.push(forgotBack);reset.extraControls.push(resetBack);reset.fields.email.readOnly=true;element('login-screen',{tagName:'SECTION'});element('forgot-password-login',{tagName:'BUTTON',type:'button'});
 const document={querySelector:selector=>nodes.get(selector.replace(/^#/,''))||null,getElementById:id=>nodes.get(id)||null,querySelectorAll:selector=>selector.includes('form')?[login,register,invite,forgot,reset]:[]};
 const api=(path,options={})=>{const pending=deferred();requests.push({path,options,pending});return pending.promise;};
 const controller=createPasswordRecovery({document,api,getScope:()=>scope,getCompanySlug:()=> 'empresa-a',isAvailable:()=>available,onBack:email=>backs.push(email),onComplete:email=>completions.push(email)});
 const submit=node=>node.dispatch('submit'),fill=(password,confirmation=password)=>{reset.fields.password.value=password;reset.fields.password_confirmation.value=confirmation;};
 return {controller,document,nodes,requests,backs,completions,login,register,invite,forgot,reset,forgotError,forgotSuccess,resetError,forgotBack,resetBack,submit,fill,
  invalidate(){scope='company-b:anonymous';},authenticated(){available=false;},get focused(){return focused;},allValues(){return [login,register,invite,forgot,reset].flatMap(node=>Object.values(node.fields).map(field=>field.value));}};
}

test('forgot password uses the scoped endpoint and a fixed success message without disclosing account availability',async()=>{
 for(const response of [{sent:true},{sent:false,exists:false},{configured:false,message:'Serviço indisponível'}]){
  const f=fixture();f.controller.openForgot('Pessoa@example.test');assert.equal(f.forgot.hidden,false);assert.equal(f.login.hidden,true);assert.equal(f.register.hidden,true);assert.equal(f.invite.hidden,true);assert.equal(f.reset.hidden,true);assert.equal(f.requests.length,0);
  const pending=f.submit(f.forgot);assert.equal(f.requests.length,1);assert.equal(f.requests[0].path,'/api/auth/forgot-password');assert.equal(f.requests[0].options.method,'POST');assert.equal(f.requests[0].options.suppressSessionExpiry,true,'Recovery must not invoke authenticated session recovery');assert.equal(f.requests[0].options.body.company_slug,'empresa-a');assert.equal(f.requests[0].options.body.email.toLowerCase(),'pessoa@example.test');f.requests[0].pending.resolve(response);await pending;
  assert.equal(f.forgotSuccess.hidden,false);assert.equal(f.forgotSuccess.textContent,genericSuccess);assert.equal(f.forgotError.hidden,true);assert.equal(f.completions.length,0);assert.equal(f.backs.length,0);assert.equal(f.forgot.submitButton.disabled,false);
 }
});

test('forgot password blocks duplicate submission and supports an honest scoped error followed by retry',async()=>{
 const f=fixture();f.controller.openForgot('pessoa@example.test');const pending=f.submit(f.forgot);await f.submit(f.forgot);assert.equal(f.requests.length,1);assert.equal(f.forgot.fields.email.disabled,true);assert.equal(f.forgot.submitButton.disabled,true);assert.equal(f.forgotBack.disabled,false,'Back remains usable while the request is pending');f.requests[0].pending.reject(Error('A conexão demorou demais.'));await pending;assert.equal(f.forgotError.hidden,false);assert.match(f.forgotError.textContent,/conexão demorou/);assert.equal(f.forgotSuccess.hidden,true);assert.equal(f.forgot.fields.email.disabled,false);assert.equal(f.forgot.submitButton.disabled,false);
 const retry=f.submit(f.forgot);assert.equal(f.requests.length,2);f.requests[1].pending.resolve({ok:true});await retry;assert.equal(f.forgotSuccess.textContent,genericSuccess);assert.equal(f.forgotError.hidden,true);
});

test('temporary credentials stay only in the challenge and successful reset clears every secret before completion',async()=>{
 const f=fixture();f.login.fields.password.value='OldLoginSecret!7';f.register.fields.password.value='OldRegisterSecret!7';f.invite.fields.password.value='OldInviteSecret!7';f.controller.requireReset({email:'pessoa@example.test',temporaryPassword:'TempOnlySecret!7'});assert.equal(f.reset.hidden,false);assert.equal(f.login.hidden,true);assert.equal(f.forgot.hidden,true);assert.equal(f.reset.fields.email.value,'pessoa@example.test');assert.equal(f.login.fields.password.value,'');assert.equal(f.allValues().includes('TempOnlySecret!7'),false);
 f.fill('SecureNewPassword!7');const pending=f.submit(f.reset);await f.submit(f.reset);assert.equal(f.requests.length,1);assert.equal(f.requests[0].path,'/api/auth/reset-password');assert.equal(f.requests[0].options.suppressSessionExpiry,true,'Invalid temporary credentials must remain a local form error');assert.deepEqual(f.requests[0].options.body,{email:'pessoa@example.test',temporary_password:'TempOnlySecret!7',password:'SecureNewPassword!7',company_slug:'empresa-a'});assert.equal(f.reset.fields.password.disabled,true);f.requests[0].pending.resolve({ok:true});await pending;
 assert.deepEqual(f.completions,['pessoa@example.test']);assert.equal(f.reset.hidden,true);assert.equal(f.forgot.hidden,true);for(const secret of ['OldLoginSecret!7','OldRegisterSecret!7','OldInviteSecret!7','TempOnlySecret!7','SecureNewPassword!7'])assert.equal(f.allValues().includes(secret),false,secret);assert.equal(f.reset.submitButton.disabled,false);await f.submit(f.reset);assert.equal(f.requests.length,1,'the cleared challenge cannot be reused');
});

test('reset rejects invalid passwords and mismatched confirmation before any request, then accepts the policy boundaries',async()=>{
 for(const password of ['ShortA1','lowercase1234','UPPERCASE1234','NoDigitsHere', 'A1'+ 'a'.repeat(255)]){
  const f=fixture();f.controller.requireReset({email:'pessoa@example.test',temporaryPassword:'TempOnlySecret!7'});f.fill(password);await f.submit(f.reset);assert.equal(f.requests.length,0,`must reject policy: length ${password.length}`);assert.equal(f.resetError.hidden,false);assert.ok(f.resetError.textContent);assert.ok(f.focused,'invalid password exposes focused correction');
 }
 const mismatch=fixture();mismatch.controller.requireReset({email:'pessoa@example.test',temporaryPassword:'TempOnlySecret!7'});mismatch.fill('SecureNewPassword!7','OtherNewPassword!8');await mismatch.submit(mismatch.reset);assert.equal(mismatch.requests.length,0);assert.equal(mismatch.resetError.hidden,false);
 for(const password of ['Abcdefgh12','A1'+'a'.repeat(254)]){const f=fixture();f.controller.requireReset({email:'pessoa@example.test',temporaryPassword:'TempOnlySecret!7'});f.fill(password);const pending=f.submit(f.reset);assert.equal(f.requests.length,1,`accepts policy length ${password.length}`);f.requests[0].pending.resolve({ok:true});await pending;assert.deepEqual(f.completions,['pessoa@example.test']);}
});

test('reset errors keep the challenge retryable without creating a session or clearing the typed password',async()=>{
 const f=fixture();f.controller.requireReset({email:'pessoa@example.test',temporaryPassword:'TempOnlySecret!7'});f.fill('SecureNewPassword!7');const pending=f.submit(f.reset);f.requests[0].pending.reject(Object.assign(Error('A senha temporária expirou.'),{status:401}));await pending;assert.equal(f.resetError.hidden,false);assert.match(f.resetError.textContent,/expirou/);assert.equal(f.reset.hidden,false);assert.equal(f.reset.fields.password.value,'SecureNewPassword!7');assert.equal(f.reset.fields.password.disabled,false);assert.deepEqual(f.completions,[]);assert.deepEqual(f.backs,[]);
 const retry=f.submit(f.reset);assert.equal(f.requests.length,2);assert.equal(f.requests[1].options.body.temporary_password,'TempOnlySecret!7');f.requests[1].pending.resolve({ok:true});await retry;assert.deepEqual(f.completions,['pessoa@example.test']);
});

test('back and clear invalidate pending requests, remove temporary credentials and never apply a late acknowledgement',async()=>{
 for(const leave of [f=>f.resetBack.dispatch('click'),f=>f.controller.clear(),f=>f.invalidate(),f=>f.authenticated()]){
  const f=fixture();f.controller.requireReset({email:'pessoa@example.test',temporaryPassword:'TempOnlySecret!7'});f.fill('SecureNewPassword!7');const pending=f.submit(f.reset);await leave(f);f.requests[0].pending.resolve({ok:true});await pending;assert.deepEqual(f.completions,[]);assert.equal(f.reset.hidden,true,'an obsolete challenge must be closed even when scope changed while its request was pending');assert.equal(f.reset.fields.password.value,'');assert.equal(f.reset.fields.password_confirmation.value,'');assert.equal(f.resetError.hidden,true);assert.equal(f.reset.submitButton.disabled,false);await f.submit(f.reset);assert.equal(f.requests.length,1,'late acknowledgement cannot leave a reusable temporary challenge');
 }
 const f=fixture();f.controller.requireReset({email:'pessoa@example.test',temporaryPassword:'TempOnlySecret!7'});f.fill('SecureNewPassword!7');await f.resetBack.dispatch('click');assert.deepEqual(f.backs,['pessoa@example.test']);assert.equal(f.reset.hidden,true);assert.equal(f.reset.fields.password.value,'');assert.equal(f.reset.fields.password_confirmation.value,'');await f.submit(f.reset);assert.equal(f.requests.length,0);
});

test('a changed company or authenticated state before reset submission clears secrets without starting a request',async()=>{
 for(const invalidate of [f=>f.invalidate(),f=>f.authenticated()]){
  const f=fixture();f.controller.requireReset({email:'pessoa@example.test',temporaryPassword:'TempOnlySecret!7'});f.fill('SecureNewPassword!7');invalidate(f);await f.submit(f.reset);assert.equal(f.requests.length,0);assert.equal(f.reset.hidden,true);assert.equal(f.forgot.hidden,true);assert.equal(f.reset.fields.email.value,'');assert.equal(f.reset.fields.password.value,'');assert.equal(f.reset.fields.password_confirmation.value,'');assert.deepEqual(f.completions,[]);assert.deepEqual(f.backs,[]);
 }
});

test('an old pending response cannot clear a newer reset draft or reuse its previous temporary challenge',async()=>{
 for(const submitNewBeforeOldResponse of [false,true]){
  for(const oldFailed of [false,true]){
   const f=fixture();f.controller.requireReset({email:'old@example.test',temporaryPassword:'OldTempSecret!7'});f.fill('OldNewPassword!7');const oldPending=f.submit(f.reset);
   f.controller.requireReset({email:'new@example.test',temporaryPassword:'NewTempSecret!8'});f.fill('NewPersonalPassword!8');let newPending;
   if(submitNewBeforeOldResponse)newPending=f.submit(f.reset);
   if(oldFailed)f.requests[0].pending.reject(Error('Erro do pedido anterior'));else f.requests[0].pending.resolve({ok:true});await oldPending;
   assert.equal(f.reset.hidden,false);assert.equal(f.reset.fields.email.value,'new@example.test');assert.equal(f.reset.fields.password.value,'NewPersonalPassword!8');assert.equal(f.reset.fields.password_confirmation.value,'NewPersonalPassword!8');assert.equal(f.resetError.hidden,true);assert.deepEqual(f.completions,[]);assert.equal(f.reset.fields.password.disabled,submitNewBeforeOldResponse,'an older finally must not alter the newer request controls');
   if(!newPending)newPending=f.submit(f.reset);
   assert.equal(f.requests.length,2);assert.deepEqual(f.requests[1].options.body,{email:'new@example.test',temporary_password:'NewTempSecret!8',password:'NewPersonalPassword!8',company_slug:'empresa-a'});f.requests[1].pending.resolve({ok:true});await newPending;assert.deepEqual(f.completions,['new@example.test']);assert.equal(f.reset.hidden,true);assert.equal(f.reset.fields.password.value,'');
  }
 }
});

test('forgot responses after back, scope or authenticated state changes cannot show success on another form',async()=>{
 for(const leave of [f=>f.forgotBack.dispatch('click'),f=>f.invalidate(),f=>f.authenticated(),f=>f.controller.clear()]){
  for(const failed of [false,true]){const f=fixture();f.controller.openForgot('pessoa@example.test');const pending=f.submit(f.forgot);await leave(f);const feedback=f.forgotError.textContent;if(failed)f.requests[0].pending.reject(Error('Erro antigo'));else f.requests[0].pending.resolve({ok:true});await pending;assert.equal(f.forgotSuccess.hidden,true);assert.equal(f.forgotError.textContent,feedback);assert.deepEqual(f.completions,[]);}
 }
});
