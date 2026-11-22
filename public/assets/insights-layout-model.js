export const insightBlockId=name=>'report-'+String(name||'bloco').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
export function normalizeInsightsLayout(raw,definitions){
 const input=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{},known=new Set(definitions.map(item=>item.id)),blocks={};
 for(const [index,definition] of definitions.entries()){
  const previous=input.version===3?input.blocks?.[definition.id]:input.version===2?input.blocks?.[index]:input[index];const config=previous&&typeof previous==='object'?previous:{};
  let span=Number(config.span);if(!input.version&&Number.isFinite(span))span*=5;
  blocks[definition.id]={span:Number.isInteger(span)&&span>=6&&span<=60?span:definition.span||30,height:Number.isFinite(config.height)&&config.height>=100&&config.height<=1000?Math.round(config.height):0,hidden:typeof config.hidden==='boolean'?config.hidden:Boolean(definition.optional),title:typeof config.title==='string'?config.title.trim().slice(0,100):'',subtitle:typeof config.subtitle==='string'?config.subtitle.trim().slice(0,240):'',presentation:presentationChoices(definition.kind).includes(config.presentation)?config.presentation:'default'};
 }
 const requested=Array.isArray(input.order)?input.order:[],order=[...new Set(requested.filter(id=>known.has(id)))];for(const item of definitions)if(!order.includes(item.id))order.push(item.id);
 return {version:3,order,blocks};
}
export function moveInsightBlock(order,id,targetIndex){const result=order.filter(item=>item!==id);if(result.length===order.length)return [...order];result.splice(Math.max(0,Math.min(result.length,targetIndex)),0,id);return result;}
export function insightFunnelOrientation(storage,key){try{const saved=storage.getItem(key);if(['horizontal','vertical'].includes(saved))return saved;const legacy=storage.getItem('atenva-funnel-orientation'),value=legacy==='horizontal'?'horizontal':'vertical';storage.setItem(key,value);return value;}catch{return 'vertical';}}
import {presentationChoices} from './chart-presentation.js';
