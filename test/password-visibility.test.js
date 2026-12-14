import test from 'node:test';
import assert from 'node:assert/strict';
import {bindPasswordVisibility} from '../public/assets/password-visibility.js';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
 let observer=null,scheduled=false,pending=[];
 const document=new EventTarget();document.defaultView=new EventTarget();
 const mutation=record=>{if(!observer||!record.target.isConnected||record.type==='attributes'&&!observer.options.attributeFilter.includes(record.attributeName))return;pending.push(record);if(!scheduled){scheduled=true;queueMicrotask(()=>{scheduled=false;const records=pending;pending=[];observer?.callback(records);});}};
 class Element{
  constructor(tag){this.tagName=tag.toUpperCase();this.nodeType=1;this.children=[];this.attributes=new Map();this.ownerDocument=document;this.parentElement=null;this.value='';this.selectionStart=0;this.selectionEnd=0;this.selectionDirection='none';this.textContent='';this.classList={contains:cls=>(this.attributes.get('class')||'').split(/\s+/).includes(cls),add:cls=>{const all=new Set((this.attributes.get('class')||'').split(/\s+/).filter(Boolean));all.add(cls);this.setAttribute('class',[...all].join(' '));},remove:cls=>this.setAttribute('class',(this.attributes.get('class')||'').split(/\s+/).filter(value=>value!==cls).join(' '))};}
  get isConnected(){return this===document.documentElement||Boolean(this.parentElement?.isConnected);}
  get id(){return this.getAttribute('id')||'';}set id(value){this.setAttribute('id',value);}
  get type(){return this.getAttribute('type')||'text';}set type(value){this.setAttribute('type',value);}
  get hidden(){return this.attributes.has('hidden');}set hidden(value){if(value)this.setAttribute('hidden','');else this.removeAttribute('hidden');}
  get disabled(){return this.attributes.has('disabled');}set disabled(value){if(value)this.setAttribute('disabled','');else this.removeAttribute('disabled');}
  get open(){return this.attributes.has('open');}set open(value){if(value)this.setAttribute('open','');else this.removeAttribute('open');}
  setAttribute(name,value){if(this.attributes.get(name)===String(value))return;this.attributes.set(name,String(value));mutation({type:'attributes',target:this,attributeName:name});}
  getAttribute(name){return this.attributes.has(name)?this.attributes.get(name):null;}
  removeAttribute(name){if(!this.attributes.delete(name))return;mutation({type:'attributes',target:this,attributeName:name});}
  append(child){this.insertBefore(child,null);}
  insertBefore(child,before){child.remove();const index=before?this.children.indexOf(before):this.children.length;if(index<0)throw Error('Invalid DOM cursor');this.children.splice(index,0,child);child.parentElement=this;mutation({type:'childList',target:this,addedNodes:[child],removedNodes:[]});}
  remove(){const parent=this.parentElement;if(!parent)return;parent.children.splice(parent.children.indexOf(this),1);this.parentElement=null;mutation({type:'childList',target:parent,addedNodes:[],removedNodes:[this]});}
  contains(node){return node===this||this.children.some(child=>child.contains(node));}
  matches(selector){return selector.split(',').some(part=>{part=part.trim();if(part===':disabled')return this.disabled||Boolean(this.parentElement?.closest('fieldset[disabled]'));if(part.startsWith('.'))return this.classList.contains(part.slice(1));const match=part.match(/^([a-z]+)?(?:\[([\w-]+)(?:="?([^"\]]*)"?)?\])?$/i);if(!match)return false;return (!match[1]||this.tagName===match[1].toUpperCase())&&(!match[2]||this.attributes.has(match[2])&&(match[3]===undefined||this.getAttribute(match[2])===match[3]));});}
  closest(selector){return this.matches(selector)?this:this.parentElement?.closest(selector)||null;}
  querySelectorAll(selector){return this.children.flatMap(child=>[...(child.matches(selector)?[child]:[]),...child.querySelectorAll(selector)]);}
  setSelectionRange(start,end,direction='none'){this.selectionStart=start;this.selectionEnd=end;this.selectionDirection=direction;}
 }
 document.documentElement=new Element('html');document.body=new Element('body');document.documentElement.append(document.body);document.createElement=tag=>new Element(tag);document.querySelectorAll=selector=>document.documentElement.querySelectorAll(selector);document.getElementById=id=>[document.documentElement,...document.documentElement.querySelectorAll('input'),...document.documentElement.querySelectorAll('button')].find(element=>element.id===id)||null;document.contains=node=>document.documentElement.contains(node);
 document.defaultView.MutationObserver=class{constructor(callback){this.callback=callback;}observe(root,options){this.options=options;observer=this;}disconnect(){if(observer===this)observer=null;}};
 const append=(tag,attributes={},parent=document.body)=>{const element=document.createElement(tag);for(const [key,value]of Object.entries(attributes))element.setAttribute(key,value);parent.append(element);return element;};
 const field=(name,parent=document.body,attributes={})=>append('input',{type:'password',name,autocomplete:'new-password',required:'',minlength:'10',maxlength:'256',...attributes},parent);
 const fire=(type,target)=>{const event=new Event(type,{cancelable:true});Object.defineProperty(event,'target',{value:target});document.dispatchEvent(event);return event;};
 const button=input=>input.parentElement.querySelectorAll('[data-password-visibility-toggle]')[0];
 return {document,append,field,fire,button,bind:()=>bindPasswordVisibility({document})};
}

test('all secret fields receive independent accessible controls and the login toggle is reused',()=>{
 const f=fixture(),login=f.append('form'),wrapper=f.append('span',{class:'password-field'},login),first=f.field('password',wrapper),legacy=f.append('button',{id:'toggle-password',type:'button'},wrapper),second=f.field('password_confirmation',login),collision=f.field('existing',login,{id:'password-visibility-1'}),binding=f.bind();
 assert.equal(f.bind(),binding);binding.enhance();assert.equal(f.button(first),legacy);assert.equal(login.querySelectorAll('[data-password-visibility-toggle]').length,3);assert.equal(new Set([first.id,second.id,collision.id]).size,3);
 for(const input of [first,second,collision]){const button=f.button(input);assert.equal(button.type,'button');assert.equal(button.getAttribute('aria-controls'),input.id);assert.equal(button.getAttribute('aria-label'),'Mostrar senha');assert.equal(button.getAttribute('aria-pressed'),'false');}
 first.value='SyntheticInputOnly!7';first.setSelectionRange(2,6);const before=[...first.attributes].filter(([name])=>!name.startsWith('data-'));
 f.fire('click',legacy);assert.equal(first.type,'text');assert.equal(second.type,'password');assert.equal(first.value,'SyntheticInputOnly!7');assert.equal(first.selectionStart,2);assert.equal(first.selectionEnd,6);assert.equal(legacy.getAttribute('aria-label'),'Ocultar senha');assert.equal(legacy.getAttribute('aria-pressed'),'true');
 assert.deepEqual([...first.attributes].filter(([name])=>!name.startsWith('data-')&&name!=='type'),before.filter(([name])=>name!=='type'));assert.ok(![...legacy.attributes.values()].some(value=>value.includes('SyntheticInputOnly')));f.fire('click',legacy);assert.equal(first.type,'password');binding.destroy();
});

test('lazy and readonly fields are enhanced automatically and disabled states follow their own fieldset',async()=>{
 const f=fixture(),binding=f.bind(),dialog=f.append('dialog'),fieldset=f.append('fieldset',{disabled:''},dialog),disabled=f.field('disabled_secret',fieldset),readonly=f.field('readonly_secret',dialog,{readonly:'',value:'SyntheticKeyOnly'});await tick();
 assert.equal(f.button(disabled).disabled,true);assert.equal(f.button(readonly).disabled,false);readonly.value='SyntheticKeyOnly';f.fire('click',f.button(readonly));assert.equal(readonly.type,'text');assert.equal(readonly.value,'SyntheticKeyOnly');
 fieldset.disabled=false;await tick();assert.equal(f.button(disabled).disabled,false);f.fire('click',f.button(disabled));assert.equal(disabled.type,'text');binding.enhance(dialog);assert.equal(dialog.querySelectorAll('[data-password-visibility-toggle]').length,2);binding.destroy();
});

test('form reset, submit, hidden panels and dialog closure mask fields while preserving their values',async()=>{
 const f=fixture(),form=f.append('form'),input=f.field('password',form),dialog=f.append('dialog',{open:''}),secret=f.field('token',dialog),binding=f.bind();input.value='SyntheticPassword!7';secret.value='SyntheticToken!8';
 for(const type of ['reset','submit']){f.fire('click',f.button(input));assert.equal(input.type,'text');f.fire(type,form);assert.equal(input.type,'password');assert.equal(input.value,'SyntheticPassword!7');}
 f.fire('click',f.button(input));form.hidden=true;await tick();assert.equal(input.type,'password');assert.equal(input.value,'SyntheticPassword!7');
 for(const type of ['close','cancel']){f.fire('click',f.button(secret));f.fire(type,dialog);assert.equal(secret.type,'password');assert.equal(secret.value,'SyntheticToken!8');}
 f.fire('click',f.button(secret));dialog.open=false;await tick();assert.equal(secret.type,'password');assert.equal(f.button(secret).getAttribute('aria-pressed'),'false');binding.destroy();
});

test('session resets and disposal mask removed or retained fields without leaving duplicate buttons',async()=>{
 const f=fixture(),form=f.append('form'),input=f.field('password',form),binding=f.bind();input.value='SyntheticKeepValue!7';f.fire('click',f.button(input));binding.reset();assert.equal(input.type,'password');assert.equal(input.value,'SyntheticKeepValue!7');
 f.fire('click',f.button(input));form.remove();await tick();assert.equal(input.type,'password');f.document.body.append(form);await tick();assert.equal(form.querySelectorAll('[data-password-visibility-toggle]').length,1);f.fire('click',f.button(input));binding.destroy();assert.equal(input.type,'password');assert.equal(form.querySelectorAll('button').length,0);assert.equal(input.parentElement,form);assert.equal(input.getAttribute('data-password-visibility-input'),null);f.bind();assert.equal(form.querySelectorAll('[data-password-visibility-toggle]').length,1);
});
