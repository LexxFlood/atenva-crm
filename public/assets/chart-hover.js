export function nearestLineIndex(points,clientX,rect,viewWidth){
 if(!points.length||!(rect.width>0))return -1;
 const x=(clientX-rect.left)/rect.width*viewWidth;
 let nearest=0;for(let i=1;i<points.length;i++)if(Math.abs(points[i].x-x)<Math.abs(points[nearest].x-x))nearest=i;
 return nearest;
}

let nextTooltip=0;
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
// Keep exact formatted values alongside the mark, including zero and unavailable values.
export function chartHoverAttributes(label,values){
 const data={label:String(label??''),values:values.map(value=>({label:String(value.label??''),text:String(value.text??'—'),...(/^#[a-f\d]{6}$/i.test(value.color||'')?{color:value.color}:{})}))};
 return `data-chart-hover="${escape(JSON.stringify(data))}" tabindex="0"`;
}

export function bindChartHover(root){
 const lines=bindLineChartHover(root),events=new AbortController(),options={signal:events.signal},cache=new WeakMap();let active=null,tip=null,touch=null;
 const hide=()=>{if(active){if(active.description===null)active.hit.removeAttribute('aria-describedby');else active.hit.setAttribute('aria-describedby',active.description);active=null;}if(tip)tip.hidden=true;};
 const chart=target=>{const hit=target?.closest?.('[data-chart-hover]');if(!hit||!root.contains(hit)||root.isConnected===false||hit.closest('[hidden],[inert]'))return null;if(!cache.has(hit)){try{const data=JSON.parse(hit.getAttribute('data-chart-hover'));if(!Array.isArray(data.values))return null;cache.set(hit,{...data,hit});}catch{return null;}}return cache.get(hit);};
 const place=(item,event)=>{const view=root.ownerDocument.defaultView,box=item.hit.getBoundingClientRect(),bounds=tip.getBoundingClientRect(),width=view.innerWidth,height=view.innerHeight,x=event?.clientX??box.left+box.width/2,y=event?.clientY??box.top;tip.style.left=`${Math.max(8,Math.min(x-bounds.width/2,width-bounds.width-8))}px`;tip.style.top=`${Math.max(8,Math.min(y-bounds.height-12<8?y+18:y-bounds.height-12,height-bounds.height-8))}px`;};
 const show=(item,event)=>{
  if(!item)return hide();if(active!==item){hide();lines.hide();active=item;item.description=item.hit.getAttribute('aria-describedby');
   const doc=root.ownerDocument;if(!tip){tip=doc.createElement('div');tip.className='presentation-line-tooltip presentation-chart-tooltip';tip.id=`chart-tooltip-${++nextTooltip}`;tip.setAttribute('role','tooltip');doc.body.append(tip);}
   tip.replaceChildren();const label=doc.createElement('strong');label.textContent=item.label;tip.append(label);
   for(const value of item.values){const row=doc.createElement('span'),name=doc.createElement('span'),amount=doc.createElement('b');if(value.color){const dot=doc.createElement('i');dot.style.background=value.color;row.append(dot);}name.textContent=value.label;amount.textContent=value.text;row.append(name,amount);tip.append(row);}
   item.hit.setAttribute('aria-describedby',tip.id);
  }tip.hidden=false;place(item,event);
 };
 root.addEventListener('pointermove',event=>{if(event.pointerType!=='touch')show(chart(event.target),event);},options);
 root.addEventListener('pointerleave',event=>{if(event.pointerType!=='touch'&&active&&(event.target===root||event.target===active.hit))hide();},{...options,capture:true});
 root.addEventListener('focusin',event=>show(chart(event.target)),options);root.addEventListener('focusout',hide,options);
 root.addEventListener('pointerdown',event=>{if(event.pointerType==='touch')touch={id:event.pointerId,x:event.clientX,y:event.clientY,item:chart(event.target)};},options);
 root.addEventListener('pointerup',event=>{if(touch&&event.pointerId===touch.id&&touch.item===chart(event.target)&&Math.hypot(event.clientX-touch.x,event.clientY-touch.y)<10)show(touch.item,event);touch=null;},options);
 root.addEventListener('pointercancel',()=>{touch=null;hide();},options);
 root.ownerDocument.addEventListener('pointerdown',event=>{if(active&&!root.contains(event.target))hide();},options);root.ownerDocument.addEventListener('keydown',event=>{if(event.key==='Escape')hide();},options);
 root.ownerDocument.defaultView.addEventListener('resize',hide,options);root.ownerDocument.defaultView.addEventListener('scroll',hide,{...options,capture:true,passive:true});
 return {hide(){hide();lines.hide();},destroy(){hide();touch=null;events.abort();lines.destroy();tip?.remove();tip=null;}};
}

export function bindLineChartHover(root){
 const events=new AbortController(),options={signal:events.signal},cache=new WeakMap();let active=null,touch=null;
 const hide=()=>{if(!active)return;active.tip.hidden=true;active.guide.setAttribute('hidden','');active.hit.removeAttribute('aria-describedby');active=null;};
 const chart=target=>{
  const hit=target?.closest?.('[data-line-hit]');if(!hit||!root.contains(hit)||root.isConnected===false||hit.closest('[hidden],[inert]'))return null;
  const svg=hit.closest('[data-line-chart]');if(!svg)return null;
  if(!cache.has(svg)){try{const data=JSON.parse(svg.getAttribute('data-line-chart')),wrap=svg.parentElement,tip=wrap.querySelector('[data-line-tooltip]'),guide=svg.querySelector('[data-line-guide]');if(!data.points?.length||!tip||!guide)return null;tip.id=`line-chart-tooltip-${++nextTooltip}`;cache.set(svg,{...data,svg,wrap,tip,guide,hit});}catch{return null;}}
  return cache.get(svg);
 };
 const show=(item,index)=>{
  if(!item||!item.points[index])return hide();if(active===item&&item.index===index)return;if(active&&active!==item)hide();active=item;item.index=index;
  const point=item.points[index],doc=root.ownerDocument;item.tip.replaceChildren();
  const date=doc.createElement('strong');date.textContent=point.label;item.tip.append(date);
  for(const value of point.values){const row=doc.createElement('span'),dot=doc.createElement('i'),label=doc.createElement('span'),amount=doc.createElement('b');dot.style.background=value.color;label.textContent=value.label;amount.textContent=value.text;row.append(dot,label,amount);item.tip.append(row);}
  item.hit.dataset.lineIndex=String(index);item.hit.setAttribute('aria-valuenow',String(index));item.hit.setAttribute('aria-valuetext',`${point.label}. ${point.values.map(value=>`${value.label}: ${value.text}`).join('. ')}`);item.hit.setAttribute('aria-describedby',item.tip.id);
  const guide=item.guide.querySelector('line');guide.setAttribute('x1',point.x);guide.setAttribute('x2',point.x);item.guide.querySelectorAll('circle').forEach((dot,i)=>{const value=point.values[i];dot.setAttribute('cx',point.x);if(value?.y==null)dot.setAttribute('hidden','');else{dot.removeAttribute('hidden');dot.setAttribute('cy',value.y);}});item.guide.removeAttribute('hidden');
  item.tip.hidden=false;const box=item.svg.getBoundingClientRect(),wrap=item.wrap.getBoundingClientRect(),size=item.tip.getBoundingClientRect(),x=box.left-wrap.left+point.x/item.width*box.width;
  const ys=point.values.filter(value=>value.y!=null).map(value=>value.y),y=box.top-wrap.top+(ys.length?Math.min(...ys):item.bottom)/item.height*box.height;
  item.tip.style.left=`${Math.max(8,Math.min(x-size.width/2,wrap.width-size.width-8))}px`;item.tip.style.top=`${Math.max(4,Math.min(y-size.height-12<4?y+12:y-size.height-12,wrap.height-size.height-4))}px`;
 };
 const atPointer=event=>{const item=chart(event.target);if(!item)return hide();show(item,nearestLineIndex(item.points,event.clientX,item.svg.getBoundingClientRect(),item.width));};
 root.addEventListener('pointermove',event=>{if(event.pointerType!=='touch')atPointer(event);},options);
 root.addEventListener('pointerleave',event=>{if(event.pointerType!=='touch'&&active&&(event.target===root||event.target===active.svg||event.target===active.hit))hide();},{...options,capture:true});
 root.addEventListener('pointerdown',event=>{if(event.pointerType==='touch')touch={x:event.clientX,y:event.clientY,id:event.pointerId,item:chart(event.target)};},options);
 root.addEventListener('pointerup',event=>{if(touch&&event.pointerId===touch.id&&touch.item===chart(event.target)&&Math.hypot(event.clientX-touch.x,event.clientY-touch.y)<10)atPointer(event);touch=null;},options);
 root.addEventListener('pointercancel',()=>{touch=null;hide();},options);
 root.addEventListener('focusin',event=>{const item=chart(event.target);if(item)show(item,Number(item.hit.dataset.lineIndex)||0);},options);
 root.addEventListener('focusout',hide,options);
 root.addEventListener('keydown',event=>{
  const item=chart(event.target);if(!item)return;
  if(event.key==='Escape'){event.preventDefault();hide();return;}
  if(event.altKey||event.ctrlKey||event.metaKey||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
  event.preventDefault();const index=Number(item.hit.dataset.lineIndex)||0;show(item,event.key==='Home'?0:event.key==='End'?item.points.length-1:Math.max(0,Math.min(item.points.length-1,index+(['ArrowLeft','ArrowDown'].includes(event.key)?-1:1))));
 },options);
 root.ownerDocument?.addEventListener('pointerdown',event=>{if(active&&!active.wrap.contains(event.target))hide();},options);
 root.ownerDocument?.addEventListener('keydown',event=>{if(event.key==='Escape')hide();},options);
 root.ownerDocument?.defaultView?.addEventListener('resize',hide,options);
 root.ownerDocument?.defaultView?.addEventListener('scroll',hide,{...options,capture:true,passive:true});
 return {hide,destroy(){hide();touch=null;events.abort();}};
}
