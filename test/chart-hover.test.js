import test from 'node:test';
import assert from 'node:assert/strict';
import {renderPresentation} from '../public/assets/chart-presentation.js';
import {nearestLineIndex} from '../public/assets/chart-hover.js';
import {reportColumnChart,monthlyReportChart,stageConversionChart} from '../public/assets/insights-dashboard.js';
import {reportFunnelMarkup} from '../public/assets/report-funnel.js';
import {lossReasonReport} from '../public/assets/loss-reason-report.js';

const metadata=html=>JSON.parse(html.match(/data-line-chart="([^"]+)"/)[1].replace(/&(amp|quot|lt|gt|#39);/g,(_,entity)=>({amp:'&',quot:'"',lt:'<',gt:'>','#39':"'"}[entity])));
const hoverMetadata=html=>[...html.matchAll(/data-chart-hover="([^"]+)"/g)].map(match=>JSON.parse(match[1].replace(/&(amp|quot|lt|gt|#39);/g,(_,entity)=>({amp:'&',quot:'"',lt:'<',gt:'>','#39':"'"}[entity]))));

test('daily lookup preserves exact zero, unknown and peak values with civil dates and safely escaped labels',()=>{
 const html=renderPresentation({title:'Leads',series:[{label:'Novos <leads> "por dia"'}],rows:[{label:'2026-11-01',values:[0]},{label:'2026-11-02',values:[null]},{label:'2026-11-03',values:[26]}]},'line',{singleView:true});
 const data=metadata(html);assert.deepEqual(data.points.map(row=>row.values[0].text),['0','—','26']);assert.equal(data.points[0].label,'1 de novembro de 2026');assert.equal(data.points[0].values[0].label,'Novos <leads> "por dia"');assert.ok(Number.isFinite(data.points[0].values[0].y));assert.equal(data.points[1].values[0].y,null);assert.ok(data.points[2].values[0].y<data.points[0].values[0].y);
 assert.doesNotMatch(html,/<leads>|<details/);assert.match(html,/data-line-hit/);assert.match(html,/role="slider"/);assert.match(html,/aria-valuemax="2"/);
});

test('nearest-day lookup follows the displayed chart width and includes zero-value days and both edge days',()=>{
 const points=[{x:60},{x:360},{x:660}];
 assert.equal(nearestLineIndex(points,80,{left:20,width:720},720),0);
 assert.equal(nearestLineIndex(points,370,{left:20,width:720},720),1);
 assert.equal(nearestLineIndex(points,600,{left:20,width:720},720),2);
 assert.equal(nearestLineIndex(points,180,{left:0,width:360},720),1);
 assert.equal(nearestLineIndex(points,-100,{left:0,width:360},720),0);
 assert.equal(nearestLineIndex(points,900,{left:0,width:360},720),2);
 assert.equal(nearestLineIndex([{x:360}],5,{left:0,width:360},720),0);
 assert.equal(nearestLineIndex([] ,5,{left:0,width:360},720),-1);
 assert.equal(nearestLineIndex(points,5,{left:0,width:0},720),-1);
});

test('report monthly hover exposes every status including zeros and exact revenue rather than compact axis labels',()=>{
 const stacks=hoverMetadata(monthlyReportChart([{month:'2026-11',open:16,won:0,lost:0,total:16}],true));
 assert.deepEqual(stacks[0].values.map(value=>[value.label,value.text]),[['Abertos','16'],['Ganhos','0'],['Perdidos','0'],['Total','16']]);
 const revenue=hoverMetadata(monthlyReportChart([{month:'2026-11',value:123456789,count:2}],false))[0];
 assert.match(revenue.values[0].text,/1\.234\.567,89/);assert.equal(revenue.values[1].text,'2');
 const columns=hoverMetadata(reportColumnChart([{label:'Ana <vendas>',value:0}],{title:'Ganhos'}));assert.equal(columns[0].label,'Ana <vendas>');assert.equal(columns[0].values[0].text,'0');
 const conversion=hoverMetadata(stageConversionChart({stages:[{label:'Entrada',reached:10,conversion_percent:null},{label:'Contrato',reached:0,conversion_percent:0}]}));assert.equal(conversion[0].values[1].text,'—');assert.equal(conversion[1].values[1].text,'0%');
});

test('native funnel and loss reasons retain stage inventory, real shares and monetary metrics in hover details',()=>{
 const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
 for(const orientation of ['horizontal','vertical']){const stages=hoverMetadata(reportFunnelMarkup([{label:'Entrada',value:3},{label:'Proposta',value:1},{label:'Contrato',value:0}],orientation,true,()=>'',escape));assert.deepEqual(stages.map(stage=>stage.values.map(value=>value.text)),[['3','75%','4'],['1','25%','4'],['0','0%','4']]);}
 const losses=hoverMetadata(lossReasonReport([{label:'Preço <alto>',value:2,percentage:50,amount_cents:12345,color:'#286b50'}],{escapeHtml:escape,money:value=>(value/100).toFixed(2)}));assert.equal(losses[0].label,'Preço <alto>');assert.deepEqual(losses[0].values.map(value=>value.text),['2','50%','123.45']);
});

test('alternate bars and pie expose exact supplementary values and distinguish a zero from an unavailable observation',()=>{
 const bars=hoverMetadata(renderPresentation({series:[{label:'Ganhos'},{label:'Receita',format:'money',chart:false}],rows:[{label:'Ana <gestora>',values:[0,12345]},{label:'Bruna',values:[2,null]}]},'bars'));
 assert.equal(bars[0].label,'Ana <gestora>');assert.deepEqual(bars.map(row=>row.values[0].text),['0','2']);assert.match(bars[0].values[1].text,/123,45/);assert.equal(bars[1].values[1].text,'—');
 const pie=renderPresentation({series:[{label:'Negócios'}],rows:[{label:'A',values:[3]},{label:'B',values:[1]},{label:'Zero',values:[0]},{label:'Ausente',values:[null]}]},'pie'),slices=hoverMetadata(pie);
 assert.equal(slices.filter(row=>row.label==='Zero').length,1,'A zero slice stays inspectable in the legend, without an invisible SVG focus target');assert.equal(slices.find(row=>row.label==='Zero').values[0].text,'0');assert.equal(slices.find(row=>row.label==='Ausente').values[0].text,'—');assert.equal(slices.find(row=>row.label==='A').values[1].text,'75%');assert.equal(slices.find(row=>row.label==='A').values[2].text,'4');
});


test('line hover retains companion counts and aggregated volume pies use each slice metric name',()=>{
 const line=metadata(renderPresentation({series:[{label:'Receita',format:'money'},{label:'Negócios ganhos',chart:false}],rows:[{label:'Novembro',values:[12345,0]}]},'line'));assert.deepEqual(line.points[0].values.map(value=>value.label),['Receita','Negócios ganhos']);assert.equal(line.points[0].values[1].text,'0');assert.equal(line.points[0].values[1].y,null);
 const pie=hoverMetadata(renderPresentation({series:[{label:'Recebidas'},{label:'Enviadas'}],rows:[{label:'Dia',values:[7,3]}],pieRows:[{label:'Recebidas',values:[7]},{label:'Enviadas',values:[3]}]},'pie'));assert.equal(pie.find(row=>row.label==='Recebidas').values[0].label,'Recebidas');assert.equal(pie.find(row=>row.label==='Enviadas').values[0].label,'Enviadas');assert.equal(pie.find(row=>row.label==='Enviadas').values[0].text,'3');
 const loss=hoverMetadata(renderPresentation({series:[{label:'Perdas'},{label:'Valor perdido',format:'money',chart:false}],rows:[{label:'Preço',values:[2,12345]},{label:'Prazo',values:[2,0]}]},'pie'));assert.match(loss[0].values.find(value=>value.label==='Valor perdido').text,/123,45/);
});
