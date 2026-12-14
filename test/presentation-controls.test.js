import test from 'node:test';
import assert from 'node:assert/strict';
import {blockPresentationChoices,selectedBlockPresentation,nextBlockPresentation,visibleBlockPresentation,overviewNativePresentation,insightNativePresentation,presentationModeLabel,presentationIcon} from '../public/assets/presentation-controls.js';
import {overviewPresentationModels,insightPresentationModels} from '../public/assets/dashboard-presentations.js';
import {supplementalInsightModels} from '../public/assets/insights-dashboard.js';
import {normalizeInsightsLayout} from '../public/assets/insights-layout-model.js';
import {renderPresentation} from '../public/assets/chart-presentation.js';

const rows=[{label:'2026-11-01',values:[0]},{label:'2026-11-02',values:[7]}],time={kind:'time',series:[{label:'Leads'}],rows};
test('scalar KPIs stay indicators and legacy preferences do not manufacture a second presentation',()=>{
 const model={kind:'metric',series:[{label:'Vendas',format:'money'}],rows:[{label:'Período',values:[12345]}]};
 assert.deepEqual(blockPresentationChoices(model,'indicator'),['default']);
 assert.equal(selectedBlockPresentation(model,'indicator','table'),'default');
 assert.equal(nextBlockPresentation(model,'indicator','default'),'default');
 const raw={version:4,blocks:{sales:{span:18,height:190,presentation:'table',title:'Minhas vendas',x:12,y:22}},order:['sales']};
 const saved=normalizeInsightsLayout(raw,[{id:'sales',kind:'metric'}]);
 assert.equal(saved.blocks.sales.presentation,'table');assert.equal(saved.blocks.sales.span,18);assert.equal(saved.blocks.sales.x,12);
 assert.equal(raw.blocks.sales.presentation,'table','Rendering does not overwrite a saved preference or its geometry.');
});
test('daily series alternate bars, line and table once each and retain exact hover data',()=>{
 assert.deepEqual(blockPresentationChoices(time,'bars'),['default','line','table']);
 assert.equal(nextBlockPresentation(time,'bars'),'line');assert.equal(nextBlockPresentation(time,'bars','line'),'table');assert.equal(nextBlockPresentation(time,'bars','table'),'default');
 assert.equal(selectedBlockPresentation(time,'bars','bars'),'default');assert.equal(selectedBlockPresentation(time,'bars','pie'),'default');
 const line=renderPresentation(time,'line',{singleView:true});assert.match(line,/data-line-chart=/);assert.match(line,/Novos|Leads/);assert.match(line,/&quot;text&quot;:&quot;0&quot;/);assert.match(line,/&quot;text&quot;:&quot;7&quot;/);assert.doesNotMatch(line,/<details|<table/);
});
test('circular choices require a real additive distribution or an explicit aggregate',()=>{
 const distribution={...time,kind:'distribution'};assert.ok(blockPresentationChoices(distribution,'bars').includes('pie'));
 for(const model of [time,{...distribution,rows:[{label:'A',values:[-1]},{label:'B',values:[3]}]},{...distribution,series:[{label:'Conversão',format:'percent'}]},{...distribution,series:[{label:'Ganhos'},{label:'Perdidos'}]},{...distribution,rows:[{label:'A',values:[0]},{label:'B',values:[0]}]},{...time,kind:'volume'}])assert.equal(blockPresentationChoices(model,'bars').includes('pie'),false);
 const volume={...time,kind:'volume',series:[{label:'Recebidas'},{label:'Enviadas'}],pieRows:[{label:'Recebidas',values:[7]},{label:'Enviadas',values:[3]}]};assert.deepEqual(blockPresentationChoices(volume,'bars'),['default','line','pie','table']);
 const mixed={...time,series:[{label:'Receita',format:'money'},{label:'Ganhos'}]};assert.deepEqual(blockPresentationChoices(mixed,'table'),['default']);
});
test('native list/table/card views keep their specific icon without duplicate equivalent formats',()=>{
 const record={kind:'records',series:[{label:'Contato',format:'text'}],rows};
 assert.deepEqual(blockPresentationChoices(record,'list'),['default','table','cards']);
 assert.deepEqual(blockPresentationChoices({...record,kind:'distribution',series:[{label:'Ganhos'}]},'table'),['default','bars','pie']);
 for(const native of ['table','list','cards','line','bars','pie','indicator','funnel-horizontal','funnel-vertical']){assert.equal(visibleBlockPresentation(native,'default'),native);assert.match(presentationIcon(native),new RegExp(`data-presentation-icon="${native}"`));assert.notEqual(presentationModeLabel(native),'Padrão');}
});
test('both native funnel orientations share one selector and survive the existing saved layout',()=>{
 const model={kind:'funnel',series:[{label:'Negócios'}],rows};assert.deepEqual(blockPresentationChoices(model,'funnel-vertical'),['funnel-horizontal','funnel-vertical','bars','table']);
 assert.equal(selectedBlockPresentation(model,'funnel-vertical','default'),'funnel-vertical');
 for(const presentation of ['funnel-horizontal','funnel-vertical','bars','table']){const raw={version:4,order:['funnel-chart'],blocks:{'funnel-chart':{presentation,title:'Comercial',span:42,height:410,x:0,y:30}}},saved=normalizeInsightsLayout(raw,[{id:'funnel-chart',kind:'funnel'}]);assert.deepEqual(saved.blocks['funnel-chart'],{presentation,title:'Comercial',span:42,height:410,x:0,y:30,hidden:false,subtitle:''});}
});
test('actual adapters expose suitable native icons and do not hide money when switching seller chart to table',()=>{
 const overview=overviewPresentationModels({metrics:{sales_value_cents:50000},trend:[{day:'2026-11-01',inbound:4,outbound:2,contacts:0}]});
 for(const key of ['traffic','contacts_daily'])assert.deepEqual(blockPresentationChoices(overview[key],overviewNativePresentation(key)),key==='traffic'?['default','line','pie','table']:['default','line','table']);
 assert.equal(overviewNativePresentation('tasks'),'list');assert.equal(overviewNativePresentation('sales_value_cents'),'indicator');
 const report={team:[{name:'Ana',won:2,revenue:54321}],overview:{},closed:{},portfolio:{},stage_conversion:{stages:[]}},models={...insightPresentationModels(report),...supplementalInsightModels(report)};
 assert.equal(insightNativePresentation('report-desempenho-por-responsavel','distribution'),'table');assert.equal(insightNativePresentation('report-numero-de-ganhos-por-mes','time'),'bars');
 const seller=models['report-ganhos-por-vendedor'];assert.match(renderPresentation(seller,'table',{singleView:true}),/543,21/);assert.equal(seller.series[1].chart,false);
 assert.equal(blockPresentationChoices(models['report-desempenho-mensal-de-negocios'],'bars').includes('pie'),false);
});
