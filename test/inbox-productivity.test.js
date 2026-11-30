import test from 'node:test';
import assert from 'node:assert/strict';
import {bindInboxProductivity,inboxShortcutCommand,nextInboxConversation} from '../public/assets/inbox-productivity.js';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};

function fixture({mobile=false}={}){
 const handlers=()=>new Map();let selected=2,current=true,ids=[1,2,3],selectGate=null;const calls=[];
 const emit=(node,type,event)=>{event.type=type;for(const capture of[true,false])for(const entry of [...(node.events.get(type)||[])])if(entry.capture===capture)entry.callback(event);};
 const doc={events:handlers(),activeElement:null,querySelectorAll(){return [...body.children.filter(node=>node.tagName==='DIALOG'&&node.open),...layers.filter(node=>!node.hidden)];}};
 const addMethods=node=>Object.assign(node,{addEventListener(type,callback,options){const list=this.events.get(type)||[];list.push({callback,capture:options===true||options?.capture===true,once:options?.once});this.events.set(type,list);},removeEventListener(type,callback){this.events.set(type,(this.events.get(type)||[]).filter(item=>item.callback!==callback));}});
 addMethods(doc);
 function element(tag,id=''){
  const node=addMethods({tagName:tag.toUpperCase(),id,events:handlers(),dataset:{},attributes:{},children:[],isConnected:true,hidden:false,disabled:false,readOnly:false,value:'',textContent:'',open:false,parentElement:null,className:'',innerHTML:'',
   setAttribute(key,value){this.attributes[key]=String(value);},getAttribute(key){return this.attributes[key];},hasAttribute(key){return Object.hasOwn(this.attributes,key);},
   append(child){child.parentElement=this;child.isConnected=true;this.children.push(child);},remove(){this.isConnected=false;if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(node=>node!==this);},
   getClientRects(){return this.isConnected&&!this.hidden?[{}]:[];},focus(){if(doc.activeElement===this)return;doc.activeElement=this;emit(doc,'focusin',{target:this});},scrollIntoView(){this.scrolled=(this.scrolled||0)+1;},
   matches(selector){return selector.split(',').some(part=>part.trim()==='#'+this.id);},
   closest(selector){if(selector.includes('[inert]'))return null;if(selector.includes('input,textarea,select')&&['INPUT','TEXTAREA','SELECT'].includes(this.tagName))return this;if(selector.includes('select,[role="combobox"]')&&this.tagName==='SELECT')return this;if(selector==='[data-close-tools]'&&this.closeTools)return this;if(selector==='[data-inbox-shortcuts]'&&Object.hasOwn(this.dataset,'inboxShortcuts'))return this;if(selector==='[data-shortcuts-close]'&&this.shortcutClose)return this;if(selector==='[data-shortcut-action]'&&this.dataset.shortcutAction)return this;return this.parentElement?.closest?.(selector)||null;},
   querySelector(selector){if(selector==='[data-inbox-shortcuts]')return this.children.find(node=>Object.hasOwn(node.dataset,'inboxShortcuts'))||null;if(selector==='[data-inbox-shortcut-status]')return this.children.find(node=>Object.hasOwn(node.dataset,'inboxShortcutStatus'))||null;return null;},
   showModal(){this.open=true;},close(){this.open=false;const entries=[...(this.events.get('close')||[])];for(const entry of entries){entry.callback();if(entry.once)this.removeEventListener('close',entry.callback);}}});
  return node;
 }
 const body=element('body'),root=element('section','view-inbox'),heading=element('div'),search=element('input','conversation-search'),composer=element('textarea'),rows=new Map([1,2,3].map(id=>[id,element('button')])),emoji=element('section','emoji-picker'),attachment=element('section','attachment-menu'),trigger=element('button','toggle-emoji'),other=element('input','contact-field'),layers=[];emoji.hidden=attachment.hidden=true;
 for(const node of[root,other])body.append(node);for(const node of[heading,search,composer,emoji,attachment,trigger,...rows.values()])root.append(node);doc.body=body;doc.activeElement=body;
 doc.createElement=tag=>element(tag);root.ownerDocument=doc;
 const rootQuery=selector=>selector==='.conversation-tools-heading'?heading:selector==='#conversation-search'?search:selector==='#message-form textarea'?composer:selector==='[data-inbox-shortcuts]'?heading.querySelector(selector):selector==='[data-inbox-shortcut-status]'?heading.querySelector(selector):selector==='.chat-column[aria-busy="true"]'?null:rows.get(Number(selector.match(/data-conversation="(\d+)"/)?.[1]))||null;
 root.querySelector=rootQuery;root.querySelectorAll=selector=>selector==='#emoji-picker,#attachment-menu'?[emoji,attachment]:[];
 doc.querySelectorAll=()=>[...body.children.filter(node=>node.tagName==='DIALOG'&&node.open),...layers.filter(node=>!node.hidden),...[emoji,attachment].filter(node=>!node.hidden)];
 const win={queueMicrotask,requestAnimationFrame:callback=>setImmediate(callback),cancelAnimationFrame:clearImmediate,matchMedia:()=>({matches:mobile}),getComputedStyle:()=>({visibility:'visible'})};
 const controller=bindInboxProductivity({root,document:doc,window:win,isCurrent:()=>current,getConversationIds:()=>ids,getSelectedId:()=>selected,onSelect:async id=>{calls.push(id);if(selectGate)await selectGate.promise;selected=id;controller.refresh();}});
 const event=(key,target=doc.activeElement,props={})=>({key,target,defaultPrevented:false,isComposing:false,repeat:false,altKey:false,shiftKey:false,ctrlKey:false,metaKey:false,preventDefault(){this.defaultPrevented=true;},stopPropagation(){},...props});
 const key=(name,target,props)=>{const value=event(name,target,props);emit(doc,'keydown',value);return value;};
 return{doc,root,heading,search,composer,rows,emoji,attachment,trigger,other,body,layers,calls,controller,key,emit,event,element,get selected(){return selected;},set selected(value){selected=value;},set current(value){current=value;},set gate(value){selectGate=value;},set ids(value){ids=value;}};
}

test('shortcut matching keeps global search and modified text editing keys untouched, with bounded filtered-list navigation',()=>{
 assert.equal(inboxShortcutCommand({key:'k',altKey:true,shiftKey:true}),'search');assert.equal(inboxShortcutCommand({key:'m',altKey:true,shiftKey:true}),'composer');assert.equal(inboxShortcutCommand({key:'ArrowDown',altKey:true}),'next');assert.equal(inboxShortcutCommand({key:'ArrowUp',altKey:true}),'previous');
 assert.equal(inboxShortcutCommand({key:'',code:'KeyK',altKey:true,shiftKey:true}),'search');assert.equal(inboxShortcutCommand({key:'Â',code:'KeyM',altKey:true,shiftKey:true}),'composer');
 for(const props of [{ctrlKey:true},{metaKey:true},{isComposing:true},{repeat:true},{defaultPrevented:true}])assert.equal(inboxShortcutCommand({key:'ArrowDown',altKey:true,...props}),null);
 assert.equal(inboxShortcutCommand({key:'k',ctrlKey:true}),null);assert.equal(nextInboxConversation([1,'2',2,-1,3],2,1),3);assert.equal(nextInboxConversation([1,2,3],3,1),null);assert.equal(nextInboxConversation([1,2,3],null,-1),3);
});

test('search Enter opens exactly one first result; Down focuses without selecting and typing/IME/layers are preserved',async()=>{
 const f=fixture();f.search.value='Cliente';f.search.focus();f.key('ArrowDown',f.search);assert.equal(f.doc.activeElement,f.rows.get(1));assert.equal(f.calls.length,0);
 f.search.focus();const gate=deferred();f.gate=gate;assert.equal(f.key('Enter',f.search).defaultPrevented,true);f.key('Enter',f.search);assert.deepEqual(f.calls,[1]);gate.resolve();await tick();assert.equal(f.selected,1);assert.equal(f.doc.activeElement,f.composer);
 for(const target of[f.search,f.composer,f.other])assert.equal(f.key('ArrowDown',target,{altKey:true}).defaultPrevented,false);
 const before=f.calls.length;f.key('Enter',f.search,{isComposing:true});assert.equal(f.calls.length,before);f.layers.push(f.element('dialog'));f.key('Enter',f.search);assert.equal(f.calls.length,before);
 f.controller.destroy();
});

test('next/previous navigate only filtered IDs and repeated refresh does not multiply listeners or buttons',async()=>{
 const f=fixture();f.ids=[2,3];for(let index=0;index<8;index++)f.controller.refresh();assert.equal(f.heading.children.filter(node=>Object.hasOwn(node.dataset,'inboxShortcuts')).length,0);assert.equal(f.heading.children.filter(node=>Object.hasOwn(node.dataset,'inboxShortcutStatus')).length,1);
 f.key('ArrowDown',f.body,{altKey:true});await tick();assert.deepEqual(f.calls,[3]);assert.equal(f.doc.activeElement,f.rows.get(3));f.key('ArrowDown',f.rows.get(3),{altKey:true});await tick();assert.deepEqual(f.calls,[3]);f.key('ArrowUp',f.rows.get(3),{altKey:true});await tick();assert.deepEqual(f.calls,[3,2]);f.controller.destroy();f.key('ArrowUp',f.body,{altKey:true});assert.deepEqual(f.calls,[3,2]);
});

test('late conversation opening cannot steal newly chosen focus, reopen a stale tenant or summon the mobile keyboard',async()=>{
 for(const kind of['new-focus','stale','mobile']){const f=fixture({mobile:kind==='mobile'}),gate=deferred();f.gate=gate;f.search.value='Cliente';f.search.focus();f.key('Enter',f.search);if(kind==='new-focus')f.other.focus();if(kind==='stale')f.current=false;gate.resolve();await tick();assert.notEqual(f.doc.activeElement,f.composer);if(kind==='new-focus')assert.equal(f.doc.activeElement,f.other);f.controller.destroy();}
});

test('typing or changing filters during a slow search opening never moves focus to the old result',async()=>{
 for(const kind of['typing','filter']){const f=fixture(),gate=deferred();f.gate=gate;f.search.value='Cliente';f.search.focus();f.key('Enter',f.search);if(kind==='typing'){f.search.value='Cliente novo';f.emit(f.doc,'input',{target:f.search});}else f.ids=[2,3];gate.resolve();await tick();assert.equal(f.doc.activeElement,f.search);assert.deepEqual(f.calls,[1]);f.controller.destroy();}
});

test('Escape delegates contextual closing and restores the composer only if the user has not moved to another field',async()=>{
 const f=fixture();f.emoji.hidden=false;f.trigger.focus();f.key('Escape',f.trigger);assert.equal(f.emoji.hidden,false,'The module leaves contextual dismissal to its existing owner');f.emoji.hidden=true;await tick();assert.equal(f.doc.activeElement,f.composer);
 f.emoji.hidden=false;f.trigger.focus();f.key('Escape',f.trigger);f.emoji.hidden=true;f.other.focus();await tick();assert.equal(f.doc.activeElement,f.other);f.composer.readOnly=true;assert.equal(f.controller.focusComposer(),false);
 f.emoji.hidden=false;f.trigger.focus();f.key('Escape',f.trigger);f.emoji.hidden=true;f.controller.destroy();await tick();assert.equal(f.doc.activeElement,f.trigger,'Destroy cancels the pending contextual-focus frame');
});

test('the help is available by keyboard without a visible toolbar button, restores focus and is removed on stale destruction',()=>{
 const f=fixture(),button=f.rows.get(2);button.focus();assert.equal(f.key('h',button,{altKey:true,shiftKey:true}).defaultPrevented,true);const dialog=f.body.children.find(node=>node.tagName==='DIALOG');assert.ok(dialog.open);assert.match(dialog.innerHTML,/Ctrl\/Cmd \+ K/);f.controller.openHelp();assert.equal(f.body.children.filter(node=>node.tagName==='DIALOG').length,1);dialog.close();assert.equal(dialog.isConnected,false);assert.equal(f.doc.activeElement,button);f.controller.openHelp();f.current=false;f.controller.destroy();assert.equal(f.body.children.filter(node=>node.tagName==='DIALOG').length,0);assert.equal(f.heading.children.length,0);
});
