import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const start=source.indexOf("document.querySelector('#login-form').addEventListener('submit', async event => {");
const code=source.slice(start,source.indexOf("\ndocument.querySelectorAll('[data-profile-admin]')",start));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
function fixture(){
 const requests=[],reset=[],opened=[],navigated=[],password={value:'TemporaryFixture123',type:'password',focus(){}},button={disabled:false},error={hidden:true},success={hidden:false},toggle={textContent:'Ocultar'},login={hidden:false,elements:{password},querySelector:()=>button,addEventListener(type,handler){this.submit=handler;}};
 const pending=deferred(),module=deferred(),state={user:null},context={state,csrfToken:'',authScreenRevision:0,startupRetryDelay:99,FormData:class{constructor(){return [['email','pessoa@example.test'],['password',password.value]];}},
  document:{querySelector:selector=>({'#login-form':login,'#login-error':error,'#login-success':success,'#toggle-password':toggle}[selector])},entryProfile:()=>({slug:'empresa-particular'}),passwordRecoveryScope:()=>JSON.stringify([context.authScreenRevision,state.user?.id,context.csrfToken]),
  passwordVisibility:{reset(form){assert.equal(form,login);password.type='password';toggle.textContent='Mostrar';}},
  api:(path,options)=>{requests.push({path,options:structuredClone(options)});return pending.promise;},getPasswordRecovery:()=>module.promise,applyEntryProfile:async()=>{},showApp:user=>opened.push(user),navigate:async view=>navigated.push(view),rememberedWorkspaceView:()=>'inbox',icon:()=>'<svg></svg>'};
 runInNewContext(code,context);
 return {context,state,requests,reset,opened,navigated,password,button,error,success,toggle,login,pending,module,submit:()=>login.submit({preventDefault(){},currentTarget:login}),readyModule:()=>module.resolve({requireReset:challenge=>reset.push(challenge)})};
}

test('temporary-password login enters reset before creating user state, CSRF or opening the CRM',async()=>{
 const f=fixture(),sending=f.submit();assert.equal(f.requests[0].options.body.password,'TemporaryFixture123');assert.equal(f.requests[0].options.body.company_slug,'empresa-particular');f.readyModule();f.pending.resolve({passwordResetRequired:true});await sending;
 assert.equal(f.state.user,null);assert.equal(f.context.csrfToken,'');assert.equal(f.password.value,'');assert.equal(f.password.type,'password');assert.equal(f.toggle.textContent,'Mostrar');assert.equal(f.reset.length,1);assert.equal(f.reset[0].email,'pessoa@example.test');assert.equal(f.reset[0].temporaryPassword,'TemporaryFixture123');assert.equal(f.opened.length,0);assert.equal(f.navigated.length,0);assert.equal(f.button.disabled,false);
});

test('an ordinary password still follows the existing authenticated login path',async()=>{
 const f=fixture(),sending=f.submit(),user={id:10,companySlug:'empresa-particular'};assert.equal(f.requests.length,1);assert.equal(f.requests[0].options.timeoutMs,45000,'session creation outlives the server write-reservation budget without retrying credentials');f.pending.resolve({user,csrfToken:'verified-session'});await sending;
 assert.equal(f.state.user,user);assert.equal(f.context.csrfToken,'verified-session');assert.equal(f.opened[0],user);assert.deepEqual(f.navigated,['inbox']);assert.equal(f.reset.length,0);assert.equal(f.button.disabled,false);
});

test('the existing private-company activation may replace the verified user before opening its workspace',async()=>{
 const f=fixture(),initial={id:10,companySlug:'outra-empresa'},activated={id:10,companySlug:'empresa-particular'};f.context.applyEntryProfile=async()=>{f.state.user=activated;f.context.csrfToken='company-session';};const sending=f.submit();f.pending.resolve({user:initial,csrfToken:'initial-session'});await sending;
 assert.equal(f.state.user,activated);assert.equal(f.context.csrfToken,'company-session');assert.equal(f.opened[0],activated);assert.deepEqual(f.navigated,['inbox']);
});

test('a stale login or late recovery-module import cannot replace a newer authentication form',async()=>{
 for(const afterLoginResponse of [false,true]){
  const f=fixture(),sending=f.submit();if(afterLoginResponse){f.pending.resolve({passwordResetRequired:true});await Promise.resolve();await Promise.resolve();}f.context.authScreenRevision++;f.login.hidden=true;f.readyModule();if(!afterLoginResponse)f.pending.resolve({passwordResetRequired:true});await sending;
  assert.equal(f.reset.length,0);assert.equal(f.state.user,null);assert.equal(f.context.csrfToken,'');assert.equal(f.opened.length,0);assert.equal(f.navigated.length,0);assert.equal(f.error.hidden,true);
 }
});

test('login duplicate submits stay bounded and ordinary failures remain visible in the original form',async()=>{
 const f=fixture(),sending=f.submit();await f.submit();assert.equal(f.requests.length,1);f.pending.reject(Error('Dados de acesso inválidos.'));await sending;assert.equal(f.error.textContent,'Dados de acesso inválidos.');assert.equal(f.error.hidden,false);assert.equal(f.button.disabled,false);assert.equal(f.password.value,'TemporaryFixture123','the existing login input is not cleared before an ordinary failed attempt');assert.equal(f.opened.length,0);
});

test('pagehide discards recovery secrets and restores only the login form for a safe BFCache return',()=>{
 const begin=source.indexOf('function discardPasswordRecoveryOnPageHide('),end=source.indexOf("\nwindow.addEventListener('pagehide',discardPasswordRecoveryOnPageHide);",begin),actual=source.slice(begin,end);
 for(const kind of ['forgot','reset']){
  const email={value:'pessoa@example.test'},password={value:'SenhaPessoal123'},confirmation={value:'SenhaPessoal123'},temporary={value:'TemporaryFixture123'},loginEmail={value:''},loginPassword={value:'OldSecret123'},screen={hidden:false},login={hidden:true,querySelector:selector=>selector==='[name=email]'?loginEmail:loginPassword},forgot={hidden:kind!=='forgot',querySelector:()=>email},reset={hidden:kind!=='reset',querySelector:()=>email};let clearCount=0;
  const state={user:null},context={state,document:{querySelector:selector=>({'#login-screen':screen,'#login-form':login,'#forgot-password-form':forgot,'#reset-password-form':reset}[selector])},clearPasswordRecovery(){clearCount++;forgot.hidden=true;reset.hidden=true;temporary.value='';password.value='';confirmation.value='';}};
  runInNewContext(actual+'\nthis.hide=discardPasswordRecoveryOnPageHide;',context);context.hide();assert.equal(clearCount,1);assert.equal(login.hidden,false);assert.equal(loginEmail.value,'pessoa@example.test');assert.equal(loginPassword.value,'');assert.equal(temporary.value,'');assert.equal(password.value,'');assert.equal(confirmation.value,'');assert.equal(state.user,null);
  clearCount=0;state.user={id:9};context.hide();assert.equal(clearCount,0,'an authenticated session is never changed by recovery cleanup');state.user=null;screen.hidden=true;reset.hidden=false;context.hide();assert.equal(clearCount,0,'an authenticated workspace cannot be replaced with login on pagehide');
 }
});
