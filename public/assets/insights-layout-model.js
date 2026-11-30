import {presentationChoices} from './chart-presentation.js';
export const insightBlockId=name=>'report-'+String(name||'bloco').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
export const insightCatalogDescriptions={
 'report-ganhos-por-vendedor':'Quantidade e valor dos negócios ganhos por responsável e fechamento no período.',
 'report-negocios-ganhos':'Valor total em BRL dos negócios ganhos no período selecionado.',
 'report-conversao-entre-etapas':'Passagens registradas entre etapas e conversão da coorte criada no período.',
 'report-desempenho-mensal-de-negocios':'Abertos, ganhos e perdidos por mês de criação, de acordo com o status atual.',
 'report-numero-de-ganhos-por-mes':'Quantidade de negócios ganhos agrupados pelo mês de fechamento.',
 'report-valor-de-ganhos-por-mes':'Valor em BRL dos ganhos por mês de fechamento.',

 'qualification-lead':'Leads capturados no período selecionado, ainda em descoberta.',
 'qualification-mql':'Contatos do período que atendem aos critérios de marketing.',
 'qualification-sql':'Contatos do período qualificados para abordagem comercial.',
 'qualification-customer':'Contatos do período classificados como clientes.',
 'funnel-chart':'Distribuição das oportunidades e taxa de ganho no funil e período selecionados.',
 'loss-reasons':'Quantidade, participação e valor das perdas por motivo registrado.',
 recovery:'Tratamento comercial dado às oportunidades perdidas no período.',
 'report-receita-ganha':'Valor das vendas ganhas, pela data de fechamento no período.',
 'report-ticket-medio':'Valor médio das vendas ganhas dentro do período selecionado.',
 'report-carteira-em-aberto':'Valor das oportunidades abertas criadas no período.',
 'report-conversao-de-encerrados':'Negócios ganhos divididos pelos negócios encerrados no período.',
 'report-negocios-iniciados':'Negócios criados no período, agrupados por mês e status atual.',
 'report-receita-ganha-por-mes':'Evolução mensal da receita das vendas ganhas, por fechamento.',
 'report-previsao-de-fechamento':'Valor aberto e ponderado dos fechamentos previstos no período.',
 'report-desempenho-por-responsavel':'Ganhos, conversão e receita dos negócios encerrados por responsável.',
 'report-gargalos-por-etapa':'Volume e valor das oportunidades abertas por etapa, com sinais de estagnação.',
 'report-rastreamento-de-origem':'Canais, campanhas e evidências de origem dos negócios iniciados no período.',
 'report-evolucao-automatica-do-funil':'Transições automáticas e humanas, permanência e prazos das etapas.',
 'report-ciclo-medio-de-venda':'Tempo médio entre criação e fechamento das vendas ganhas no período.',
 'report-resultados-por-funil':'Ganhos e perdas por fechamento; oportunidades abertas por criação no período.',
 'revenue-summary':'Receita atribuída, vendas, ticket e conversão no escopo informado pelo bloco.',
 'revenue-sources':'Resultados por origem, com investimento e retorno quando disponíveis.',
 'revenue-journey':'Qualificação, agendamentos, propostas e vendas ao longo da jornada comercial.',
 'revenue-quality':'Qualidade do rastreamento e estado do envio das conversões.'
};
const legacyIds=['win-rate','funnel-chart','qualification-lead','qualification-mql','qualification-sql','qualification-customer','loss-reasons','recovery'];
const operationalReplacements={'report-atividades-e-ciclo-de-venda':'report-ciclo-medio-de-venda','report-atencao-ao-atendimento':'report-resultados-por-funil'};
export function normalizeInsightsLayout(raw,definitions){
 const input=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{},known=new Set(definitions.map(item=>item.id)),blocks={};
 const combined=known.has('funnel-chart')&&!known.has('win-rate'),legacyCombined=combined&&Number(input.version||0)<4;
 const originalOrder=[...legacyIds,...definitions.filter(item=>!legacyIds.includes(item.id)).map(item=>item.id)].filter(id=>id==='win-rate'||known.has(id)),oldGraph=input.blocks?.['funnel-chart'];
 const compactLegacyDefault=input.version===3&&combined&&Array.isArray(input.order)&&input.order.length===originalOrder.length&&input.order.every((id,index)=>id===originalOrder[index])&&oldGraph?.span===60&&oldGraph.height===0&&!String(oldGraph.title||'').trim()&&!String(oldGraph.subtitle||'').trim()&&(!oldGraph.presentation||oldGraph.presentation==='default')&&!('x' in oldGraph)&&!('y' in oldGraph);
 const previousFor=(definition,index)=>{
  if(Number(input.version)>=3){const previous=input.blocks?.[definition.id];if(previous)return previous;const legacy=Object.entries(operationalReplacements).find(([old,current])=>current===definition.id&&input.blocks?.[old]);if(legacy){const {title,subtitle,...geometry}=input.blocks[legacy[0]];return geometry;}return previous;}
  const oldIndex=legacyCombined?(legacyIds.includes(definition.id)?legacyIds.indexOf(definition.id):index+1):index;
  return input.version===2?input.blocks?.[oldIndex]:input[oldIndex];
 };
 for(const [index,definition] of definitions.entries()){
  const previous=previousFor(definition,index),config=previous&&typeof previous==='object'?previous:{};
  let span=Number(config.span);if(!input.version&&Number.isFinite(span))span*=5;
  const next=blocks[definition.id]={span:Number.isInteger(span)&&span>=6&&span<=60?span:definition.span||30,height:config.height===0?0:Number.isFinite(config.height)&&config.height>=100&&config.height<=1000?Math.round(config.height):definition.height||0,hidden:typeof config.hidden==='boolean'?config.hidden:Boolean(definition.optional),title:typeof config.title==='string'?config.title.trim().slice(0,100):'',subtitle:typeof config.subtitle==='string'?config.subtitle.trim().slice(0,240):'',presentation:[...presentationChoices(definition.kind),...(definition.id==='funnel-chart'?['funnel-horizontal','funnel-vertical']:[])].includes(config.presentation)?config.presentation:'default'};
  if(Number.isInteger(config.x)&&config.x>=0&&config.x+next.span<=60&&Number.isInteger(config.y)&&config.y>=0&&config.y<=20000){next.x=config.x;next.y=config.y;}
  if(legacyCombined&&definition.id==='funnel-chart'){
   const rate=Number(input.version)>=3?input.blocks?.['win-rate']:input.version===2?input.blocks?.[0]:input[0];
   // The old rate was a separate metric. Its large metric height must not become the new diagram height.
   if(rate&&typeof rate.hidden==='boolean')next.hidden=config.hidden===true&&rate.hidden===true;
   if(config.hidden===true&&rate?.hidden===false)next.presentation='default';
   if(compactLegacyDefault){next.span=definition.span||30;next.height=definition.height||430;}
  }
 }
 const requested=!compactLegacyDefault&&Array.isArray(input.order)?input.order:[],order=[...new Set(requested.map(id=>legacyCombined&&id==='win-rate'?'funnel-chart':known.has(operationalReplacements[id])?operationalReplacements[id]:id).filter(id=>known.has(id)))];for(const item of [...definitions].sort((a,b)=>(a.defaultOrder??definitions.indexOf(a))-(b.defaultOrder??definitions.indexOf(b))))if(!order.includes(item.id))order.push(item.id);
 const retired={...(input.retired_operational_blocks&&typeof input.retired_operational_blocks==='object'?input.retired_operational_blocks:{})};
 for(const [legacy,current] of Object.entries(operationalReplacements))if(known.has(current)&&input.blocks?.[legacy])retired[legacy]=input.blocks[legacy];
 return {version:combined?4:3,order,blocks,...(Object.keys(retired).length?{retired_operational_blocks:retired}:{})};
}
export function moveInsightBlock(order,id,targetIndex){const result=order.filter(item=>item!==id);if(result.length===order.length)return [...order];result.splice(Math.max(0,Math.min(result.length,targetIndex)),0,id);return result;}
export function insightFunnelOrientation(storage,key){try{const saved=storage.getItem(key);if(['horizontal','vertical'].includes(saved))return saved;const legacy=storage.getItem('atenva-funnel-orientation'),value=legacy==='vertical'?'vertical':'horizontal';storage.setItem(key,value);return value;}catch{return 'horizontal';}}
