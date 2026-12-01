import test from 'node:test';
import assert from 'node:assert/strict';
import {renderPresentation,presentationValue,presentationChoices,presentationScale} from '../public/assets/chart-presentation.js';
import {normalizeOverviewLayout} from '../public/assets/overview-layout-model.js';
import {normalizeInsightsLayout} from '../public/assets/insights-layout-model.js';
import {insightPresentationModels,overviewPresentationModels} from '../public/assets/dashboard-presentations.js';
test('layout migrations preserve sizes, hidden blocks, titles and order while validating suitable display types',()=>{
 const legacy={traffic:{span:37,height:380}};assert.deepEqual(normalizeOverviewLayout(legacy),legacy);
 const next={traffic:{...legacy.traffic,presentation:'line',order:2,hidden:false,title:'Conversas'},tasks:{hidden:true,presentation:'cards'}};assert.deepEqual(normalizeOverviewLayout(next),next);
 for(const bad of [{funnel:{presentation:'line'}},{response_minutes:{presentation:'line'}},{traffic:{hidden:'true'}},{traffic:{order:-1}},{tasks:{span:20}}])assert.throws(()=>normalizeOverviewLayout(bad));
 const definitions=[{id:'a',kind:'time',span:30},{id:'b',kind:'metric',span:15,optional:true}],raw={version:3,order:['b','a'],blocks:{a:{span:25,height:330,title:'Nome',hidden:true,presentation:'line'},b:{span:15,height:160,presentation:'pie'}}};
 const normalized=normalizeInsightsLayout(raw,definitions);assert.deepEqual(normalized.order,['b','a']);assert.equal(normalized.blocks.a.span,25);assert.equal(normalized.blocks.a.height,330);assert.equal(normalized.blocks.a.title,'Nome');assert.equal(normalized.blocks.a.hidden,true);assert.equal(normalized.blocks.a.presentation,'line');assert.equal(normalized.blocks.b.presentation,'default');
 const old=normalizeInsightsLayout({version:2,blocks:{0:{span:24,height:310,hidden:true}}},definitions);assert.equal(old.blocks.a.span,24);assert.equal(old.blocks.a.presentation,'default');assert.ok(!presentationChoices('mixed').includes('pie'));
});
test('table and chart renderings retain units, nulls, exact counts and escaped labels',()=>{
 const model={kind:'time',series:[{label:'Receita',format:'money'},{label:'Vendas',chart:false}],rows:[{label:'<Janeiro>',values:[12345,2]},{label:'Fev',values:[null,0]},{label:'Mar',values:[25000,3]}]};
 const table=renderPresentation(model,'table');assert.match(table,/123,45/);assert.match(table,/&lt;Janeiro&gt;/);assert.match(table,/>—</);assert.ok(!table.includes('<Janeiro>'));
 const line=renderPresentation(model,'line');assert.match(line,/data-presentation="line"/);assert.equal((line.match(/<path /g)||[]).length,1);const path=line.match(/<path d="([^"]+)"/)[1];assert.equal((path.match(/M/g)||[]).length,2,'An unknown February observation breaks the path instead of inventing a connecting line');assert.ok(!path.includes('L'));assert.ok((line.match(/presentation-line-tick/g)||[]).length>=4);assert.match(line,/R\$ 100/);assert.ok(!/NaN|Infinity/.test(line));assert.match(line,/Vendas/);
 const bars=renderPresentation(model,'bars');assert.equal((bars.match(/presentation-bar-row/g)||[]).length,3);assert.match(bars,/Ver todos os indicadores/);assert.equal(presentationValue(null,'money'),'—');assert.equal(presentationValue(0),'0');
});
test('chart scales preserve negatives and zero while keeping rounded large-value axes finite',()=>{
 const scale=presentationScale([-12,null,0,37]);assert.ok(scale.low<=-12);assert.ok(scale.high>=37);assert.ok(scale.ticks.includes(0));assert.ok(scale.ticks.length>=4);assert.ok(scale.ticks.every(Number.isFinite));
 assert.deepEqual(presentationScale([0,0,null]),{low:0,high:1,ticks:[0,1]});assert.deepEqual(presentationScale([null,undefined,'']),{low:0,high:1,ticks:[0,1]});
 const large=presentationScale([92345678900]);assert.ok(large.high>=92345678900);assert.ok(large.ticks.every(Number.isFinite));
 const tiny=renderPresentation({series:[{label:'Resposta',format:'minutes'}],rows:[{label:'Um dia',values:[.4]}]},'line',{width:300});assert.match(tiny,/viewBox="0 0 300 260"/);assert.match(tiny,/Resposta \(min\)/);assert.match(tiny,/0,4 min/);assert.ok(!/NaN|Infinity/.test(tiny));
});
test('bars show an explicit zero scale, exact negative values and safe colors without mixing units',()=>{
 const model={series:[{label:'Receita',format:'money'}],rows:[{label:'Ajuste',values:[-12345],color:'url(javascript:bad)'},{label:'Venda',values:[92345678900]},{label:'Não informado',values:[null]}]};
 const html=renderPresentation(model,'bars');assert.match(html,/presentation-bar-axis/);assert.match(html,/is-zero/);assert.match(html,/-R\$.*123,45/);assert.match(html,/923\.456\.789,00/);assert.match(html,/>—</);assert.ok(!html.includes('javascript:'));
 for(const match of html.matchAll(/<i style="left:([\d.e+-]+)%;width:([\d.e+-]+)%;/g)){assert.ok(Number(match[1])>=0);assert.ok(Number(match[2])>=0);assert.ok(Number(match[1])+Number(match[2])<=100.00001);}
 const mixed=renderPresentation({series:[{label:'Receita',format:'money'},{label:'Vendas'}],rows:[{label:'Total',values:[100000,2]}]},'line');assert.match(mixed,/unidades diferentes/);assert.ok(!mixed.includes('<svg'));assert.match(mixed,/1\.000,00/);
});
test('donuts show their real total and keep null or zero observations distinct',()=>{
 const html=renderPresentation({series:[{label:'Negócios'}],rows:[{label:'A',values:[9]},{label:'B',values:[3]},{label:'Não informado',values:[null]},{label:'C',values:[0]}]},'pie');assert.match(html,/Total: 12/);assert.match(html,/presentation-donut-total/);assert.match(html,/75%/);assert.match(html,/25%/);assert.match(html,/>—</);assert.ok(!/NaN|Infinity/.test(html));
});
test('the report funnel model uses actual current inventory instead of inferred prior-stage reach',()=>{
 const stages=[{label:'Entrada',value:100,current_value:20},{label:'Contato',value:80,current_value:3},{label:'Proposta',value:10,current_value:0}];
 const global=insightPresentationModels({overview:{stages}})['funnel-chart'];assert.deepEqual(global.rows.map(row=>row.values[0]),[20,3,0]);assert.match(global.caption,/em aberto por etapa atual/);assert.match(global.series[0].label,/em aberto/);
 const selected=insightPresentationModels({overview:{stages,stage_basis:'current_business_stage'}})['funnel-chart'];assert.deepEqual(selected.rows.map(row=>row.values[0]),[100,80,10]);assert.match(selected.caption,/Distribuição dos negócios/);assert.equal(stages[0].value,100,'The adapter must not mutate the report/cohort used by the win-rate summary');
});
test('responsible-person charts plot won counts while retaining revenue and conversion in the full table',()=>{
 const model=insightPresentationModels({team:[{name:'Ana',won:2,closed:5,revenue:123456}]})['report-desempenho-por-responsavel'];assert.equal(model.kind,'distribution');assert.equal(model.series.filter(series=>series.chart!==false).length,1);assert.deepEqual(model.rows[0].values,[2,5,40,123456]);
 const bars=renderPresentation(model,'bars');assert.equal((bars.match(/class="presentation-bar-row"/g)||[]).length,1);assert.match(bars,/Ganhos/);assert.match(bars,/1\.234,56/);assert.match(bars,/40%/);assert.ok(presentationChoices(model.kind).includes('bars'));
});
test('circular charts use real proportions and refuse negative or empty totals',()=>{
 const model={kind:'distribution',series:[{label:'Perdas'}],rows:[{label:'Preço',values:[3]},{label:'Prazo',values:[1]}]};const pie=renderPresentation(model,'pie');assert.match(pie,/stroke-dasharray="75 25"/);assert.match(pie,/75%/);assert.match(pie,/25%/);
 assert.match(renderPresentation({...model,rows:[{label:'Ajuste',values:[-1]},{label:'Venda',values:[5]}]},'pie'),/Valores negativos/);assert.match(renderPresentation({...model,rows:[{label:'Sem dados',values:[null]}]},'pie'),/Sem valores positivos/);
 assert.match(renderPresentation({...model,rows:[{label:'Ajuste',values:[-5]},{label:'Venda',values:[5]}]},'pie'),/Valores negativos/);
});
test('presentation adapters use the already filtered report without inventing values or mixing count and currency scales',()=>{
 const overview=overviewPresentationModels({metrics:{response_minutes:null,pipeline_value:1500},trend:[{day:'2026-11-22',inbound:5,outbound:2}],stages:[{name:'Entrada',deal_count:2,value_cents:50000}],loss_reasons:[]});assert.equal(overview.response_minutes.rows[0].values[0],null);assert.equal(overview.funnel.series[1].chart,false);assert.deepEqual(overview.traffic.rows[0].values,[5,2]);
 const report=insightPresentationModels({closed:{revenue:10000,ticket:null,cycle_days:3},monthly_revenue:[{month:'2026-02',value:10000,count:2}],overview:{stages:[],totals:{}},tasks:{completed:3},portfolio:{},service:{}});assert.equal(report['report-ticket-medio'].rows[0].values[0],null);assert.equal(report['report-receita-ganha-por-mes'].series[1].chart,false);assert.equal(report['report-ciclo-medio-de-venda'].rows[0].values[0],3);
});

test('report presentation adapters preserve unavailable win rates and measured zeros',()=>{
 const unavailable=insightPresentationModels({overview:{win_rate:{percentage:null}},closed:{win_rate:null}});assert.equal(unavailable['win-rate'].rows[0].values[0],null);assert.equal(unavailable['report-conversao-de-encerrados'].rows[0].values[0],null);
 const measured=insightPresentationModels({overview:{win_rate:{percentage:0}},closed:{win_rate:0}});assert.equal(measured['win-rate'].rows[0].values[0],0);assert.equal(measured['report-conversao-de-encerrados'].rows[0].values[0],0);
});
