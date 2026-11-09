const active = new WeakMap();
export function morphFunnel(container,orientation) {
  if(!container)return;
  const cards=[...container.querySelectorAll('article')],following=[container.nextElementSibling,container.nextElementSibling?.nextElementSibling].filter(Boolean);
  const nodes=[...cards,...following],before=nodes.map(node=>node.getBoundingClientRect());
  for(const animation of active.get(container)||[])animation.cancel();
  container.classList.add('is-morphing');
  container.classList.toggle('horizontal',orientation==='horizontal');container.classList.toggle('vertical',orientation==='vertical');
  const after=nodes.map(node=>node.getBoundingClientRect());
  if(matchMedia('(prefers-reduced-motion: reduce)').matches||!container.animate){container.classList.remove('is-morphing');return;}
  const animations=nodes.map((node,i)=>{
    const first=before[i],last=after[i];if(!first.width||!last.width||!first.height||!last.height)return null;
    const scale=i<cards.length?` scale(${first.width/last.width},${first.height/last.height})`:'';
    return node.animate([{transformOrigin:'0 0',transform:`translate(${first.left-last.left}px,${first.top-last.top}px)${scale}`},{transformOrigin:'0 0',transform:'none'}],{duration:520,easing:'cubic-bezier(.22,1,.36,1)'});
  }).filter(Boolean);
  active.set(container,animations);
  Promise.all(animations.map(animation=>animation.finished.catch(()=>{}))).then(()=>{if(active.get(container)===animations){active.delete(container);container.classList.remove('is-morphing');}});
}
