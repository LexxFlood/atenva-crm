import test from 'node:test';
import assert from 'node:assert/strict';
import {createAgentChannelConfirmation} from '../public/assets/agent-channel-confirmation.js';
import {agentChannelPicker,createAgentChannelSelection} from '../public/assets/agent-channel-selection.js';

const channels=[{phone_number_id:'111',display_phone_number:'+55 11 1111',verified_name:'Canal A'},{phone_number_id:'222',display_phone_number:'+55 22 2222',verified_name:'Canal B'}];
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture({saved='222',numbers=channels}={}){
 const state={view:'agent',user:{id:7,companyId:1},agentConfig:{name:'Dados anteriores'},knowledge:[{content:'Dados anteriores'}]},calls=[],store=new Map(),scopedPreference=key=>`company:${state.user.companyId}:user:${state.user.id}:${key}`;
 if(saved)store.set(scopedPreference('agent-channel'),saved);
 const storage={getItem:key=>store.get(key),setItem:(key,value)=>store.set(key,value),removeItem:key=>store.delete(key)},controls={};
 const host={isConnected:true,classList:{remove(){}},markup:'',set innerHTML(html){this.markup=html;for(const key of ['form','cancel','retry'])controls[key]={listeners:{},addEventListener(type,fn){this.listeners[type]=fn;}};controls.select={value:html.match(/<option value="(\d+)" selected/)?.[1]||numbers[0]?.phone_number_id,focus(){}};},querySelector:selector=>controls[({'[data-agent-channel-confirm-form]':'form','[data-agent-channel-confirm-cancel]':'cancel','[data-agent-channel-confirm-select]':'select','[data-agent-channel-confirm-retry]':'retry'})[selector]]};
 const document={},gate=createAgentChannelConfirmation({state,scopedPreference,storage,document}),selection=createAgentChannelSelection({state,scopedPreference,storage});
 let visit=0,scopeCurrent=true,nextRead=null,canceled=0;
 const api=async(path,options)=>{calls.push({path,options});return nextRead?nextRead():{channels:numbers,selected_phone_number_id:numbers[0]?.phone_number_id||null};};
 const enter=(view='agent',options={})=>{state.view=view;const ownView=view;return gate.enter({view,visitKey:++visit,api,isCurrent:()=>scopeCurrent&&state.view===ownView,host,onCancel:()=>canceled++,...options});};
 return {state,host,calls,gate,selection,controls,enter,read:fn=>nextRead=fn,leave:()=>scopeCurrent=false,canceled:()=>canceled,confirm:phone=>{if(phone)controls.select.value=phone;controls.form.listeners.submit({preventDefault(){}});},cancel:()=>controls.cancel.listeners.click()};
}

test('multiple registered numbers require a fresh explicit confirmation before any workspace read',async()=>{
 const f=fixture(),pending=f.enter();await tick();
 assert.deepEqual(f.calls.map(call=>call.path),['/api/agent/channels']);assert.equal(f.calls[0].options.fresh,true);
 assert.equal(f.controls.select.value,'222','the saved choice is only preselected');assert.equal(f.gate.context('agent'),null);assert.equal(f.state.agentConfig,null);assert.deepEqual(f.state.knowledge,[]);
 let settled=false;pending.then(()=>settled=true);await tick();assert.equal(settled,false);assert.match(f.host.markup,/Confirmar número/);
 f.confirm();const authorization=await pending;assert.equal(authorization.phoneNumberId,'222');assert.equal(f.gate.matches(authorization),true);assert.equal(f.gate.context('agent'),authorization);assert.equal(f.calls.length,1);
});

test('each agent or knowledge visit requires confirmation again and cancel clears sensitive state',async()=>{
 const f=fixture(),first=f.enter();await tick();f.confirm('111');const old=await first;
 f.state.agentConfig={phone_number_id:'111',name:'Agente A'};f.state.knowledge=[{content:'Base A'}];
 const next=f.enter('knowledge');await tick();assert.equal(f.gate.matches(old),false);assert.equal(f.gate.context('knowledge'),null);assert.equal(f.state.agentConfig,null);assert.deepEqual(f.state.knowledge,[]);assert.equal(f.controls.select.value,'111');
 f.cancel();assert.equal(await next,null);assert.equal(f.canceled(),1);assert.equal(f.host.markup,'');assert.equal(f.gate.context('knowledge'),null);assert.ok(f.calls.every(call=>call.path==='/api/agent/channels'&&!call.options.method));
 const again=f.enter('knowledge');await tick();assert.equal(f.gate.context('knowledge'),null);f.confirm('222');assert.equal((await again).phoneNumberId,'222');
});

test('zero or one registered number keeps the automatic existing entry behavior',async()=>{
 for(const numbers of [[],[channels[0]]]){
  const f=fixture({numbers}),authorization=await f.enter();assert.equal(authorization.phoneNumberId,numbers[0]?.phone_number_id||null);assert.equal(f.gate.matches(authorization),true);assert.doesNotMatch(f.host.markup,/data-agent-channel-confirm-form/);
 }
});

test('a stale tenant catalog and obsolete gate cannot authorize a different visit',async()=>{
 const f=fixture(),oldRead=Promise.withResolvers();f.read(()=>oldRead.promise);const old=f.enter();f.state.user.companyId=2;f.gate.invalidate();oldRead.resolve({channels});assert.equal(await old,null);assert.equal(f.gate.context('agent'),null);
 f.read(null);const pending=f.enter();await tick();const staleSubmit=f.controls.form.listeners.submit;f.gate.invalidate();assert.equal(await pending,null);staleSubmit({preventDefault(){}});assert.equal(f.gate.context('agent'),null);
});

test('changing or removing a phone invalidates the confirmed authorization and pending reads',async()=>{
 const f=fixture(),first=f.enter();await tick();f.confirm();const authorization=await first;
 f.selection.select('111');assert.equal(f.gate.matches(authorization),false);
 const next=f.enter();await tick();f.confirm('222');const second=await next;
 f.selection.catalog({channels:[channels[0]],selected_phone_number_id:'111'});assert.equal(f.gate.matches(second),false);assert.equal(f.selection.current(),'111');
});

test('a new entry settles the previous pending gate and revalidates removed saved phones',async()=>{
 const f=fixture(),first=f.enter();await tick();const second=f.enter('knowledge');await tick();assert.equal(await first,null);assert.equal(f.gate.context('knowledge'),null);f.confirm('111');assert.equal((await second).phoneNumberId,'111');
 const removed=fixture({saved:'999'}),pending=removed.enter();await tick();assert.equal(removed.controls.select.value,'111');removed.confirm();assert.equal((await pending).phoneNumberId,'111');
});

test('registered display labels are escaped and a forged selection cannot authorize',async()=>{
 const f=fixture({numbers:[{...channels[0],verified_name:'<script>secret()</script>'},channels[1]]}),pending=f.enter();await tick();assert.match(f.host.markup,/&lt;script&gt;/);assert.doesNotMatch(f.host.markup,/<script>/);
 f.confirm('999');assert.equal(f.gate.context('agent'),null);f.confirm('111');assert.equal((await pending).phoneNumberId,'111');
});

test('leaving while metadata is loading never presents or authorizes the old gate',async()=>{
 const f=fixture(),read=Promise.withResolvers();f.read(()=>read.promise);const pending=f.enter();f.leave();read.resolve({channels});assert.equal(await pending,null);assert.doesNotMatch(f.host.markup,/data-agent-channel-confirm-form/);assert.equal(f.gate.context('agent'),null);
});

test('metadata failures offer a safe retry and still require confirmation before opening',async()=>{
 const f=fixture();f.read(()=>Promise.reject(Error('Sem conexão')));const pending=f.enter();await tick();assert.match(f.host.markup,/Tentar novamente/);assert.equal(f.gate.context('agent'),null);assert.equal(f.state.agentConfig,null);
 f.read(null);f.controls.retry.listeners.click();await tick();assert.match(f.host.markup,/Confirmar número/);assert.equal(f.gate.context('agent'),null);f.confirm('111');assert.equal((await pending).phoneNumberId,'111');assert.deepEqual(f.calls.map(call=>call.path),['/api/agent/channels','/api/agent/channels']);
});


test('friendly names lead both number confirmation and shared pickers while phone IDs retain their scope',async()=>{
 const numbers=[{...channels[0],friendly_name:'Comercial <Produção>'},{...channels[1],friendly_name:'Suporte'}],f=fixture({numbers}),pending=f.enter('knowledge');await tick();
 assert.match(f.host.markup,/>Comercial &lt;Produção&gt; · \+55 11 1111 · Canal A<\/option>/);assert.match(f.host.markup,/>Suporte · \+55 22 2222 · Canal B<\/option>/);
 assert.doesNotMatch(f.host.markup,/<Produção>/);assert.match(agentChannelPicker(numbers,'222'),/>Suporte · \+55 22 2222 · Canal B<\/option>/);f.confirm('222');assert.equal((await pending).phoneNumberId,'222');
});
