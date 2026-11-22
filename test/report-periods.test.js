import test from 'node:test';
import assert from 'node:assert/strict';
import {reportPresetRange,selectedReportPeriod,validReportRange,overviewReportPeriods,insightReportPeriods} from '../public/assets/report-periods.js';
test('report presets use the São Paulo calendar, including instants before local midnight',()=>{
 const midnightUtc=new Date('2026-01-01T01:30:00Z');assert.deepEqual(reportPresetRange('today',midnightUtc),{start:'2025-12-31',end:'2025-12-31'});assert.deepEqual(reportPresetRange('year',midnightUtc),{start:'2025-01-01',end:'2025-12-31'});assert.deepEqual(reportPresetRange('previous_year',midnightUtc),{start:'2024-01-01',end:'2024-12-31'});
 assert.deepEqual(reportPresetRange('today',new Date('2026-01-01T03:00:00Z')),{start:'2026-01-01',end:'2026-01-01'});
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
