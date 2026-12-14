import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const correction=source.slice(source.indexOf('function openAiCorrection(messageId) {'),source.indexOf('\nfunction redrawMessageHistory()'));
const deferred=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve};};
function fixture({phone='111',metadata={}}={}){
 const conversation={id:1,phone_number_id:'999',agent_phone_number_id:phone,messages:[{id:1,direction:'inbound',content:'Qual é o prazo?'},{id:2,direction:'outbound',content:'Resposta',metadata}]};
 const state={selectedConversation:conversation},calls=[],notices=[];let company=1,csrf='session-one',closed=0,submit;
 const button={disabled:false},form={querySelector:()=>button},modal={hidden:true};
 const host={innerHTML:'',querySelectorAll:()=>[],querySelector:()=>({addEventListener:(event,handler)=>submit=handler})};
 const context={state,Object,JSON,FormData:class{*[Symbol.iterator](){yield ['instruction','Não use emojis.'];}},parseJson:value=>typeof value==='string'?JSON.parse(value):value||{},scopedPreference:key=>`${company}:${key}`,companyRequestHeaders:()=>({'X-Company-ID':String(company)}),document:{querySelector:selector=>selector==='#detail-modal'?modal:host},icon:()=>'',escapeHtml:value=>String(value),openModal:()=>modal.hidden=false,closeModals:()=>{closed++;modal.hidden=true;},toast:(...args)=>notices.push(args),api:async(path,options)=>{calls.push({path,options});return {};}};
 Object.defineProperty(context,'csrfToken',{get:()=>csrf});
 vm.createContext(context);vm.runInContext(correction,context);
 return{state,calls,notices,button,context,open:()=>context.openAiCorrection(2),submit:()=>submit({preventDefault(){},currentTarget:form}),session:value=>csrf=value,company:value=>company=value,closed:()=>closed};
}

test('learning from a message uses the conversation number and captured organization/session, never another selected agent',async()=>{
 const f=fixture();f.open();await f.submit();assert.equal(f.calls.length,1);const {path,options}=f.calls[0];assert.equal(path,'/api/agent/learning');assert.equal(options.body.phone_number_id,'111');assert.equal(options.body.source_message_id,2);assert.equal(options.headers['X-Company-ID'],'1');assert.equal(options.headers['X-CSRF-Token'],'session-one');assert.equal(f.closed(),1);
});

test('explicit message channel takes precedence while an ambiguous conversation fails closed',async()=>{
 const message=fixture({phone:null,metadata:JSON.stringify({phone_number_id:'222'})});message.open();await message.submit();assert.equal(message.calls[0].options.body.phone_number_id,'222');
 const ambiguous=fixture({phone:null});ambiguous.open();assert.equal(ambiguous.calls.length,0);assert.equal(ambiguous.notices[0][0],'Selecione o número do agente');
});

test('a stale correction cannot submit after company/session/contact changes or close a newer screen',async()=>{
 for(const change of [f=>f.company(2),f=>f.session('new'),f=>f.state.selectedConversation={id:2}]){
  const f=fixture();f.open();change(f);await f.submit();assert.equal(f.calls.length,0);
 }
 const f=fixture(),wait=deferred();f.context.api=async(path,options)=>{f.calls.push({path,options});return wait.promise;};f.open();const pending=f.submit();assert.equal(f.button.disabled,true);await f.submit();assert.equal(f.calls.length,1);f.session('new');wait.resolve({});await pending;assert.equal(f.closed(),0);assert.deepEqual(f.notices,[]);
});
