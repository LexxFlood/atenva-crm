import {bindBlockResize} from './block-resize.js';
import {bindBlockCanvas} from './block-canvas.js';
import {insightBlockId,normalizeInsightsLayout,insightCatalogDescriptions} from './insights-layout-model.js';
import {mountPresentation} from './chart-presentation.js';
import {blockPresentationChoices,selectedBlockPresentation,visibleBlockPresentation,insightNativePresentation,presentationModeLabel,presentationIcon} from './presentation-controls.js';

const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const activeLayoutBindings=new WeakMap();
const paths={default:'M4 4h16l-3 5H7L4 4Zm3 8h10l-3 5h-4l-3-5Zm3 8h4',native:'M3 4h18v16H3V4Zm0 5h18M10 9v11',bars:'M5 20V10m7 10V4m7 16v-7',line:'m3 17 6-7 5 3 7-9M3 21h18',pie:'M12 3v9h9A9 9 0 0 0 12 3ZM8 4a9 9 0 1 0 12 12H8V4Z',table:'M3 4h18v16H3V4Zm0 5h18M9 4v16M3 14h18',indicator:'M4 19h16M6 15V9m6 6V4m6 11v-4',list:'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',cards:'M3 4h7v6H3V4Zm11 0h7v6h-7V4ZM3 14h7v6H3v-6Zm11 0h7v6h-7v-6Z',edit:'m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15Z',close:'m6 6 12 12M6 18 18 6',drag:'M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01'};
const symbol=key=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(key==='drag'?3.3:1.7)+'" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+(paths[key]||paths.bars)+'"/></svg>';
export function normalizeFunnelLayout(raw,definitions){
 const next=normalizeInsightsLayout(raw,definitions),funnel=next.blocks['funnel-chart'];
 // The former native default was too short for its summary and six stages.
 if(funnel&&!raw?.funnelSizing&&funnel.presentation==='default'&&funnel.height===430)funnel.height=0;
 return {...next,funnelSizing:1};
}

export function bindInsightsLayout({root,key,models={},funnelOrientation='horizontal',onFunnelOrientation=()=>{},onVisibilityChange=()=>{},isCurrent=()=>true}){
 const updates=new AbortController();activeLayoutBindings.get(root)?.abort();activeLayoutBindings.set(root,updates);
 const graph=root.querySelector('.dynamic-funnel');if(!graph)return {refresh:()=>{},isEditing:()=>false};
 const rate=root.querySelector('.funnel-win-rate'),summary=root.querySelector('.qualification-summary'),details=root.querySelector('.insights-grid'),extra=root.querySelector('.insights-extra');
 const graphPanel=document.createElement('section');graphPanel.className='panel insights-chart-panel';graphPanel.setAttribute('aria-label','Funil de vendas');rate.before(graphPanel);
 const funnelContent=document.createElement('div');funnelContent.className='insights-funnel-content';funnelContent.tabIndex=0;funnelContent.setAttribute('role','region');funnelContent.setAttribute('aria-label','Conteúdo do funil de vendas');graphPanel.append(funnelContent);
 rate.classList.add('insights-funnel-summary');funnelContent.append(rate);
 const explanation=document.createElement('p');explanation.className='insights-funnel-explanation';explanation.textContent=models['funnel-chart']?.caption||'Distribuição atual dos contatos por qualificação. Os percentuais representam a participação no total selecionado, sem indicar conversão entre etapas.';funnelContent.append(explanation,graph);
 const filters=extra?.querySelector('.insights-report-heading');if(filters)root.querySelector('.section-head').after(filters);
 const metrics=[...summary.children].map(article=>{const wrapper=document.createElement('section');wrapper.className='panel insights-qualification-card';wrapper.append(article);return wrapper;});
 const blocks=[...metrics,graphPanel,...details.children,...root.querySelectorAll('[data-insight-name]')];
 const names=['Lead','MQL','SQL','Cliente','Funil de vendas','Motivos de perda','Retomada x remarketing'],ids=['qualification-lead','qualification-mql','qualification-sql','qualification-customer','funnel-chart','loss-reasons','recovery'],defaults=[15,15,15,15,30,30,30];
 blocks.slice(7).forEach(block=>{const id=block.dataset.insightId||insightBlockId(block.dataset.insightName);names.push(block.dataset.insightName);ids.push(id);defaults.push(block.querySelector('[role=alert]')?60:models[id]?.kind==='metric'?15:30);});
 const defaultOrder=['report-receita-ganha','report-carteira-em-aberto','report-ticket-medio','report-conversao-de-encerrados',...ids.slice(0,4),'report-ciclo-medio-de-venda','funnel-chart','report-negocios-iniciados','report-resultados-por-funil','loss-reasons','report-desempenho-por-responsavel','report-gargalos-por-etapa','report-rastreamento-de-origem'];
 const summaryBlocks=new Set(['report-receita-ganha','report-carteira-em-aberto','report-ticket-medio','report-conversao-de-encerrados','funnel-chart','report-negocios-iniciados','report-resultados-por-funil']);
 const secondaryBlocks=new Set([...ids.slice(0,4),'report-ciclo-medio-de-venda','report-receita-ganha-por-mes','report-previsao-de-fechamento','report-evolucao-automatica-do-funil','recovery']);
 const definitions=blocks.map((block,index)=>({id:ids[index],name:names[index],span:defaults[index],height:['report-negocios-iniciados','report-receita-ganha-por-mes'].includes(ids[index])?430:0,defaultOrder:defaultOrder.includes(ids[index])?defaultOrder.indexOf(ids[index]):defaultOrder.length+index,kind:models[ids[index]]?.kind||block.dataset.presentationKind||'metric',optional:block.dataset.insightOptional==='true'||secondaryBlocks.has(ids[index])}));
 let raw={};try{raw=JSON.parse(localStorage.getItem(key)||'{}');}catch{}
 let saved=normalizeFunnelLayout(raw,definitions),editing=false,activeFunnelOrientation=funnelOrientation;
 const blocksById=new Map(ids.map((id,index)=>[id,blocks[index]]));
 const modelFor=definition=>blocksById.get(definition.id).presentationModel||models[definition.id]||{kind:definition.kind,rows:[]},nativeFor=definition=>definition.id==='funnel-chart'?`funnel-${activeFunnelOrientation}`:insightNativePresentation(definition.id,definition.kind),choicesFor=definition=>blockPresentationChoices(modelFor(definition),nativeFor(definition)),selectedFor=definition=>selectedBlockPresentation(modelFor(definition),nativeFor(definition),saved.blocks[definition.id].presentation),modeLabel=(type,definition)=>presentationModeLabel(visibleBlockPresentation(nativeFor(definition),type)),modeSymbol=(type,definition)=>presentationIcon(visibleBlockPresentation(nativeFor(definition),type));
 const layout=document.createElement('div');layout.className='insights-block-grid';graphPanel.before(layout);blocks.forEach(block=>layout.append(block));summary.remove();details.remove();
 if(extra){const note=extra.querySelector('.insights-report-footnote');if(note)layout.after(note);extra.remove();}root.querySelector('[data-revenue-analysis]')?.remove();
 const toolbar=document.createElement('div');toolbar.className='overview-layout-toolbar insights-layout-toolbar';toolbar.hidden=true;toolbar.innerHTML='<div><strong>Personalizar Relatórios</strong><span>Arraste os blocos e ajuste suas bordas. Use o lápis para renomear.</span></div><span role="status" data-layout-status></span><button type="button" class="ghost-button" data-add-block>Adicionar blocos</button><button type="button" class="ghost-button" data-reset-layout>Restaurar padrão</button><button type="button" class="primary-button" data-finish-layout>Concluir</button>';layout.before(toolbar);
 const status=toolbar.querySelector('[data-layout-status]'),toggle=document.createElement('button');toggle.type='button';toggle.className='ghost-button';toggle.textContent='Personalizar Relatórios';toggle.setAttribute('aria-pressed','false');root.querySelector('.funnel-head-actions').append(toggle);
 const persist=()=>{try{localStorage.setItem(key,JSON.stringify(saved));status.textContent='Personalização salva.';return true;}catch{status.textContent='Não foi possível salvar neste dispositivo.';return false;}};
 let lastVisibility='';
 const notify=()=>{const visible=blocks.filter(block=>!block.hidden).map(block=>block.dataset.insightsBlock),next=visible.join('|');if(next!==lastVisibility){lastVisibility=next;onVisibilityChange(visible);}};
 let canvas;
 const viewSelector=document.createElement('div');
 viewSelector.className='report-view-selector';
 viewSelector.setAttribute('role','group');viewSelector.setAttribute('aria-label','Visualização dos relatórios');
 viewSelector.innerHTML='<button type="button" data-report-view="summary">Resumo</button><button type="button" data-report-view="details">Análises detalhadas</button><button type="button" data-report-view="custom">Layout personalizado</button>';
 layout.before(viewSelector);
 const viewButtons=[...viewSelector.querySelectorAll('button')];
 let reportView='summary';
 try{const value=sessionStorage.getItem(key+':view');if(viewButtons.some(button=>button.dataset.reportView===value))reportView=value;}catch{}
 viewButtons.forEach(button=>button.onclick=()=>{reportView=button.dataset.reportView;try{sessionStorage.setItem(key+':view',reportView);}catch{}apply();});
 const hasCustomPositions=()=>Object.values(saved.blocks).some(block=>!block.hidden&&Number.isInteger(block.x)&&Number.isInteger(block.y));
 function apply(){
  const customAvailable=hasCustomPositions();
  if(reportView==='custom'&&!customAvailable)reportView='summary';
  viewSelector.hidden=editing;
  for(const button of viewButtons){
   button.hidden=button.dataset.reportView==='custom'&&!customAvailable;
   button.setAttribute('aria-pressed',String(button.dataset.reportView===reportView));
  }
  layout.classList.toggle('insights-reading-grid',!editing&&reportView!=='custom');
  layout.dataset.reportView=editing?'editing':reportView;
  for(const [index,definition] of definitions.entries()){
   const block=blocks[index],config=saved.blocks[definition.id];block.hidden=config.hidden||(!editing&&reportView!=='custom'&&summaryBlocks.has(definition.id)!==(reportView==='summary'));block.style.setProperty('--insights-span',config.span);block.style.height=config.height?config.height+'px':'';if(definition.id==='funnel-chart')block.dataset.funnelHeight=config.height?'custom':'auto';
   block.querySelector('[data-block-size]').textContent=config.height?Math.round(config.span/60*100)+'% · '+config.height+' px':'Tamanho automático';
   const title=block.querySelector('[data-insight-title]'),badge=title.querySelector(':scope>.insight-symbol')?.cloneNode(true);title.textContent=config.title||definition.name;if(badge)title.prepend(badge);
   const subtitle=block.querySelector('[data-insight-subtitle]');subtitle.textContent=config.subtitle||subtitle.dataset.originalText||'';subtitle.hidden=!subtitle.textContent;
   block.querySelector('[data-edit-insight]').setAttribute('aria-label','Renomear '+(config.title||definition.name));
   const selected=selectedFor(definition),trigger=block.querySelector('[data-format-trigger]'),label=modeLabel(selected,definition);trigger.innerHTML=modeSymbol(selected,definition);trigger.dataset.selectedFormat=visibleBlockPresentation(nativeFor(definition),selected);trigger.hidden=choicesFor(definition).length<2;trigger.title='Formato: '+label;trigger.setAttribute('aria-label',(config.title||definition.name)+': '+label+'. Alterar formato');
   block.presentationController?.apply(selected);
  }
  if([...layout.children].some((node,index)=>node.dataset.insightsBlock!==saved.order[index]))for(const id of saved.order)layout.append(blocksById.get(id));
  canvas?.refresh();notify();
 }
 function modal(title,html){
  const prior=document.activeElement,dialog=document.createElement('dialog');dialog.className='insights-customize-dialog';dialog.innerHTML='<header><h2>'+escape(title)+'</h2><button type="button" data-close aria-label="Fechar">×</button></header>'+html;document.body.append(dialog);dialog.showModal();dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{dialog.remove();if(prior?.isConnected)prior.focus({preventScroll:true});},{once:true});dialog.onkeydown=event=>{if(event.key==='Escape')event.stopPropagation();};
  const guard=setInterval(()=>{if(!dialog.isConnected||!isCurrent()){clearInterval(guard);if(dialog.isConnected)dialog.close();}},300);dialog.addEventListener('close',()=>clearInterval(guard),{once:true});updates.signal.addEventListener('abort',()=>dialog.close(),{once:true});return dialog;
 }
 function chooseBlocks(){
  if(!isCurrent()||updates.signal.aborted)return;
  const description=definition=>insightCatalogDescriptions[definition.id]||models[definition.id]?.caption||'Indicador de resultados no escopo e período informados pelo bloco.';
  const dialog=modal('Adicionar blocos','<p>Escolha métricas e gráficos de resultados e sua forma de exibição. Atendimento, tarefas e pendências ficam em Visão Geral.</p><label class="insights-catalog-search">Buscar métrica ou bloco<input type="search" data-search-block placeholder="Ex.: receita, conversão, funis"></label><div class="insights-block-catalog">'+definitions.map(definition=>{
   const config=saved.blocks[definition.id],title=config.title||definition.name,details=description(definition);
   return '<div class="insights-catalog-row" data-catalog-item data-catalog-search="'+escape([title,definition.name,details].join(' '))+'"><label class="insights-catalog-choice"><input type="checkbox" data-show-insight="'+escape(definition.id)+'" '+(config.hidden?'':'checked')+'><span><strong>'+escape(title)+'</strong><small>'+escape(details)+'</small></span></label><label class="insights-catalog-format">Visualização<select data-insight-format="'+escape(definition.id)+'" aria-label="Visualização de '+escape(title)+'">'+choicesFor(definition).map(mode=>'<option value="'+mode+'" '+(selectedFor(definition)===mode?'selected':'')+'>'+escape(modeLabel(mode,definition))+'</option>').join('')+'</select></label></div>';
  }).join('')+'</div><p class="insights-catalog-empty" data-catalog-empty role="status" hidden>Nenhum bloco encontrado.</p><footer><button type="button" class="primary-button" data-conclude>Concluir</button></footer>');
  dialog.classList.add('insights-catalog-dialog');dialog.setAttribute('aria-label','Adicionar blocos aos Relatórios');
  const current=()=>isCurrent()&&!updates.signal.aborted;
  const update=(id,patch)=>{if(!current())return dialog.close();Object.assign(saved.blocks[id],patch);apply();if(current())persist();else dialog.close();};
  const search=dialog.querySelector('[data-search-block]'),searchKey=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').trim();
  search.oninput=event=>{const term=searchKey(event.target.value);let shown=0;dialog.querySelectorAll('[data-catalog-item]').forEach(item=>{item.hidden=!searchKey(item.dataset.catalogSearch).includes(term);if(!item.hidden)shown++;});dialog.querySelector('[data-catalog-empty]').hidden=shown>0;};
  dialog.querySelectorAll('[data-show-insight]').forEach(input=>input.onchange=()=>update(input.dataset.showInsight,{hidden:!input.checked}));
  dialog.querySelectorAll('[data-insight-format]').forEach(select=>select.onchange=()=>{const definition=definitions.find(item=>item.id===select.dataset.insightFormat);if(definition&&choicesFor(definition).includes(select.value))update(definition.id,{presentation:select.value});});
  dialog.querySelector('[data-conclude]').onclick=()=>dialog.close();search.focus({preventScroll:true});
 }
 function editBlock(index){
  const definition=definitions[index],config=saved.blocks[definition.id],dialog=modal('Renomear bloco','<form><label>Nome do bloco<input name="title" maxlength="100" value="'+escape(config.title||definition.name)+'" required></label><footer><button type="button" class="ghost-button" data-cancel>Cancelar</button><button type="submit" class="primary-button">Salvar</button></footer></form>');
  dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();dialog.querySelector('form').onsubmit=event=>{event.preventDefault();if(!isCurrent())return dialog.close();const values=Object.fromEntries(new FormData(event.currentTarget));Object.assign(config,{title:values.title.trim()});apply();persist();dialog.close();};
 }
 let closeFormatMenu=()=>{};
 updates.signal.addEventListener('abort',()=>closeFormatMenu(),{once:true});
 function formatMenu(index){
  if(!isCurrent())return;
  const definition=definitions[index],trigger=blocks[index].querySelector('[data-format-trigger]'),wasOpen=trigger.getAttribute('aria-expanded')==='true';closeFormatMenu();if(wasOpen)return;
  const current=selectedFor(definition),menu=document.createElement('div'),events=new AbortController(),nativePopover=typeof menu.showPopover==='function'&&typeof menu.hidePopover==='function';let closed=false;
  menu.className='insights-format-menu';if(nativePopover)menu.setAttribute('popover','auto');else menu.dataset.fallbackPopover='';
  menu.setAttribute('role','menu');menu.setAttribute('aria-label','Formato de '+(saved.blocks[definition.id].title||definition.name));
  menu.innerHTML=choicesFor(definition).map(type=>'<button type="button" role="menuitemradio" aria-checked="'+(type===current)+'" data-format-choice="'+type+'" aria-label="'+escape(modeLabel(type,definition))+'" title="'+escape(modeLabel(type,definition))+'">'+modeSymbol(type,definition)+'</button>').join('');document.body.append(menu);
  const close=()=>{if(closed)return;closed=true;events.abort();trigger.setAttribute('aria-expanded','false');menu.remove();};closeFormatMenu=close;
  if(nativePopover)menu.showPopover();const rect=trigger.getBoundingClientRect(),size=menu.getBoundingClientRect(),below=rect.bottom+8,top=below+size.height<=innerHeight-12?below:rect.top-size.height-8;menu.style.left=Math.max(12,Math.min(rect.right-size.width,innerWidth-size.width-12))+'px';menu.style.top=Math.max(12,top)+'px';trigger.setAttribute('aria-expanded','true');
  menu.addEventListener('toggle',event=>{if(event.newState==='closed')close();},{signal:events.signal});
  document.addEventListener('pointerdown',event=>{if(!menu.contains(event.target)&&!trigger.contains(event.target))close();},{capture:true,signal:events.signal});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();trigger.focus({preventScroll:true});}},{capture:true,signal:events.signal});
  document.addEventListener('focusin',event=>{if(!menu.contains(event.target)&&!trigger.contains(event.target))close();},{signal:events.signal});
  window.addEventListener('resize',close,{signal:events.signal});window.addEventListener('scroll',close,{capture:true,passive:true,signal:events.signal});
  menu.querySelectorAll('[data-format-choice]').forEach(button=>button.onclick=()=>{if(isCurrent()){saved.blocks[definition.id].presentation=button.dataset.formatChoice;apply();persist();}close();trigger.focus({preventScroll:true});});
  menu.onkeydown=event=>{const buttons=[...menu.querySelectorAll('button')],active=buttons.indexOf(document.activeElement);if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();buttons[event.key==='Home'?0:event.key==='End'?buttons.length-1:(active+(event.key==='ArrowLeft'?-1:1)+buttons.length)%buttons.length].focus();}};
  menu.querySelector('[aria-checked="true"]').focus({preventScroll:true});
 }
 for(const [index,definition] of definitions.entries()){blocks[index].dataset.insightsBlock=definition.id;blocks[index].dataset.presentationKind=definition.kind;}
 canvas=bindBlockCanvas({grid:layout,usesFlowLayout:()=>layout.classList.contains('insights-reading-grid'),deferInitialRefresh:true,entries:definitions.map((definition,index)=>({id:definition.id,node:blocks[index],label:definition.name,span:definition.span,minWidth:definition.kind==='metric'?160:260,minHeight:definition.kind==='metric'?128:220})),getConfig:id=>saved.blocks[id],onChange:(id,patch)=>Object.assign(saved.blocks[id],patch),onReorder:ids=>{saved.order=[...ids,...saved.order.filter(id=>!ids.includes(id))];},onCommit:persist,isEditing:()=>editing,isCurrent});
 updates.signal.addEventListener('abort',()=>canvas.destroy(),{once:true});
 updates.signal.addEventListener('abort',()=>blocks.forEach(block=>block.presentationController?.destroy?.()),{once:true});
 blocks.forEach((block,index)=>{
  const definition=definitions[index];block.classList.add('insights-size-block');
  const oldHeader=block.querySelector(':scope>.panel-header'),originalTitle=oldHeader?.querySelector('h3')||block.querySelector('article>span:first-child'),originalSubtitle=oldHeader?.querySelector('h3+span,h3+small')||block.querySelector('article>p');
  const header=document.createElement('header');header.className='panel-header insights-card-header';const heading=document.createElement('div');heading.className='insights-card-heading';
  const title=document.createElement('h3');title.dataset.insightTitle='';title.textContent=definition.name;if(definition.id==='funnel-chart')title.className='insight-chart-title';
  const subtitle=document.createElement('p');subtitle.dataset.insightSubtitle='';subtitle.dataset.originalText=originalSubtitle?.textContent||'';subtitle.textContent=subtitle.dataset.originalText;subtitle.hidden=!subtitle.textContent;heading.append(title,subtitle);header.append(heading);
  const actions=document.createElement('div');actions.className='insights-card-actions';header.append(actions);
  const format=document.createElement('button');format.type='button';format.className='insights-format-trigger';format.dataset.formatTrigger='';format.setAttribute('aria-haspopup','menu');format.setAttribute('aria-expanded','false');format.onclick=()=>formatMenu(index);actions.append(format);
  const tools=document.createElement('div');tools.className='insights-block-tools';tools.hidden=true;tools.innerHTML='<button type="button" data-drag-insight aria-label="Mover '+escape(definition.name)+'" title="Arrastar bloco">'+symbol('drag')+'</button><button type="button" data-edit-insight aria-label="Renomear '+escape(definition.name)+'" title="Renomear bloco">'+symbol('edit')+'</button><button type="button" data-hide-insight aria-label="Remover '+escape(definition.name)+'" title="Remover bloco">'+symbol('close')+'</button>';const drag=tools.querySelector('[data-drag-insight]');drag.className='insights-block-drag';drag.hidden=true;drag.dataset.presentationPersist='';actions.append(tools);
  if(oldHeader){const extras=[...oldHeader.children].filter(node=>!node.contains(originalTitle));if(extras.length){const footer=document.createElement('div');footer.className='insights-content-actions';footer.append(...extras);block.append(footer);}oldHeader.remove();}else{originalTitle?.remove();originalSubtitle?.remove();}
  block.prepend(drag,header);const size=document.createElement('span');size.className='overview-block-size';size.dataset.blockSize='';size.hidden=true;block.append(size);
  tools.querySelector('[data-edit-insight]').onclick=()=>editBlock(index);tools.querySelector('[data-hide-insight]').onclick=()=>{saved.blocks[definition.id].hidden=true;apply();persist();};
  canvas.bindDrag(drag,definition.id);
  bindBlockResize({grid:layout,node:block,label:definition.name,canvas,getSize:()=>({span:saved.blocks[definition.id].span}),onResize:config=>{Object.assign(saved.blocks[definition.id],config);apply();},onCommit:persist,minHeight:definition.kind==='metric'?128:220,minWidth:definition.kind==='metric'?160:260});
  const presentation=mountPresentation(definition.id==='funnel-chart'?funnelContent:block,()=>block.presentationModel||models[definition.id]||{kind:definition.kind,rows:[]},{singleView:true});
  block.presentationController=definition.id==='funnel-chart'?{...presentation,apply(type){block.dataset.presentation=type;const orientation=type.startsWith('funnel-')?type.slice(7):null;presentation.apply(orientation?'default':type);if(orientation&&orientation!==activeFunnelOrientation){activeFunnelOrientation=orientation;onFunnelOrientation(orientation);}},destroy(){presentation.destroy();delete block.dataset.presentation;}}:presentation;
 });
 function setEditing(value){editing=value;layout.classList.toggle('is-sizing',editing);toggle.setAttribute('aria-pressed',String(editing));toolbar.hidden=!editing;blocks.forEach(block=>block.querySelectorAll('.insights-block-tools,[data-drag-insight],.overview-resize-handle,[data-block-size]').forEach(node=>node.hidden=!editing));apply();}
 toggle.onclick=()=>setEditing(!editing);toolbar.querySelector('[data-finish-layout]').onclick=()=>setEditing(false);toolbar.querySelector('[data-add-block]').onclick=chooseBlocks;toolbar.querySelector('[data-reset-layout]').onclick=()=>{saved=normalizeFunnelLayout({},definitions);apply();persist();};
 root.addEventListener('presentation-model-updated',apply,{signal:updates.signal});apply();
 return {refresh:apply,isEditing:()=>editing,showCatalog:chooseBlocks,destroy:()=>{updates.abort();if(activeLayoutBindings.get(root)===updates)activeLayoutBindings.delete(root);},showFunnel:()=>{if(!isCurrent())return;Object.assign(saved.blocks['funnel-chart'],{hidden:false,presentation:'default'});apply();persist();}};
}
