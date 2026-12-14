import test from 'node:test';
import assert from 'node:assert/strict';
import {renderPresentation} from '../public/assets/chart-presentation.js';
import {overviewChartMarkup} from '../public/assets/overview-layout.js';
import {overviewDefaultMetrics,overviewMetrics,overviewOperationalBlocks,normalizeOverviewLayout,nextOverviewPresentation} from '../public/assets/overview-layout-model.js';
import {responseTrendHtml,bindResponseTrendView} from '../public/assets/response-trend.js';

const time={kind:'time',series:[{label:'Leads'}],rows:[{label:'2026-11-01',values:[2]},{label:'2026-11-02',values:[5]}]};
test('single-view charts show the chart alone while explicitly selected tables retain every indicator',()=>{
 const mixed={...time,series:[{label:'Vendas',format:'money'},{label:'Negócios',chart:false}],rows:[{label:'2026-11-01',values:[12345,2]}]};
 for(const format of ['bars','line','pie']){
  const single=renderPresentation(mixed,format,{singleView:true});assert.doesNotMatch(single,/<details|<table/);assert.match(single,/block-presentation/);
  const legacy=renderPresentation(mixed,format);assert.match(legacy,/<details/);assert.match(legacy,/Negócios/);
 }
 const table=renderPresentation(mixed,'table',{singleView:true});assert.match(table,/123,45/);assert.match(table,/>2<\/td>/);assert.equal((table.match(/<table>/g)||[]).length,1);assert.doesNotMatch(table,/<details/);
 assert.doesNotMatch(overviewChartMarkup(time,'line'),/<details|Ver valores em tabela|<table/);
});
test('the overview exposes only one result metric and retains its money/table preference alongside operational cards',()=>{
 assert.equal(overviewMetrics.length,16);assert.equal(overviewDefaultMetrics.length,6);assert.ok(overviewDefaultMetrics.includes('sales_value_cents'));
 for(const old of ['pipeline_value','funnel','loss_reasons','won_deals','active_leads','mqls','sqls','handoffs'])assert.equal(overviewOperationalBlocks.includes(old),false);
 assert.deepEqual(normalizeOverviewLayout({sales_value_cents:{presentation:'table',hidden:false,title:'Vendas do período'},traffic:{presentation:'line'}}),{sales_value_cents:{presentation:'table',hidden:false,title:'Vendas do período'},traffic:{presentation:'line'}});
});
const response={minutes:7.5,responses:2,days:[{day:'2026-11-01',minutes:5,responses:1},{day:'2026-11-02',minutes:10,responses:1}]};
test('the response metric modal selects line or table through an icon-only button instead of an additional expander',()=>{
 const line=responseTrendHtml(response,{singleView:true});assert.match(line,/class="response-chart"/);assert.match(line,/data-response-trend-format/);assert.match(line,/aria-label="Mostrar tabela de tempo de resposta"/);assert.doesNotMatch(line,/<details|<table/);
 const table=responseTrendHtml(response,{singleView:true,presentation:'table'});assert.match(table,/<table>/);assert.match(table,/aria-label="Mostrar gráfico de tempo de resposta"/);assert.doesNotMatch(table,/<details|class="response-chart"/);assert.match(table,/01\/11/);assert.match(table,/7,5 min/);
 assert.match(responseTrendHtml(response),/<details class="response-trend-table">/);
});
test('the response format control alternates one body and rejects callbacks after navigation or destruction',()=>{
 const button=new EventTarget(),attributes=new Map(),body={innerHTML:'line'},view={isConnected:true,dataset:{responseTrendView:'line'},querySelector:selector=>selector==='[data-response-trend-format]'?button:body};
 Object.assign(button,{setAttribute:(name,value)=>attributes.set(name,value)});const root={isConnected:true,ownerDocument:{head:null},querySelector:()=>view};let active=true;
 const binding=bindResponseTrendView(root,response,{isCurrent:()=>active});button.dispatchEvent(new Event('click'));assert.equal(view.dataset.responseTrendView,'table');assert.match(body.innerHTML,/<table>/);assert.doesNotMatch(body.innerHTML,/response-chart/);assert.equal(attributes.get('aria-label'),'Mostrar gráfico de tempo de resposta');
 button.dispatchEvent(new Event('click'));assert.equal(view.dataset.responseTrendView,'line');assert.match(body.innerHTML,/response-chart/);assert.doesNotMatch(body.innerHTML,/<table>/);active=false;const original=body.innerHTML;button.dispatchEvent(new Event('click'));assert.equal(body.innerHTML,original);active=true;binding.destroy();button.dispatchEvent(new Event('click'));assert.equal(body.innerHTML,original);
});

test('the icon cycle skips the explicit equivalent of each native default chart',()=>{
 assert.equal(nextOverviewPresentation('contacts_daily'),'line');assert.equal(nextOverviewPresentation('contacts_daily','bars'),'line');assert.equal(nextOverviewPresentation('contacts_daily','line'),'table');assert.equal(nextOverviewPresentation('service_modes'),'bars');assert.equal(nextOverviewPresentation('service_modes','pie'),'bars');assert.equal(nextOverviewPresentation('sales_value_cents'),'table');assert.equal(nextOverviewPresentation('sales_value_cents','table'),'default');
});
