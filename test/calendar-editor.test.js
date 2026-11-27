import {mutationAffectedViews,createViewLoads} from '../public/assets/workspace-performance.js';
import {createReportSync} from '../public/assets/report-sync.js';
import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {calendarEventPayload,normalizeCalendarEvent} from '../src/calendar-event.js';
import {calendarRange,eventBounds} from '../public/calendar.js';
import {normalizeTaskFilters} from '../public/assets/task-policy.js';
const folder=mkdtempSync(join(tmpdir(),'atenva-calendar-'));
process.env.DATABASE_PATH=join(folder,'test.db');process.env.WHATSAPP_SIMULATE='true';
process.env.GOOGLE_CLIENT_ID='calendar-test';process.env.GOOGLE_CLIENT_SECRET='calendar-test-secret';process.env.GOOGLE_REDIRECT_URI='https://crm.test/api/google/callback';
const {db,get,run}=await import('../src/db.js');const {seed}=await import('../src/seed.js');seed();
const {completeGoogleAuthorization,googleAuthorizationUrl}=await import('../src/google-calendar.js');const {routeApi}=await import('../src/api.js');
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
const draft={title:'Reunião',start:'2026-11-06T09:00:00-03:00',end:'2026-11-06T10:30:00-03:00',color_id:'11',calendar_id:'work'};
test('event payload validates dates and colors and only sends editable fields',()=>{
 const body=calendarEventPayload({...draft,attendees:[{email:'someone@example.com'}],recurrence:['RRULE:FREQ=DAILY']});
 assert.equal(body.start.dateTime,'2026-11-06T12:00:00.000Z');assert.equal(body.colorId,'11');assert.equal(body.attendees,undefined);assert.equal(body.recurrence,undefined);
 assert.throws(()=>calendarEventPayload({...draft,end:draft.start}));assert.throws(()=>calendarEventPayload({...draft,color_id:'99'}));assert.throws(()=>calendarEventPayload({...draft,all_day:true,start:'2026-02-30',end:'2026-03-02'}));
 assert.deepEqual(calendarEventPayload({...draft,all_day:true,start:'2026-11-06',end:'2026-11-07',color_id:''}).end,{date:'2026-11-07'});
});
test('calendar metadata carries write permission, occurrence and Google color identity',()=>{
 const item=normalizeCalendarEvent({id:'one',colorId:'11',start:{date:'2026-11-06'},end:{date:'2026-11-07'},recurringEventId:'series'},{id:'holidays',name:'Feriados',access_role:'reader',color:'#00aa00'},{event:{11:{background:'#d50000'}}});
 assert.equal(item.read_only,true);assert.equal(item.all_day,true);assert.equal(item.color_id,'11');assert.equal(item.event_color,'#d50000');assert.equal(item.recurring,true);
});
test('create and edit synchronize Google and tenant-owned tasks; forbidden and failed writes leave DB unchanged',async()=>{
 const fetchBefore=globalThis.fetch;let rejectWrite=false;const writes=[];
 const reply=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
 globalThis.fetch=async(url,options={})=>{const address=String(url);
  if(address.includes('oauth2.googleapis.com/token'))return reply({access_token:'test-token',refresh_token:'test-refresh',expires_in:3600,scope:'openid email profile https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly'});
  if(address.includes('/userinfo'))return reply({email:'calendar@example.com'});
  if(address.includes('/calendarList'))return reply({items:[{id:'work',summary:'Trabalho',primary:true,accessRole:'owner',selected:true,backgroundColor:'#0011ff'},{id:'holidays',summary:'Feriados',accessRole:'reader',selected:true}]});
  if(address.includes('/colors'))return reply({event:{11:{background:'#d50000'}}});
  if(options.method==='POST'||options.method==='PATCH'){writes.push({address,method:options.method,body:JSON.parse(options.body)});if(rejectWrite)return reply({error:{message:'Falha do Google'}},500);return reply({...JSON.parse(options.body),id:'event1'});}
  return reply({items:[]});
 };
 const user={id:1,companyId:1,role:'admin',email:'calendar@example.com'};const context={user};const url=new URL('https://crm.test/api/integrations/google/events');
 try{
  const state=new URL(googleAuthorizationUrl(user)).searchParams.get('state');await completeGoogleAuthorization({code:'test-code',state,user});
  const created=await routeApi({method:'POST'},null,url,draft,context);assert.equal(created.google_event_id,'event1');assert.equal(created.event_color,'#d50000');
  assert.equal(get("SELECT count(*) AS n FROM tasks WHERE company_id=1 AND google_event_id='event1'").n,1);
  await routeApi({method:'PATCH'},null,url,{...draft,event_id:'event1',title:'Reunião alterada'},context);
  assert.equal(writes.at(-1).method,'PATCH');assert.equal(writes.at(-1).body.colorId,'11');assert.equal(get("SELECT title FROM tasks WHERE company_id=1 AND google_event_id='event1'").title,'Reunião alterada');
  const count=writes.length;
  await assert.rejects(routeApi({method:'PATCH'},null,url,{...draft,calendar_id:'holidays',event_id:'event1'},context),error=>error.statusCode===403);assert.equal(writes.length,count);
  await assert.rejects(routeApi({method:'PATCH'},null,url,{...draft,calendar_id:'another-client',event_id:'event1'},context),error=>error.statusCode===403);
  rejectWrite=true;await assert.rejects(routeApi({method:'PATCH'},null,url,{...draft,title:'Não salvar',event_id:'event1'},context));assert.equal(get("SELECT title FROM tasks WHERE company_id=1 AND google_event_id='event1'").title,'Reunião alterada');
 }finally{globalThis.fetch=fetchBefore;}
});
test('day/week/month changes share one month load; cache is isolated by company and invalidated on writes',async()=>{
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');const begin=source.indexOf('const taskWindows = new Map()');const end=source.indexOf('function localInputDate',begin);const calls=[];
 const state={user:{id:1,companyId:1},view:'tasks',taskView:'week',taskCalendarDate:new Date('2026-11-06T12:00:00'),users:[],tasks:[]};
 const context={mutationAffectedViews,normalizeTaskFilters,viewLoads:createViewLoads(),reportsSync:createReportSync({isVisible:()=>false,refresh:()=>assert.fail('Hidden Reports cannot refresh during calendar cache tests')}),reportChanges:{publish(){}},state,taskFilters:{scope:'',period:'todo',type:'all',custom:{}},taskDeadlineRange:()=>({start:'0001-01-01',end:'9999-12-31'}),ensureTaskTypes:async()=>[],toast:()=>{},calendarRange,eventBounds,Map,Date,Promise,URLSearchParams,conversationReads:{clear(){}},requestPool:{clearCache(){}},requestAnimationFrame:fn=>{queueMicrotask(fn);return 1;},cancelAnimationFrame(){},paintTasks:()=>{},api:async path=>{calls.push(path);if(path.startsWith('/api/tasks'))return [{id:state.user.companyId,due_at:'2026-11-06T09:00:00'}];if(path.startsWith('/api/users'))return [{id:1}];return {status:{connected:false},events:[],calendars:[],colors:{}};}};
 const snapshotClears=[];context.conversationSnapshots={clear:()=>snapshotClears.push(true)};context.conversationSnapshotRevision=0;
 runInNewContext(source.slice(begin,end)+'\nthis.render=renderTasks;this.invalidate=invalidateViewData;',context);
 await context.render();const initial=calls.length;
 state.taskView='day';await context.render();state.taskView='month';await context.render();assert.equal(calls.length,initial);
 state.user.companyId=2;await context.render();assert.equal(state.tasks[0].id,2);assert.ok(calls.length>initial);
 const before=calls.length;context.invalidate();assert.equal(snapshotClears.length,1,'a write invalidates the scoped conversation snapshots alongside task data');assert.equal(context.conversationSnapshotRevision,1);await context.render();assert.ok(calls.length>before);
});

test('local tasks paint before a slow Google response; tenant switches discard the late response',async()=>{
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');const begin=source.indexOf('const taskWindows = new Map()');const end=source.indexOf('function localInputDate',begin);
 let finishGoogle;const google=new Promise(resolve=>{finishGoogle=resolve;});const frames=[];
 const state={user:{id:1,companyId:1},view:'tasks',taskView:'week',taskCalendarDate:new Date('2026-11-06T12:00:00'),users:[],tasks:[]};
 const context={mutationAffectedViews,normalizeTaskFilters,viewLoads:createViewLoads(),state,taskFilters:{scope:'',period:'todo',type:'all',custom:{}},taskDeadlineRange:()=>({start:'0001-01-01',end:'9999-12-31'}),ensureTaskTypes:async()=>[],toast:()=>{},calendarRange,eventBounds,Map,Date,Promise,URLSearchParams,requestAnimationFrame:fn=>{queueMicrotask(fn);return 1;},cancelAnimationFrame(){},paintTasks:()=>frames.push(state.tasks.map(t=>t.id)),api:async path=>path.startsWith('/api/tasks')?[{id:41,due_at:'2026-11-06T09:00:00'}]:path.startsWith('/api/users')?[{id:1}]:google};
 runInNewContext(source.slice(begin,end)+'\nthis.render=renderTasks;',context);
 const loading=context.render();await new Promise(resolve=>setImmediate(resolve));
 assert.ok(frames.some(ids=>ids.includes(41)),'Local data must appear without waiting for Google');
 state.user.companyId=2;state.tasks=[];
 finishGoogle({status:{connected:true},events:[{id:'other',google_event_id:'other',due_at:'2026-11-06T10:00:00'}],calendars:[],colors:{}});
 await loading;assert.equal(state.tasks.length,0,'A late old-tenant response must not paint');
});

test('switching views while Google is pending keeps local appointments and paints the final result once',async()=>{
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');const begin=source.indexOf('const taskWindows = new Map()');const end=source.indexOf('function localInputDate',begin);
 let finishGoogle,googleCalls=0;const google=new Promise(resolve=>{finishGoogle=resolve;});const frames=[];
 const state={user:{id:1,companyId:1},view:'tasks',taskView:'week',taskCalendarDate:new Date('2026-11-06T12:00:00'),users:[],tasks:[]};
 const context={mutationAffectedViews,normalizeTaskFilters,viewLoads:createViewLoads(),state,taskFilters:{scope:'',period:'todo',type:'all',custom:{}},taskDeadlineRange:()=>({start:'0001-01-01',end:'9999-12-31'}),ensureTaskTypes:async()=>[],toast:()=>{},calendarRange,eventBounds,Map,Date,Promise,URLSearchParams,requestAnimationFrame:fn=>{queueMicrotask(fn);return 1;},cancelAnimationFrame(){},paintTasks:()=>frames.push([...state.tasks]),api:async path=>{
  if(path.startsWith('/api/tasks'))return [{id:41,due_at:'2026-11-06T09:00:00'}];if(path.startsWith('/api/users'))return [{id:1}];googleCalls++;return google;
 }};
 runInNewContext(source.slice(begin,end)+'\nthis.render=renderTasks;',context);
 const week=context.render();await new Promise(resolve=>setImmediate(resolve));
 state.taskView='day';const day=context.render();assert.equal(state.tasks[0].id,41);
 state.taskView='month';const month=context.render();assert.equal(state.tasks[0].id,41);
 const before=frames.length;
 finishGoogle({status:{connected:true},events:[],calendars:[],colors:{}});
 await Promise.all([week,day,month]);await new Promise(resolve=>setImmediate(resolve));
 assert.equal(googleCalls,1);assert.equal(frames.length-before,1);assert.equal(state.tasks[0].id,41);
});

test('Gmail draft writes use drafts endpoint, preserve MIME and never send email',async()=>{
 const previous=globalThis.fetch;const writes=[];
 globalThis.fetch=async(url,options={})=>{
  assert.equal(String(url),'https://gmail.googleapis.com/gmail/v1/users/me/drafts');
  assert.equal(options.method,'POST');writes.push(JSON.parse(options.body));
  return new Response(JSON.stringify({id:'draft-test',message:{id:'message-test'}}),{headers:{'content-type':'application/json'}});
 };
 try{
  const {saveGmailDraft,sendGmailMessage}=await import('../src/google-calendar.js');
  const result=await saveGmailDraft(1,{subject:'Demonstração\r\nBcc: x',body:'Apenas rascunho.'});
  assert.equal(result.sent,false);assert.equal(result.draft,true);
  const raw=Buffer.from(writes[0].message.raw,'base64url').toString('utf8');
  const encoded=raw.match(/Subject: =\?UTF-8\?B\?([^?]+)\?=/)[1];assert.equal(Buffer.from(encoded,'base64').toString('utf8'),'Demonstração Bcc: x');assert.ok(!raw.includes('\r\nBcc:'));assert.ok(raw.endsWith('Apenas rascunho.'));
  await assert.rejects(sendGmailMessage(1,{subject:'Sem destinatário'}),{statusCode:400});
  await assert.rejects(saveGmailDraft(2,{subject:'Outro cliente'}));assert.equal(writes.length,1);
 }finally{globalThis.fetch=previous;}
});

