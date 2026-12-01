import test from 'node:test';
import assert from 'node:assert/strict';
import {agentChannelPath,agentChannelPicker,createAgentChannelSelection} from '../public/assets/agent-channel-selection.js';
import {createAgentWorkspace} from '../public/assets/agent-workspace.js';
import {createAgentChannelConfirmation} from '../public/assets/agent-channel-confirmation.js';
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const catalog={channels:[{phone_number_id:'111',display_phone_number:'+55 11 1111',verified_name:'Canal A'},{phone_number_id:'222',display_phone_number:'+55 22 2222',verified_name:'Canal B'}],selected_phone_number_id:'111'};

test('channel selection is shared by both views, stable under active-number changes, and isolated by user/company',()=>{
 const state={user:{id:1,companyId:1}},store=new Map(),storage={getItem:key=>store.get(key),setItem:(key,value)=>store.set(key,value),removeItem:key=>store.delete(key)},scopedPreference=key=>`${key}:${state.user.companyId}:${state.user.id}`;
 const agent=createAgentChannelSelection({state,scopedPreference,storage}),knowledge=createAgentChannelSelection({state,scopedPreference,storage});
 agent.catalog(catalog);assert.equal(agent.current(),'111');agent.session(7);agent.draft('Regra de A');const old=agent.snapshot();
 knowledge.select('222');knowledge.session(9);knowledge.draft('Regra de B');assert.equal(agent.current(),'222');assert.equal(agent.matches(old),false);
 knowledge.catalog({...catalog,selected_phone_number_id:'111'});assert.equal(agent.current(),'222','global active/default cannot replace an owned preference');
 agent.select('111');assert.equal(agent.session(),7);assert.equal(agent.draft(),'Regra de A');agent.select('222');assert.equal(knowledge.draft(),'Regra de B');
 state.user.companyId=2;assert.equal(agent.current(),null);assert.equal(agent.draft(),'');assert.equal(agent.session(),null);assert.equal(agent.matches(old),false);
 state.user.companyId=1;assert.equal(knowledge.current(),'222');assert.equal(knowledge.draft(),'','drafts never cross identity resets');state.user.id=2;assert.equal(agent.current(),null);
});

test('catalog drops removed channels and URL scope cannot inject or duplicate a parameter',()=>{
 const state={},selection=createAgentChannelSelection({state,scopedPreference:()=> 'one'});selection.catalog(catalog);selection.select('222');selection.catalog({channels:[catalog.channels[0]],selected_phone_number_id:'111'});assert.equal(selection.current(),'111');
 assert.equal(agentChannelPath('/api/knowledge?x=1&phone_number_id=222','111'),'/api/knowledge?x=1&phone_number_id=111');assert.equal(agentChannelPath('/api/knowledge',null),'/api/knowledge');assert.equal(agentChannelPath('/api/knowledge','111&foreign=222'),'/api/knowledge');
 assert.equal(agentChannelPicker([catalog.channels[0]],'111'),'');assert.match(agentChannelPicker(catalog.channels,'222'),/data-agent-channel/);assert.match(agentChannelPicker(catalog.channels,'222'),/value="222" selected/);
});

function fixture({confirmation=false}={}){
 const state={view:'agent',user:{id:4,companyId:1,role:'admin',name:'Usuária'},agentCommandSessionId:null},calls=[],notices=[],dialogs=[];let version=1,visit=0,selected,power,settings,form,confirmationForm,confirmationCancel,nextRead=null,nextWrite=null;
 const control=(value='')=>({value,disabled:false,hidden:false,handlers:{},addEventListener(name,fn){this.handlers[name]=fn;},removeEventListener(name,fn){if(this.handlers[name]===fn)delete this.handlers[name];},setAttribute(){},focus(){},style:{}});
 const config=phone=>({phone_number_id:phone,name:phone==='222'?'Agente B':'Agente A',objective:'Atender',tone:'Natural',enabled:phone==='222'?1:0,autonomy_level:2});
 const response=phone=>({...catalog,selected_phone_number_id:phone,config:config(phone),sessions:[{id:phone==='222'?9:7}],learning:[],session:{id:phone==='222'?9:7,title:phone==='222'?'Conversa B':'Conversa A',messages:[{id:1,role:'assistant',content:phone==='222'?'Histórico apenas B':'Histórico apenas A',metadata:{}}],actions:[]}});
 const host={isConnected:true,loading:false,classList:{remove(name){if(name==='is-loading')host.loading=false;}},querySelector:selector=>({'[data-agent-channel-confirm-form]':confirmationForm,'[data-agent-channel-confirm-select]':selected,'[data-agent-channel-confirm-cancel]':confirmationCancel})[selector]||null,set innerHTML(html){this.markup=html;selected=control(html.match(/<option value="(\d+)" selected/)?.[1]||'111');confirmationForm=control();confirmationCancel=control();power=control();settings=control();const content=control(html.match(/<textarea name="content"[^>]*>([\s\S]*?)<\/textarea>/)?.[1]||''),send=control(),voice=control(),file=control(),cancel=control(),status=control();form={elements:{content},isConnected:true,querySelector:selector=>({'[type="submit"]':send,button:send,'[data-agent-voice]':voice,'[data-agent-audio-file]':file,'[data-agent-voice-cancel]':cancel,'[data-agent-composer-status]':status})[selector]||null,handlers:{},addEventListener(name,fn){this.handlers[name]=fn;},setAttribute(){}};}};
 const document={querySelector:selector=>({'#view-agent':host,'[data-agent-channel]':selected,'#toggle-agent-power':power,'#open-agent-settings':settings,'#agent-command-form':form})[selector]||null,querySelectorAll:()=>[],createElement(){const handlers={},elements={},fakeForm={elements,addEventListener:(name,fn)=>handlers[name]=fn},dialog={isConnected:false,set innerHTML(html){this.markup=html;for(const match of html.matchAll(/<input\b([^>]+)>/g)){const name=match[1].match(/name="([^"]+)"/)?.[1];if(name)elements[name]={value:match[1].match(/value="([^"]*)"/)?.[1]||'',checked:/\bchecked\b/.test(match[1])};}for(const match of html.matchAll(/<textarea\b[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/textarea>/g))elements[match[1]]={value:match[2]};for(const match of html.matchAll(/<select\b[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)){const options=[...match[2].matchAll(/<option\b([^>]+)>/g)],chosen=options.find(option=>/\bselected\b/.test(option[1]))||options[0];elements[match[1]]={value:chosen?.[1].match(/value="([^"]*)"/)?.[1]||''};}},querySelector:selector=>selector==='form'?fakeForm:{},querySelectorAll:()=>[],showModal(){},close(){this.closed=true;this.onclose?.();},remove(){this.isConnected=false;},handlers,elements};dialogs.push(dialog);return dialog;},body:{append:dialog=>dialog.isConnected=true}};
 const api=async(path,options={})=>{calls.push({path,options});if(options.method)return nextWrite?nextWrite(path,options):{id:17};if(path==='/api/agent/channels')return catalog;if(nextRead){const result=nextRead(path);if(result!==undefined)return result;}return response(new URL(path,'http://fixture').searchParams.get('phone_number_id')||'111');};
 const scopedPreference=key=>`${key}:${state.user.companyId}:${state.user.id}`,runtime={state,document,api,scopedPreference,captureContext:()=>{const old=version;return{api,toast:(...args)=>notices.push(args),isCurrent:()=>old===version&&state.view==='agent'};},toast:(...args)=>notices.push(args),setLoading(){host.loading=true;},setPageHeading(){},updateAgentNavigation(){},bindViewLinks(){},icon:()=>'',initials:()=> 'U',relativeTime:()=> 'agora',escapeHtml:value=>String(value??'')};
 if(confirmation){runtime.channelConfirmation=createAgentChannelConfirmation({state,scopedPreference,document});runtime.confirmChannel=preferredPhone=>runtime.channelConfirmation.enter({view:'agent',visitKey:++visit,api,isCurrent:runtime.captureContext('agent').isCurrent,host,preferredPhone});}
 return{state,host,calls,notices,dialogs,workspace:createAgentWorkspace(runtime),get form(){return form;},open(){settings.handlers.click();return dialogs.at(-1);},power:()=>power.handlers.click({currentTarget:power}),switch:phone=>{selected.value=phone;return selected.handlers.change({currentTarget:selected});},confirm(phone){selected.value=phone;confirmationForm.handlers.submit({preventDefault(){}});},cancel(){confirmationCancel.handlers.click();},write(fn){nextWrite=fn;},read(fn){nextRead=fn;},scope(){return createAgentChannelSelection({state,scopedPreference});},invalidate(){version++;runtime.channelConfirmation?.invalidate();}};
}

test('the gated workspace loads no config or chat until confirmation and confirms every phone change',async()=>{
 const f=fixture({confirmation:true}),opening=f.workspace.render();await tick();assert.deepEqual(f.calls.map(call=>call.path),['/api/agent/channels']);assert.doesNotMatch(f.host.markup,/Histórico apenas|toggle-agent-power|agent-command-form/);
 f.confirm('222');await opening;assert.match(f.host.markup,/Histórico apenas B/);assert.ok(f.calls[1].path.includes('phone_number_id=222'));
 const switching=f.switch('111');await tick();assert.equal(f.calls.length,3);assert.equal(f.calls.at(-1).path,'/api/agent/channels');assert.doesNotMatch(f.host.markup,/Histórico apenas|toggle-agent-power|agent-command-form/);f.confirm('111');await switching;assert.match(f.host.markup,/Histórico apenas A/);assert.ok(f.calls.at(-1).path.includes('phone_number_id=111'));
 const cancel=f.switch('222');await tick();const count=f.calls.length;f.cancel();await cancel;assert.equal(f.calls.length,count);assert.equal(f.host.markup,'');assert.equal(f.state.agentConfig,null);
});

test('the real workspace selects an independent number, settings, messages and composer draft through scoped requests',async()=>{
 const f=fixture();await f.workspace.render();assert.ok(f.host.markup.indexOf('data-agent-channel')<f.host.markup.indexOf('toggle-agent-power'));assert.match(f.host.markup,/Histórico apenas A/);f.form.elements.content.value='Rascunho A';await f.switch('222');assert.match(f.host.markup,/Agente B/);assert.match(f.host.markup,/Histórico apenas B/);assert.doesNotMatch(f.host.markup,/Histórico apenas A/);assert.equal(f.form.elements.content.value,'');
 await f.power();const power=f.calls.find(call=>call.options.method==='PUT');assert.equal(new URL(power.path,'http://fixture').searchParams.get('phone_number_id'),'222');assert.equal(power.options.body.enabled,false);
 f.form.elements.content.value='Rascunho B';await f.switch('111');assert.equal(f.form.elements.content.value,'Rascunho A');await f.switch('222');assert.equal(f.form.elements.content.value,'Rascunho B');assert.equal(f.state.agentCommandSessionId,9);
});

test('late settings completion in number A cannot reset settings or paint number B',async()=>{
 const f=fixture();await f.workspace.render();const old=f.open(),save=deferred();old.elements.name.value='Nome A';old.handlers.input();f.write(()=>save.promise);const pending=old.handlers.submit({preventDefault(){}});await f.switch('222');const current=f.open();current.elements.name.value='Rascunho B';current.handlers.input();const before=f.calls.length;save.resolve({});await pending;assert.equal(f.calls.length,before);assert.deepEqual(f.notices,[]);assert.equal(old.closed,true);current.close();assert.equal(f.open().elements.name.value,'Rascunho B');
});

test('a pending command response cannot apply session or draft state to another number',async()=>{
 const f=fixture();await f.workspace.render();f.form.elements.content.value='Instrução A';const write=deferred();f.write(()=>write.promise);const oldForm=f.form,pending=oldForm.handlers.submit({preventDefault(){}});await tick();assert.equal(new URL(f.calls.at(-1).path,'http://fixture').searchParams.get('phone_number_id'),'111');await f.switch('222');f.form.elements.content.value='Rascunho B';write.resolve({});await pending;assert.match(f.host.markup,/Histórico apenas B/);assert.equal(f.state.agentCommandSessionId,9);assert.equal(f.form.elements.content.value,'Rascunho B');assert.deepEqual(f.notices,[]);await f.switch('111');assert.equal(f.form.elements.content.value,'','confirmed A cannot replay as a new draft');
});

test('an older workspace read cannot repaint after a newer phone selection',async()=>{
 const f=fixture();await f.workspace.render();const old=deferred();f.read(path=>new URL(path,'http://fixture').searchParams.get('phone_number_id')==='111'?old.promise:undefined);const pending=f.workspace.render();f.scope().select('222');await f.workspace.render();const markup=f.host.markup;old.resolve({...catalog,config:{phone_number_id:'111',name:'Resposta A antiga'},sessions:[],learning:[],session:null});await assert.rejects(pending,error=>error.staleRequest===true);assert.equal(f.host.markup,markup);assert.match(markup,/Agente B/);
});


test('an uncertain retry keeps the same request identity after switching away and returning',async()=>{
 const f=fixture();await f.workspace.render();f.form.elements.content.value='Use respostas breves';f.write(()=>Promise.reject(Error('Tempo esgotado')));await f.form.handlers.submit({preventDefault(){}});const first=f.calls.find(call=>call.options.body?.content==='Use respostas breves');assert.equal(f.form.elements.content.value,'Use respostas breves');await f.switch('222');f.form.elements.content.value='Rascunho B';await f.switch('111');const gate=deferred();f.write(()=>gate.promise);const pending=f.form.handlers.submit({preventDefault(){}});await tick();const second=f.calls.filter(call=>call.options.body?.content==='Use respostas breves').at(-1);assert.equal(second.options.body.client_request_id,first.options.body.client_request_id);await f.switch('222');gate.resolve({});await pending;assert.equal(f.form.elements.content.value,'Rascunho B');await f.switch('111');assert.equal(f.form.elements.content.value,'');
});


const workspaceB=()=>({...catalog,selected_phone_number_id:'222',config:{phone_number_id:'222',name:'Agente B',objective:'Atender',tone:'Natural',enabled:1},sessions:[],learning:[],session:null});
test('internal phone renders clear their own loading indicator on success and failure',async()=>{
 const f=fixture();await f.workspace.render();assert.equal(f.host.loading,false);const gate=deferred();f.read(path=>path.includes('phone_number_id=222')?gate.promise:undefined);const pending=f.switch('222');assert.equal(f.host.loading,true);gate.resolve(workspaceB());await pending;assert.equal(f.host.loading,false);await f.switch('111');f.read(path=>path.includes('phone_number_id=222')?Promise.reject(Error('Offline')):undefined);await f.switch('222');assert.equal(f.host.loading,false);assert.equal(f.notices.at(-1)[0],'Não foi possível abrir o agente');
});

test('an obsolete phone read cannot clear the new phone’s loading indicator',async()=>{
 const f=fixture();await f.workspace.render();const old=deferred(),next=deferred();f.read(path=>path.includes('phone_number_id=222')?next.promise:old.promise);const pending=f.workspace.render();f.scope().select('222');const current=f.workspace.render();assert.equal(f.host.loading,true);old.resolve({...catalog,config:{phone_number_id:'111'},sessions:[],learning:[],session:null});await assert.rejects(pending,error=>error.staleRequest===true);assert.equal(f.host.loading,true);next.resolve(workspaceB());await current;assert.equal(f.host.loading,false);
});


test('the sidebar tone reflects structured behavior while preserving legacy-only profiles',async()=>{
 const f=fixture();f.read(()=>({...catalog,config:{phone_number_id:'111',name:'Agente A',objective:'Atender',tone:'Tom legado desatualizado',behavior:{tone:'formal'}},sessions:[],learning:[],session:null}));await f.workspace.render();assert.match(f.host.markup,/<dt>Tom<\/dt><dd>Formal<\/dd>/);assert.doesNotMatch(f.host.markup,/Tom legado desatualizado/);f.read(()=>({...catalog,config:{phone_number_id:'111',name:'Agente A',objective:'Atender',tone:'Descrição legada preservada'},sessions:[],learning:[],session:null}));await f.workspace.render();assert.match(f.host.markup,/<dt>Tom<\/dt><dd>Descrição legada preservada<\/dd>/);
});
