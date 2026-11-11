export function bindInsightsLayout({root,key}){
 const graph=root.querySelector('.dynamic-funnel');
 const graphPanel=document.createElement('section');graphPanel.className='panel insights-chart-panel';graphPanel.setAttribute('aria-label','Gráfico do funil');graph.before(graphPanel);graphPanel.append(graph);
 const layout=document.createElement('div');layout.className='insights-block-grid';
 const rate=root.querySelector('.funnel-win-rate'),summary=root.querySelector('.qualification-summary'),details=root.querySelector('.insights-grid');
 rate.before(layout);layout.append(rate,graphPanel,summary,details);
 const blocks=[rate,graphPanel,...summary.children,...details.children];
 const names=['Taxa de ganho','Gráfico do funil','Lead','MQL','SQL','Cliente','Motivos de perda','Retomada x remarketing'];
 const defaults=[12,12,3,3,3,3,6,6];
 let saved={};try{saved=JSON.parse(localStorage.getItem(key)||'{}')||{};}catch{}
 const persist=()=>{try{localStorage.setItem(key,JSON.stringify(saved));}catch{}};
 function apply(block,index){
  const config=saved[index]||{},span=[3,6,9,12].includes(Number(config.span))?Number(config.span):defaults[index];
  const height=[160,260,400,560].includes(Number(config.height))?Number(config.height):0;
  block.style.setProperty('--insights-span',span);block.style.height=height?`${height}px`:'';
  block.querySelector('[data-size-width]').value=String(span);block.querySelector('[data-size-height]').value=String(height);
 }
 blocks.forEach((block,index)=>{
  block.classList.add('insights-size-block');block.dataset.insightsBlock=String(index);
  const controls=document.createElement('div');controls.className='insights-size-controls';
  controls.innerHTML=`<span>${names[index]}</span><label>Largura<select data-size-width aria-label="Largura de ${names[index]}"><option value="3">25%</option><option value="6">50%</option><option value="9">75%</option><option value="12">100%</option></select></label><label>Altura<select data-size-height aria-label="Altura de ${names[index]}"><option value="0">Automática</option><option value="160">160 px</option><option value="260">260 px</option><option value="400">400 px</option><option value="560">560 px</option></select></label>`;
  block.prepend(controls);apply(block,index);
  controls.addEventListener('change',()=>{saved[index]={span:Number(controls.querySelector('[data-size-width]').value),height:Number(controls.querySelector('[data-size-height]').value)};apply(block,index);persist();});
 });
 const toggle=document.createElement('button');toggle.type='button';toggle.className='ghost-button';toggle.textContent='Redimensionar blocos';toggle.setAttribute('aria-pressed','false');
 const reset=document.createElement('button');reset.type='button';reset.className='ghost-button';reset.textContent='Restaurar tamanhos';reset.hidden=true;
 root.querySelector('.funnel-head-actions').append(toggle,reset);
 toggle.addEventListener('click',()=>{const editing=layout.classList.toggle('is-sizing');toggle.setAttribute('aria-pressed',String(editing));toggle.textContent=editing?'Concluir ajustes':'Redimensionar blocos';reset.hidden=!editing;});
 reset.addEventListener('click',()=>{saved={};blocks.forEach(apply);persist();});
}
