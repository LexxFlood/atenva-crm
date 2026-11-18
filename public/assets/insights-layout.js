import {bindBlockResize} from './block-resize.js';
export function bindInsightsLayout({root,key}){
 const graph=root.querySelector('.dynamic-funnel');
 const graphPanel=document.createElement('section');graphPanel.className='panel insights-chart-panel';graphPanel.setAttribute('aria-label','Gráfico do funil');graph.before(graphPanel);graphPanel.append(graph);
 const layout=document.createElement('div');layout.className='insights-block-grid';
 const rate=root.querySelector('.funnel-win-rate'),summary=root.querySelector('.qualification-summary'),details=root.querySelector('.insights-grid'),extra=root.querySelector('.insights-extra');
 const filters=extra?.querySelector('.insights-report-heading');if(filters)root.querySelector('.section-head').after(filters);
 rate.before(layout);layout.append(rate,graphPanel,summary,details);if(extra)layout.append(extra);
 const blocks=[rate,graphPanel,...summary.children,...details.children,...(extra?[...extra.querySelectorAll('[data-insight-name]')]:[])];
 const names=['Taxa de ganho','Gráfico do funil','Lead','MQL','SQL','Cliente','Motivos de perda','Retomada x remarketing'];
 const defaults=[60,60,15,15,15,15,30,30];
 blocks.slice(8).forEach(block=>{names.push(block.dataset.insightName);defaults.push((Number(block.dataset.insightSpan)||6)*5);});
 let saved={};try{const stored=JSON.parse(localStorage.getItem(key)||'{}');saved=stored?.version===2?stored.blocks||{}:Object.fromEntries(Object.entries(stored||{}).filter(([,config])=>config&&typeof config==='object').map(([id,config])=>[id,{...config,span:Number(config.span)*5}]));}catch{}
 const persist=()=>{try{localStorage.setItem(key,JSON.stringify({version:2,blocks:saved}));return true;}catch{status.textContent='Não foi possível salvar neste dispositivo.';return false;}};
 function apply(block,index){
  const config=saved[index]||{},span=Number.isInteger(config.span)&&config.span>=6&&config.span<=60?config.span:defaults[index];
  const height=Number.isFinite(config.height)&&config.height>=100&&config.height<=1000?Math.round(config.height):0;
  block.style.setProperty('--insights-span',span);block.style.height=height?`${height}px`:'';
  block.querySelector('[data-block-size]').textContent=height?`${Math.round(span/60*100)}% · ${height} px`:'Tamanho automático';
 }
 blocks.forEach((block,index)=>{
  block.classList.add('insights-size-block');block.dataset.insightsBlock=String(index);
  const size=document.createElement('span');size.className='overview-block-size';size.dataset.blockSize='';size.hidden=true;block.append(size);apply(block,index);
  bindBlockResize({grid:layout,node:block,label:names[index],getSize:()=>({span:Number(block.style.getPropertyValue('--insights-span'))}),onResize:config=>{saved[index]=config;apply(block,index);},onCommit:()=>{if(persist())status.textContent='Tamanhos salvos';}});
 });
 const toolbar=document.createElement('div');toolbar.className='overview-layout-toolbar';toolbar.hidden=true;toolbar.innerHTML='<div><strong>Ajustar blocos</strong><span>Arraste qualquer borda ou canto. Use as setas do teclado nos controles para ajustar.</span></div><span role="status" data-layout-status></span><button type="button" class="ghost-button" data-reset-layout>Restaurar tamanhos</button><button type="button" class="primary-button" data-finish-layout>Concluir ajustes</button>';layout.before(toolbar);const status=toolbar.querySelector('[data-layout-status]');
 const toggle=document.createElement('button');toggle.type='button';toggle.className='ghost-button';toggle.textContent='Redimensionar blocos';toggle.setAttribute('aria-pressed','false');root.querySelector('.funnel-head-actions').append(toggle);
 function setEditing(editing){layout.classList.toggle('is-sizing',editing);toggle.setAttribute('aria-pressed',String(editing));toolbar.hidden=!editing;blocks.forEach(block=>block.querySelectorAll('.overview-resize-handle,[data-block-size]').forEach(handle=>handle.hidden=!editing));}
 toggle.onclick=()=>setEditing(!layout.classList.contains('is-sizing'));toolbar.querySelector('[data-finish-layout]').onclick=()=>setEditing(false);toolbar.querySelector('[data-reset-layout]').onclick=()=>{saved={};blocks.forEach(apply);if(persist())status.textContent='Tamanhos restaurados';};
}
