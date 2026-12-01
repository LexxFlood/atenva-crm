import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {insightPresentationModels,revenuePresentationModels} from '../public/assets/dashboard-presentations.js';
import {revenueInsightContent} from '../public/assets/insights-revenue.js';
import {insightsReports,insightFilterContext} from '../public/assets/insights-dashboard.js';
import {reportFunnelMarkup} from '../public/assets/report-funnel.js';
import {renderPresentation} from '../public/assets/chart-presentation.js';

const folder=mkdtempSync(join(tmpdir(),'report-labels-'));process.env.DATABASE_PATH=join(folder,'db');process.env.WHATSAPP_SIMULATE='true';
const {db,run,get,ensureCompanyPipelines}=await import('../src/db.js');
const {insightsDashboard}=await import('../src/insights-dashboard.js');
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
const id=result=>Number(result.lastInsertRowid),esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

test('aggregate and selected reports preserve stage labels across charts, tables and models while funnel comparisons keep category names',()=>{
 const company=id(run("INSERT INTO company_profiles(name,slug,status) VALUES('Stage labels','report-stage-labels','active')"));ensureCompanyPipelines(company);
 const created='2026-11-10T12:00:00Z',pipelines=[];
 for(const name of ['Processo Alfa','Processo Beta']){
  const pipeline=id(run("INSERT INTO pipelines(company_id,name,kind) VALUES(?,?,'custom')",[company,name])),position=get('SELECT COALESCE(MAX(position),0)+1 AS n FROM pipeline_stages').n;
  const stage=id(run("INSERT INTO pipeline_stages(company_id,pipeline_id,name,display_name,position,local_position,color) VALUES(?,?,?,?,?,1,'#246044')",[company,pipeline,`report-label-${pipeline}`,'Proposta & revisão',position]));
  const person=id(run("INSERT INTO contacts(company_id,name,phone,commercial_type,created_at) VALUES(?,'Pessoa lead',?,'lead',?)",[company,`manual:report-label-${pipeline}`,created]));
  run("INSERT INTO deals(contact_id,stage_id,title,status,created_at,updated_at) VALUES(?,?,'Negócio lead','open',?,?)",[person,stage,created,created]);pipelines.push({id:pipeline,name,stage});
 }
 for(const selected of [null,pipelines[0]]){
  const query=new URL('http://fixture?start=2026-11-10&end=2026-11-10');if(selected)query.searchParams.set('pipeline',selected.id);
  const report=insightsDashboard(company,query),requested=selected?[selected]:pipelines;
  for(const pipeline of requested){assert.equal(report.overview.stages.find(stage=>stage.id===pipeline.stage)?.label,'Proposta & revisão');assert.equal(report.stages.find(stage=>stage.id===pipeline.stage)?.name,'Proposta & revisão');}
  assert.equal(report.overview.stages.filter(stage=>requested.some(pipeline=>pipeline.stage===stage.id)).length,requested.length,'same-named stages remain separate records');
  const models=insightPresentationModels(report),funnel=reportFunnelMarkup(report.overview.stages,'horizontal',true,()=>'',esc),table=renderPresentation(models['funnel-chart'],'table'),bottlenecks=renderPresentation(models['report-gargalos-por-etapa'],'table');
  for(const html of [funnel,table,bottlenecks]){assert.match(html,/Proposta &amp; revisão/);assert.doesNotMatch(html,/Processo Alfa|Processo Beta/);}
  const standard=insightsReports(report,esc),stagePanel=standard.match(/<section[^>]*data-insight-name="Gargalos por etapa"[^>]*>([\s\S]*?)<\/section>/)?.[1];assert.match(stagePanel,/Proposta &amp; revisão/);assert.doesNotMatch(stagePanel,/Processo Alfa|Processo Beta/);
  const comparison=models['report-resultados-por-funil'];assert.ok(comparison.rows.some(row=>row.label===(selected||pipelines[0]).name));assert.equal(insightFilterContext(report).pipeline,selected?selected.name:'Todos os funis');
 }
});

test('revenue cards and alternative presentations do not repeat the filtered funnel name',()=>{
 for(const pipeline of [null,7]){
  const report={range:{start:'2026-11-01',end:'2026-11-30',currency:'BRL',pipeline,pipeline_name:'Processo Alfa'},overview:{},quality:{export_health:{}},sources:[],stage_transitions:[],team:[],notes:[]};
  for(const model of Object.values(revenuePresentationModels(report)))assert.doesNotMatch(renderPresentation(model,'table'),/Processo Alfa/);
  for(const key of ['revenue-summary','revenue-sources','revenue-journey','revenue-quality']){const html=revenueInsightContent(key,report);assert.doesNotMatch(html,/Processo Alfa/);assert.match(html,pipeline?/Toda a equipe/:/Toda a empresa/);}
 }
 const legacy=insightPresentationModels({overview:{pipeline:{name:'Processo Alfa'},stages:[{label:'Proposta',current_value:1}]}})['funnel-chart'];assert.doesNotMatch(renderPresentation(legacy,'table'),/Processo Alfa/);
});
