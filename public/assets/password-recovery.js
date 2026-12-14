const forgotSuccess='Se houver um acesso ativo para este e-mail, você receberá uma senha temporária. Use-a para entrar e definir sua nova senha.';
const passwordHint='Use de 10 a 256 caracteres, com pelo menos uma letra maiúscula, uma minúscula e um número.';

export function createPasswordRecovery({document,api,getScope,getCompanySlug,isAvailable,onBack=()=>{},onComplete=()=>{}}){
 const forgot=document.querySelector('#forgot-password-form'),reset=document.querySelector('#reset-password-form');
 if(!forgot||!reset)throw Error('Não foi possível abrir a recuperação de senha.');
 const forgotError=document.querySelector('#forgot-password-error'),success=document.querySelector('#forgot-password-success'),resetError=document.querySelector('#reset-password-error');
 const field=(form,name)=>form.elements.namedItem(name);
 let version=0,challenge=null,activeScope=null,forgotBusy=false,resetBusy=false;
 const disabledStates=new Map();
 function busy(form,value){
  if(value){if(disabledStates.has(form))return;const controls=[...form.querySelectorAll('input,button,select,textarea')].filter(control=>!(String(control.tagName||'').toLowerCase()==='button'&&control.type==='button'));disabledStates.set(form,controls.map(control=>[control,control.disabled]));controls.forEach(control=>control.disabled=true);}
  else{for(const [control,disabled]of disabledStates.get(form)||[])control.disabled=disabled;disabledStates.delete(form);}
  form.setAttribute('aria-busy',String(value));
 }
 function clearMessages(){for(const box of [forgotError,success,resetError]){if(!box)continue;box.textContent='';box.hidden=true;}}
 function clear(){
  version++;challenge=null;activeScope=null;forgotBusy=false;resetBusy=false;busy(forgot,false);busy(reset,false);
  forgot.reset();reset.reset();forgot.hidden=true;reset.hidden=true;clearMessages();
  for(const form of [document.querySelector('#login-form'),document.querySelector('#register-form'),document.querySelector('#invite-accept-form')])form?.querySelectorAll('input[type=password],[data-password-visibility-input]').forEach(input=>input.value='');
 }
 function show(form){
  for(const id of ['login-form','register-form','invite-accept-form']){const other=document.querySelector('#'+id);if(other)other.hidden=true;}
  forgot.hidden=form!==forgot;reset.hidden=form!==reset;
 }
 function current(ticket,scope,form,activeChallenge){
  if(ticket!==version)return false;
  if(scope!==getScope()||!isAvailable()){clear();return false;}
  return form.isConnected!==false&&!form.hidden&&(!activeChallenge||challenge===activeChallenge);
 }
 function active(){if(activeScope===null)return false;if(activeScope!==getScope()||!isAvailable()){clear();return false;}return true;}
 function error(box,message,input){if(box){box.textContent=message;box.hidden=false;}input?.focus();}
 function openForgot(email=''){
  if(!isAvailable())return false;clear();activeScope=getScope();show(forgot);field(forgot,'email').value=String(email||'').trim();field(forgot,'email').focus();return true;
 }
 function requireReset({email,temporaryPassword}={}){
  if(!isAvailable())return false;
  const address=String(email||'').trim();
  if(!address||typeof temporaryPassword!=='string'||!temporaryPassword)throw Error('Entre novamente com a senha temporária para definir sua nova senha.');
  clear();activeScope=getScope();challenge={email:address,temporaryPassword,scope:activeScope};show(reset);field(reset,'email').value=address;field(reset,'password').focus();return true;
 }
 function back(){const email=field(reset.hidden?forgot:reset,'email').value;clear();onBack(email);}
 document.querySelector('#forgot-password-back')?.addEventListener('click',()=>{if(!forgot.hidden&&active())back();});
 document.querySelector('#forgot-password-login')?.addEventListener('click',()=>{if(!forgot.hidden&&active())back();});
 document.querySelector('#reset-password-back')?.addEventListener('click',()=>{if(!reset.hidden&&active())back();});
 forgot.addEventListener('submit',async event=>{
  event.preventDefault();if(forgot.hidden||!active()||forgotBusy)return;
  const email=field(forgot,'email').value.trim();
  if(!email){error(forgotError,'Informe o e-mail do seu acesso.',field(forgot,'email'));return;}
  const ticket=++version,scope=getScope(),companySlug=getCompanySlug();forgotBusy=true;busy(forgot,true);clearMessages();
  try{
   await api('/api/auth/forgot-password',{method:'POST',suppressSessionExpiry:true,body:{email,company_slug:companySlug}});
   if(!current(ticket,scope,forgot))return;success.textContent=forgotSuccess;success.hidden=false;success.setAttribute('tabindex','-1');success.focus?.({preventScroll:true});
  }catch(failure){if(current(ticket,scope,forgot)){busy(forgot,false);error(forgotError,failure.message||'Não foi possível solicitar a recuperação. Tente novamente.',field(forgot,'email'));}}
  finally{if(ticket===version){forgotBusy=false;busy(forgot,false);}}
 });
 reset.addEventListener('submit',async event=>{
  event.preventDefault();const active=challenge;
  if(!active||reset.hidden)return;if(active.scope!==getScope()||!isAvailable()){clear();return;}if(resetBusy)return;
  const password=field(reset,'password').value,confirmation=field(reset,'password_confirmation').value;
  if(password.length<10||password.length>256||!/[a-z]/.test(password)||!/[A-Z]/.test(password)||!/\d/.test(password)){error(resetError,passwordHint,field(reset,'password'));return;}
  if(password!==confirmation){error(resetError,'As senhas não coincidem. Confira a confirmação.',field(reset,'password_confirmation'));return;}
  const ticket=++version,scope=getScope(),companySlug=getCompanySlug();resetBusy=true;busy(reset,true);clearMessages();
  try{
   await api('/api/auth/reset-password',{method:'POST',suppressSessionExpiry:true,body:{email:active.email,temporary_password:active.temporaryPassword,password,company_slug:companySlug}});
   if(!current(ticket,scope,reset,active))return;const email=active.email;clear();onComplete(email);
  }catch(failure){if(current(ticket,scope,reset,active)){busy(reset,false);error(resetError,failure.message||'Não foi possível definir a nova senha. Tente novamente.',field(reset,'password'));}}
  finally{if(ticket===version){resetBusy=false;busy(reset,false);}}
 });
 return {openForgot,requireReset,clear};
}
