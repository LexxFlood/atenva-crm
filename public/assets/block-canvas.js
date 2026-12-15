import {blockColumns,blockGap,maxBlockY,resolveBlockLayout,reflowBlockLayout,resizeBlockRect} from './block-layout-geometry.js';
function styles(){if(document.querySelector('#block-canvas-style')||getComputedStyle(document.documentElement).getPropertyValue('--block-canvas-ready').trim()==='1')return;const link=document.createElement('link');link.id='block-canvas-style';link.rel='stylesheet';link.href='/assets/block-canvas.css?v=20261202';document.head.append(link);}
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
export function bindBlockCanvas({grid,entries,getConfig,onChange,onCommit,onReorder,usesFlowLayout=()=>false,equalHeightPairs=[],deferInitialRefresh=false,isEditing=()=>false,isCurrent=()=>grid.isConnected}){
 styles();const abort=new AbortController(),byId=new Map(entries.map(entry=>[entry.id,entry])),byNode=new Map(entries.map(entry=>[entry.node,entry])),originalHeight=new Map();
 let destroyed=false,active=null,frame=null,refreshFrame=null,scrollFrame=null,rects=[],compact=false,lastWidth=-1,layoutUnit=1;
 const setStyle=(node,name,value)=>{if(node.style.getPropertyValue(name)!==value)node.style.setProperty(name,value);};
 const valid=()=>!destroyed&&grid.isConnected&&isCurrent();
 const live=document.createElement('span');live.className='canvas-live-status';live.setAttribute('role','status');live.setAttribute('aria-live','polite');grid.after(live);grid.classList.add('dashboard-block-canvas');
 for(const entry of entries){entry.node.dataset.dashboardTile=String(entry.id);originalHeight.set(entry.id,entry.node.style.height);entry.node.style.setProperty('--block-min-height',`${entry.minHeight||100}px`);}
 const shown=()=>entries.filter(entry=>!entry.node.hidden&&entry.node.isConnected);
 const unit=()=>layoutUnit;
 const minimumSpan=entry=>Math.min(blockColumns,Math.max(6,Math.ceil(((entry.minWidth||170)+blockGap)/unit())));
 function orderedEntries(){const index=new Map([...grid.children].map((node,i)=>[node,i]));return shown().map(entry=>({entry,order:getConfig(entry.id)?.order??index.get(entry.node)??0})).sort((a,b)=>a.order-b.order).map(item=>item.entry);}
 function alignNodes(ids){
  const focused=grid.contains(document.activeElement)?document.activeElement:null;
  let cursor=grid.firstElementChild;for(const id of ids){const node=byId.get(id).node;if(node!==cursor)grid.insertBefore(node,cursor);cursor=node.nextElementSibling;}
  if(focused?.isConnected&&document.activeElement!==focused)focused.focus({preventScroll:true});
 }
 function commitOrder(ids){if(onReorder)onReorder(ids);else ids.forEach((id,order)=>onChange(id,{order}));alignNodes(ids);}
 function measure(){
  const width=grid.clientWidth;layoutUnit=((width||1)+blockGap)/blockColumns;compact=width<760;grid.classList.toggle('is-compact',compact);lastWidth=width;
  const items=orderedEntries().map((entry,index)=>{
   const config=getConfig(entry.id)||{},span=clamp(Math.round(config.span||entry.span||30),minimumSpan(entry),blockColumns);
   setStyle(entry.node,'--block-width',`${Math.max(0,span*layoutUnit-blockGap)}px`);
   setStyle(entry.node,'height',config.height?`${config.height}px`:'');
   setStyle(entry.node,'order',String(config.order??index));
   return {entry,config,span};
  });
  // Apply every size before measuring any tile: one layout pass for the canvas.
  return items.map(({entry,config,span})=>{
   const measured=entry.node.getBoundingClientRect().height,autoHeight=!config.height,height=Math.max(100,Math.ceil(measured||entry.minHeight||220));
   return {id:entry.id,x:config.x,y:config.y,span,height:autoHeight?height:Math.min(1000,height),autoHeight,autoPosition:!Number.isInteger(config.x)||!Number.isInteger(config.y)};
  });
 }
 function paint(next){
  rects=next;
  for(const rect of next){const node=byId.get(rect.id).node;setStyle(node,'--block-left',`${rect.x*layoutUnit}px`);setStyle(node,'--block-top',`${rect.y}px`);setStyle(node,'--block-width',`${Math.max(0,rect.span*layoutUnit-blockGap)}px`);if(active?.kind==='resize'&&active.id===rect.id)setStyle(node,'height',`${rect.height}px`);}
  const contentHeight=Math.max(0,...next.map(rect=>rect.y+rect.height));setStyle(grid,'height',compact?'':`${Math.max(contentHeight,active?.startHeight||0)}px`);
  if(active){const rect=next.find(item=>item.id===active.id);if(rect){for(const [name,value]of [['left',`${rect.x*layoutUnit}px`],['top',`${rect.y}px`],['width',`${Math.max(0,rect.span*layoutUnit-blockGap)}px`],['height',`${rect.height}px`]])setStyle(active.placeholder,name,value);const size=byId.get(active.id).node.querySelector('[data-block-size]');if(size)size.textContent=`${Math.round(rect.span/blockColumns*100)}% · ${Math.round(rect.height)} px`;}}
 }
 function refresh(){
  if(!valid()||active)return;
  if(usesFlowLayout()){
   lastWidth=grid.clientWidth;
   grid.classList.remove('is-compact');
   grid.style.removeProperty('height');
   return;
  }
  try{
   const measured=measure();
   let next=resolveBlockLayout(measured);
   for(const pair of compact?[]:equalHeightPairs){
    const [first,second]=pair.map(id=>next.find(rect=>rect.id===id));
    if(!first?.autoHeight||!second?.autoHeight||first.y!==second.y||first.height===second.height)continue;
    const height=Math.max(first.height,second.height);
    for(const rect of measured){
     if(rect.id!==first.id&&rect.id!==second.id)continue;
     rect.height=height;
     setStyle(byId.get(rect.id).node,'height',`${height}px`);
    }
    next=resolveBlockLayout(measured);
   }
   alignNodes(next.map(item=>item.id));paint(next);
  }catch(error){live.textContent=error.message;}
 }
 function queueRefresh(){if(refreshFrame!==null||!valid()||active)return;refreshFrame=requestAnimationFrame(()=>{refreshFrame=null;refresh();});}
 function cancel(){
  if(!active)return;const previous=active;active=null;previous.placeholder.remove();grid.classList.remove('is-canvas-adjusting');if(previous.sizeLabel)previous.sizeLabel.textContent=previous.sizeText;if(frame!==null)cancelAnimationFrame(frame);frame=null;if(scrollFrame!==null)cancelAnimationFrame(scrollFrame);scrollFrame=null;
  for(const entry of entries){entry.node.classList.remove('is-canvas-moving','is-dragging-size');const config=getConfig(entry.id)||{};entry.node.style.height=config.height?`${config.height}px`:'';entry.node.style.order=previous.orders.get(entry.id)||'';}
  paint(previous.start);try{if(previous.handle.hasPointerCapture?.(previous.pointerId))previous.handle.releasePointerCapture(previous.pointerId);}catch{}
 }
 function begin(event,entry,kind,direction,handle,limits={}){
  if(event.button!==0||event.isPrimary===false||!valid()||!isEditing()||active)return;
  event.preventDefault();event.stopPropagation();refresh();const rect=rects.find(item=>item.id===entry.id);if(!rect)return;
  const placeholder=document.createElement('div');placeholder.className='canvas-slot-placeholder';placeholder.setAttribute('aria-hidden','true');grid.append(placeholder);grid.classList.add('is-canvas-adjusting');const sizeLabel=entry.node.querySelector('[data-block-size]');
  active={id:entry.id,kind,direction,handle,placeholder,sizeLabel,sizeText:sizeLabel?.textContent,startHeight:Math.max(0,...rects.map(item=>item.y+item.height)),pointerId:event.pointerId,x:event.clientX,y:event.clientY,clientX:event.clientX,clientY:event.clientY,scroll:window.scrollY,rect:{...rect},start:rects.map(item=>({...item})),orders:new Map(entries.map(item=>[item.id,item.node.style.order])),unit:unit(),minSpan:minimumSpan(entry),minHeight:limits.minHeight||entry.minHeight||120,compact,compactOrder:orderedEntries().map(item=>item.id),nextOrder:null,changed:false};
  entry.node.classList.add(kind==='move'?'is-canvas-moving':'is-dragging-size');if(Number.isInteger(event.pointerId))try{handle.setPointerCapture?.(event.pointerId);}catch{cancel();}if(active)paint(rects);
 }
 function update(dx,dy){
  if(!active)return;if(!valid()||!isEditing()){cancel();return;}
  const subject=active,start=subject.rect;let next;
  if(subject.compact&&subject.kind==='move'){
   const target=shown().find(entry=>{if(entry.id===subject.id)return false;const box=entry.node.getBoundingClientRect();return subject.clientX>=box.left&&subject.clientX<=box.right&&subject.clientY>=box.top&&subject.clientY<=box.bottom;});
   if(!target||target.id===subject.id)return;const order=subject.compactOrder.filter(id=>id!==subject.id),at=order.indexOf(target.id);order.splice(Math.max(0,at+(subject.compactOrder.indexOf(target.id)>subject.compactOrder.indexOf(subject.id)?1:0)),0,subject.id);order.forEach((id,index)=>byId.get(id).node.style.order=String(index));subject.nextOrder=order;subject.changed=true;return;
  }
  if(subject.kind==='resize'){
   next=resizeBlockRect(start,subject.direction,subject.compact?0:dx,dy,subject.unit,{minSpan:subject.minSpan,minHeight:subject.minHeight});
   if(subject.compact){next.x=start.x;next.y=start.y;next.span=start.span;}
  }else next={...start,x:clamp(Math.round(start.x+dx/subject.unit),0,blockColumns-start.span),y:clamp(Math.round(start.y+dy),0,maxBlockY),autoPosition:false};
  subject.changed=next.x!==start.x||next.y!==start.y||next.span!==start.span||next.height!==start.height;
  const input=subject.start.map(rect=>rect.id===subject.id?next:{...rect,autoPosition:false});
  try{paint(reflowBlockLayout(input,{pinnedId:subject.id,origin:subject.kind==='move'?start:null}));}catch(error){cancel();live.textContent=error.message;}
 }
 function finish(event){
  if(!active||event&&event.pointerId!==undefined&&event.pointerId!==active.pointerId)return;
  if(!valid()||!isEditing()){cancel();return;}if(event&&Number.isFinite(event.clientX)&&Number.isFinite(event.clientY)){active.clientX=event.clientX;active.clientY=event.clientY;active.pending=[event.clientX-active.x,event.clientY-active.y+window.scrollY-active.scroll];}if(frame!==null){cancelAnimationFrame(frame);frame=null;if(active.pending){const [dx,dy]=active.pending;active.pending=null;update(dx,dy);}}
  if(active?.pending){const [dx,dy]=active.pending;active.pending=null;update(dx,dy);}
  if(!active)return;const subject=active;if(!subject.changed){cancel();return;}active=null;subject.placeholder.remove();grid.classList.remove('is-canvas-adjusting');if(scrollFrame!==null)cancelAnimationFrame(scrollFrame);scrollFrame=null;
  for(const entry of entries)entry.node.classList.remove('is-canvas-moving','is-dragging-size');
  if(subject.compact&&subject.kind==='move')commitOrder(subject.nextOrder);
  else if(subject.compact){const rect=rects.find(item=>item.id===subject.id),config=getConfig(subject.id)||{};onChange(subject.id,{span:config.span||byId.get(subject.id).span||subject.rect.span,height:rect.height});}
  else {for(const rect of rects){const patch={x:rect.x,y:rect.y};if(subject.kind==='resize'&&rect.id===subject.id)Object.assign(patch,{span:rect.span,height:rect.height});onChange(rect.id,patch);}commitOrder([...rects].sort((a,b)=>a.y-b.y||a.x-b.x).map(rect=>rect.id));}
  live.textContent=subject.kind==='move'?'Bloco reposicionado.':'Tamanho do bloco atualizado.';
  try{if(subject.handle.hasPointerCapture?.(subject.pointerId))subject.handle.releasePointerCapture(subject.pointerId);}catch{}
  onCommit();refresh();
 }
 function autoScroll(){
  scrollFrame=null;if(!active||!valid()||!isEditing()||active.clientY<0||active.clientY>innerHeight)return;
  const delta=active.clientY<72?-Math.ceil((72-active.clientY)/4):active.clientY>innerHeight-72?Math.ceil((active.clientY-innerHeight+72)/4):0;
  if(!delta)return;const before=window.scrollY;window.scrollBy(0,clamp(delta,-24,24));
  if(window.scrollY!==before)update(active.clientX-active.x,active.clientY-active.y+window.scrollY-active.scroll);
  if(active&&window.scrollY!==before)scrollFrame=requestAnimationFrame(autoScroll);
 }
 function bindHandle(handle,entry,kind,direction,limits){
  handle.draggable=false;if(kind==='move')handle.dataset.canvasDrag='';
  const options={signal:abort.signal};
  handle.addEventListener('pointerdown',event=>begin(event,entry,kind,direction,handle,limits),options);
  handle.addEventListener('pointermove',event=>{if(!active||active.handle!==handle||event.pointerId!==active.pointerId)return;event.preventDefault();active.clientX=event.clientX;active.clientY=event.clientY;active.pending=[event.clientX-active.x,event.clientY-active.y+window.scrollY-active.scroll];if(scrollFrame===null&&(event.clientY<72||event.clientY>innerHeight-72))scrollFrame=requestAnimationFrame(autoScroll);if(frame===null)frame=requestAnimationFrame(()=>{frame=null;if(active?.pending){const [dx,dy]=active.pending;active.pending=null;update(dx,dy);}});},options);
  handle.addEventListener('pointerup',finish,options);const cancelPointer=event=>{if(active?.handle===handle&&event.pointerId===active.pointerId)cancel();};handle.addEventListener('pointercancel',cancelPointer,options);handle.addEventListener('lostpointercapture',cancelPointer,options);
  handle.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();},options);
  handle.addEventListener('keydown',event=>{
   if(event.key==='Escape'){cancel();return;}if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)||!valid()||!isEditing())return;
   event.preventDefault();event.stopPropagation();const box=handle.getBoundingClientRect();begin({button:0,clientX:box.x,clientY:box.y,pointerId:undefined,preventDefault(){},stopPropagation(){}},entry,kind,direction,handle,limits);if(!active)return;
   if(compact&&kind==='move'){const ids=orderedEntries().map(item=>item.id),index=ids.indexOf(entry.id),columns=Math.max(1,parseInt(getComputedStyle(grid).getPropertyValue('--compact-columns'),10)||1),step=event.key==='ArrowUp'?-columns:event.key==='ArrowDown'?columns:event.key==='ArrowLeft'?-1:1,target=clamp(index+step,0,ids.length-1);cancel();if(index!==target){ids.splice(index,1);ids.splice(target,0,entry.id);commitOrder(ids);onCommit();refresh();}return;}
   const horizontal=active.unit*(event.shiftKey?5:1),vertical=event.shiftKey?40:8;update(event.key==='ArrowLeft'?-horizontal:event.key==='ArrowRight'?horizontal:0,event.key==='ArrowUp'?-vertical:event.key==='ArrowDown'?vertical:0);finish();
  },options);
 }
 const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(()=>{if(grid.clientWidth!==lastWidth||!active)queueRefresh();});observer?.observe(grid);for(const entry of entries)observer?.observe(entry.node);
 window.addEventListener('resize',()=>{if(active)cancel();queueRefresh();},{signal:abort.signal});document.addEventListener('keydown',event=>{if(event.key==='Escape'&&active){event.preventDefault();cancel();}},{signal:abort.signal});
 if(!deferInitialRefresh)refresh();
 return {refresh,bindDrag(handle,id){const entry=byId.get(id);if(entry)bindHandle(handle,entry,'move');},bindResize(handle,{node,direction,...limits}){const entry=byNode.get(node);if(entry)bindHandle(handle,entry,'resize',direction,limits);},destroy(){cancel();destroyed=true;abort.abort();observer?.disconnect();if(frame!==null)cancelAnimationFrame(frame);if(refreshFrame!==null)cancelAnimationFrame(refreshFrame);if(scrollFrame!==null)cancelAnimationFrame(scrollFrame);live.remove();grid.classList.remove('dashboard-block-canvas','is-compact');for(const entry of entries){entry.node.removeAttribute('data-dashboard-tile');entry.node.style.height=originalHeight.get(entry.id)||'';}}};
}
