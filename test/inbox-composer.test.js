import test from 'node:test';
import assert from 'node:assert/strict';
import {bindInboxComposer,createInboxDraftStore,clearInboxDraftStorage,composerFiles} from '../public/assets/inbox-composer.js';
class Storage{
 values=new Map();get length(){return this.values.size;}key(index){return [...this.values.keys()][index]??null;}getItem(key){return this.values.get(key)??null;}setItem(key,value){this.values.set(key,String(value));}removeItem(key){this.values.delete(key);}
}
class Node extends EventTarget{
 style={};dataset={};isConnected=true;disabled=false;readOnly=false;inert=false;classes=new Set();classList={contains:name=>this.classes.has(name)};closest(){return null;}
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function event(type,values={}){const result=new Event(type,{cancelable:true});for(const [key,value] of Object.entries(values))Object.defineProperty(result,key,{value,configurable:true});return result;}
function fixture({scopeKey='company-a:user-1:conversation-10',storage=new Storage(),memory=null,onFiles=null}={}){
 const form=new Node(),text=new Node(),doc=new Node(),win=new Node(),drafts=[],scope={current:true,send:true,attach:true,blocked:false};text.value='';text.selectionStart=text.selectionEnd=text.scrollTop=0;text.setSelectionRange=(start,end)=>{text.selectionStart=start;text.selectionEnd=end;};Object.defineProperty(text,'scrollHeight',{get:()=>Math.max(42,text.value.split('\n').length*24+18)});form.querySelector=()=>text;form.contains=node=>node===text;doc.querySelector=()=>scope.blocked?{}:null;win.getComputedStyle=()=>({minHeight:'42px',maxHeight:'180px',borderTopWidth:'0px',borderBottomWidth:'0px'});win.requestAnimationFrame=callback=>setTimeout(callback,0);win.cancelAnimationFrame=clearTimeout;let submitted=0;
 form.requestSubmit=()=>form.dispatchEvent(event('submit'));
 const binding=bindInboxComposer({form,scopeKey,isCurrent:()=>scope.current,getDraft:()=>memory,onDraft:value=>drafts.push({...value}),onFiles,canSend:()=>scope.send,canAttach:()=>scope.attach,storage,debounceMs:10,styles:false,document:doc,window:win});
 form.addEventListener('submit',()=>{submitted++;binding.clear();});
 const input=value=>{text.value=value;text.selectionStart=text.selectionEnd=value.length;text.dispatchEvent(event('input'));};
 return {form,text,doc,win,scope,binding,storage,drafts,input,get submitted(){return submitted;},key:values=>text.dispatchEvent(event('keydown',{key:'Enter',...values}))};
}
test('draft storage isolates scopes, expires after one day, caps drafts and clears only its own namespace',()=>{
 const storage=new Storage();storage.setItem('other-feature','preserved');let clock=1000;const store=createInboxDraftStore({storage,now:()=>clock});store.write('company-a:user-1:10',{value:'Rascunho A',start:3,end:5});store.write('company-b:user-1:10',{value:'Rascunho B',start:0,end:1});assert.equal(store.read('company-a:user-1:10').value,'Rascunho A');assert.equal(store.read('company-b:user-1:10').value,'Rascunho B');clock+=86400000;assert.equal(store.read('company-a:user-1:10'),null);assert.equal(store.read('company-b:user-1:10'),null);
 for(let i=0;i<35;i++){clock++;store.write('draft-'+i,{value:'Sintético '+i});}assert.equal(storage.length,33);assert.equal(store.read('draft-0'),null);assert.equal(store.read('draft-34').value,'Sintético 34');assert.equal(store.write('oversized',{value:'a'.repeat(65536)}),false);assert.equal(store.read('oversized'),null);clearInboxDraftStorage(storage);assert.equal(storage.length,1);assert.equal(storage.getItem('other-feature'),'preserved');
});
test('storage failure never blocks editing and an empty in-memory draft beats stale persisted text',async()=>{
 const storage=new Storage(),store=createInboxDraftStore({storage});store.write('company-a:user-1:conversation-10',{value:'Texto persistido antigo'});const f=fixture({storage,memory:{value:'',start:0,end:0}});assert.equal(f.text.value,'');assert.equal(store.read('company-a:user-1:conversation-10'),null);f.input('Novo rascunho');await new Promise(resolve=>setTimeout(resolve,20));assert.equal(store.read('company-a:user-1:conversation-10').value,'Novo rascunho');f.binding.destroy();
 const denied=fixture({storage:{get length(){throw Error('Blocked');},getItem(){throw Error('Blocked');},setItem(){throw Error('Blocked');},removeItem(){throw Error('Blocked');}}});denied.input('Continua editável');denied.binding.flush();assert.equal(denied.drafts.at(-1).value,'Continua editável');denied.binding.destroy();
});
test('IME, legacy composition, held Enter, Shift+Enter, disabled scope and active layers never send; a plain Enter sends once',()=>{
 const f=fixture();f.input('Texto sintético');f.text.dispatchEvent(event('compositionstart'));f.key({});assert.equal(f.submitted,0);f.text.dispatchEvent(event('compositionend'));f.key({isComposing:true});f.key({keyCode:229});f.key({shiftKey:true});f.key({repeat:true});assert.equal(f.submitted,0);f.scope.blocked=true;f.key({});f.form.requestSubmit();assert.equal(f.submitted,0);f.scope.blocked=false;f.scope.send=false;f.key({});assert.equal(f.submitted,0);f.scope.send=true;f.key({});assert.equal(f.submitted,1);assert.equal(f.text.value,'');f.key({});assert.equal(f.submitted,1);f.binding.destroy();
});
test('explicit send clears persisted drafts and cancels a pending debounce; invalidated scopes cannot flush after logout',async()=>{
 const f=fixture(),store=createInboxDraftStore({storage:f.storage});f.input('Antes do envio');f.binding.flush();assert.equal(store.read('company-a:user-1:conversation-10').value,'Antes do envio');f.input('Mensagem preparada');f.key({});await new Promise(resolve=>setTimeout(resolve,20));assert.equal(store.read('company-a:user-1:conversation-10'),null);assert.equal(f.drafts.at(-1).value,'');f.input('Rascunho de outro contexto');f.scope.current=false;f.binding.destroy();await new Promise(resolve=>setTimeout(resolve,20));assert.equal(store.read('company-a:user-1:conversation-10'),null);
});
test('paste and drop only open the provided preview callback, preserve text, deduplicate a pending preview and never submit',async()=>{
 const pending=Promise.withResolvers(),received=[],file={name:'imagem-sintetica.png',size:10,type:'image/png'},f=fixture({onFiles:(files,context)=>{received.push({files,context});return pending.promise;}});f.input('Legenda ainda em rascunho');const pasted=event('paste',{clipboardData:{types:['Files'],files:[file]}});f.text.dispatchEvent(pasted);assert.equal(pasted.defaultPrevented,true);assert.equal(received.length,1);assert.equal(received[0].context.source,'paste');f.form.dispatchEvent(event('drop',{dataTransfer:{types:['Files'],files:[file]}}));assert.equal(received.length,1);pending.resolve();await tick();f.form.dispatchEvent(event('drop',{dataTransfer:{types:['Files'],files:[file]}}));await tick();assert.equal(received.length,2);assert.equal(received[1].context.source,'drop');assert.equal(f.text.value,'Legenda ainda em rascunho');assert.equal(f.submitted,0);f.scope.attach=false;f.text.dispatchEvent(event('paste',{clipboardData:{types:['Files'],files:[file]}}));assert.equal(received.length,2);const plain=event('paste',{clipboardData:{types:['text/plain'],files:[]}});f.text.dispatchEvent(plain);assert.equal(plain.defaultPrevented,false);f.binding.destroy();
 assert.deepEqual(composerFiles({items:[{kind:'string'},{kind:'file',getAsFile:()=>file}]}),[file]);
});
test('multiline input grows to its cap and clear collapses it; destroying a binding removes its input and keyboard effects',async()=>{
 const f=fixture();f.input('linha\n'.repeat(20));await new Promise(resolve=>setTimeout(resolve,5));assert.equal(f.text.style.height,'180px');assert.equal(f.text.style.overflowY,'auto');f.binding.clear();assert.equal(f.text.style.height,'42px');assert.equal(f.text.style.overflowY,'hidden');f.binding.destroy();const recorded=f.drafts.length;f.input('Depois de destruir');f.key({});assert.equal(f.submitted,0);assert.equal(f.drafts.length,recorded);
});
