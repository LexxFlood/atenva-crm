import {bindLiveOrderGestures} from './live-order-preview.js';
import {metaMetrics} from './meta-campaign-metrics.js';

// Short lived, memory-only and partitioned by the current company and user.
export function createReportReads({ttl=20000,now=Date.now}={}){
 let scope='',entries=new Map();
 return (nextScope,path,read)=>{
  if(scope!==nextScope){scope=nextScope;entries=new Map();}
  const cached=entries.get(path);if(cached&&cached.until>now())return cached.promise;
  const map=entries,entry={until:Infinity};
  entry.promise=Promise.resolve().then(read).then(value=>{entry.until=now()+ttl;return value;},error=>{if(map.get(path)===entry)map.delete(path);throw error;});
  map.set(path,entry);while(map.size>40)map.delete(map.keys().next().value);return entry.promise;
 };
}
export function metricSymbol(key){
 if(/cost|cpl|cpm|cpc|spend|value/.test(key))return 'money';
 if(/conversation/.test(key))return 'message';
 if(/lead|reach|follow/.test(key))return 'users';
 if(/purchase|cart/.test(key))return 'bag';
 if(/click|visit/.test(key))return 'arrow';
 if(/video/.test(key))return 'play';
 if(/roas|ctr|frequency/.test(key))return 'trend';
 return 'chart';
}
export function formatMetric(value,key,currency='BRL'){
 if(value==null||!Number.isFinite(Number(value)))return '—';
 const format=metaMetrics[key]?.[1],number=Number(value);
 if(format==='money')return number.toLocaleString('pt-BR',{style:'currency',currency});
 return number.toLocaleString('pt-BR',{maximumFractionDigits:format==='integer'?0:2})+(format==='percent'?'%':format==='ratio'?'x':'');
}
const metricAnimations=new WeakMap();
export function animateMetrics(root){
 metricAnimations.get(root)?.();
 const nodes=[...root.querySelectorAll('[data-metric-value]')];
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 let begin,frame;
 const tick=time=>{
  if(!root.isConnected)return;
  begin??=time;const progress=Math.min(1,(time-begin)/650),ease=1-Math.pow(1-progress,3);
  for(const node of nodes){const value=Number(node.dataset.metricValue);node.textContent=formatMetric(value*ease,node.dataset.metricKey,node.dataset.currency);}
  if(progress<1)frame=requestAnimationFrame(tick);
 };
 for(const node of nodes)node.textContent=formatMetric(0,node.dataset.metricKey,node.dataset.currency);
 frame=requestAnimationFrame(tick);const cleanup=()=>cancelAnimationFrame(frame);metricAnimations.set(root,cleanup);return cleanup;
}
export function bindReportSelects(root){
 const cleanups=[];
 for(const select of root.querySelectorAll('#meta-ad-account,#meta-campaign')){
  const doc=select.ownerDocument,wrapper=doc.createElement('div');wrapper.className='meta-select';
  const button=doc.createElement('button');button.type='button';button.className='meta-select-trigger';button.setAttribute('role','combobox');button.setAttribute('aria-haspopup','listbox');button.setAttribute('aria-expanded','false');button.setAttribute('aria-label',select.id==='meta-campaign'?'Campanha':'Conta de anúncios');
  const panel=doc.createElement('div');panel.className='meta-select-panel';panel.hidden=true;
  const search=doc.createElement('input');search.type='search';search.placeholder='Pesquisar…';search.setAttribute('aria-label','Pesquisar '+button.getAttribute('aria-label').toLowerCase());search.autocomplete='off';
  const list=doc.createElement('div');list.id=select.id+'-options';list.setAttribute('role','listbox');list.setAttribute('aria-label',button.getAttribute('aria-label'));button.setAttribute('aria-controls',list.id);
  const empty=doc.createElement('p');empty.textContent='Nenhuma opção encontrada.';empty.hidden=true;empty.setAttribute('role','status');
  const options=[...select.options].map(option=>{const item=doc.createElement('button');item.type='button';item.setAttribute('role','option');item.setAttribute('aria-selected',String(option.selected));item.tabIndex=-1;item.textContent=option.textContent;item.onclick=()=>{select.value=option.value;button.textContent=option.textContent;close();button.focus();select.dispatchEvent(new Event('change',{bubbles:true}));};list.append(item);return item;});
  button.textContent=select.selectedOptions[0]?.textContent||'Selecionar';
  const normalize=text=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const filter=()=>{for(const item of options)item.hidden=!normalize(item.textContent).includes(normalize(search.value));empty.hidden=options.some(item=>!item.hidden);};
  function close(){panel.hidden=true;button.setAttribute('aria-expanded','false');}
  function open(){panel.hidden=false;button.setAttribute('aria-expanded','true');search.value='';filter();search.focus();}
  button.onclick=()=>panel.hidden?open():close();
  button.onkeydown=event=>{if(['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();open();options.find(item=>item.getAttribute('aria-selected')==='true')?.focus();}if(event.key==='Escape')close();};
  search.oninput=filter;
  panel.onkeydown=event=>{const available=options.filter(item=>!item.hidden),index=available.indexOf(doc.activeElement);if(event.key==='Escape'){event.preventDefault();close();button.focus();}else if(event.key==='Tab')close();else if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?available.length-1:event.key==='ArrowDown'?(index+1)%available.length:(index<=0?available.length:index)-1;available[next]?.focus();}};
  const outside=event=>{if(!wrapper.contains(event.target))close();};doc.addEventListener('pointerdown',outside);cleanups.push(()=>doc.removeEventListener('pointerdown',outside));
  select.hidden=true;select.after(wrapper);panel.append(search,list,empty);wrapper.append(button,panel);
 }
 return ()=>cleanups.forEach(clean=>clean());
}
export function bindMetricOrder(root,{save,announce=()=>{},isCurrent=()=>true}){
 const grid=root.querySelector('[data-metric-grid]');if(!grid)return ()=>{};
 const sorting=bindLiveOrderGestures(grid,{itemSelector:'[data-metric-card]',handleSelector:'[data-metric-drag]',key:card=>card.dataset.metricCard,pointerMouse:true,axis:'grid',isCurrent:()=>isCurrent()&&grid.isConnected,scrollContainer:grid.parentElement||grid,onCommit:async keys=>{try{const result=await save(keys);if(result===false){announce('Não foi possível salvar a ordem dos indicadores.');return false;}if(isCurrent())announce('Ordem dos indicadores salva.');return true;}catch{if(isCurrent())announce('Não foi possível salvar a ordem dos indicadores.');return false;}}});
 return ()=>sorting.destroy();
}
