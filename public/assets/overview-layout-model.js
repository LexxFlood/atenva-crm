export const overviewBlocks=['traffic','funnel','loss_reasons','conversations','automation','tasks','activity','new_contacts','open_conversations','unanswered_conversations','response_minutes','pipeline_value','won_deals','active_leads','mqls','sqls','handoffs'];
export function normalizeOverviewLayout(value){
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Configuração de tamanho inválida.');
 const result={};for(const [key,size] of Object.entries(value)){
  if(!overviewBlocks.includes(key)||!size||typeof size!=='object'||!Number.isInteger(size.span)||size.span<6||size.span>60||!Number.isInteger(size.height)||size.height<100||size.height>1000)throw new Error('Tamanho de bloco inválido.');
  result[key]={span:size.span,height:size.height};
 }return result;
}
export function resizeOverviewBlock({span,height},direction,dx,dy,unit,minSpan=6,minHeight=100){
 const widthDelta=direction.includes('w')?-dx:direction.includes('e')?dx:0;
 const heightDelta=direction.includes('n')?-dy:direction.includes('s')?dy:0;
 return {span:Math.max(minSpan,Math.min(60,Math.round(span+widthDelta/unit))),height:Math.max(minHeight,Math.min(1000,Math.round(height+heightDelta)))};
}
