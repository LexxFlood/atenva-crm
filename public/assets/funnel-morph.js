const active=new WeakMap();
const timing={duration:520,easing:'cubic-bezier(.22,1,.36,1)'};
export function morphFunnel(container,orientation){
 if(!container)return;
 const cards=[...container.querySelectorAll('article')],following=[container.nextElementSibling,container.nextElementSibling?.nextElementSibling].filter(Boolean),nodes=[...cards,...following];
 const before=nodes.map(node=>node.getBoundingClientRect()),children=cards.map(card=>[...card.children].map(node=>({node,before:node.getBoundingClientRect()})));
 for(const animation of active.get(container)||[])animation.cancel();
 container.classList.add('is-morphing');
 container.classList.toggle('horizontal',orientation==='horizontal');container.classList.toggle('vertical',orientation==='vertical');
 const after=nodes.map(node=>node.getBoundingClientRect());
 for(const group of children)for(const item of group)item.after=item.node.getBoundingClientRect();
 if(matchMedia('(prefers-reduced-motion: reduce)').matches||!container.animate){container.classList.remove('is-morphing');return;}
 const animations=[];
 nodes.forEach((node,i)=>{
  const first=before[i],last=after[i];if(!first.width||!last.width||!first.height||!last.height)return;
  const sx=i<cards.length?first.width/last.width:1,sy=i<cards.length?first.height/last.height:1;
  animations.push(node.animate([{transformOrigin:'0 0',transform:`translate(${first.left-last.left}px,${first.top-last.top}px) scale(${sx},${sy})`},{transformOrigin:'0 0',transform:'none'}],timing));
  // Counter-scale content as its parent moves, keeping letters and icons readable.
  for(const item of children[i]||[]){
   const frames=[];
   for(let step=0;step<=16;step++){
    const t=step/16,x=sx+(1-sx)*t,y=sy+(1-sy)*t;
    const parentX=first.left+(last.left-first.left)*t,parentY=first.top+(last.top-first.top)*t;
    const targetX=item.before.left+(item.after.left-item.before.left)*t,targetY=item.before.top+(item.after.top-item.before.top)*t;
    const dx=(targetX-parentX)/x-(item.after.left-last.left),dy=(targetY-parentY)/y-(item.after.top-last.top);
    frames.push({offset:t,transformOrigin:'0 0',transform:`translate(${dx}px,${dy}px) scale(${1/x},${1/y})`});
   }
   animations.push(item.node.animate(frames,timing));
  }
 });
 active.set(container,animations);
 Promise.all(animations.map(animation=>animation.finished.catch(()=>{}))).then(()=>{if(active.get(container)===animations){active.delete(container);container.classList.remove('is-morphing');}});
}
