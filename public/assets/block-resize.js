import {resizeOverviewBlock} from './overview-layout-model.js';
export function bindBlockResize({grid,node,label,getSize,onResize,onCommit,minWidth=260,minHeight=220,canvas}){
 for(const direction of ['n','ne','e','se','s','sw','w','nw']){
  const handle=document.createElement('button');handle.type='button';handle.className=`overview-resize-handle resize-${direction}`;handle.dataset.resizeDirection=direction;handle.setAttribute('aria-label',`Redimensionar ${label}: ${{n:'topo',ne:'canto superior direito',e:'direita',se:'canto inferior direito',s:'base',sw:'canto inferior esquerdo',w:'esquerda',nw:'canto superior esquerdo'}[direction]}`);handle.title='Arraste para ajustar. Use as setas para ajustes finos, Shift + setas para ajustes maiores e Esc para cancelar.';handle.hidden=true;node.append(handle);let drag=null;
  if(canvas){canvas.bindResize(handle,{node,direction,minWidth,minHeight});continue;}
  const update=(dx,dy)=>{if(!drag)return;onResize(resizeOverviewBlock(drag.size,direction,grid.clientWidth<600?0:dx,dy,drag.unit,Math.min(60,Math.ceil(minWidth/drag.unit)),minHeight));};
  handle.addEventListener('pointerdown',event=>{if(event.button!==0)return;event.preventDefault();event.stopPropagation();drag={x:event.clientX,y:event.clientY,size:{...getSize(),height:node.getBoundingClientRect().height},unit:grid.clientWidth/60};handle.setPointerCapture(event.pointerId);node.classList.add('is-dragging-size');});
  handle.addEventListener('pointermove',event=>{if(drag){event.preventDefault();update(event.clientX-drag.x,event.clientY-drag.y);}});
  const finish=()=>{if(!drag)return;drag=null;node.classList.remove('is-dragging-size');onCommit();};handle.addEventListener('pointerup',finish);handle.addEventListener('pointercancel',finish);handle.addEventListener('lostpointercapture',finish);handle.addEventListener('click',event=>event.stopPropagation());
  handle.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();event.stopPropagation();const unit=grid.clientWidth/60;drag={size:{...getSize(),height:node.getBoundingClientRect().height},unit};update(event.key==='ArrowLeft'?-unit*3:event.key==='ArrowRight'?unit*3:0,event.key==='ArrowUp'?-20:event.key==='ArrowDown'?20:0);drag=null;onCommit();});
 }
}
