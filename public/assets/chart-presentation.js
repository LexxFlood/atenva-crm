import {bindChartHover,chartHoverAttributes} from './chart-hover.js';
export const presentationLabels={default:'Padrão',bars:'Barras',line:'Linha',pie:'Circular',table:'Tabela',indicator:'Indicadores',list:'Lista',cards:'Cards'};
export const presentationChoices=kind=>({metric:['default','table'],time:['default','bars','line','table'],volume:['default','bars','line','pie','table'],distribution:['default','bars','pie','table'],funnel:['default','bars','table'],records:['default','table','list','cards'],mixed:['default','indicator','table']}[kind]||['default','table']);
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const colors=['#286b50','#8fcf55','#57a993','#c78554','#7265ad','#b45157'];
const color=(value,index)=>/^#[a-f\d]{6}$/i.test(value||'')?value:colors[index%colors.length];
const numeric=value=>value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value));

export function presentationValue(value,format='number',currency='BRL'){
 if(value===null||value===undefined||value==='')return '—';if(!numeric(value)||format==='text')return String(value);
 const n=Number(value);return format==='money'?new Intl.NumberFormat('pt-BR',{style:'currency',currency}).format(n/100):n.toLocaleString('pt-BR',{maximumFractionDigits:format==='percent'?1:2})+({percent:'%',minutes:' min',days:' dias'}[format]||'');
}

// Shared zero baseline and rounded ticks; unknown observations remain unknown.
export function presentationScale(values){
 const numbers=values.filter(numeric).map(Number),low=Math.min(0,...numbers),high=Math.max(0,...numbers);
 if(low===high)return {low:0,high:1,ticks:[0,1]};
 const raw=(high-low)/4,power=10**Math.floor(Math.log10(raw)),fraction=raw/power;
 const step=([1,2,2.5,5,10].find(value=>value>=fraction)||10)*power;
 const minimum=Math.floor(low/step)*step,maximum=Math.ceil(high/step)*step,ticks=[];
 for(let i=0;i<=Math.round((maximum-minimum)/step);i++)ticks.push(Number((minimum+i*step).toPrecision(12)));
 return {low:minimum,high:maximum,ticks};
}
const axisValue=(value,format,currency)=>{
 const n=format==='money'?value/100:value;
 const label=new Intl.NumberFormat('pt-BR',{notation:Math.abs(n)>=10000?'compact':'standard',maximumFractionDigits:Math.abs(n)>0&&Math.abs(n)<1?2:1}).format(n);
 if(format==='money'){const unit=new Intl.NumberFormat('pt-BR',{style:'currency',currency}).formatToParts(0).find(part=>part.type==='currency')?.value||currency;return `${unit} ${label}`;}
 return label+({percent:'%',minutes:' min',days:' dias'}[format]||'');
};
const shortLabel=value=>/^\d{4}-\d{2}-\d{2}$/.test(String(value))?new Date(value+'T12:00:00Z').toLocaleDateString('pt-BR',{day:'numeric',month:'short',timeZone:'America/Sao_Paulo'}):String(value??'');
const unitLabel=(series,currency)=>series.label+({money:` (${currency})`,percent:' (%)',minutes:' (min)',days:' (dias)'}[series.format]||'');

export function renderPresentation(model,type,{width=720,singleView=false}={}){
 const rows=model?.rows||[],series=model?.series||[{label:'Valor'}],currency=model?.currency||'BRL';
 const graphSeries=series.map((s,index)=>({...s,index})).filter(s=>s.chart!==false);
 const format=(value,index,row)=>presentationValue(value,row?.format||series[index]?.format,currency);
 const hover=row=>chartHoverAttributes(row.label,series.map((s,index)=>({label:s.label,text:format(row.values?.[index],index,row),color:color(s.color,index)})));
 const table=()=>`<div class="presentation-table"><table><caption class="presentation-sr-only">${escape(model?.title||'Valores do relatório')}</caption><thead><tr><th scope="col">${escape(model?.labelTitle||'Indicador')}</th>${series.map(s=>`<th scope="col">${escape(s.label)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr><th scope="row">${escape(row.label)}</th>${series.map((_,index)=>`<td class="${numeric(row.values?.[index])?'presentation-numeric':''}">${escape(format(row.values?.[index],index,row))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
 const values=rows.flatMap(row=>graphSeries.map(s=>row.values?.[s.index]).filter(numeric).map(Number));
 const legend=()=>`<div class="presentation-legend">${graphSeries.map(s=>`<span><i style="background:${color(s.color,s.index)}"></i>${escape(unitLabel(s,currency))}</span>`).join('')}</div>`;
 const extraValues=()=>singleView?'':`<details class="presentation-values"><summary>${graphSeries.length<series.length?'Ver todos os indicadores':'Ver valores em tabela'}</summary>${table()}</details>`;
 if(!rows.length)return `<div class="block-presentation" data-presentation="${escape(type)}"><p class="presentation-empty" ${model?.error?'role="alert"':''}>${escape(model?.error||model?.emptyMessage||'Nenhum dado no período selecionado.')}</p>${model?.error?'<button type="button" class="ghost-button" data-presentation-retry>Tentar novamente</button>':''}</div>`;
 let html='';
 if(type==='table')html=table();
 else if(['indicator','list','cards'].includes(type))html=`<div class="presentation-${type}">${rows.map(row=>`<article><strong>${escape(row.label)}</strong>${series.map((s,index)=>`<span><small>${escape(s.label)}</small><b>${escape(format(row.values?.[index],index,row))}</b></span>`).join('')}</article>`).join('')}</div>`;
 else if(['bars','line'].includes(type)&&(!values.length||new Set(graphSeries.map(s=>s.format||'number')).size>1))html=`<p class="presentation-empty">${values.length?'Indicadores com unidades diferentes são apresentados em tabela.':'Sem valores numéricos para desenhar o gráfico.'}</p>${table()}`;
 else if(type==='bars'){
  const scale=presentationScale(values),span=scale.high-scale.low,position=value=>(value-scale.low)/span*100,zero=position(0);
  const ticks=`<div class="presentation-bar-axis" aria-hidden="true">${scale.ticks.map(value=>`<span style="--tick:${position(value)}%">${escape(axisValue(value,graphSeries[0]?.format,currency))}</span>`).join('')}</div>`;
  html=`${legend()}<div class="presentation-bars" role="list">${rows.map(row=>`<div class="presentation-bar-group" role="listitem" ${hover(row)}><strong title="${escape(row.label)}">${escape(shortLabel(row.label))}</strong><section>${graphSeries.map(s=>{const index=s.index,value=row.values?.[index],n=numeric(value)?Number(value):null,start=n===null?zero:position(Math.min(0,n)),size=n===null?0:Math.abs(n)/span*100,fill=color(graphSeries.length===1?row.color||s.color:s.color,index);return `<div class="presentation-bar-row"><span class="presentation-bar-track" role="img" aria-label="${escape(`${row.label} · ${s.label}: ${format(value,index,row)}`)}">${scale.ticks.map(tick=>`<span class="presentation-bar-grid${tick===0?' is-zero':''}" style="left:${position(tick)}%"></span>`).join('')}<i style="left:${start}%;width:${size}%;background:${fill}"></i></span><b>${escape(format(value,index,row))}</b></div>`;}).join('')}</section></div>`).join('')}<div class="presentation-bar-axis-row"><span></span><section>${ticks}</section></div></div>${graphSeries.length<series.length?extraValues():''}`;
 }else if(type==='line'){
  const graphWidth=Math.max(260,Math.min(1200,Number(width)||720)),height=260,scale=presentationScale(values);
  const left=Math.max(58,Math.min(120,Math.ceil(Math.max(...scale.ticks.map(value=>axisValue(value,graphSeries[0]?.format,currency).length))*6.8+16))),right=graphWidth-18,top=18,bottom=210;
  const span=scale.high-scale.low,x=index=>rows.length===1?(left+right)/2:left+index/(rows.length-1)*(right-left),y=value=>bottom-(Number(value)-scale.low)/span*(bottom-top);
  const paths=graphSeries.map(s=>{const index=s.index;let d='',gap=true;const dots=[];rows.forEach((row,r)=>{const value=row.values?.[index];if(!numeric(value)){gap=true;return;}d+=`${gap?'M':'L'}${x(r).toFixed(2)},${y(value).toFixed(2)} `;gap=false;dots.push(`<circle cx="${x(r).toFixed(2)}" cy="${y(value).toFixed(2)}" r="${rows.length>60?2.5:3.5}" fill="${color(s.color,index)}" stroke="var(--surface)" stroke-width="1.5"><title>${escape(row.label)} · ${escape(s.label)}: ${escape(format(value,index,row))}</title></circle>`);});return `<path d="${d.trim()}" fill="none" stroke="${color(s.color,index)}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>${dots.join('')}`;}).join('');
  const hoverLabel=value=>/^\d{4}-\d{2}-\d{2}$/.test(String(value))?new Date(value+'T12:00:00Z').toLocaleDateString('pt-BR',{day:'numeric',month:'long',year:'numeric',timeZone:'America/Sao_Paulo'}):String(value??'');
  const hoverSeries=[...graphSeries,...series.map((s,index)=>({...s,index})).filter(s=>s.chart===false)];
  const hover={width:graphWidth,height,bottom,points:rows.map((row,r)=>({label:hoverLabel(row.label),x:x(r),values:hoverSeries.map(s=>({label:s.label,text:format(row.values?.[s.index],s.index,row),color:color(s.color,s.index),y:s.chart!==false&&numeric(row.values?.[s.index])?y(row.values[s.index]):null}))}))};
  const hoverTarget=`<rect data-line-hit class="presentation-line-hit" x="${left-8}" y="${top-8}" width="${right-left+16}" height="${bottom-top+16}" fill="transparent" tabindex="0" focusable="true" role="slider" aria-label="Consultar valores. Use as setas para mudar o período." aria-valuemin="0" aria-valuemax="${rows.length-1}" aria-valuenow="0" aria-valuetext="${escape(hover.points[0].label+' · '+hover.points[0].values.map(value=>value.label+': '+value.text).join(', '))}"/><g data-line-guide class="presentation-line-guide" hidden aria-hidden="true"><line y1="${top}" y2="${bottom}"/>${graphSeries.map(s=>`<circle r="5" fill="${color(s.color,s.index)}" stroke="var(--surface)" stroke-width="2"/>`).join('')}</g>`;
  const labelCount=graphWidth<400?3:Math.min(5,Math.floor((right-left)/100)+1),indices=[...new Set(Array.from({length:Math.min(labelCount,rows.length)},(_,i)=>Math.round(i*(rows.length-1)/Math.max(1,Math.min(labelCount,rows.length)-1))))];
  html=`${legend()}<div class="presentation-line-chart"><svg data-line-chart="${escape(JSON.stringify(hover))}" class="presentation-line" role="group" aria-label="${escape(model?.title||'Evolução dos indicadores')}. ${escape(graphSeries.map(s=>unitLabel(s,currency)).join(', '))}. ${rows.length} ${rows.length===1?'período':'períodos'}." viewBox="0 0 ${graphWidth} ${height}">${scale.ticks.map(value=>`<g class="presentation-line-tick${value===0?' is-zero':''}"><line x1="${left}" y1="${y(value)}" x2="${right}" y2="${y(value)}"/><text x="${left-10}" y="${y(value)+4}" text-anchor="end">${escape(axisValue(value,graphSeries[0]?.format,currency))}</text></g>`).join('')}${paths}${indices.map(index=>`<text class="presentation-line-label" x="${x(index)}" y="${bottom+26}" text-anchor="${indices.length===1?'middle':index===0?'start':index===rows.length-1?'end':'middle'}">${escape(shortLabel(rows[index].label))}</text>`).join('')}${hoverTarget}</svg><div class="presentation-line-tooltip" data-line-tooltip role="tooltip" hidden></div></div>${extraValues()}`;
 }else if(type==='pie'){
  const slices=model?.pieRows||rows,pieValues=slices.map(row=>row.values?.[0]),total=pieValues.filter(numeric).reduce((sum,n)=>sum+Number(n),0),hasNegative=pieValues.some(value=>numeric(value)&&Number(value)<0);
  if(hasNegative||!total)html=`<p class="presentation-empty">${hasNegative?'Valores negativos são exibidos em tabela.':'Sem valores positivos para distribuir no gráfico circular.'}</p>${table()}`;
  else{
   const pieHover=(row,index)=>chartHoverAttributes(row.label,[...(model?.pieRows?[{label:String(row.label),text:format(row.values?.[0],0,row),color:color(row.color,index)}]:series.map((s,i)=>({label:s.label,text:format(row.values?.[i],i,row),color:i===0?color(row.color,index):color(s.color,i)}))),{label:'Participação',text:numeric(row.values?.[0])?presentationValue(Number(row.values[0])/total*100,'percent'):'—'},{label:'Total',text:format(total,0)}]);
   let offset=0;const segments=slices.map((row,index)=>{const value=numeric(row.values?.[0])?Number(row.values[0]):0,part=value/total*100,segment=value>0?`<circle cx="80" cy="80" r="60" fill="none" stroke="${color(row.color,index)}" stroke-width="20" pathLength="100" stroke-dasharray="${part} ${100-part}" stroke-dashoffset="${-offset}" transform="rotate(-90 80 80)" ${pieHover(row,index)} role="img" aria-label="${escape(`${row.label}: ${format(value,0,row)} · ${presentationValue(part,'percent')}`)}"><title>${escape(row.label)}: ${escape(format(value,0,row))} · ${presentationValue(part,'percent')}</title></circle>`:'';offset+=part;return segment;}).join('');
   html=`<div class="presentation-pie"><div class="presentation-donut"><svg viewBox="0 0 160 160" role="group" aria-label="${escape(model?.title||'Distribuição dos indicadores')} · Total: ${escape(format(total,0))}">${segments}</svg><div class="presentation-donut-total" aria-hidden="true"><small>Total</small><strong title="${escape(format(total,0))}">${escape(axisValue(total,series[0]?.format,currency))}</strong></div></div><ul>${slices.map((row,i)=>`<li ${pieHover(row,i)}><i style="background:${color(row.color,i)}"></i><span>${escape(row.label)}</span><strong>${escape(format(row.values?.[0],0,row))}</strong><small>${numeric(row.values?.[0])?presentationValue(Number(row.values[0])/total*100,'percent'):'—'}</small></li>`).join('')}</ul></div>${series.length>1?extraValues():''}`;
  }
 }else html=table();
 return `<div class="block-presentation" data-presentation="${escape(type)}">${model?.caption?`<p class="presentation-note">${escape(model.caption)}</p>`:''}${html}</div>`;
}

export function ensurePresentationStyles(){if(document.querySelector('link[data-presentation-style]'))return;const link=document.createElement('link');link.rel='stylesheet';link.href='/assets/chart-presentation.css?v=20261130-daily-values';link.dataset.presentationStyle='';document.head.append(link);}
export function mountPresentation(node,getModel,{singleView=false}={}){
 ensurePresentationStyles();
 const hoverBinding=bindChartHover(node);
 const supplementary=singleView?[...node.querySelectorAll('.presentation-values,[data-secondary-values]')].map(el=>({el,hidden:el.hidden})):[];for(const {el}of supplementary)el.hidden=true;
 const persistent='.panel-header,.metric-label,.metric-icon,.insight-chart-title,.insights-block-tools,.insights-block-display,.overview-block-tools,.overview-block-size,.insights-custom-description,.overview-resize-handle,.insights-funnel-summary,.insights-funnel-explanation,[data-presentation-persist]';
 const native=[...node.children].filter(el=>!el.matches(persistent)),original=new Map(native.map(el=>[el,el.style.display]));
 const host=document.createElement('div');host.className='block-presentation-host';host.hidden=true;node.append(host);
 let previous='',model=null,lastWidth=0,currentType='default',disposed=false,observer=null;
 const measure=()=>Math.max(260,Math.round(host.getBoundingClientRect().width||node.clientWidth||752)-32);
 const apply=(type='default')=>{
  if(disposed)return;hoverBinding.hide();currentType=type;const next=getModel();for(const el of native)el.style.display=type==='default'?original.get(el):'none';host.hidden=type==='default';node.dataset.presentation=type;
  if(type==='default'&&observer){observer.disconnect();observer=null;}
  else if(type!=='default'&&!observer&&globalThis.ResizeObserver){
   observer=new ResizeObserver(()=>{if(!node.isConnected){observer?.disconnect();observer=null;return;}apply(currentType);});
   observer.observe(host);
  }
  const width=type==='default'?0:measure();if(type!=='default'&&(previous!==type||model!==next||Math.abs(lastWidth-width)>=4)){const bodyModel=next?.caption&&node.querySelector(':scope>.insights-funnel-explanation')?{...next,caption:''}:next;host.innerHTML=renderPresentation(bodyModel,type,{width,singleView});previous=type;model=next;lastWidth=width;}
 };
 return {apply,choices:()=>presentationChoices(getModel()?.kind),destroy(){if(disposed)return;disposed=true;hoverBinding.destroy();observer?.disconnect();for(const el of native)el.style.display=original.get(el);host.remove();for(const {el,hidden}of supplementary)el.hidden=hidden;delete node.dataset.presentation;}};
}
