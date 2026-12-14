import test from 'node:test';
import assert from 'node:assert/strict';
import {taskStatuses,taskPeriods,taskDeadlineRange,taskMatchesStatus,taskMatchesPeriod,normalizeTaskFilters} from '../public/assets/task-policy.js';
import {taskWorkspaceControls} from '../public/assets/task-filters.js';
const now=new Date('2026-11-14T02:30:00Z'); // Friday 23:30 in São Paulo.

test('status and period are independent, including completed and overdue tasks on a date',()=>{
 assert.deepEqual(taskStatuses.map(([id])=>id),['todo','completed','overdue']);
 assert.deepEqual(taskPeriods.map(([id])=>id),['today','yesterday','tomorrow','week','last7','last15','last30','month','year','custom']);
 const tasks=[{id:1,status:'completed',due_at:'2026-11-14T02:00:00Z'},{id:2,status:'pending',due_at:'2026-11-14T02:00:00Z'},{id:3,status:'pending',due_at:'2026-11-14T03:30:00Z'},{id:4,status:'pending',due_at:null},{id:5,status:'cancelled',due_at:'2026-11-14T02:00:00Z'}];
 const matching=(status,period)=>tasks.filter(task=>taskMatchesStatus(task,status,now)&&taskMatchesPeriod(task,period,{},now)).map(task=>task.id);
 assert.deepEqual(matching('completed','today'),[1]);assert.deepEqual(matching('overdue','today'),[2]);assert.deepEqual(matching('todo','tomorrow'),[3]);assert.deepEqual(matching('todo','all'),[2,3,4]);assert.deepEqual(matching('completed','tomorrow'),[]);
});
test('date presets handle São Paulo midnight, calendar months, leap years and inclusive last thirty days',()=>{
 assert.deepEqual(taskDeadlineRange('30',{},now),{start:'2026-10-15',end:'2026-11-13'});
 assert.deepEqual(taskDeadlineRange('month',{},now),{start:'2026-11-01',end:'2026-11-30'});
 assert.deepEqual(taskDeadlineRange('next_month',{},new Date('2026-12-20T12:00:00Z')),{start:'2027-01-01',end:'2027-01-31'});
 assert.deepEqual(taskDeadlineRange('month',{},new Date('2028-02-29T12:00:00Z')),{start:'2028-02-01',end:'2028-02-29'});
 assert.ok(taskMatchesPeriod({status:'completed',due_at:'2026-10-15T03:00:00Z'},'30',{},now));
 assert.ok(!taskMatchesPeriod({status:'completed',due_at:'2026-10-15T02:59:59Z'},'30',{},now));
 assert.ok(taskMatchesPeriod({status:'completed',due_at:'2026-11-13',start_date:'2026-11-13',all_day:true},'today',{},now));
});
test('legacy combined filters migrate without turning completed tasks into pending tasks',()=>{
 assert.deepEqual(normalizeTaskFilters({period:'completed',type:'call'},now),{status:'completed',period:'all',type:'call',custom:{start:'2026-11-13',end:'2026-11-13'}});
 assert.equal(normalizeTaskFilters({period:'overdue'},now).status,'overdue');
 assert.deepEqual(normalizeTaskFilters({status:'completed',period:'month',custom:{start:'2026-02-31',end:'2026-03-02'}},now),{status:'completed',period:'month',type:'all',custom:{start:'2026-11-13',end:'2026-11-13'}});
 assert.equal(normalizeTaskFilters({period:'today'},now).period,'today');assert.equal(normalizeTaskFilters({period:'today'},now).status,'todo');
 assert.deepEqual(normalizeTaskFilters([],now),normalizeTaskFilters({},now));
});
test('status and period render as independent collapsed dropdowns; custom dates retain their status',()=>{
 const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
 const render=filters=>taskWorkspaceControls({filters:normalizeTaskFilters(filters,now),catalog:[{id:'call',name:'Ligação',icon:'phone'}],users:[{id:9,name:'Pessoa <teste>'}],owner:'9',view:'list',icon:()=>'',escape});
 const html=render({status:'completed',period:'month'});
 const status=html.match(/<select id="task-status-filter"[^>]*>([\s\S]*?)<\/select>/)?.[1],period=html.match(/<select id="task-period-filter"[^>]*>([\s\S]*?)<\/select>/)?.[1];
 assert.match(status,/<option value="completed" selected>Concluído<\/option>/);assert.match(period,/<option value="month" selected>Este mês<\/option>/);
 assert.equal((status.match(/<option /g)||[]).length,3);assert.equal((period.match(/<option /g)||[]).length,11);assert.match(period,/<option value="all" >Todas as datas<\/option>/);assert.match(html,/Pessoa &lt;teste>/);assert.ok(!html.includes('data-task-status='));assert.ok(!html.includes('data-task-period='));
 assert.match(html,/<label for="task-status-filter">Status<\/label>/);assert.match(html,/<label for="task-period-filter">Período<\/label>/);assert.ok(!/<select id="task-(status|period)-filter"[^>]*(?:multiple|size=)/.test(html));
 const custom=render({status:'overdue',period:'custom',custom:{start:'2026-11-01',end:'2026-11-13'}});assert.match(custom,/<option value="overdue" selected>Vencido<\/option>/);assert.match(custom,/id="task-start" type="date" value="2026-11-01"/);assert.ok(!html.includes('id="task-start"'));
});
