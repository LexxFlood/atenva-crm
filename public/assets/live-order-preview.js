// Keep every item in the normal document flow while previewing an order.
// Models and persistence change only after a valid drop; cancellation restores
// the original nodes, including inputs and their unsaved values.
function styles(doc){
 if(!doc?.head||doc.getElementById?.('live-order-preview-style'))return;
 const link=doc.createElement('link');link.id='live-order-preview-style';link.rel='stylesheet';link.href='/assets/live-order-preview.css?v=20261202.1';doc.head.append(link);
}
const keyOf=(node,key)=>String(key(node));
export function createLiveOrderPreview({rows,key,isCurrent=()=>true}){
 let active=null;styles(globalThis.document);
 const same=(a,b)=>a.length===b.length&&a.every((value,index)=>value===b[index]);
 function paintMove(source,target,desired){
  const parent=source?.parentElement;if(!parent||parent!==target?.parentElement||typeof parent.insertBefore!=='function')return;
  const siblings=[...rows()].filter(node=>node.parentElement===parent);
  // Move neighbors around the active node. Re-inserting the native drag
  // source itself can make Chromium cancel its drop target and can release
  // a touch capture. Its original DOM node stays connected throughout.
  const from=siblings.indexOf(source),to=desired.indexOf(keyOf(source,key));
  if(from<to)for(const node of siblings.slice(from+1,to+1))parent.insertBefore(node,source);
  else for(const node of siblings.slice(to,from).reverse())parent.insertBefore(node,source.nextSibling);
  // Keep layout hit boxes stable during native dragging. Transform-based
  // animations can leave the cursor over a stale drop target at release.

 }
 function clear(state){state?.source?.classList?.remove('live-order-moving');state?.parent?.classList?.remove('live-order-preview');if(state?.source?.style)state.source.style.pointerEvents=state.pointerEvents||'';}
 function restore(state){
  if(!state)return;
  const current=[...rows()],byKey=new Map(current.filter(node=>node.parentElement===state.parent).map(node=>[keyOf(node,key),node]));
  // A refreshed renderer owns its new nodes; never restore an obsolete gesture
  // over a different render or organization.
  if(!state.nodes.every(node=>byKey.get(keyOf(node,key))===node))return;
  for(const node of state.nodes)state.parent?.append?.(node);
 }
 function cancel(){const state=active;active=null;clear(state);restore(state);return state;}
 return {
  begin(id){
   cancel();if(!isCurrent())return false;
   const source=[...rows()].find(node=>keyOf(node,key)===String(id));if(!source)return false;
   const parent=source.parentElement,nodes=[...rows()].filter(node=>node.parentElement===parent),original=nodes.map(node=>keyOf(node,key));
   active={source,parent,nodes,key:String(id),original,keys:[...original],lastTarget:null,pointerEvents:source.style?.pointerEvents};if(source.style)source.style.pointerEvents='none';styles(source.ownerDocument||globalThis.document);source.classList?.add('live-order-moving');parent?.classList?.add('live-order-preview');return true;
  },
  move(id,position){
   if(!active)return false;if(!isCurrent()){cancel();return false;}
   const targetKey=String(id);if(targetKey===active.key||(!position&&targetKey===active.lastTarget))return false;
   const from=active.keys.indexOf(active.key),others=active.keys.filter(value=>value!==active.key),to=position?others.indexOf(targetKey)+(position==='after'?1:0):active.keys.indexOf(targetKey),target=active.nodes.find(node=>keyOf(node,key)===targetKey);
   if(from<0||to<0||from===to||!target||target.parentElement!==active.parent)return false;
   active.lastTarget=targetKey;active.keys.splice(from,1);active.keys.splice(to,0,active.key);paintMove(active.source,target,active.keys);return true;
  },
  moveAt(id,event,axis='vertical'){const target=active?.nodes.find(node=>keyOf(node,key)===String(id)),rect=target?.getBoundingClientRect?.(),source=active?.source.getBoundingClientRect?.();if(!rect||!Number.isFinite(event?.clientY)||!Number.isFinite(rect.height))return this.move(id);const horizontal=axis==='grid'&&source&&Math.abs(source.top-rect.top)<Math.min(source.height,rect.height)/2;return this.move(id,(horizontal?event.clientX<rect.left+rect.width/2:event.clientY<rect.top+rect.height/2)?'before':'after');},
  finish(){
   if(!active)return null;if(!isCurrent()){cancel();return null;}
   const state=active;active=null;clear(state);return {...state,changed:!same(state.original,state.keys)};
  },
  cancel,
  restore,
  active:()=>Boolean(active),
  keys:()=>active?[...active.keys]:[],
 };
}

export function scrollSortableAt(container,event){
 const rect=container?.getBoundingClientRect?.();if(!rect||!Number.isFinite(event.clientY))return;
 if(event.clientY<rect.top+40)container.scrollTop-=16;else if(event.clientY>rect.bottom-40)container.scrollTop+=16;
}

// Delegated pointer/native handling for compact lists and metric grids. This
// deliberately does not change the backing model during a hover.
export function bindLiveOrderGestures(root,{itemSelector,handleSelector,key,isCurrent=()=>true,onCommit,scrollContainer=root,pointerMouse=false,keyboard=true,axis='vertical'}){
 const rows=()=>[...root.querySelectorAll(itemSelector)],preview=createLiveOrderPreview({rows,key,isCurrent}),doc=root.ownerDocument||globalThis.document;
 let gesture=null,ignoreClickUntil=0;
 const rowFor=node=>{const row=node?.closest?.(itemSelector);return row&&root.contains(row)?row:null;};
 const hitNode=event=>doc?.elementFromPoint?.(event.clientX,event.clientY);
 const hit=event=>rowFor(hitNode(event));
 const cancel=()=>{if(gesture?.moved)ignoreClickUntil=Date.now()+250;gesture=null;preview.cancel();};
 const commit=()=>{const result=preview.finish();if(gesture?.moved||result?.changed)ignoreClickUntil=Date.now()+250;gesture=null;if(!result?.changed)return;try{Promise.resolve(onCommit(result.keys,result)).then(saved=>{if(saved===false&&isCurrent())preview.restore(result);},()=>{if(isCurrent())preview.restore(result);});}catch{if(isCurrent())preview.restore(result);}};
 const start=event=>{const handle=event.target.closest?.(handleSelector),row=rowFor(handle);if(!row||!isCurrent()||gesture){event.preventDefault();return;}if(!preview.begin(key(row))){event.preventDefault();return;}gesture={kind:'native',row};event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',String(key(row)));};
 const over=event=>{if(gesture?.kind!=='native')return;const row=rowFor(event.target),parent=gesture.row.parentElement;if(row?row.parentElement!==parent:!parent.contains?.(event.target))return;event.preventDefault();if(event.dataTransfer)event.dataTransfer.dropEffect='move';if(row)preview.moveAt(key(row),event,axis);scrollSortableAt(scrollContainer,event);};
 const drop=event=>{if(gesture?.kind!=='native')return;const row=rowFor(event.target),parent=gesture.row.parentElement;if(row?row.parentElement!==parent:!parent.contains?.(event.target)){cancel();return;}event.preventDefault();if(row)preview.moveAt(key(row),event,axis);commit();};
 const down=event=>{if(event.button>0||(!pointerMouse&&event.pointerType==='mouse')||gesture||!isCurrent())return;const handle=event.target.closest?.(handleSelector),row=rowFor(handle);if(!row)return;event.preventDefault();if(preview.begin(key(row)))gesture={kind:'pointer',id:event.pointerId,row,x:event.clientX,y:event.clientY,moved:false};};
 const move=event=>{if(gesture?.kind!=='pointer'||gesture.id!==event.pointerId)return;if(!isCurrent()){cancel();return;}event.preventDefault();if(Math.abs(event.clientX-gesture.x)>5||Math.abs(event.clientY-gesture.y)>5)gesture.moved=true;if(!gesture.moved)return;const row=hit(event);if(row?.parentElement===gesture.row.parentElement)preview.moveAt(key(row),event,axis);scrollSortableAt(scrollContainer,event);};
 const up=event=>{if(gesture?.kind!=='pointer'||gesture.id!==event.pointerId)return;event.preventDefault();const node=hitNode(event),row=rowFor(node),parent=gesture.row.parentElement;if(!gesture.moved||(row?row.parentElement!==parent:!node||!parent.contains?.(node))){cancel();return;}if(row)preview.moveAt(key(row),event,axis);commit();};
 const pointerCancel=event=>{if(gesture?.kind==='pointer'&&gesture.id===event.pointerId)cancel();};
 const keydown=event=>{if(event.key==='Escape'&&preview.active()){event.preventDefault();event.stopPropagation();cancel();return;}if(!keyboard||!isCurrent()||gesture)return;const handle=event.target.closest?.(handleSelector),row=rowFor(handle);if(!row||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const siblings=rows().filter(node=>node.parentElement===row.parentElement),from=siblings.indexOf(row),to=event.key==='Home'?0:event.key==='End'?siblings.length-1:from+(['ArrowUp','ArrowLeft'].includes(event.key)?-1:1);if(!siblings[to]||from===to)return;preview.begin(key(row));preview.move(key(siblings[to]));commit();handle.focus?.();};
 const click=event=>{if(Date.now()<ignoreClickUntil){event.preventDefault();event.stopPropagation();}};
 const listeners=[['click',click,true],['dragstart',start],['dragover',over],['drop',drop],['dragend',cancel],['pointerdown',down],['keydown',keydown]];
 for(const [name,listener,capture] of listeners)root.addEventListener(name,listener,capture);
 // Listen at document level so releasing outside the list always cancels and
 // moving an item in the DOM cannot lose a captured touch gesture.
 doc?.addEventListener?.('pointermove',move,{passive:false});doc?.addEventListener?.('pointerup',up);doc?.addEventListener?.('pointercancel',pointerCancel);
 return {cancel,destroy(){cancel();for(const [name,listener,capture] of listeners)root.removeEventListener?.(name,listener,capture);doc?.removeEventListener?.('pointermove',move);doc?.removeEventListener?.('pointerup',up);doc?.removeEventListener?.('pointercancel',pointerCancel);}};
}
