import {bindBlockResize} from './block-resize.js';
import {normalizeOverviewLayout} from './overview-layout-model.js';
export function bindOverviewLayout({root,layout={},onSave,onError}){
 const grid=document.createElement('div');grid.className='overview-block-grid';
 const metrics=[...root.querySelectorAll('[data-metric]')],charts=[...root.querySelectorAll('.chart-grid>.panel')],panels=[...root.querySelectorAll('.overview-grid .panel')];
 const entries=[...metrics.map((node,index)=>({node,key:node.dataset.metric,span:index===metrics.length-1?60-Math.floor(60/metrics.length)*(metrics.length-1):Math.floor(60/metrics.length)})),{node:charts[0],key:'traffic',span:37},{node:charts[1],key:'funnel',span:23},{node:root.querySelector('[data-loss-reasons-panel]'),key:'loss_reasons',span:60},{node:panels[0],key:'conversations',span:40},{node:panels[2],key:'tasks',span:20},{node:panels[1],key:'automation',span:40},{node:panels[3],key:'activity',span:20}].filter(entry=>entry.node);
 root.querySelector('.metric-grid').before(grid);entries.forEach(({node})=>grid.append(node));root.querySelectorAll('.metric-grid,.chart-grid,.overview-grid').forEach(node=>node.remove());
 const toolbar=document.createElement('div');toolbar.className='overview-layout-toolbar';toolbar.hidden=true;toolbar.innerHTML='<div><strong>Ajustar blocos</strong><span>Arraste qualquer borda ou canto. Use as setas do teclado nos controles para ajustar.</span></div><span role="status" data-layout-status></span><button type="button" class="ghost-button" data-reset-layout>Restaurar tamanhos</button><button type="button" class="primary-button" data-finish-layout>Concluir ajustes</button>';grid.before(toolbar);
 let saved={};try{saved=normalizeOverviewLayout(layout);}catch{}let editing=false,dirty=false,timer=null,saving=null,revision=0;const status=toolbar.querySelector('[data-layout-status]');
 const apply=entry=>{const config=saved[entry.key];entry.node.style.setProperty('--overview-span',config?.span||entry.span);entry.node.style.height=config?`${config.height}px`:'';entry.node.querySelector('[data-block-size]').textContent=config?`${Math.round(config.span/60*100)}% · ${config.height} px`:'Tamanho automático';};
 async function flush(){clearTimeout(timer);if(saving){await saving;if(dirty)return flush();return;}if(!dirty)return;dirty=false;const snapshot=structuredClone(saved),version=revision;status.textContent='Salvando…';saving=Promise.resolve().then(()=>onSave(snapshot)).then(()=>{status.textContent=revision===version?'Tamanhos salvos':'Salvando…';}).catch(error=>{dirty=true;status.textContent='Não foi possível salvar. Conclua os ajustes para tentar novamente.';onError(error.message);}).finally(()=>{saving=null;});await saving;}
 const schedule=()=>{dirty=true;revision++;clearTimeout(timer);timer=setTimeout(()=>void flush(),300);};
 function setEditing(value){editing=value;grid.classList.toggle('is-resizing',value);toolbar.hidden=!value;entries.forEach(({node})=>node.querySelectorAll('.overview-resize-handle,[data-block-size]').forEach(handle=>handle.hidden=!value));}
 entries.forEach(entry=>{
  const {node,key}=entry;node.classList.add('overview-size-block');node.dataset.overviewBlock=key;node.style.marginBottom='0';const label=node.querySelector('.metric-label,h3')?.textContent||key;node.setAttribute('aria-label',label);
  const size=document.createElement('span');size.className='overview-block-size';size.dataset.blockSize='';size.hidden=true;node.append(size);
  bindBlockResize({grid,node,label,getSize:()=>({span:Number(node.style.getPropertyValue('--overview-span'))}),onResize:config=>{saved[key]=config;apply(entry);},onCommit:schedule,minWidth:node.matches('[data-metric]')?150:260,minHeight:node.matches('[data-metric]')?122:220});apply(entry);
 });
 toolbar.querySelector('[data-reset-layout]').addEventListener('click',()=>{saved={};entries.forEach(apply);schedule();});
 toolbar.querySelector('[data-finish-layout]').addEventListener('click',async event=>{const button=event.currentTarget;button.disabled=true;await flush();button.disabled=false;if(!dirty)setEditing(false);});
 return {setEditing,isEditing:()=>editing};
}
