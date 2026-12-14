import test from 'node:test';import assert from 'node:assert/strict';import {taskTable} from '../public/assets/task-table.js';
const tasks=Array.from({length:801},(_,i)=>({id:i+1,title:'Tarefa '+String(801-i).padStart(4,'0'),due_at:new Date(Date.UTC(2026,10,1,0,i)).toISOString(),status:'pending',type:'followup',priority:i===800?'urgent':'normal'}));
test('large task lists render bounded sorted batches without changing total counts or task selection',()=>{
 const first=taskTable(tasks,{types:[],master:true,limit:50,selected:new Set(['1','80'])});assert.equal((first.match(/class="task-list-row /g)||[]).length,50);assert.match(first,/50 de 801 tarefas exibidas/);assert.match(first,/Selecionar todas as tarefas exibidas/);assert.match(first,/data-select-task="1"[^>]*checked/);assert.doesNotMatch(first,/data-select-task="80"/);
 const next=taskTable(tasks,{types:[],master:true,limit:100,selected:new Set(['1','80'])});assert.equal((next.match(/class="task-list-row /g)||[]).length,100);assert.match(next,/data-select-task="1"[^>]*checked/);assert.match(next,/data-select-task="80"[^>]*checked/);assert.match(next,/100 de 801 tarefas exibidas/);
});
test('batching sorts the entire filtered collection before slicing, including a result from the final original row',()=>{
 const priority=taskTable(tasks,{types:[],limit:50,sort:'priority'});assert.match(priority,/<tbody><tr[^>]*data-task-row="801"/);
 const title=taskTable(tasks,{types:[],limit:50,sort:'title'});assert.match(title,/<tbody><tr[^>]*data-task-row="801"/);
 const filtered=taskTable(tasks.filter(task=>task.id===801),{types:[],limit:50});assert.equal((filtered.match(/class="task-list-row /g)||[]).length,1);assert.match(filtered,/data-task-row="801"/);assert.doesNotMatch(filtered,/id="task-load-more"/);
 assert.equal((taskTable(tasks,{types:[]}).match(/class="task-list-row /g)||[]).length,801,'Callers without a batch limit keep their complete table');
});
