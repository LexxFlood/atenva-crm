export function bindDisclosureMotion(root=document){
 const active=new WeakMap();
 const observer=new MutationObserver(records=>{if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;for(const {target} of records){if(target.hidden||!target.matches('.modal-backdrop,.notification-panel,.profile-popover'))continue;const panel=target.matches('.modal-backdrop')?target.querySelector('.modal'):target;if(panel?.animate)panel.animate([{opacity:0,transform:'translateY(10px) scale(.975)'},{opacity:1,transform:'translateY(-1px) scale(1.003)',offset:.8},{opacity:1,transform:'none'}],{duration:300,easing:'cubic-bezier(.2,.8,.2,1)'});}});
 observer.observe(root.documentElement||root,{subtree:true,attributes:true,attributeFilter:['hidden']});
 root.addEventListener('click',event=>{
  const summary=event.target.closest?.('summary');if(!summary||event.defaultPrevented||event.target.closest('a,button,input,select'))return;
  const details=summary.parentElement;if(details?.tagName!=='DETAILS'||details.dataset.noMotion!==undefined||matchMedia('(prefers-reduced-motion: reduce)').matches||!details.animate)return;
  event.preventDefault();
  const previous=active.get(details),opening=previous?!previous.opening:!details.open,start=details.getBoundingClientRect().height;
  previous?.animation.cancel();
  details.open=true;
  const style=getComputedStyle(details),border=parseFloat(style.borderTopWidth)+parseFloat(style.borderBottomWidth),padding=parseFloat(style.paddingTop)+parseFloat(style.paddingBottom);
  const end=opening?details.getBoundingClientRect().height:summary.getBoundingClientRect().height+border+padding,overflow=previous?.overflow??details.style.overflow;
  const content=[...details.children].find(node=>node!==summary),floating=content&&getComputedStyle(content).position==='absolute';
  details.style.overflow=floating?overflow:'hidden';
  const animation=floating?content.animate(opening?[{opacity:0,transform:'translateY(-6px)'},{opacity:1,transform:'none'}]:[{opacity:1,transform:'none'},{opacity:0,transform:'translateY(-6px)'}],{duration:200,easing:'ease-out'}):details.animate([{height:`${start}px`},{height:`${end}px`}],{duration:300,easing:'cubic-bezier(.2,.8,.2,1)'}),record={animation,opening,overflow};active.set(details,record);
  animation.finished.then(()=>{if(active.get(details)!==record)return;details.open=opening;details.style.overflow=overflow;active.delete(details);}).catch(()=>{});
 });
}
const panelAnimations=new WeakMap();
export function setAnimatedContactPanel({layout,panel,open,reflow}){
 const previous=panelAnimations.get(panel);previous?.cancel();
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches,wide=matchMedia('(min-width:1121px)').matches;
 layout?.classList.toggle('details-hidden',!open);
 if(open){panel.hidden=false;panel.classList.add('open');}else if(wide)panel.classList.remove('open');
 reflow?.();
 if(reduced||!panel.animate){panel.hidden=!open;panel.classList.toggle('open',open);return;}
 const animation=panel.animate(open?[{transform:'translateX(28px)',opacity:0},{transform:'none',opacity:1}]:[{transform:'none',opacity:1},{transform:'translateX(28px)',opacity:0}],{duration:300,easing:'cubic-bezier(.2,.8,.2,1)'});panelAnimations.set(panel,animation);
 animation.finished.then(()=>{if(panelAnimations.get(panel)!==animation)return;panel.hidden=!open;panel.classList.toggle('open',open);panelAnimations.delete(panel);reflow?.();}).catch(()=>{});
}
