import test from 'node:test';
import assert from 'node:assert/strict';
import {insightsReports,reportColumnChart,stageConversionChart,supplementalInsightModels} from '../public/assets/insights-dashboard.js';
import {insightBlockId,insightCatalogDescriptions,normalizeInsightsLayout} from '../public/assets/insights-layout-model.js';
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const report={range:{start:'2026-10-01',end:'2026-11-30'},pipelines:[],members:[],closed:{revenue:60100000,won:25,total:30,win_rate:83.3333,ticket:2404000,cycle_days:3},portfolio:{value:0,count:0,no_close_date:0,weighted:0},team:[{name:'Ana <vendas>',won:11,closed:13,revenue:35100000},{name:'Bruna',won:14,closed:17,revenue:25000000}],sources:[],stages:[],forecast:[],monthly_started:[{month:'2026-10',open:4,won:8,lost:3,total:15},{month:'2026-11',open:2,won:7,lost:1,total:10}],monthly_revenue:[{month:'2026-10',count:5,value:10100000},{month:'2026-11',count:20,value:50000000}],stage_conversion:{basis:'observed_stage_history',won:2,total:10,win_rate:20,note:'Histórico <parcial>',stages:[{id:1,label:'Entrada',reached:10,conversion_percent:null},{id:2,label:'Proposta',reached:8,conversion_percent:null},{id:3,label:'Contrato',reached:3,conversion_percent:50}]}};

test('six additive report choices use the scoped source data and preserve preexisting blocks',()=>{
 const html=insightsReports(report,escape),models=supplementalInsightModels(report),names=['Ganhos por vendedor','Negócios ganhos','Conversão entre etapas','Desempenho mensal de negócios','Número de ganhos por mês','Valor de ganhos por mês'];
 assert.equal(Object.keys(models).length,6);for(const name of names){assert.match(html,new RegExp(`data-insight-name="${name}"[^>]+data-insight-optional="true"`));assert.ok(insightCatalogDescriptions[insightBlockId(name)]);}
 assert.match(html,/data-insight-name="Receita ganha"/);assert.match(html,/data-insight-name="Resultados por funil"/);assert.match(html,/data-insight-name="Receita ganha por mês"/);
 assert.deepEqual(models['report-numero-de-ganhos-por-mes'].rows.map(row=>row.values[0]),[5,20]);assert.deepEqual(models['report-valor-de-ganhos-por-mes'].rows.map(row=>row.values[0]),[10100000,50000000]);assert.deepEqual(models['report-desempenho-mensal-de-negocios'].rows[0].values,[4,8,3]);assert.equal(models['report-negocios-ganhos'].rows[0].values[0],60100000);assert.match(html,/Ana &lt;vendas&gt;/);assert.doesNotMatch(html,/Ana <vendas>|🎯/);
});

test('observed conversion never fabricates a rate from ordinal stage counts or incomplete history',()=>{
 const html=stageConversionChart(report.stage_conversion);assert.match(html,/Taxa de ganho/);assert.match(html,/Histórico &lt;parcial&gt;/);assert.match(html,/>20%<\/strong>/);assert.match(html,/Entrada → Proposta<\/span><strong>—<\/strong>/);assert.match(html,/Proposta → Contrato<\/span><strong>50%<\/strong>/);assert.doesNotMatch(html,/>80%<|NaN|Infinity/);assert.match(stageConversionChart({stages:[],note:'Selecione o funil'}),/Selecione o funil/);
});

test('incomplete history shows an unavailable win rate rather than zero percent',()=>{
 const html=stageConversionChart({...report.stage_conversion,win_rate:null});assert.match(html,/insights-conversion-head"><strong>—<\/strong>/);
 const zero=stageConversionChart({...report.stage_conversion,win_rate:0});assert.match(zero,/insights-conversion-head"><strong>0%<\/strong>/);
});

test('result column charts preserve exact cents, zero and negative observations without an invented goal',()=>{
 const html=reportColumnChart([{label:'Período <escolhido>',value:60100000}],{format:'money',title:'Vendas'});assert.match(html,/601\.000,00/);assert.match(html,/Período &lt;escolhido&gt;/);assert.match(html,/R\$\s*601\s*mil/);assert.doesNotMatch(html,/meta|🎯|NaN|Infinity/);
 const zero=reportColumnChart([{label:'nov.',value:0}]);assert.match(zero,/height:0%/);assert.match(zero,/>0<\/strong>/);const negative=reportColumnChart([{label:'nov.',value:-1000}],{format:'money'});assert.match(negative,/data-presentation="bars"/);assert.match(negative,/-R\$\s*10,00/);
});

test('new report options remain optional without changing existing saved order or visualization',()=>{
 const ids=Object.keys(supplementalInsightModels(report)),old='report-receita-ganha',definitions=[{id:old,kind:'metric'},...ids.map(id=>({id,kind:'time',optional:true}))],saved=normalizeInsightsLayout({version:4,order:[old],blocks:{[old]:{hidden:false,presentation:'table',span:18}}},definitions);assert.equal(saved.order[0],old);assert.equal(saved.blocks[old].presentation,'table');assert.equal(saved.blocks[old].span,18);for(const id of ids)assert.equal(saved.blocks[id].hidden,true);
});
