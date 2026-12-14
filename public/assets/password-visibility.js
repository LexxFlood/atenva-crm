const bindings=new WeakMap();
const inputSelector='input[type="password"],input[data-password-visibility-input]';
const buttonSelector='[data-password-visibility-toggle]';

export function bindPasswordVisibility({document=globalThis.document,MutationObserver:Observer=document?.defaultView?.MutationObserver||globalThis.MutationObserver}={}){
 if(!document?.querySelectorAll)throw new TypeError('A document is required.');
 if(bindings.has(document))return bindings.get(document);
 const records=new Map(),capture={capture:true};let nextId=0,disposed=false;
 const within=(root,node)=>root===node||root?.contains?.(node);
 const inputs=root=>[...(root?.matches?.(inputSelector)?[root]:[]),...(root?.querySelectorAll?.(inputSelector)||[])];
 const selection=input=>{try{return {start:input.selectionStart,end:input.selectionEnd,direction:input.selectionDirection};}catch{return null;}};
 const setType=(input,type)=>{if(input.type===type)return;const caret=selection(input);input.type=type;if(caret&&Number.isInteger(caret.start)&&Number.isInteger(caret.end))try{input.setSelectionRange(caret.start,caret.end,caret.direction||'none');}catch{}};
 function sync(record){
  const {input,button}=record,revealed=input.type==='text',label=revealed?'Ocultar senha':'Mostrar senha';
  const text=revealed?'Ocultar':'Mostrar';if(button.textContent!==text)button.textContent=text;button.setAttribute('aria-label',label);button.setAttribute('aria-pressed',String(revealed));button.setAttribute('aria-controls',input.id);button.title=label;
  button.disabled=Boolean(input.disabled||input.matches?.(':disabled'));button.hidden=Boolean(input.hidden);
 }
 function reset(root=document){for(const record of records.values())if(within(root,record.input)){setType(record.input,'password');sync(record);}}
 function enhance(root=document){
  if(disposed)return;
  for(const input of inputs(root)){
   if(records.has(input)){sync(records.get(input));continue;}
   if(input.type!=='password'||input.isConnected===false)continue;
   const parent=input.parentElement,reuse=parent?.matches?.('.password-field,.password-visibility-field'),wrapper=reuse?parent:document.createElement('span');
   if(!parent)continue;
   const wrapperHadClass=wrapper.classList.contains('password-visibility-field');wrapper.classList.add('password-visibility-field');
   if(!reuse){parent.insertBefore(wrapper,input);wrapper.append(input);}
   const previousId=input.id;
   if(!input.id){let candidate;do{candidate='password-visibility-'+(++nextId);}while(document.getElementById(candidate));input.id=candidate;}
   const adopted=[...wrapper.querySelectorAll('button')].find(button=>button.matches(buttonSelector)||button.id==='toggle-password'),button=adopted||document.createElement('button');
   const originalButton=adopted?{text:button.textContent,type:button.getAttribute('type'),title:button.getAttribute('title'),label:button.getAttribute('aria-label'),pressed:button.getAttribute('aria-pressed'),controls:button.getAttribute('aria-controls'),hadClass:button.classList.contains('password-visibility-toggle')}:null;
   input.setAttribute('data-password-visibility-input','');button.setAttribute('data-password-visibility-toggle','');button.classList.add('password-visibility-toggle');button.type='button';
   if(!adopted)wrapper.append(button);
   const record={input,button,wrapper,ownedWrapper:!reuse,ownedButton:!adopted,wrapperHadClass,previousId,assignedId:input.id,originalButton};records.set(input,record);sync(record);
  }
 }
 const click=event=>{
  const button=event.target.closest?.(buttonSelector);if(!button)return;
  const record=[...records.values()].find(record=>record.button===button);if(!record||record.input.isConnected===false||button.disabled||record.input.matches?.(':disabled'))return;
  event.preventDefault();setType(record.input,record.input.type==='password'?'text':'password');sync(record);
 };
 const formEvent=event=>reset(event.target);
 const pageHide=()=>reset();
 function release({input,button,wrapper,ownedWrapper,ownedButton,wrapperHadClass,previousId,assignedId,originalButton}){
  setType(input,'password');input.removeAttribute('data-password-visibility-input');if(!previousId&&input.id===assignedId)input.removeAttribute('id');
  if(ownedButton)button.remove();else{button.removeAttribute('data-password-visibility-toggle');if(!originalButton.hadClass)button.classList.remove('password-visibility-toggle');button.textContent=originalButton.text;for(const [key,value]of [['type',originalButton.type],['title',originalButton.title],['aria-label',originalButton.label],['aria-pressed',originalButton.pressed],['aria-controls',originalButton.controls]]){if(value===null)button.removeAttribute(key);else button.setAttribute(key,value);}}
  if(ownedWrapper&&wrapper.parentElement){wrapper.parentElement.insertBefore(input,wrapper);wrapper.remove();}else if(!wrapperHadClass)wrapper.classList.remove('password-visibility-field');
 }
 document.addEventListener('click',click,capture);document.addEventListener('reset',formEvent,capture);document.addEventListener('submit',formEvent,capture);document.addEventListener('close',formEvent,capture);document.addEventListener('cancel',formEvent,capture);
 document.defaultView?.addEventListener('pagehide',pageHide);
 const observer=Observer?new Observer(mutations=>{
  if(disposed)return;
  for(const mutation of mutations){
   if(mutation.type==='childList'){for(const node of mutation.addedNodes)if(node.nodeType===1||node.nodeType===9)enhance(node);}
   else{
    const target=mutation.target;
    if(mutation.attributeName==='type'){if(target.type==='password')enhance(target);else if(records.has(target))sync(records.get(target));}
    else if(mutation.attributeName==='disabled'){for(const input of inputs(target)){const record=records.get(input);if(record)sync(record);}}
    else if(mutation.attributeName==='hidden'&&target.hidden||mutation.attributeName==='open'&&target.tagName==='DIALOG'&&!target.open||mutation.attributeName==='aria-hidden'&&target.getAttribute('aria-hidden')==='true')reset(target);
   }
  }
  for(const [input,record]of records)if(input.isConnected===false){release(record);records.delete(input);}
 }):null;
 observer?.observe(document.documentElement||document,{subtree:true,childList:true,attributes:true,attributeFilter:['type','disabled','hidden','open','aria-hidden']});
 const binding={enhance,reset,destroy(){
  if(disposed)return;reset();disposed=true;observer?.disconnect();
  document.removeEventListener('click',click,capture);document.removeEventListener('reset',formEvent,capture);document.removeEventListener('submit',formEvent,capture);document.removeEventListener('close',formEvent,capture);document.removeEventListener('cancel',formEvent,capture);document.defaultView?.removeEventListener('pagehide',pageHide);
  for(const record of records.values())release(record);
  records.clear();bindings.delete(document);
 }};
 bindings.set(document,binding);enhance();return binding;
}
