import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {runInNewContext} from 'node:vm';
import {taskWorkspaceControls} from '../public/assets/task-filters.js';
import {calendarRange,eventBounds} from '../public/calendar.js';
import {normalizeTaskFilters} from '../public/assets/task-policy.js';
import {mutationAffectedViews,createViewLoads} from '../public/assets/workspace-performance.js';
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
test('local task rows do not wait for the team or Google; failed remote state stays unknown',async()=>{
 let finishTeam,failGoogle;const team=new Promise(resolve=>finishTeam=resolve),google=new Promise((resolve,reject)=>failGoogle=reject),locals=[],teams=[];
 const state={taskView:'week',users:[],taskOwnerFilter:'7'},paths=[];const context={state,URLSearchParams,Map,Date,Promise,api:async path=>{paths.push(path);if(path.startsWith('/api/tasks?'))return [{id:41,title:'Local'}];if(path.startsWith('/api/users'))return team;return google;}};
 runInNewContext(source.slice(source.indexOf('async function loadTaskWindow('),source.indexOf('async function renderTasks('))+';this.load=loadTaskWindow;',context);
 const result=context.load({start:'2026-11-01',end:'2026-11-30'},'tenant1',value=>locals.push(value),value=>teams.push(value));await new Promise(resolve=>setImmediate(resolve));
 assert.equal(locals.length,1);assert.equal(locals[0].tasks[0].id,41);assert.equal(locals[0].team_pending,true);assert.equal(teams.length,0);assert.ok(paths[1].includes('assigned_to=7'));
 finishTeam([{id:7,name:'Atendente'}]);await new Promise(resolve=>setImmediate(resolve));assert.equal(teams[0].users[0].id,7);failGoogle(new Error('Google lento'));const loaded=await result;
 assert.equal(loaded.tasks[0].id,41);assert.equal(loaded.google.connected,null);assert.equal(loaded.google.connection_unknown,true);assert.equal(loaded.google.sync_error,'Google lento');
});
test('team errors retain local tasks and a selected owner remains visible while its label is unavailable',async()=>{
 const state={taskView:'list',users:[],taskOwnerFilter:'7'},frames=[],context={state,URLSearchParams,Map,Date,Promise,api:async path=>{if(path.startsWith('/api/tasks?'))return [{id:42}];throw new Error('Equipe indisponível');}};
 runInNewContext(source.slice(source.indexOf('async function loadTaskWindow('),source.indexOf('async function renderTasks('))+';this.load=loadTaskWindow;',context);
 const result=await context.load({start:'0001-01-01',end:'9999-12-31'},'tenant2',()=>{},value=>frames.push(value));assert.equal(result.tasks[0].id,42);assert.equal(result.team_error,'Equipe indisponível');assert.equal(frames[0].error,'Equipe indisponível');
 const html=taskWorkspaceControls({filters:{type:'all',status:'todo',period:'all',custom:{}},catalog:[],users:[],owner:'7',view:'list',icon:()=>'',escape:String,usersLoading:false,usersError:result.team_error});assert.match(html,/<option value="7" selected>Responsável selecionado<\/option>/);assert.match(html,/Equipe indisponível/);
});
test('a forced task refresh cannot be overwritten or cached by the previous slow Google read',async()=>{
 let finishOld,reads=0;const oldGoogle=new Promise(resolve=>finishOld=resolve),state={user:{id:1,companyId:1},view:'tasks',taskView:'week',taskCalendarDate:new Date('2026-11-06T12:00:00'),users:[],tasks:[]};
 const context={state,mutationAffectedViews,normalizeTaskFilters,viewLoads:createViewLoads(),taskFilters:{scope:'',period:'all',type:'all',custom:{}},taskDeadlineRange:()=>({start:'0001-01-01',end:'9999-12-31'}),ensureTaskTypes:async()=>[],toast:()=>{},calendarRange,eventBounds,Map,Date,Promise,URLSearchParams,requestAnimationFrame:fn=>{queueMicrotask(fn);return 1;},cancelAnimationFrame(){},paintTasks:()=>{},api:async path=>{if(path.startsWith('/api/tasks'))return [{id:++reads,due_at:'2026-11-06T09:00:00'}];if(path.startsWith('/api/users'))return [];return reads===1?oldGoogle:{status:{connected:false},events:[],calendars:[]};}};
 runInNewContext(source.slice(source.indexOf('const taskWindows = new Map()'),source.indexOf('function localInputDate'))+';this.render=renderTasks;',context);
 const first=context.render();await new Promise(resolve=>setImmediate(resolve));assert.equal(state.tasks[0].id,1);await context.render({force:true});assert.equal(state.tasks[0].id,2);finishOld({status:{connected:true},events:[],calendars:[]});await first;await context.render();assert.equal(state.tasks[0].id,2);assert.equal(reads,2);
});
