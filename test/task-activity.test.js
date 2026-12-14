import test from 'node:test';
import assert from 'node:assert/strict';
import {taskActivityPresentation} from '../public/assets/task-activity.js';

const now=Date.parse('2026-11-22T12:00:00Z');
test('no pending task is neutral even when completed activities remain in history',()=>{
 assert.deepEqual(taskActivityPresentation({},now),{state:'none',label:'Nenhuma tarefa criada'});
 assert.deepEqual(taskActivityPresentation({total:3,pending:0,completed:3},now),{state:'none',label:'Todas as tarefas concluídas; nenhuma tarefa pendente'});
 assert.equal(taskActivityPresentation({total:1,pending:0,completed:1,next_due_at:'2020-01-01T12:00:00Z'},now).state,'none');
 assert.equal(taskActivityPresentation({total:2,pending:0},now).state,'none');
});
test('pending tasks stay green when dated in the future or undated; any overdue task has priority',()=>{
 assert.deepEqual(taskActivityPresentation({total:2,pending:2,next_due_at:'2026-11-23T12:00:00Z'},now),{state:'on-track',label:'2 tarefas pendentes em dia'});
 assert.equal(taskActivityPresentation({total:1,pending:1},now).state,'on-track');
 assert.deepEqual(taskActivityPresentation({total:3,pending:2,completed:1,overdue:1,next_due_at:'2026-11-23T12:00:00Z'},now),{state:'overdue',label:'1 tarefa atrasada'});
 assert.equal(taskActivityPresentation({total:1,pending:1,next_due_at:'2026-11-22T11:59:59Z'},now).state,'overdue');
 assert.equal(taskActivityPresentation({total:1,pending:1,next_due_at:'2026-11-22T12:00:00Z'},now).state,'on-track');
});
