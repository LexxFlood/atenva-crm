import test from 'node:test';
import assert from 'node:assert/strict';
import {createAgentWorkspace} from '../public/assets/agent-workspace.js';

const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
function fixture({sessions=[],session=null,enabled=0}={}){
 const previous=globalThis.FormData,dialogs=[],calls=[],toasts=[],state={view:'agent',user:{id:4,companyId:1,role:'admin'},agentCommandSessionId:null};let nonce=1,openButton,powerButton,newButton,commandForm,pending;
 const scope=()=>`${state.user?.id}:${state.user?.companyId}:${nonce}`;
 const config=()=>({name:`Empresa ${state.user.companyId}`,tone:'Claro',objective:'Ajudar',enabled,autonomy_level:1,confidence_threshold:.72,followup_rules:{enabled:false,delays_hours:[24],max_attempts:2},business_hours:{timezone:'America/Sao_Paulo',weekdays:[1,2],start:'09:00',end:'18:00'}});
 const control=()=>({disabled:false,addEventListener(type,fn){this[type]=fn;}});
 const host={set innerHTML(value){this.markup=value;openButton=control();powerButton=control();newButton=control();const send=control();commandForm={elements:{content:{value:'Rascunho de instrução',disabled:false}},querySelector:()=>send,addEventListener(type,fn){this[type]=fn;}};}};
 function createDialog(){
  const handlers={},elements={},form={elements,addEventListener:(type,fn)=>{handlers[type]=fn;}},closeButton={},saveButton={};
  const dialog={form,handlers,elements,isConnected:false,set innerHTML(html){this.markup=html;for(const match of html.matchAll(/<input\b([^>]+)>/g)){const name=match[1].match(/name="([^"]+)"/)?.[1];if(name)elements[name]={value:match[1].match(/value="([^"]*)"/)?.[1]||'',checked:/\bchecked\b/.test(match[1])};}for(const match of html.matchAll(/<textarea\b[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/textarea>/g))elements[match[1]]={value:match[2]};for(const match of html.matchAll(/<select\b[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)){const selected=[...match[2].matchAll(/<option\b([^>]+)>/g)].find(option=>/\bselected\b/.test(option[1]))?.[1]||match[2].match(/<option\b([^>]+)>/)?.[1]||'';elements[match[1]]={value:selected.match(/value="([^"]*)"/)?.[1]||''};}},querySelector:selector=>selector==='form'?form:{},querySelectorAll:selector=>selector==='[data-close]'?[closeButton]:[closeButton,saveButton],showModal(){},close(){this.closed=true;this.onclose?.();},remove(){this.isConnected=false;}};
  dialogs.push(dialog);return dialog;
 }
 globalThis.FormData=class{constructor(form){this.form=form;}*[Symbol.iterator](){for(const [key,value] of Object.entries(this.form.elements))if(key!=='followup_enabled'||value.checked)yield [key,value.value];}};
 const document={querySelector:selector=>selector==='#view-agent'?host:selector==='#open-agent-settings'?openButton:selector==='#toggle-agent-power'?powerButton:selector==='#new-agent-session'?newButton:selector==='#agent-command-form'?commandForm:null,querySelectorAll:()=>[],createElement:createDialog,body:{append(dialog){dialog.isConnected=true;}}};
 const api=async(path,options={})=>{calls.push({path,options});if(options.method)return pending?.promise||{id:42};return {config:config(),sessions,learning:[],session};};
 const runtime={state,document,api,scopedPreference:scope,captureContext:()=>{const key=scope();return {api,isCurrent:()=>scope()===key&&state.view==='agent',toast:(...args)=>toasts.push(args)};},toast(){},setLoading(){},setPageHeading(){},updateAgentNavigation(){},bindViewLinks(){},icon:()=>'',initials:()=>'',relativeTime:()=>'',escapeHtml:value=>String(value??'')};
 const workspace=createAgentWorkspace(runtime);
 return {state,host,dialogs,calls,toasts,workspace,get powerButton(){return powerButton;},get newButton(){return newButton;},get commandForm(){return commandForm;},open:()=>{openButton.click();return dialogs.at(-1);},defer(){return pending=deferred();},logout(){state.user=null;nonce++;},restore(){globalThis.FormData=previous;}};
}

test('detached settings callbacks from company A cannot overwrite the current company B draft',async()=>{
 const f=fixture();try{
  await f.workspace.render();const old=f.open();old.elements.name.value='Rascunho A';old.handlers.input();
  f.state.user.companyId=2;await f.workspace.render();const current=f.open();current.elements.name.value='Rascunho B';current.handlers.input();
  old.elements.name.value='Texto antigo indevido';old.handlers.input();old.handlers.change();old.oncancel({preventDefault(){}});
  current.close();const reopened=f.open();assert.equal(reopened.elements.name.value,'Rascunho B');assert.equal(old.closed,true);
 }finally{f.restore();}
});

test('a late successful settings save cannot clear another company draft or rerender its workspace',async()=>{
 const f=fixture();try{
  await f.workspace.render();const old=f.open(),pending=f.defer();old.elements.name.value='Salvando A';const saving=old.handlers.submit({preventDefault(){}});
  f.state.user.companyId=2;await f.workspace.render();const current=f.open();current.elements.name.value='Rascunho B preservado';current.handlers.change();const reads=f.calls.length;
  pending.resolve({});await saving;assert.equal(old.closed,true);assert.equal(f.calls.length,reads);assert.deepEqual(f.toasts,[]);
  current.close();assert.equal(f.open().elements.name.value,'Rascunho B preservado');
 }finally{f.restore();}
});

test('an expired session closes its own settings dialog after a rejected save',async()=>{
 const f=fixture();try{
  await f.workspace.render();const dialog=f.open(),pending=f.defer(),saving=dialog.handlers.submit({preventDefault(){}});f.logout();pending.reject(Error('Sessão encerrada'));await saving;
  assert.equal(dialog.closed,true);assert.equal(dialog.isConnected,false);assert.deepEqual(f.toasts,[]);
 }finally{f.restore();}
});

test('the agent context is placed below its power switch on the left while session history stays available without a session list',async()=>{
 const sessions=[{id:12,title:'Histórico preservado',last_message:'Último ajuste antigo'}],session={id:12,title:'Histórico preservado',messages:[{id:40,role:'user',content:'Use mensagens curtas.',created_at:'2026-11-30T00:00:00Z',metadata:{}},{id:41,role:'assistant',content:'Orientação salva para as conversas.',created_at:'2026-11-30T00:01:00Z',metadata:{}}],actions:[]};
 const f=fixture({sessions,session});try{
  await f.workspace.render();const markup=f.host.markup;assert.ok(markup.indexOf('id="toggle-agent-power"')<markup.indexOf('agent-workspace-context'));assert.ok(markup.indexOf('Agente do WhatsApp')<markup.indexOf('<section class="agent-command-chat"'));assert.match(markup,/Ativar Agente de IA/);assert.match(markup,/Nova conversa/);assert.match(markup,/Use mensagens curtas/);assert.match(markup,/Orientação salva/);assert.match(markup,/Abrir conhecimento/);assert.match(markup,/Configurações do Agente/);assert.doesNotMatch(markup,/agent-session-label|data-agent-session=|<nav|Playbook de qualificação|Ligar agente de IA/);assert.equal(f.state.agentCommandSessionId,12);assert.deepEqual(f.state.agentCommandSessions,sessions);assert.ok(f.calls.every(call=>!call.options.method),'Rendering never deletes or mutates saved conversations');
 }finally{f.restore();}
 const active=fixture({enabled:1});try{await active.workspace.render();assert.match(active.host.markup,/Desativar Agente de IA/);assert.doesNotMatch(active.host.markup,/Ligar agente de IA/);}finally{active.restore();}
});

test('late power and new conversation acknowledgements never mutate or rerender another organization',async()=>{
 for(const action of ['powerButton','newButton']){const f=fixture();try{
  await f.workspace.render();const pending=f.defer(),button=f[action],operation=button.click({currentTarget:button});assert.equal(button.disabled,true);const reads=f.calls.length;f.state.user.companyId=2;f.state.agentCommandSessionId=90;pending.resolve({id:42});await operation;assert.equal(f.state.agentCommandSessionId,90);assert.equal(f.calls.length,reads);assert.deepEqual(f.toasts,[]);
 }finally{f.restore();}}
});

test('a failed instruction keeps its draft and reenables the composer; stale instructions cannot repaint a new organization',async()=>{
 const sessions=[{id:12,title:'Ajustes atuais'}];
 const f=fixture({sessions});try{await f.workspace.render();const pending=f.defer(),form=f.commandForm,operation=form.submit({preventDefault(){},currentTarget:form});assert.equal(form.elements.content.disabled,true);assert.equal(f.newButton.disabled,true);pending.reject(Error('Conexão indisponível'));await operation;assert.equal(form.elements.content.value,'Rascunho de instrução');assert.equal(form.elements.content.disabled,false);assert.equal(f.newButton.disabled,false);assert.match(f.toasts[0][1],/Conexão indisponível/);}finally{f.restore();}
 const stale=fixture({sessions});try{await stale.workspace.render();const pending=stale.defer(),form=stale.commandForm,operation=form.submit({preventDefault(){},currentTarget:form}),reads=stale.calls.length;stale.state.user.companyId=2;stale.state.agentCommandSessionId=90;pending.resolve({});await operation;assert.equal(stale.calls.length,reads);assert.equal(stale.state.agentCommandSessionId,90);assert.deepEqual(stale.toasts,[]);}finally{stale.restore();}
});
