const defaultInboxWidth=292;
export function inboxWidth(value,total,details=0){
 const min=240,max=Math.max(min,Math.min(total*.56,total-details-328));
 const parsed=Number(value);return Math.round(Math.max(min,Math.min(max,Number.isFinite(parsed)&&parsed>0?parsed:defaultInboxWidth)));
}
export function bindInboxResize({root,key,isCurrent=()=>true}){
 const handle=root.querySelector('.inbox-divider');let preferred=defaultInboxWidth,pointer=null,destroyed=false;
 try{preferred=Number(localStorage.getItem(key))||defaultInboxWidth;}catch{}
 const current=()=>!destroyed&&root.isConnected&&isCurrent();
 const details=()=>{const panel=root.querySelector('.detail-column.open');return panel&&getComputedStyle(panel).position!=='fixed'?panel.getBoundingClientRect().width:0;};
 const reflow=()=>{if(!current()||innerWidth<=820)return;const total=root.clientWidth,width=inboxWidth(preferred,total,details());root.style.setProperty('--inbox-list-width',`${width}px`);handle.setAttribute('aria-valuemin','240');handle.setAttribute('aria-valuemax',String(inboxWidth(total,total,details())));handle.setAttribute('aria-valuenow',String(width));};
 const save=()=>{if(current())try{localStorage.setItem(key,String(preferred));}catch{}};
 const finish=(event,{cancel=false}={})=>{
  if(!pointer||event&&event.pointerId!==pointer.id)return;const ended=pointer;pointer=null;
  if(cancel)preferred=ended.preferred;root.classList.remove('is-resizing');
  try{if(handle.hasPointerCapture(ended.id))handle.releasePointerCapture(ended.id);}catch{}
  reflow();if(!cancel)save();
 };
 handle.onpointerdown=event=>{if(event.button!==0||innerWidth<=820||event.isPrimary===false||pointer||!current())return;pointer={id:event.pointerId,preferred};try{handle.setPointerCapture(event.pointerId);}catch{pointer=null;return;}event.preventDefault();root.classList.add('is-resizing');};
 handle.onpointermove=event=>{if(event.pointerId!==pointer?.id)return;if(!current()){finish(event,{cancel:true});return;}preferred=inboxWidth(event.clientX-root.getBoundingClientRect().left,root.clientWidth,details());reflow();};
 handle.onpointerup=event=>{if(event.pointerId!==pointer?.id)return;if(current()&&Number.isFinite(event.clientX))preferred=inboxWidth(event.clientX-root.getBoundingClientRect().left,root.clientWidth,details());finish(event,{cancel:!current()});};
 handle.onpointercancel=event=>finish(event,{cancel:true});handle.onlostpointercapture=event=>finish(event,{cancel:true});
 handle.onkeydown=event=>{if(event.key==='Escape'&&pointer){event.preventDefault();finish(null,{cancel:true});return;}if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)||!current()||innerWidth<=820)return;event.preventDefault();const width=Number(handle.getAttribute('aria-valuenow'));preferred=inboxWidth(event.key==='Home'?240:event.key==='End'?root.clientWidth:width+(event.key==='ArrowRight'?24:-24),root.clientWidth,details());reflow();save();};
 handle.ondblclick=()=>{if(!current())return;preferred=defaultInboxWidth;reflow();save();};
 const resized=()=>{if(pointer)finish(null,{cancel:true});reflow();};addEventListener('resize',resized);reflow();
 return {reflow,destroy(){finish(null,{cancel:true});destroyed=true;removeEventListener('resize',resized);handle.onpointerdown=handle.onpointermove=handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=handle.onkeydown=handle.ondblclick=null;}};
}
