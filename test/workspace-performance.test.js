import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceReadMaxAge,mutationAffectedViews,workspaceWarmReads,createViewLoads} from '../public/assets/workspace-performance.js';
import {workspaceRoutes} from '../public/assets/workspace-navigation.js';
import {createRequestPool} from '../public/request-pool.js';
test('every workspace has an explicit warm-up policy; live, auth and unrecognized reads stay fresh',()=>{
 assert.deepEqual(Object.keys(workspaceWarmReads).sort(),Object.keys(workspaceRoutes).sort());
 assert.equal(workspaceReadMaxAge('/api/contacts/page?page=3'),5000);assert.equal(workspaceReadMaxAge('/api/contacts/page?page=4'),5000);
 for(const path of ['/api/auth/me','/api/inbox/updates','/api/conversations/22','/api/unknown','/api/email/inbox'])assert.equal(workspaceReadMaxAge(path),0);
 assert.equal(workspaceReadMaxAge('/api/users?scope=team'),15000);
 assert.deepEqual(mutationAffectedViews('/api/conversations/22/list-actions'),['inbox','overview']);assert.deepEqual(mutationAffectedViews('/api/user/preferences/sidebar-order'),[]);assert.equal(mutationAffectedViews('/api/integrations/meta/disconnect'),null);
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
