export function bindInsightsLayout({root,key}){
 const graph=root.querySelector('.dynamic-funnel');
 const graphPanel=document.createElement('section');graphPanel.className='panel insights-chart-panel';graphPanel.setAttribute('aria-label','Gráfico do funil');graph.before(graphPanel);graphPanel.append(graph);
 const layout=document.createElement('div');layout.className='insights-block-grid';
 const rate=root.querySelector('.funnel-win-rate'),summary=root.querySelector('.qualification-summary'),details=root.querySelector('.insights-grid');
 const extra=root.querySelector('.insights-extra');
 const filters=extra?.querySelector('.insights-report-heading');if(filters)root.querySelector('.section-head').after(filters);
 rate.before(layout);layout.append(rate,graphPanel,summary,details);if(extra)layout.append(extra);
 const blocks=[rate,graphPanel,...summary.children,...details.children,...(extra?[...extra.querySelectorAll('[data-insight-name]')]:[])];
 const names=['Taxa de ganho','Gráfico do funil','Lead','MQL','SQL','Cliente','Motivos de perda','Retomada x remarketing'];
 const defaults=[12,12,3,3,3,3,6,6];
 blocks.slice(8).forEach(block=>{names.push(block.dataset.insightName);defaults.push(Number(block.dataset.insightSpan)||6);});
 let saved={};try{saved=JSON.parse(localStorage.getItem(key)||'{}')||{};}catch{}
 const persist=()=>{try{localStorage.setItem(key,JSON.stringify(saved));}catch{}};
 function apply(block,index){
  const config=saved[index]||{},span=[3,6,9,12].includes(Number(config.span))?Number(config.span):defaults[index];
  const height=Number.isFinite(Number(config.height))&&Number(config.height)>=160&&Number(config.height)<=900?Math.round(Number(config.height)):0;
  block.style.setProperty('--insights-span',span);block.style.height=height?`${height}px`:'';
  const heightSelect=block.querySelector('[data-size-height]');heightSelect.querySelector('[data-custom-height]')?.remove();
  if(height&&![160,260,400,560].includes(height)){const option=new Option(`${height} px`,String(height));option.dataset.customHeight='';heightSelect.add(option);}
  block.querySelector('[data-size-width]').value=String(span);block.querySelector('[data-size-height]').value=String(height);
 }
 blocks.forEach((block,index)=>{
  block.classList.add('insights-size-block');block.dataset.insightsBlock=String(index);
  const controls=document.createElement('div');controls.className='insights-size-controls';
  controls.innerHTML=`<span>${names[index]} · arraste o canto ↘</span><label>Largura<select data-size-width aria-label="Largura de ${names[index]}"><option value="3">25%</option><option value="6">50%</option><option value="9">75%</option><option value="12">100%</option></select></label><label>Altura<select data-size-height aria-label="Altura de ${names[index]}"><option value="0">Automática</option><option value="160">160 px</option><option value="260">260 px</option><option value="400">400 px</option><option value="560">560 px</option></select></label>`;
  block.prepend(controls);apply(block,index);
  const handle=document.createElement('button');handle.type='button';handle.className='insights-resize-handle';handle.textContent='↘';handle.setAttribute('aria-label',`Redimensionar ${names[index]}`);handle.title='Arraste para ajustar o bloco. Use as setas do teclado para ajustar.';handle.hidden=true;block.append(handle);
  let drag=null;
  const updateSize=(span,height)=>{saved[index]={span:Math.max(3,Math.min(12,span)),height:Math.max(160,Math.min(900,Math.round(height)))};apply(block,index);persist();};
  handle.addEventListener('pointerdown',event=>{if(event.button!==0)return;event.preventDefault();const rect=block.getBoundingClientRect();drag={x:event.clientX,y:event.clientY,span:Number(block.style.getPropertyValue('--insights-span')),height:rect.height};handle.setPointerCapture(event.pointerId);});
  handle.addEventListener('pointermove',event=>{if(!drag)return;const step=(layout.getBoundingClientRect().width+16)/4;const delta=window.innerWidth>600?Math.round((event.clientX-drag.x)/step)*3:0;updateSize(drag.span+delta,drag.height+event.clientY-drag.y);});
  const finish=()=>{drag=null;};handle.addEventListener('pointerup',finish);handle.addEventListener('pointercancel',finish);handle.addEventListener('lostpointercapture',finish);
  handle.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();const span=Number(block.style.getPropertyValue('--insights-span'));updateSize(span+(window.innerWidth>600?(event.key==='ArrowRight'?3:event.key==='ArrowLeft'?-3:0):0),block.getBoundingClientRect().height+(event.key==='ArrowDown'?20:event.key==='ArrowUp'?-20:0));});

  controls.addEventListener('change',()=>{saved[index]={span:Number(controls.querySelector('[data-size-width]').value),height:Number(controls.querySelector('[data-size-height]').value)};apply(block,index);persist();});
 });
 const toggle=document.createElement('button');toggle.type='button';toggle.className='ghost-button';toggle.textContent='Redimensionar blocos';toggle.setAttribute('aria-pressed','false');
 const reset=document.createElement('button');reset.type='button';reset.className='ghost-button';reset.textContent='Restaurar tamanhos';reset.hidden=true;
 root.querySelector('.funnel-head-actions').append(toggle,reset);
 toggle.addEventListener('click',()=>{const editing=layout.classList.toggle('is-sizing');toggle.setAttribute('aria-pressed',String(editing));toggle.textContent=editing?'Concluir ajustes':'Redimensionar blocos';reset.hidden=!editing;blocks.forEach(block=>{block.querySelector('.insights-resize-handle').hidden=!editing;});});
 reset.addEventListener('click',()=>{saved={};blocks.forEach(apply);persist();});
}
