import test from 'node:test';
import assert from 'node:assert/strict';
import {watchSnapshotLease} from '../src/snapshot-lease-watchdog.js';
import {runWithRequestContext,currentRequestRouteLabel,safeRequestRouteLabel} from '../src/request-context.js';
import {withSynchronizedDatabase} from '../src/remote-snapshot.js';

function fixture(){let now=0,callback,unrefs=0,cancels=0,blocking=null;const logs=[];const watcher=watchSnapshotLease({clock:()=>now,schedule:(fn,delay)=>{assert.equal(delay,5000);callback=fn;return{unref:()=>unrefs++};},cancel:()=>cancels++,activeLocalType:()=>blocking,log:entry=>logs.push(entry)});return{watcher,logs,setTime:value=>{now=value;},setBlocking:value=>{blocking=value;},fire:()=>callback(),counts:()=>({unrefs,cancels})};}

test('slow local queue reports its active reader and contains only allowlisted timings',()=>{
 const f=fixture();f.setBlocking('read');f.setTime(5000);f.fire();f.fire();f.watcher.stop();
 assert.equal(f.logs.length,1);assert.deepEqual(f.logs[0],{phase:'local_queue',held_ms:5000,phase_ms:5000,local_queue_ms:5000,reload_ms:0,callback_ms:0,release_ms:0,blocking_local_type:'read',blocking_local_route:null});
 assert.deepEqual(f.counts(),{unrefs:1,cancels:1});
});
test('phase transitions preserve reload, callback and release durations without duplicate warnings',()=>{
 const f=fixture();f.setTime(100);f.watcher.setPhase('reload');f.setTime(600);f.watcher.setPhase('callback');f.setTime(1000);f.watcher.setPhase('release');f.setTime(5000);f.fire();f.setTime(6000);f.watcher.stop();f.watcher.stop();
 assert.equal(f.logs.length,1);assert.deepEqual(f.logs[0],{phase:'release',held_ms:5000,phase_ms:4000,local_queue_ms:100,reload_ms:500,callback_ms:400,release_ms:4000,blocking_local_type:null,blocking_local_route:null});assert.deepEqual(f.counts(),{unrefs:1,cancels:1});
});
test('synchronous CPU stalls are reported at the phase boundary even before the timer runs',()=>{
 const f=fixture();f.watcher.setPhase('reload');f.setTime(100);f.watcher.setPhase('callback');f.setTime(6100);f.watcher.setPhase('release');f.fire();f.watcher.stop();
 assert.equal(f.logs.length,1);assert.equal(f.logs[0].phase,'callback');assert.equal(f.logs[0].callback_ms,6000);assert.equal(f.logs[0].held_ms,6100);
});
test('fast completion clears the unreferenced timer and no callback can log afterward',()=>{
 const f=fixture();f.setTime(4999);f.watcher.stop();f.setTime(20000);f.fire();assert.deepEqual(f.logs,[]);assert.deepEqual(f.counts(),{unrefs:1,cancels:1});
});
test('unknown local labels are redacted and a failing log observer cannot affect cleanup',()=>{
 const f=fixture();f.setBlocking('secret-token/company/body/123');f.setTime(5000);f.fire();f.watcher.stop();assert.equal(f.logs[0].blocking_local_type,null);assert.doesNotMatch(JSON.stringify(f.logs),/secret|company|body\/|123/);
 let now=0,cancelled=0;const watcher=watchSnapshotLease({clock:()=>now,schedule:()=>({unref(){}}),cancel:()=>cancelled++,log:()=>{throw Error('log unavailable');}});now=6000;assert.doesNotThrow(()=>watcher.stop());assert.equal(cancelled,1);
});
test('request route context excludes query values, identifiers, slugs and unknown path segments',async()=>{
 assert.equal(safeRequestRouteLabel({method:'GET',url:'/api/integrations/google/events?token=secret'}),'GET /api/integrations/google');
 assert.equal(safeRequestRouteLabel({method:'GET',url:'/api/conversations/123456?email=person@example.test'}),'GET /api/conversations/:param');
 assert.equal(safeRequestRouteLabel({method:'GET',url:'/api/contacts/CustomerName'}),'GET /api/contacts/:param');
 assert.equal(safeRequestRouteLabel({method:'GET',url:'/api/webhooks/abcdefghijklmnopqrstuvwxyz123456'}),'GET /api/webhooks/:param');
 assert.equal(currentRequestRouteLabel(),null);
 await runWithRequestContext({method:'GET',url:'/api/email/messages/private-id?access_token=secret',headers:{}},async()=>{await Promise.resolve();assert.equal(currentRequestRouteLabel(),'GET /api/email/messages');});
 assert.equal(currentRequestRouteLabel(),null);
 let now=0;const logs=[];const watcher=watchSnapshotLease({clock:()=>now,schedule:()=>({unref(){}}),cancel:()=>{},activeLocalType:()=> 'read',activeLocalRoute:()=> 'GET /api/contacts/person@example.test?token=secret',log:entry=>logs.push(entry)});now=5000;watcher.stop();assert.equal(logs[0].blocking_local_route,'GET /api/contacts/:param');assert.doesNotMatch(JSON.stringify(logs),/person|example|token|secret/);
});
test('a real acquired writer identifies the scoped reader blocking its local queue',{timeout:15000},async()=>{
 const keys=['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY'],env=keys.map(key=>process.env[key]),fetchBefore=globalThis.fetch,warnBefore=console.warn;
 delete process.env.ORACLE_SNAPSHOT_URL;delete process.env.ORACLE_SNAPSHOT_KEY;
 Object.assign(process.env,{SUPABASE_SNAPSHOT_URL:'https://watchdog.invalid/fixture',SUPABASE_ANON_KEY:'fixture-only',SNAPSHOT_SYNC_KEY:'fixture-only'});
 const reading=Promise.withResolvers(),release=Promise.withResolvers(),warned=Promise.withResolvers(),logs=[];let read,write,timer;
 globalThis.fetch=async(input,options)=>{assert.equal(new URL(input).hostname,'watchdog.invalid');return Response.json(options.method==='POST'?{lease:'secret-lease-never-log'}:{released:true});};
 console.warn=(prefix,line)=>{assert.equal(prefix,'[snapshot-lease-watchdog]');logs.push(JSON.parse(line));warned.resolve();};
 try{
  read=runWithRequestContext({method:'GET',url:'/api/message-templates?token=secret-value',headers:{}},()=>withSynchronizedDatabase({reload:async()=>{}},async()=>{reading.resolve();await release.promise;}));
  await reading.promise;
  write=runWithRequestContext({method:'POST',url:'/api/webhooks/whatsapp',headers:{}},()=>withSynchronizedDatabase({write:true,reload:async()=>{}},()=>19));
  await Promise.race([warned.promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('lease watchdog did not report')),10000);})]);
  assert.equal(logs.length,1);assert.equal(logs[0].phase,'local_queue');assert.equal(logs[0].blocking_local_type,'read');assert.equal(logs[0].blocking_local_route,'GET /api/message-templates');assert.ok(logs[0].held_ms>=5000);
  assert.doesNotMatch(JSON.stringify(logs),/secret|token|lease-never/);
  release.resolve();await read;assert.equal(await write,19);assert.equal(logs.length,1);
 }finally{clearTimeout(timer);release.resolve();await Promise.allSettled([read,write].filter(Boolean));globalThis.fetch=fetchBefore;console.warn=warnBefore;keys.forEach((key,index)=>{if(env[index]===undefined)delete process.env[key];else process.env[key]=env[index];});}
});
