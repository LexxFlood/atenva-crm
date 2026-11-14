export function bindFunnelDropdown(button,menu){
 const events=new AbortController();let motion=null,opening=false;
 async function setOpen(open){
  opening=open;button.setAttribute('aria-expanded',String(open));menu.inert=!open;
  const initial=motion?{transform:getComputedStyle(menu).transform,opacity:getComputedStyle(menu).opacity,clipPath:getComputedStyle(menu).clipPath}:open?{transform:'translateY(-12px)',opacity:0,clipPath:'inset(0 0 100% 0 round 12px)'}:{transform:'none',opacity:1,clipPath:'inset(0 0 0% 0 round 12px)'};
  motion?.cancel();menu.hidden=false;
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){menu.hidden=!open;motion=null;return;}
  const animation=menu.animate([initial,open?{transform:'none',opacity:1,clipPath:'inset(0 0 0% 0 round 12px)'}:{transform:'translateY(-12px)',opacity:0,clipPath:'inset(0 0 100% 0 round 12px)'}],{duration:260,easing:'cubic-bezier(.22,.8,.25,1)',fill:'both'});motion=animation;
  try{await animation.finished;if(motion!==animation)return;menu.hidden=!open;motion=null;animation.cancel();}catch{}
 }
 button.addEventListener('click',event=>{event.stopPropagation();void setOpen(!opening);},{signal:events.signal});
 document.addEventListener('click',event=>{if(opening&&!menu.contains(event.target)&&!button.contains(event.target))void setOpen(false);},{signal:events.signal});
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&opening){event.preventDefault();void setOpen(false);button.focus();}},{signal:events.signal});
 menu.inert=true;
 return {close:()=>setOpen(false),destroy:()=>{events.abort();motion?.cancel();}};
}
