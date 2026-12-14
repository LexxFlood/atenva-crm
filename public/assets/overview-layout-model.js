import {presentationChoices} from './chart-presentation.js';
export const overviewDefaultMetrics=['new_contacts','open_conversations','unanswered_conversations','response_minutes','pending_tasks','sales_value_cents'];
export const overviewMetrics=[...overviewDefaultMetrics,'received_messages','sent_messages','completed_tasks','overdue_tasks','undated_tasks','human_conversations','ai_conversations','closed_conversations','unread_in_period','active_days'];
export const overviewOperationalBlocks=[...overviewMetrics,'traffic','operations','conversations','activity','tasks','automation','task_status','service_modes','lead_channels','contacts_daily'];
export const overviewCatalogDetails={
 sales_value_cents:'Valor dos negócios ganhos com fechamento dentro do período selecionado.',
 new_contacts:'Novos leads que entraram no período selecionado.',open_conversations:'Atendimentos abertos com entrada ou atividade no período.',unanswered_conversations:'Atendimentos cuja última mensagem veio do contato.',response_minutes:'Tempo real até a primeira resposta de cada atendimento.',pending_tasks:'Pendentes pelo prazo; sem prazo, pela criação.',
 received_messages:'Mensagens recebidas no período, sem contar reações.',sent_messages:'Mensagens de saída confirmadas, sem envios recusados ou em fila.',completed_tasks:'Tarefas concluídas dentro do período.',overdue_tasks:'Pendentes vencidas com prazo dentro do período.',undated_tasks:'Pendentes sem prazo, criadas no período.',human_conversations:'Atendimentos em modo humano com atividade no período.',ai_conversations:'Atendimentos em modo automático ou copiloto no período.',closed_conversations:'Atendimentos hoje encerrados que tiveram entrada ou atividade no período.',unread_in_period:'Atendimentos em andamento com mensagens não lidas.',active_days:'Dias do período com mensagens recebidas ou enviadas.',
 traffic:'Evolução diária das mensagens recebidas e enviadas.',operations:'Resumo de atendimentos, tarefas e pendências no período.',conversations:'Conversas em andamento que precisam de acompanhamento.',activity:'Decisões e alterações registradas pela organização.',tasks:'Lista de tarefas pendentes do período.',automation:'Atalho para organizar os próximos contatos e os fluxos.',task_status:'Pendentes no prazo, pendentes atrasadas e concluídas.',service_modes:'Distribuição dos atendimentos em andamento entre humano e IA.',lead_channels:'Quantidade de novos leads por canal, sem métricas de receita.',contacts_daily:'Evolução diária da entrada de novos leads.'
};
// Legacy analytical settings remain readable so removing them from this page's
// catalog does not discard a person's other saved titles, sizes or positions.
export const overviewBlocks=[...overviewOperationalBlocks,'pipeline_value','funnel','loss_reasons','won_deals','active_leads','mqls','sqls','handoffs'];
export function overviewMetricSelection(cards){const selected=Array.isArray(cards)?cards.map(key=>key==='pipeline_value'?'pending_tasks':key).filter(key=>overviewMetrics.includes(key)):[];return selected.length?[...new Set(selected)]:[...overviewDefaultMetrics];}
export const overviewPresentationKind=key=>({traffic:'volume',operations:'mixed',funnel:'funnel',loss_reasons:'distribution',conversations:'records',automation:'records',tasks:'records',activity:'records',task_status:'distribution',service_modes:'distribution',lead_channels:'distribution',contacts_daily:'time'})[key]||'metric';
const nativePresentation=key=>({traffic:'bars',task_status:'bars',lead_channels:'bars',contacts_daily:'bars',service_modes:'pie'})[key];
export function nextOverviewPresentation(key,current='default'){
 const native=nativePresentation(key),modes=presentationChoices(overviewPresentationKind(key)).filter(mode=>mode!==native),selected=current===native?'default':current;
 return modes[(modes.indexOf(selected)+1)%modes.length];
}
export function overviewOperationRows(metrics={}){return [['Conversas em andamento',metrics.open_conversations],['Aguardando resposta',metrics.unanswered_conversations],['Tarefas pendentes',metrics.pending_tasks],['Tarefas concluídas',metrics.completed_tasks],['Tarefas atrasadas',metrics.overdue_tasks]].map(([label,value])=>[label,Number.isFinite(Number(value))?Number(value):0]);}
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
