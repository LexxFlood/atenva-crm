export function inboxWidth(value,total,details=0){
 const min=240,max=Math.max(min,Math.min(total*.56,total-details-328));
 const parsed=Number(value);return Math.round(Math.max(min,Math.min(max,Number.isFinite(parsed)&&parsed>0?parsed:320)));
}
export function bindInboxResize({root,key,isCurrent=()=>true}){
 const handle=root.querySelector('.inbox-divider');let preferred=320,pointer=null;
 try{preferred=Number(localStorage.getItem(key))||320;}catch{}
 const details=()=>{const panel=root.querySelector('.detail-column.open');return panel&&getComputedStyle(panel).position!=='fixed'?panel.getBoundingClientRect().width:0;};
 const reflow=()=>{if(!root.isConnected||!isCurrent()||innerWidth<=820)return;const total=root.clientWidth,width=inboxWidth(preferred,total,details());root.style.setProperty('--inbox-list-width',`${width}px`);handle.setAttribute('aria-valuemin','240');handle.setAttribute('aria-valuemax',String(inboxWidth(total,total,details())));handle.setAttribute('aria-valuenow',String(width));};
 const save=()=>{if(isCurrent())try{localStorage.setItem(key,String(preferred));}catch{}};
 const finish=()=>{if(pointer===null)return;try{if(handle.hasPointerCapture(pointer))handle.releasePointerCapture(pointer);}catch{}pointer=null;root.classList.remove('is-resizing');save();};
 handle.onpointerdown=event=>{if(event.button!==0||innerWidth<=820||event.isPrimary===false)return;pointer=event.pointerId;handle.setPointerCapture(pointer);event.preventDefault();root.classList.add('is-resizing');};
 handle.onpointermove=event=>{if(event.pointerId!==pointer||!isCurrent())return;preferred=inboxWidth(event.clientX-root.getBoundingClientRect().left,root.clientWidth,details());reflow();};
 handle.onpointerup=finish;handle.onpointercancel=finish;handle.onlostpointercapture=finish;
 handle.onkeydown=event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const current=Number(handle.getAttribute('aria-valuenow'));preferred=inboxWidth(event.key==='Home'?240:event.key==='End'?root.clientWidth:current+(event.key==='ArrowRight'?24:-24),root.clientWidth,details());reflow();save();};
 handle.ondblclick=()=>{preferred=320;reflow();save();};
 addEventListener('resize',reflow);reflow();
 return {reflow,destroy(){finish();removeEventListener('resize',reflow);}};
}
