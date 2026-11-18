import {taskIcon} from './task-policy.js';
export function lossReasonReport(reasons,{escapeHtml,money}){
 const total=reasons.reduce((sum,row)=>sum+Number(row.value||0),0),amount=reasons.reduce((sum,row)=>sum+Number(row.amount_cents||0),0);
 if(!total)return '<p class="loss-reasons-empty">Nenhuma perda no período selecionado.</p>';
 return `<div class="loss-reason-totals"><div><strong>${total.toLocaleString('pt-BR')}</strong><span>negócios perdidos</span></div><div><strong>${money(amount)}</strong><span>valor perdido em R$</span></div></div><ul class="loss-reason-report">${reasons.map(row=>`<li><div class="loss-reason-report-label"><span><i class="loss-reason-report-icon">${taskIcon(row.icon||'flag',row.color)}</i>${escapeHtml(row.label)}${row.id&&!row.is_active?'<small>Excluído</small>':''}</span><strong>${Number(row.value)} <small>· ${Number(row.percentage||0).toLocaleString('pt-BR',{maximumFractionDigits:1})}%</small></strong></div><div class="loss-reason-progress" aria-hidden="true"><i style="width:${Math.max(0,Math.min(100,Number(row.percentage)||0))}%;background:${/^#[\da-f]{6}$/i.test(row.color)?row.color:'#B65353'}"></i></div><small class="loss-reason-amount">${money(Number(row.amount_cents)||0)}</small></li>`).join('')}</ul>`;
}

