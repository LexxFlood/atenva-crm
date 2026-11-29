import {presentationChoices} from './chart-presentation.js';
export const overviewMetrics=['new_contacts','open_conversations','unanswered_conversations','response_minutes','pending_tasks'];
export const overviewOperationalBlocks=[...overviewMetrics,'traffic','operations','conversations','activity','tasks','automation'];
// Legacy analytical settings remain readable so removing them from this page's
// catalog does not discard a person's other saved titles, sizes or positions.
export const overviewBlocks=[...overviewOperationalBlocks,'pipeline_value','funnel','loss_reasons','won_deals','active_leads','mqls','sqls','handoffs'];
export function overviewMetricSelection(cards){const selected=Array.isArray(cards)?cards.map(key=>key==='pipeline_value'?'pending_tasks':key).filter(key=>overviewMetrics.includes(key)):[];return selected.length?[...new Set(selected)]:[...overviewMetrics];}
export const overviewPresentationKind=key=>({traffic:'volume',operations:'mixed',funnel:'funnel',loss_reasons:'distribution',conversations:'records',automation:'records',tasks:'records',activity:'records'})[key]||'metric';
export function migrateOverviewOperations(layout){
 const saved=normalizeOverviewLayout(layout);
 for(const [current,legacy] of [['pending_tasks','pipeline_value'],['operations','funnel']]){
  if(saved[current]||!saved[legacy])continue;
  const {title,presentation,...geometry}=saved[legacy];
  saved[current]={...geometry,...(presentationChoices(overviewPresentationKind(current)).includes(presentation)?{presentation}:{})};
 }
 return saved;
}
export function normalizeOverviewLayout(value){
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Configuração de tamanho inválida.');
 const result={};for(const [key,size] of Object.entries(value)){
  if(!overviewBlocks.includes(key)||!size||typeof size!=='object'||Array.isArray(size))throw new Error('Configuração de bloco inválida.');
  const next={};if('span' in size||'height' in size){if(!Number.isInteger(size.span)||size.span<6||size.span>60||!Number.isInteger(size.height)||size.height<100||size.height>1000)throw new Error('Tamanho de bloco inválido.');next.span=size.span;next.height=size.height;}
  if('hidden' in size){if(typeof size.hidden!=='boolean')throw new Error('Visibilidade de bloco inválida.');next.hidden=size.hidden;}
  if('order' in size){if(!Number.isInteger(size.order)||size.order<0||size.order>100)throw new Error('Ordem de bloco inválida.');next.order=size.order;}
  if('x' in size||'y' in size){if(!Number.isInteger(size.x)||!Number.isInteger(size.y)||size.x<0||size.x>59||size.y<0||size.y>20000||('span' in size&&size.x+size.span>60))throw new Error('Posição de bloco inválida.');next.x=size.x;next.y=size.y;}
  if('presentation' in size){if(!presentationChoices(overviewPresentationKind(key)).includes(size.presentation))throw new Error('Forma de exibição inválida para este bloco.');next.presentation=size.presentation;}
  if('title' in size){if(typeof size.title!=='string'||size.title.length>100)throw new Error('Nome de bloco inválido.');next.title=size.title.trim();}
  result[key]=next;
 }return result;
}
export function resizeOverviewBlock({span,height},direction,dx,dy,unit,minSpan=6,minHeight=100){
 const widthDelta=direction.includes('w')?-dx:direction.includes('e')?dx:0;
 const heightDelta=direction.includes('n')?-dy:direction.includes('s')?dy:0;
 return {span:Math.max(minSpan,Math.min(60,Math.round(span+widthDelta/unit))),height:Math.max(minHeight,Math.min(1000,Math.round(height+heightDelta)))};
}
