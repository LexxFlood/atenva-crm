import test from 'node:test';
import assert from 'node:assert/strict';
import {bindChatTools} from '../public/assets/chat-tools.js';
import {readMessageSendProgress} from '../public/assets/message-send-progress.js';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const result=(status,payload,accepted=false)=>new Response((accepted?'{"type":"provider_accepted"}\n':'')+JSON.stringify({type:'result',status,payload})+'\n');

// The complete production binder runs against DOM event objects; API transport
// uses the real NDJSON parser and never contacts a provider.
async function fixture(){
 const previous={document:globalThis.document,FileReader:globalThis.FileReader},requests=[],sent=[],reconciled=[],errors=[];let current=true,dialog=null;
 function node(tag='div'){
  const events=new Map(),item={tagName:tag.toUpperCase(),isConnected:false,hidden:false,disabled:false,textContent:'',value:'',dataset:{},classList:{add(){},remove(){},toggle(){}},setAttribute(){},focus(){},contains(){return false;},closest(){return null;},querySelector(){return null;},querySelectorAll(){return [];},append(){},replaceChildren(){},remove(){this.isConnected=false;},
   addEventListener(type,handler,{signal}={}){const handlers=events.get(type)||[];handlers.push(handler);events.set(type,handlers);signal?.addEventListener('abort',()=>events.set(type,(events.get(type)||[]).filter(candidate=>candidate!==handler)),{once:true});},
   async dispatch(type){const event={target:this,currentTarget:this,preventDefault(){}};for(const handler of events.get(type)||[])await handler(event);await this['on'+type]?.(event);}
  };return item;
 }
 const text=node('textarea');text.value='Rascunho da conversa';text.selectionStart=text.selectionEnd=text.value.length;
 const emoji=node(),menu=node(),emojiButton=node('button'),clip=node('button'),fileInput=node('input'),emojiInput=node('input'),tone=node('select'),grid=node(),count=node();tone.value='all';emoji.hidden=menu.hidden=true;
 emoji.querySelector=selector=>({'input':emojiInput,'select':tone,'.emoji-grid':grid,'.emoji-count':count})[selector]||null;
 const map={'#emoji-picker':emoji,'#attachment-menu':menu,'#message-form textarea':text,'#toggle-emoji':emojiButton,'#toggle-attachments':clip,'#chat-file':fileInput};
 const root=node();root.isConnected=true;root.querySelector=selector=>map[selector]||null;
 const document=node('document');document.body=node('body');document.body.isConnected=true;document.body.append=child=>{child.isConnected=true;dialog=child;};
 document.createElement=tag=>{const item=node(tag);if(tag!=='dialog')return item;const form=node('form'),label=node('label'),caption=node('textarea'),button=node('button'),status=node('p'),area=node(),cancel=[node('button'),node('button')];caption.value='Legenda do contrato';item.form=form;item.caption=caption;item.button=button;item.status=status;item.open=false;item.querySelector=selector=>({'form':form,'form label':label,'textarea':caption,'[type=submit]':button,'[role=status]':status,'.attachment-preview':area})[selector]||null;item.querySelectorAll=selector=>selector==='[data-cancel]'?cancel:[];item.showModal=()=>{item.open=true;};item.close=()=>{item.open=false;void item.dispatch('close');};return item;};
 globalThis.document=document;
 globalThis.FileReader=class{readAsDataURL(){this.result='data:application/pdf;base64,cGRm';queueMicrotask(()=>this.onload?.());}};
 const api=(path,options)=>{const pending=deferred();requests.push({path,options,pending});return pending.promise.then(async response=>{const parsed=await readMessageSendProgress(response.body,options.onProviderAccepted||(()=>{}));if(parsed.status<200||parsed.status>=300)throw Object.assign(Error(parsed.payload.error||'Histórico não confirmado.'),{status:parsed.status,code:parsed.payload.code});return parsed.payload;});};
 const cleanup=bindChatTools({root,api,conversationId:42,isCurrent:()=>current,onSent:delivery=>sent.push(delivery),onReconcile:()=>reconciled.push(42),onError:message=>errors.push(message)});
 fileInput.files=[{name:'contrato.pdf',size:3,type:'application/pdf'}];await fileInput.dispatch('change');await tick();assert.ok(dialog,'the real file-change handler opens a preview');
 return {requests,sent,reconciled,errors,text,get dialog(){return dialog;},submit:()=>dialog.form.dispatch('submit'),invalidate(){current=false;},cleanup,
  async close(){cleanup();await tick();globalThis.document=previous.document;globalThis.FileReader=previous.FileReader;}};
}

for(const failure of ['durable503','closed502'])test(`provider accepted followed by ${failure} offers history reconciliation without another upload`,async()=>{
 const f=await fixture();try{const pending=f.submit();await f.submit();assert.equal(f.requests.length,1,'in-flight submissions are single-flight');assert.equal(f.requests[0].path,'/api/conversations/42/attachments');assert.equal(f.requests[0].options.headers.Accept,'application/x-ndjson');
  f.requests[0].pending.resolve(failure==='durable503'?result(503,{code:'SNAPSHOT_TIMEOUT'},true):new Response('{"type":"provider_accepted"}\n'));await pending;
  assert.equal(f.dialog.button.textContent,'Ver histórico');assert.equal(f.dialog.button.disabled,false);assert.match(f.dialog.status.textContent,/WhatsApp|aceit|histórico/i);assert.deepEqual(f.sent,[]);assert.equal(f.text.value,'Rascunho da conversa');
  await f.submit();assert.equal(f.requests.length,1,'the second submit reconciles rather than sending again');assert.deepEqual(f.reconciled,[42]);assert.deepEqual(f.sent,[]);assert.equal(f.dialog.isConnected,false);
 }finally{await f.close();}
});

test('a 503 before provider acceptance retains the preview and allows one explicit retry to succeed',async()=>{
 const f=await fixture();try{const first=f.submit();f.requests[0].pending.resolve(result(503,{code:'SNAPSHOT_BUSY'}));await first;assert.equal(f.dialog.button.textContent,'Tentar novamente');assert.equal(f.dialog.button.disabled,false);assert.equal(f.dialog.isConnected,true);assert.equal(f.dialog.caption.value,'Legenda do contrato');assert.deepEqual(f.reconciled,[]);assert.deepEqual(f.sent,[]);
  const second=f.submit();assert.equal(f.requests.length,2);const delivery={id:77,message:{id:77,status:'sent',direction:'outbound'}};f.requests[1].pending.resolve(result(200,delivery,true));await second;assert.deepEqual(f.sent,[delivery]);assert.deepEqual(f.reconciled,[]);assert.equal(f.dialog.isConnected,false);assert.equal(f.text.value,'Rascunho da conversa');
 }finally{await f.close();}
});

test('a changed conversation or cleanup suppresses late acceptance, success, error and reconciliation callbacks',async()=>{
 for(const invalidate of [f=>f.invalidate(),f=>f.cleanup()]){
  for(const outcome of ['success','failure']){const f=await fixture();try{const pending=f.submit(),status=f.dialog.status.textContent,button=f.dialog.button.textContent;invalidate(f);f.requests[0].pending.resolve(outcome==='success'?result(200,{id:77},true):result(503,{code:'SNAPSHOT_TIMEOUT'},true));await pending;assert.deepEqual(f.sent,[]);assert.deepEqual(f.reconciled,[]);assert.equal(f.dialog.status.textContent,status,'stale acceptance cannot repaint the preview');assert.equal(f.dialog.button.textContent,button);await f.submit();assert.equal(f.requests.length,1,'stale preview handlers cannot upload or reconcile');}finally{await f.close();}}
 }
});

test('an accepted preview that becomes stale before the history action never reconciles another conversation',async()=>{
 const f=await fixture();try{const pending=f.submit();f.requests[0].pending.resolve(result(503,{code:'SNAPSHOT_TIMEOUT'},true));await pending;assert.equal(f.dialog.button.textContent,'Ver histórico');f.invalidate();await f.submit();assert.equal(f.requests.length,1);assert.deepEqual(f.reconciled,[]);assert.deepEqual(f.sent,[]);}finally{await f.close();}
});
