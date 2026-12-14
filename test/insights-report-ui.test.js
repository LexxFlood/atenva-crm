import test from 'node:test';
import assert from 'node:assert/strict';
import {insightFilterContext,insightsReports,monthlyReportChart} from '../public/assets/insights-dashboard.js';
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

test('compact filter context reflects exact selected period, owner and pipeline and safely escapes their labels',()=>{
 const report={error:'fixture',range:{start:'2024-02-28',end:'2024-02-29',owner:7,pipeline:9},members:[{id:7,name:'Ana <gestora>'}],pipelines:[{id:9,name:'Vendas <sul>'}]},context=insightFilterContext(report,'custom');
 assert.match(context.period,/28.*fev.*2024.*29.*fev.*2024/);assert.equal(context.pipeline,'Vendas <sul>');assert.equal(context.owner,'Ana <gestora>');
 const html=insightsReports(report,escape,{period:'custom'});assert.match(html,/Vendas &lt;sul&gt;/);assert.match(html,/Ana &lt;gestora&gt;/);assert.ok(!html.includes('Vendas <sul>'));assert.match(html,/aria-controls="insights-filter-controls"/);assert.match(html,/name="start" value="2024-02-28"/);assert.match(html,/name="end" value="2024-02-29"/);
 const fallback=insightFilterContext({...report,pipelines:[],members:[]},'custom');assert.equal(fallback.pipeline,'Funil selecionado');assert.equal(fallback.owner,'Responsável selecionado');
});

test('monthly counts retain exact stack values while rounded axis and zero observations stay honest',()=>{
 const html=monthlyReportChart([{month:'2026-10',open:0,won:0,lost:0,total:0},{month:'2026-11',open:11,won:5,lost:3,total:19}],true);
 assert.match(html,/>20<\/span>/);assert.match(html,/Abertos: 11/);assert.match(html,/Ganhos: 5/);assert.match(html,/Perdidos: 3/);const fills=[...html.matchAll(/class="open" style="height:([\d.]+)%"/g)].map(match=>Number(match[1]));assert.ok(Math.abs(fills[1]-55)<1e-9);assert.match(html,/<strong>0<\/strong>/);assert.match(html,/<strong>19<\/strong>/);assert.ok(!/NaN|Infinity/.test(html));
});

test('monthly currency axes convert cents once, distinguish a cent from zero, and preserve negative values',()=>{
 const html=monthlyReportChart([{month:'2026-11',value:1480000}],false);assert.match(html,/14\.800,00/);assert.match(html,/R\$\s*15\s+mil/);
 const zero=monthlyReportChart([{month:'2026-11',value:0}],false);assert.match(zero,/R\$\s*0,01/);assert.match(zero,/height:0%/);assert.ok(!/NaN|Infinity/.test(zero));
 const cent=monthlyReportChart([{month:'2026-11',value:1}],false),labels=[...cent.matchAll(/<span style="bottom:[\d.]+%">([^<]+)<\/span>/g)].map(match=>match[1]);assert.equal(labels.length,2);assert.notEqual(labels[0],labels[1]);assert.match(labels[1],/0,01/);
 const negative=monthlyReportChart([{month:'2026-10',value:-1000},{month:'2026-11',value:2000}],false);assert.match(negative,/data-presentation="bars"/);assert.match(negative,/-R\$\s*10,00/);assert.match(negative,/R\$\s*20,00/);assert.ok(!/NaN|Infinity/.test(negative));
});
