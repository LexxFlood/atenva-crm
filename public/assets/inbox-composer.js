const DRAFT_PREFIX='atenva:inbox-composer:v1:';
const DRAFT_TTL=24*60*60*1000,MAX_DRAFTS=32,MAX_DRAFT_BYTES=64*1024;
const bindings=new WeakMap();
const storageDefault=()=>{try{return globalThis.sessionStorage;}catch{return null;}};
const validScope=value=>typeof value==='string'&&value.length>0&&value.length<=600;
const integer=(value,fallback,max)=>Number.isSafeInteger(value)?Math.max(0,Math.min(value,max)):fallback;
function snapshot(value){
 if(!value||typeof value.value!=='string')return null;
 const length=value.value.length,start=integer(value.start,length,length),end=Math.max(start,integer(value.end,start,length));
 return {value:value.value,start,end,scrollTop:Number.isFinite(value.scrollTop)?Math.max(0,value.scrollTop):0};
}
export function createInboxDraftStore({storage=storageDefault(),now=()=>Date.now()}={}){
 const key=scope=>validScope(scope)?DRAFT_PREFIX+scope:null;
 const remove=scope=>{try{const name=key(scope);if(name)storage?.removeItem(name);}catch{}};
 function entries(){const names=[];try{for(let i=0;i<(storage?.length||0);i++){const name=storage.key(i);if(name?.startsWith(DRAFT_PREFIX))names.push(name);}}catch{}return names;}
 function parse(name){try{const raw=storage.getItem(name);if(!raw||raw.length*2>MAX_DRAFT_BYTES)throw Error();const data=JSON.parse(raw),draft=snapshot(data);if(!draft||!draft.value||!Number.isFinite(data.updated_at)||now()-data.updated_at>=DRAFT_TTL||data.updated_at>now()+60000)throw Error();return {...draft,updated_at:data.updated_at};}catch{try{storage?.removeItem(name);}catch{}return null;}}
 function prune(keep){const current=entries().map(name=>({name,data:parse(name)})).filter(entry=>entry.data).sort((a,b)=>b.data.updated_at-a.data.updated_at||(a.name===keep?-1:b.name===keep?1:0));for(const entry of current.slice(MAX_DRAFTS))try{storage.removeItem(entry.name);}catch{}}
 return {
  read(scope){const name=key(scope);if(!name||!storage)return null;const data=parse(name);return data?snapshot(data):null;},
  write(scope,value){const name=key(scope),draft=snapshot(value);if(!name||!storage)return false;if(!draft?.value){remove(scope);return true;}const raw=JSON.stringify({...draft,updated_at:now()});if(raw.length*2>MAX_DRAFT_BYTES){remove(scope);return false;}try{prune();storage.setItem(name,raw);prune(name);return true;}catch{return false;}},
  remove,
  clear(){for(const name of entries())try{storage.removeItem(name);}catch{}}
 };
}
export function clearInboxDraftStorage(storage=storageDefault()){createInboxDraftStore({storage}).clear();}
function loadStyles(doc){if(!doc?.head)return null;const existing=doc.querySelector('#inbox-composer-style');if(existing)return existing;const link=doc.createElement('link');link.id='inbox-composer-style';link.rel='stylesheet';link.href='/assets/inbox-composer.css?v=20261201.1';doc.head.append(link);return link;}
export function composerFiles(transfer){
 const files=Array.from(transfer?.files||[]);if(files.length)return files;
 return Array.from(transfer?.items||[]).filter(item=>item.kind==='file').map(item=>{try{return item.getAsFile();}catch{return null;}}).filter(Boolean);
}
function carriesFiles(transfer){return Array.from(transfer?.types||[]).includes('Files')||Array.from(transfer?.items||[]).some(item=>item.kind==='file')||Boolean(transfer?.files?.length);}
export function bindInboxComposer({form,scopeKey,isCurrent=()=>true,getDraft=()=>null,onDraft=()=>{},onFiles=null,canSend=()=>true,canAttach=()=>typeof onFiles==='function',storage=storageDefault(),debounceMs=180,styles=true,document:doc=form?.ownerDocument,window:win=doc?.defaultView,dropRoot=form?.closest?.('.chat-column')||form}={}){
 const empty={restore(){},refresh(){},clear(){},flush(){},destroy(){}};const text=form?.querySelector('textarea[name=content],textarea');if(!form||!text||!validScope(scopeKey))return empty;
 bindings.get(form)?.destroy();const styleLink=styles?loadStyles(doc):null;
 const store=createInboxDraftStore({storage}),listeners=[];let disposed=false,composing=false,timer=null,frame=null,handlingFiles=false,lastWidth=0;
 const current=()=>!disposed&&form.isConnected!==false&&isCurrent();
 const on=(node,name,handler,options)=>{node?.addEventListener(name,handler,options);listeners.push(()=>node?.removeEventListener(name,handler,options));};
 const enabled=()=>!text.disabled&&!text.readOnly&&!form.inert&&!form.closest?.('[inert]');
 const blocked=()=>Boolean(doc?.querySelector('dialog[open],.modal-backdrop:not([hidden]),.chat-popover:not([hidden]),[role="menu"]:not([hidden]),.voice-recording-panel:not([hidden])'))||form.classList?.contains('voice-mode');
 const capture=()=>snapshot({value:text.value,start:text.selectionStart,end:text.selectionEnd,scrollTop:text.scrollTop});
 const remember=()=>{const value=capture();try{onDraft(value);}catch{}return value;};
 const cancelTimer=()=>{if(timer!==null){clearTimeout(timer);timer=null;}};
 function resize(){if(!current())return;text.style.height='auto';const css=win?.getComputedStyle?.(text),border=(parseFloat(css?.borderTopWidth)||0)+(parseFloat(css?.borderBottomWidth)||0),minimum=parseFloat(css?.minHeight)||42,maximum=parseFloat(css?.maxHeight)||180,height=Math.max(minimum,Math.min(maximum,text.scrollHeight+border));text.style.height=`${height}px`;text.style.overflowY=text.scrollHeight+border>height+1?'auto':'hidden';}
 function refresh(){if(!current())return;if(frame!==null)return;if(win?.requestAnimationFrame)frame=win.requestAnimationFrame(()=>{frame=null;resize();});else resize();}
 function flush(){cancelTimer();if(!current())return;store.write(scopeKey,remember());}
 function changed(){if(!current())return;remember();refresh();cancelTimer();timer=setTimeout(()=>{timer=null;if(current())store.write(scopeKey,capture());},debounceMs);}
 function restore(){if(!current())return;cancelTimer();let memory;try{memory=getDraft();}catch{}const saved=snapshot(memory)||store.read(scopeKey);if(saved){text.value=saved.value;text.setSelectionRange?.(saved.start,saved.end);text.scrollTop=saved.scrollTop;try{onDraft(saved);}catch{}if(!saved.value)store.remove(scopeKey);}resize();}
 function clear(){if(!current())return;cancelTimer();text.value='';text.setSelectionRange?.(0,0);text.scrollTop=0;composing=false;store.remove(scopeKey);remember();resize();}
 const clearDrag=()=>{if(form.dataset)delete form.dataset.fileDrag;};
 async function files(event,source){const transfer=source==='paste'?event.clipboardData:event.dataTransfer;if(!carriesFiles(transfer)||!current())return;if(source==='drop')clearDrag();event.preventDefault();if(!enabled()||!canAttach()||blocked()||handlingFiles||typeof onFiles!=='function')return;const selected=composerFiles(transfer);if(!selected.length)return;handlingFiles=true;try{await onFiles(selected,{source});}catch{}finally{handlingFiles=false;}}
 on(text,'input',changed);on(text,'select',()=>{if(current())remember();});on(text,'blur',flush);on(text,'compositionstart',()=>{composing=true;});on(text,'compositionend',()=>{composing=false;changed();});
 on(text,'keydown',event=>{
  if(event.defaultPrevented||event.key!=='Enter'||event.shiftKey||event.altKey||event.ctrlKey||event.metaKey||event.isComposing||composing||event.keyCode===229)return;
  event.preventDefault();if(event.repeat||!current()||!enabled()||!canSend()||blocked()||!text.value.trim())return;
  form.requestSubmit();
 });
 on(form,'submit',event=>{if(!current()||!enabled()||!canSend()||composing||event.isComposing||blocked()||!text.value.trim()){event.preventDefault();event.stopImmediatePropagation();}},{capture:true});
 on(text,'paste',event=>void files(event,'paste'));
 on(dropRoot,'dragover',event=>{if(!current()||!carriesFiles(event.dataTransfer))return;event.preventDefault();if(enabled()&&canAttach()&&!blocked()){event.dataTransfer.dropEffect='copy';form.dataset.fileDrag='true';}});
 on(dropRoot,'dragleave',event=>{if(!dropRoot.contains?.(event.relatedTarget))clearDrag();});on(dropRoot,'drop',event=>void files(event,'drop'));on(win,'dragend',clearDrag);on(styleLink,'load',refresh);on(win,'resize',refresh,{passive:true});on(win,'pagehide',flush);on(doc,'visibilitychange',()=>{if(doc.hidden)flush();});
 const observer=win?.ResizeObserver?new win.ResizeObserver(entries=>{const width=entries[0]?.contentRect?.width;if(width&&width!==lastWidth){lastWidth=width;refresh();}}):null;observer?.observe(form);
 form.dataset.inboxComposer='true';
 const binding={restore,refresh,clear,flush,destroy(){if(disposed)return;if(current())flush();else cancelTimer();disposed=true;for(const remove of listeners)remove();if(frame!==null)win?.cancelAnimationFrame?.(frame);observer?.disconnect();clearDrag();delete form.dataset.inboxComposer;if(bindings.get(form)===binding)bindings.delete(form);}};
 bindings.set(form,binding);restore();return binding;
}
