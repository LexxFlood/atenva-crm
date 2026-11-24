import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceReadMaxAge,workspaceReadKey,mutationAffectedViews,workspaceWarmReads,workspaceWarmReadOptions,createIdleCodeWarmup,createViewLoads} from '../public/assets/workspace-performance.js';
import {workspaceRoutes} from '../public/assets/workspace-navigation.js';
import {createRequestPool} from '../public/request-pool.js';
import {readIntegrationSummary} from '../public/assets/provider-status.js';
import {workspaceReadTimeouts} from '../public/assets/workspace-read-recovery.js';
test('every workspace has an explicit warm-up policy; live, auth and unrecognized reads stay fresh',()=>{
 assert.deepEqual(Object.keys(workspaceWarmReads).sort(),Object.keys(workspaceRoutes).sort());
 assert.equal(workspaceReadMaxAge('/api/contacts/page?page=3'),5000);assert.equal(workspaceReadMaxAge('/api/contacts/page?page=4'),5000);
 for(const path of ['/api/auth/me','/api/inbox/updates','/api/conversations/22','/api/unknown','/api/email/inbox'])assert.equal(workspaceReadMaxAge(path),0);
 assert.equal(workspaceReadMaxAge('/api/users?scope=team'),15000);
 assert.deepEqual(mutationAffectedViews('/api/conversations/22/list-actions'),['inbox','overview','qualification']);assert.deepEqual(mutationAffectedViews('/api/user/preferences/sidebar-order'),[]);assert.equal(mutationAffectedViews('/api/integrations/meta/disconnect'),null);
});
test('opening the same view concurrently shares work; writes discard pending view completions',async()=>{
 const loads=createViewLoads();let finish,calls=0;
 const first=loads.run('user:a:contacts',()=>{calls++;return new Promise(resolve=>finish=resolve);});
 assert.equal(first,loads.run('user:a:contacts',()=>assert.fail('duplicate render')));await Promise.resolve();assert.equal(calls,1);
 loads.clear();const next=loads.run('user:a:contacts',()=> 'updated');finish('old');await assert.rejects(first,error=>error.staleRequest);assert.equal(await next,'updated');
 assert.deepEqual(await Promise.all([loads.run('user:a:contacts',()=>1),loads.run('user:b:contacts',()=>2)]),[1,2]);
});
test('a refresh after a write never attaches to the pre-write request; targeted invalidation keeps unrelated data',async()=>{
 const pool=createRequestPool();let finish;
 const first=pool.read('contacts',()=>new Promise(resolve=>finish=resolve),{maxAge:5000});await Promise.resolve();
 await pool.read('users',()=>['team'],{maxAge:15000});pool.clearCache(key=>key==='contacts');
 assert.deepEqual(await pool.read('users',()=>assert.fail('unrelated cache invalidated'),{maxAge:15000}),['team']);
 assert.equal(await pool.read('contacts',()=> 'new',{maxAge:5000}),'new');finish('old');await first;
 assert.equal(await pool.read('contacts',()=>assert.fail('old request restored cache'),{maxAge:5000}),'new');
});

test('only internal task lists can reuse brief pointer warm-ups; live task and inbox reads stay fresh',()=>{assert.equal(workspaceReadMaxAge('/api/tasks?internal_only=1&all_dates=1'),2000);for(const path of ['/api/tasks','/api/tasks/12','/api/tasks?internal_only=0','/api/conversations/12?message_limit=50','/api/inbox/bootstrap'])assert.equal(workspaceReadMaxAge(path),0);assert.equal(mutationAffectedViews('/api/tasks/12'),null);});

test('equivalent GET query and header order share a key while every auth, nonce, scope and transport boundary stays distinct',()=>{
 const options={scope:'company:1:user:8:manager',headers:{'X-Atenva-Company':'one','X-CSRF-Token':'session-one'},timeouts:[20000,30000],version:[12,1,'human']};
 const key=workspaceReadKey('/api/pipeline?status=open&include=workspace',options);
 assert.equal(key,workspaceReadKey('/api/pipeline?include=workspace&status=open',{...options,headers:{'x-csrf-token':'session-one','x-atenva-company':'one'}}));
 assert.equal(workspaceReadKey('/api/agent/workspace?',options),workspaceReadKey('/api/agent/workspace',options));
 for(const changed of [{scope:'company:2:user:8:manager'},{scope:'company:1:user:9:manager'},{scope:'company:1:user:8:agent'},{headers:{...options.headers,'X-CSRF-Token':'session-two'}},{headers:{...options.headers,'X-Atenva-Company':'two'}},{timeouts:[1000]},{suppressSessionExpiry:true},{version:[13,1,'human']}])assert.notEqual(key,workspaceReadKey('/api/pipeline?status=open&include=workspace',{...options,...changed}));
 assert.notEqual(workspaceReadKey('/api/search?q=what?next=one',options),workspaceReadKey('/api/search?q=what?next=two',options));
 assert.notEqual(workspaceReadKey('/api/tasks?id=1&id=2',options),workspaceReadKey('/api/tasks?id=2&id=1',options));
 assert.equal(JSON.parse(key)[0],'/api/pipeline?include=workspace&status=open');
});

test('warming uses the actual task catalog and keeps lazy administration history out of the first load',()=>{
 assert.ok(workspaceWarmReads.tasks.includes('/api/task-types?include_inactive=1'));assert.ok(!workspaceWarmReads.tasks.includes('/api/task-types'));
 assert.equal(workspaceReadMaxAge('/api/task-types?include_inactive=1'),15000);
 assert.ok(!workspaceWarmReads.administration.includes('/api/invitations'));assert.ok(!workspaceWarmReads.administration.includes('/api/companies/deleted'));
 assert.deepEqual(workspaceWarmReads.knowledge,['/api/knowledge']);
});

test('integration intent warm-up and the real status helper share transport policy and one request',async()=>{
 const path='/api/integrations/status',warm=workspaceWarmReadOptions(path),pool=createRequestPool();let calls=0,finish;
 const api=(path,options)=>pool.read(workspaceReadKey(path,{timeouts:workspaceReadTimeouts(path,options),suppressSessionExpiry:options.suppressSessionExpiry}),()=>{calls++;return new Promise(resolve=>{finish=resolve;});});
 const early=api(path,warm);let actual;
 const rendering=readIntegrationSummary((path,options)=>{actual=options;return api(path,options);});
 await Promise.resolve();await Promise.resolve();assert.deepEqual(warm,actual);assert.equal(calls,1);
 finish({meta:{connected:true}});assert.equal((await rendering).meta.connected,true);await early;assert.deepEqual(workspaceWarmReadOptions('/api/task-types?include_inactive=1'),{});
});

test('idle code warming is serial, bounded and never runs private or unknown sections',async()=>{
 const queued=new Map(),loads=[];let serial=0,finish;
 const warm=createIdleCodeWarmup({schedule:callback=>{queued.set(++serial,callback);return serial;},cancel:id=>queued.delete(id),load:view=>{loads.push(view);return new Promise(resolve=>{finish=resolve;});}});
 warm.start({scope:'company:1:user:8',currentView:'overview',isCurrent:()=>true,views:['padock-orders','email','email','forms','qualification']});assert.equal(queued.size,1);
 const first=queued.values().next().value;queued.clear();const pending=first();assert.deepEqual(loads,['email']);assert.equal(queued.size,0);finish();await pending;assert.equal(queued.size,1);
 const second=queued.values().next().value;queued.clear();const next=second();assert.deepEqual(loads,['email','forms']);finish();await next;assert.equal(queued.size,0);
 warm.start({scope:'company:1:user:8',currentView:'overview',isCurrent:()=>true});assert.equal(queued.size,0);
});

test('navigation and company changes cancel unfinished idle work without a follow-up import',async()=>{
 const queued=new Map(),loads=[];let serial=0,finish,current=true;
 const warm=createIdleCodeWarmup({schedule:callback=>{queued.set(++serial,callback);return serial;},cancel:id=>queued.delete(id),load:view=>{loads.push(view);return new Promise(resolve=>{finish=resolve;});}});
 warm.start({scope:'old-company',currentView:'overview',isCurrent:()=>current});warm.cancel();assert.equal(queued.size,0);
 warm.start({scope:'old-company',currentView:'overview',isCurrent:()=>current});const job=queued.values().next().value;queued.clear();const running=job();current=false;finish();await running;assert.deepEqual(loads,['email']);assert.equal(queued.size,0);
 warm.start({scope:'new-company',currentView:'overview',isCurrent:()=>true});assert.equal(queued.size,1);
});
