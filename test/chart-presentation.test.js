import test from 'node:test';
import assert from 'node:assert/strict';
import {renderPresentation,presentationValue,presentationChoices} from '../public/assets/chart-presentation.js';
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
 const line=renderPresentation(model,'line');assert.match(line,/data-presentation="line"/);assert.equal((line.match(/<path /g)||[]).length,1);assert.match(line,/M58\.00,105\.07 M600\.00,18\.00/);assert.ok(!/NaN|Infinity/.test(line));assert.match(line,/Vendas/);
 const bars=renderPresentation(model,'bars');assert.equal((bars.match(/presentation-bar-row/g)||[]).length,3);assert.match(bars,/Ver todos os indicadores/);assert.equal(presentationValue(null,'money'),'—');assert.equal(presentationValue(0),'0');
});
test('circular charts use real proportions and refuse negative or empty totals',()=>{
 const model={kind:'distribution',series:[{label:'Perdas'}],rows:[{label:'Preço',values:[3]},{label:'Prazo',values:[1]}]};const pie=renderPresentation(model,'pie');assert.match(pie,/stroke-dasharray="75 25"/);assert.match(pie,/75%/);assert.match(pie,/25%/);
 assert.match(renderPresentation({...model,rows:[{label:'Ajuste',values:[-1]},{label:'Venda',values:[5]}]},'pie'),/Valores negativos/);assert.match(renderPresentation({...model,rows:[{label:'Sem dados',values:[null]}]},'pie'),/Sem valores positivos/);
});
test('presentation adapters use the already filtered report without inventing values or mixing count and currency scales',()=>{
 const overview=overviewPresentationModels({metrics:{response_minutes:null,pipeline_value:1500},trend:[{day:'2026-11-22',inbound:5,outbound:2}],stages:[{name:'Entrada',deal_count:2,value_cents:50000}],loss_reasons:[]});assert.equal(overview.response_minutes.rows[0].values[0],null);assert.equal(overview.funnel.series[1].chart,false);assert.deepEqual(overview.traffic.rows[0].values,[5,2]);
 const report=insightPresentationModels({closed:{revenue:10000,ticket:null},monthly_revenue:[{month:'2026-02',value:10000,count:2}],overview:{stages:[],totals:{}},tasks:{completed:3},portfolio:{},service:{}});assert.equal(report['report-ticket-medio'].rows[0].values[0],null);assert.equal(report['report-receita-ganha-por-mes'].series[1].chart,false);assert.equal(report['report-atividades-e-ciclo-de-venda'].rows[0].values[0],3);
});
