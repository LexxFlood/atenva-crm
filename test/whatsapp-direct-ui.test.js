import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../public/assets/integrations-workspace.js',import.meta.url),'utf8');
const helper=source.slice(source.indexOf('export function openOfficialWhatsAppDirectConnect')).replace('export function','function');
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
function fixture({onConnected}={}){
 const request=deferred(),calls=[],toasts=[],events=[];let scope=true,currentForm,observer;
 const inputNames=['app_id','phone_number_id','business_account_id','access_token','app_secret'];
 const button={disabled:false,textContent:'Validar e conectar'},cancel={},error={hidden:true,textContent:''};
 const inputs=inputNames.map(name=>({name,value:`fixture-${name}`,disabled:false}));
 const form={isConnected:true,resetCount:0,querySelector:()=>button,querySelectorAll:()=>[...inputs,button],reset(){this.resetCount++;inputs.forEach(input=>input.value='');}};
 const host={isConnected:true,innerHTML:'',querySelector(selector){if(selector==='#whatsapp-direct-form')return currentForm;if(selector==='#cancel-whatsapp-direct')return cancel;if(selector==='#whatsapp-direct-error')return error;return null;}};
 Object.defineProperty(host,'innerHTML',{set(value){this.markup=value;currentForm=form;}});
 const overlay={hidden:true},document={querySelector:selector=>selector==='#detail-modal-content'?host:selector==='#detail-modal'?overlay:null};
 const context={document,FormData:class{constructor(){return inputs.map(input=>[input.name,input.value]);}},MutationObserver:class{constructor(callback){observer=this;this.callback=callback;}observe(){}disconnect(){this.disconnected=true;}}};
 const open=runInNewContext(helper+';openOfficialWhatsAppDirectConnect',context);
 const options={document,icon:()=>'<svg></svg>',isCurrent:()=>scope,api:(path,options)=>{calls.push({path,options});return request.promise;},openModal(){overlay.hidden=false;events.push('open');},closeModals(){overlay.hidden=true;events.push('close');},toast:(...args)=>toasts.push(args),onConnected:onConnected|| (async result=>events.push(['connected',result]))};
 const controller=open(options),submit=()=>form.onsubmit({preventDefault(){},currentTarget:form});
 return {request,calls,toasts,events,form,inputs,button,cancel,error,overlay,host,controller,submit,invalidate(){scope=false;},replace(){currentForm={};},hidden(){overlay.hidden=true;observer.callback();},get observer(){return observer;}};
}

test('the shared direct connection submits once, disables mutable credentials and refreshes only after a real success',async()=>{
 const f=fixture();assert.match(f.host.markup,/name="access_token"/);assert.match(f.host.markup,/name="app_secret"/);assert.match(f.host.markup,/whatsapp_business_management/);
 const pending=f.submit();await f.submit();assert.equal(f.calls.length,1);assert.equal(f.calls[0].path,'/api/meta/whatsapp/direct-connect');assert.equal(f.calls[0].options.timeoutMs,90_000);assert.equal(f.calls[0].options.body.phone_number_id,'fixture-phone_number_id');assert.ok(f.inputs.every(input=>input.disabled));
 f.request.resolve({next_step:'Webhook validado'});await pending;assert.deepEqual(f.events.map(item=>Array.isArray(item)?item[0]:item),['open','close','connected']);assert.equal(f.form.resetCount,1);assert.ok(f.inputs.every(input=>input.value===''));assert.equal(f.toasts[0][0],'Conta oficial conectada');assert.equal(f.observer.disconnected,true);
});

test('validation failure remains in the same form and restores controls without a false connection success',async()=>{
 const f=fixture(),pending=f.submit();f.request.reject(Error('Número não pertence à empresa'));await pending;assert.equal(f.error.hidden,false);assert.equal(f.error.textContent,'Número não pertence à empresa');assert.ok(f.inputs.every(input=>!input.disabled));assert.equal(f.button.disabled,false);assert.equal(f.toasts.length,0);assert.deepEqual(f.events,['open']);assert.equal(f.form.resetCount,0);
});

test('cancel and closing the overlay clear secrets and prevent a delayed response from closing another modal',async()=>{
 for(const cancel of [f=>f.cancel.onclick(),f=>f.hidden()]){
  const f=fixture(),pending=f.submit();cancel(f);const closes=f.events.filter(event=>event==='close').length;f.replace();f.overlay.hidden=false;f.request.resolve({next_step:'Conectado'});await pending;assert.equal(f.events.filter(event=>event==='close').length,closes);assert.equal(f.toasts.length,0);assert.equal(f.events.some(Array.isArray),false);assert.ok(f.inputs.every(input=>input.value===''));
 }
});

test('scope or modal replacement while a connection is pending prevents every stale UI callback',async()=>{
 for(const invalidate of [f=>f.invalidate(),f=>f.replace(),f=>f.host.isConnected=false]){
  const f=fixture(),pending=f.submit();invalidate(f);f.request.resolve({next_step:'Conectado'});await pending;assert.deepEqual(f.events,['open']);assert.equal(f.toasts.length,0);assert.ok(f.inputs.every(input=>input.value===''));
 }
 const f=fixture();f.invalidate();await f.submit();assert.equal(f.calls.length,0);
});

test('refresh failure after a successful connection remains a saved connection rather than a failed credential submission',async()=>{
 const f=fixture({onConnected:async()=>{throw Error('Catálogo indisponível');}});const pending=f.submit();f.request.resolve({next_step:'Conectado'});await pending;assert.equal(f.error.hidden,true);assert.equal(f.toasts[0][0],'Conta oficial conectada');assert.equal(f.toasts[1][0],'Conexão salva');assert.match(f.toasts[1][1],/Catálogo indisponível/);assert.deepEqual(f.events,['open','close']);
});
