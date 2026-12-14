import {presentationLabels} from './chart-presentation.js';

const paths={bars:'M5 20V10m7 10V4m7 16v-7',line:'m3 17 6-7 5 3 7-9M3 21h18',pie:'M12 3v9h9A9 9 0 0 0 12 3ZM8 4a9 9 0 1 0 12 12H8V4Z',table:'M3 4h18v16H3V4Zm0 5h18M9 4v16M3 14h18',indicator:'M5 6h14M5 18h14M8 10v4m4-6v8m4-6v4',list:'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',cards:'M3 4h7v6H3V4Zm11 0h7v6h-7V4ZM3 14h7v6H3v-6Zm11 0h7v6h-7v-6Z','funnel-horizontal':'M4 4v16M10 6v12M16 9v6M19 12h3','funnel-vertical':'M4 4h16M6 10h12M9 16h6M12 19v3'};
export const presentationIcon=type=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-presentation-icon="${Object.hasOwn(paths,type)?type:'table'}"><path d="${paths[type]||paths.table}"/></svg>`;
export const presentationModeLabel=type=>({'funnel-horizontal':'Funil horizontal','funnel-vertical':'Funil vertical'}[type]||presentationLabels[type]||'Tabela');
export const overviewNativePresentation=key=>({traffic:'bars',operations:'list',conversations:'list',activity:'list',tasks:'list',automation:'cards',task_status:'bars',service_modes:'pie',lead_channels:'bars',contacts_daily:'bars'})[key]||'indicator';
export const insightNativePresentation=(key,kind)=>({
 'loss-reasons':'table',recovery:'cards','report-negocios-iniciados':'bars','report-receita-ganha-por-mes':'bars','report-previsao-de-fechamento':'bars','report-desempenho-por-responsavel':'table','report-gargalos-por-etapa':'bars','report-rastreamento-de-origem':'table','report-evolucao-automatica-do-funil':'indicator','report-resultados-por-funil':'table','report-ganhos-por-vendedor':'bars','report-negocios-ganhos':'bars','report-conversao-entre-etapas':'bars','report-desempenho-mensal-de-negocios':'bars','report-numero-de-ganhos-por-mes':'bars','report-valor-de-ganhos-por-mes':'bars','revenue-summary':'indicator','revenue-sources':'table','revenue-journey':'indicator','revenue-quality':'indicator'
}[key]||({metric:'indicator',mixed:'indicator',records:'list',time:'bars',volume:'bars',distribution:'bars',funnel:'bars'})[kind]||'table');

const numeric=value=>value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value));
// Circular views require an additive distribution. A time series can use a
// circular view only when its adapter provides a separate aggregate explicitly.
export function blockPresentationChoices(model={},native='table'){
 if(model.kind==='metric')return ['default'];
 if(native.startsWith('funnel-'))return ['funnel-horizontal','funnel-vertical','bars','table'];
 let modes=({time:['bars','line','table'],volume:['bars','line','pie','table'],distribution:['bars','pie','table'],funnel:['bars','table'],records:['table','list','cards'],mixed:['indicator','list','table']}[model.kind]||['table']);
 const graphSeries=(model.series||[{label:'Valor'}]).filter(series=>series.chart!==false),sameUnit=new Set(graphSeries.map(series=>series.format||'number')).size===1;
 if(!sameUnit||!graphSeries.length||graphSeries.some(series=>series.format==='text'))modes=modes.filter(mode=>!['bars','line','pie'].includes(mode));
 const slices=model.pieRows||(model.kind==='distribution'?model.rows:null),values=slices?.map(row=>row.values?.[0])||[],canDistribute=graphSeries.length===1||Boolean(model.pieRows);
 if(!canDistribute||!slices||slices.length<2||values.some(value=>numeric(value)&&Number(value)<0)||!values.some(value=>numeric(value)&&Number(value)>0)||graphSeries.some(series=>['percent','minutes','days','text'].includes(series.format)))modes=modes.filter(mode=>mode!=='pie');
 return ['default',...modes.filter(mode=>mode!==native)];
}
export function selectedBlockPresentation(model,native,requested='default'){
 const choices=blockPresentationChoices(model,native);
 return requested==='default'&&native.startsWith('funnel-')?native:choices.includes(requested)?requested:choices[0];
}
export const visibleBlockPresentation=(native,selected)=>selected==='default'?native:selected;
export function nextBlockPresentation(model,native,current='default'){
 const choices=blockPresentationChoices(model,native),selected=selectedBlockPresentation(model,native,current);
 return choices[(choices.indexOf(selected)+1)%choices.length];
}
