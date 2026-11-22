import test from 'node:test';
import assert from 'node:assert/strict';
import {reportPeriods,reportPresetRange,selectedReportPeriod,validReportRange,overviewReportPeriods,insightReportPeriods,normalizeReportFilter,reportPeriodOptions,bindReportPeriodFields} from '../public/assets/report-periods.js';
import {pipelinePeriod} from '../public/assets/pipeline-tools.js';
import {taskPeriods,normalizeTaskFilters,taskMatchesPeriod} from '../public/assets/task-policy.js';
test('every workspace shares the ordered ten periods, with all-dates kept separate',()=>{
 const labels=['Hoje','Ontem','Amanhã','Esta semana','Últimos 7 dias','Últimos 15 dias','Últimos 30 dias','Este mês','Este ano','Selecionar período'];
 for(const choices of [reportPeriods,overviewReportPeriods,insightReportPeriods,taskPeriods])assert.deepEqual(choices.map(([,label])=>label),labels);
 const options=reportPeriodOptions({},{allowAll:true,allLabel:'Todas as datas'});assert.equal((options.match(/<option /g)||[]).length,11);assert.match(options,/<option value="all" selected>Todas as datas/);
 for(const [key] of reportPeriods)assert.deepEqual(pipelinePeriod(key,new Date('2026-11-22T01:00:00Z')),reportPresetRange(key,new Date('2026-11-22T01:00:00Z')));
});
test('report presets use the São Paulo calendar, including instants before local midnight',()=>{
 const midnightUtc=new Date('2026-01-01T01:30:00Z');assert.deepEqual(reportPresetRange('today',midnightUtc),{start:'2025-12-31',end:'2025-12-31'});assert.deepEqual(reportPresetRange('year',midnightUtc),{start:'2025-01-01',end:'2025-12-31'});assert.deepEqual(reportPresetRange('previous_year',midnightUtc),{start:'2024-01-01',end:'2024-12-31'});
 assert.deepEqual(reportPresetRange('today',new Date('2026-01-01T03:00:00Z')),{start:'2026-01-01',end:'2026-01-01'});
 assert.deepEqual(reportPresetRange('yesterday',midnightUtc),{start:'2025-12-30',end:'2025-12-30'});assert.deepEqual(reportPresetRange('tomorrow',midnightUtc),{start:'2026-01-01',end:'2026-01-01'});
});
test('week, rolling inclusive periods and full month/year presets respect leap and year boundaries',()=>{
 const date=new Date('2024-03-01T15:00:00Z');assert.deepEqual(reportPresetRange('previous_month',date),{start:'2024-02-01',end:'2024-02-29'});assert.deepEqual(reportPresetRange('last7',date),{start:'2024-02-24',end:'2024-03-01'});assert.deepEqual(reportPresetRange('last15',date),{start:'2024-02-16',end:'2024-03-01'});assert.deepEqual(reportPresetRange('last30',date),{start:'2024-02-01',end:'2024-03-01'});assert.deepEqual(reportPresetRange('month',date),{start:'2024-03-01',end:'2024-03-31'});assert.deepEqual(reportPresetRange('week',new Date('2026-01-04T15:00:00Z')),{start:'2025-12-29',end:'2026-01-04'});
 assert.deepEqual(reportPresetRange('previous_month',new Date('2026-01-15T15:00:00Z')),{start:'2025-12-01',end:'2025-12-31'});assert.deepEqual(reportPresetRange('year',date),{start:'2024-01-01',end:'2024-12-31'});
});
test('custom selections preserve dates and valid persisted choices without inventing presets',()=>{
 const date=new Date('2026-11-22T15:00:00Z'),range=reportPresetRange('last30',date);assert.equal(selectedReportPeriod(range,overviewReportPeriods,'last30',date),'last30');assert.equal(selectedReportPeriod(range,overviewReportPeriods,'custom',date),'custom');assert.equal(selectedReportPeriod({start:'2026-11-02',end:'2026-11-10'},insightReportPeriods,'last7',date),'custom');assert.equal(reportPresetRange('custom',date),null);assert.equal(reportPresetRange('invalid',date),null);
 for(const range of [['2026-02-30','2026-03-01'],['2026-11-22','2026-11-01'],['2020-01-01','2026-01-01'],['','2026-01-01']])assert.equal(validReportRange(...range),false);assert.equal(validReportRange('2024-01-01','2024-12-31'),true);assert.equal(validReportRange('2026-11-22','2026-11-22'),true);
});
test('custom report periods allow 366 inclusive days and reject the next day consistently',()=>{
 assert.equal(validReportRange('2024-01-01','2024-12-31'),true);
 assert.equal(validReportRange('2024-01-01','2025-01-01'),false);
 assert.equal(validReportRange('2026-01-01','2027-01-01'),true);
 assert.equal(validReportRange('2026-01-01','2027-01-02'),false);
});
test('saved removed presets migrate to explicit dates, while defaults and aliases remain stable',()=>{
 const now=new Date('2026-12-31T15:00:00Z');
 for(const key of ['next_week','next_month','previous_month','previous_year','next_year']){
  const expected=reportPresetRange(key,now),migrated=normalizeReportFilter({period:key,owner:'4'},{now});assert.equal(migrated.period,'custom');assert.deepEqual({start:migrated.start,end:migrated.end},expected);assert.equal(migrated.owner,'4');
  const task=normalizeTaskFilters({status:'completed',period:key,type:'call'},now);assert.equal(task.status,'completed');assert.equal(task.period,'custom');assert.deepEqual(task.custom,expected);
 }
 const saved={period:'previous_month',start:'2024-02-01',end:'2024-02-29',owner:'8'};assert.deepEqual(normalizeReportFilter(saved,{now}),{...saved,period:'custom'});
 assert.equal(normalizeTaskFilters({period:'30'},now).period,'last30');assert.equal(normalizeReportFilter({period:'30'},{now}).period,'last30');
 assert.deepEqual(normalizeReportFilter({},{now}),{period:'last30',...reportPresetRange('last30',now)});
 assert.deepEqual(normalizeReportFilter({},{defaultPreset:'all',allowAll:true,now}),{period:'all',start:'',end:''});assert.equal(normalizeTaskFilters({},now).period,'all');
 assert.ok(taskMatchesPeriod({due_at:null},'all',{},now));assert.ok(!taskMatchesPeriod({due_at:null},'today',{},now));
});
test('shared form controls change concrete dates, preserve custom entry and clear all-dates',()=>{
 const field=value=>({value,handlers:{},setCustomValidity(value){this.validity=value;},addEventListener(type,fn){this.handlers[type]=fn;},focus(){this.focused=true;}}),fields={period:field('tomorrow'),start:field(''),end:field('')},form={elements:{namedItem:key=>fields[key]}};let changes=0;
 bindReportPeriodFields(form,{onChange:()=>changes++});fields.period.handlers.change();assert.deepEqual({start:fields.start.value,end:fields.end.value},reportPresetRange('tomorrow'));assert.equal(changes,1);
 fields.start.handlers.input();assert.equal(fields.period.value,'custom');fields.period.handlers.change();assert.ok(fields.start.focused);assert.equal(changes,1);
 fields.period.value='all';fields.period.handlers.change();assert.equal(fields.start.value,'');assert.equal(fields.end.value,'');assert.equal(changes,2);
});
