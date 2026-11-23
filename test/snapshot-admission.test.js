import test from 'node:test';
import assert from 'node:assert/strict';
import {withSynchronizedDatabase} from '../src/remote-snapshot.js';

test('expired write admission never acquires or mutates later, while active and later tickets remain ordered',{timeout:40000},async()=>{
 const keys=['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY'],before=keys.map(key=>process.env[key]),fetchBefore=globalThis.fetch;
 delete process.env.ORACLE_SNAPSHOT_URL;delete process.env.ORACLE_SNAPSHOT_KEY;
 Object.assign(process.env,{SUPABASE_SNAPSHOT_URL:'https://fixture.invalid/snapshot',SUPABASE_ANON_KEY:'fixture-only',SNAPSHOT_SYNC_KEY:'fixture-only'});
 const active=Promise.withResolvers(),releaseActive=Promise.withResolvers(),events=[];
 let acquires=0,expiredCalls=0;
 globalThis.fetch=async(input,options)=>{assert.equal(new URL(input).hostname,'fixture.invalid');if(options.method==='POST'){events.push(`acquire:${++acquires}`);return Response.json({lease:`fixture-lease-${acquires}`});}events.push('release');return Response.json({released:true});};
 let first,expired,later;
 try{
  first=withSynchronizedDatabase({write:true,reload:async()=>{}},async()=>{events.push('first');active.resolve();await releaseActive.promise;events.push('first-finished');return'first';});
  await active.promise;
  const start=performance.now();
  expired=withSynchronizedDatabase({write:true,reload:()=>assert.fail('expired ticket reloaded')},()=>{expiredCalls++;});
  const rejected=assert.rejects(expired,error=>error.code==='SNAPSHOT_BUSY'&&error.statusCode===503&&error.phase==='write_queue');
  await rejected;
  const elapsed=performance.now()-start;assert.ok(elapsed>=19000&&elapsed<35000,`admission took ${elapsed} ms`);
  assert.equal(acquires,1);assert.equal(expiredCalls,0);assert.deepEqual(events,['acquire:1','first']);
  later=withSynchronizedDatabase({write:true,reload:async()=>{}},()=>{events.push('later');return'later';});
  // The first callback is already running: admission timeout must not cancel
  // it, free its lease, or allow a new writer to bypass its cleanup.
  assert.equal(acquires,1);releaseActive.resolve();
  assert.deepEqual(await Promise.all([first,later]),['first','later']);
  assert.equal(acquires,2);assert.equal(expiredCalls,0);
  assert.deepEqual(events,['acquire:1','first','first-finished','release','acquire:2','later','release']);
  assert.equal(await withSynchronizedDatabase({write:true,reload:async()=>{}},()=>17),17);
  assert.equal(acquires,3);
 }finally{releaseActive.resolve();await Promise.allSettled([first,expired,later].filter(Boolean));globalThis.fetch=fetchBefore;keys.forEach((key,index)=>{if(before[index]===undefined)delete process.env[key];else process.env[key]=before[index];});}
});

test('admission checks its monotonic deadline even before an overdue timer fires, preserving the extended access budget',async()=>{
 const keys=['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY'],before=keys.map(key=>process.env[key]),fetchBefore=globalThis.fetch,nowBefore=Object.getOwnPropertyDescriptor(performance,'now');
 delete process.env.ORACLE_SNAPSHOT_URL;delete process.env.ORACLE_SNAPSHOT_KEY;
 Object.assign(process.env,{SUPABASE_SNAPSHOT_URL:'https://fixture.invalid/snapshot',SUPABASE_ANON_KEY:'fixture-only',SNAPSHOT_SYNC_KEY:'fixture-only'});
 let clock=0,acquires=0,callbacks=0;
 Object.defineProperty(performance,'now',{configurable:true,value:()=>clock});
 globalThis.fetch=async(input,options)=>{assert.equal(new URL(input).hostname,'fixture.invalid');if(options.method==='POST')return Response.json({lease:`fixture-${++acquires}`});return Response.json({released:true});};
 let active=Promise.withResolvers(),release=Promise.withResolvers(),first,waiting;
 try{
  first=withSynchronizedDatabase({write:true,reload:async()=>{}},async()=>{active.resolve();await release.promise;});await active.promise;
  waiting=withSynchronizedDatabase({write:true,reload:()=>assert.fail('late waiter reloaded')},()=>callbacks++);
  const rejected=assert.rejects(waiting,error=>error.code==='SNAPSHOT_BUSY'&&error.phase==='write_queue');
  clock=20001;release.resolve();await Promise.all([first,rejected]);
  assert.equal(acquires,1);assert.equal(callbacks,0);
  active=Promise.withResolvers();release=Promise.withResolvers();
  first=withSynchronizedDatabase({write:true,reload:async()=>{}},async()=>{active.resolve();await release.promise;});await active.promise;
  waiting=withSynchronizedDatabase({write:true,leaseWaitMs:45000,reload:async()=>{}},()=>++callbacks);
  clock+=30000;release.resolve();await first;assert.equal(await waiting,1);
  assert.equal(acquires,3);assert.equal(callbacks,1);
 }finally{release.resolve();await Promise.allSettled([first,waiting].filter(Boolean));if(nowBefore)Object.defineProperty(performance,'now',nowBefore);else delete performance.now;globalThis.fetch=fetchBefore;keys.forEach((key,index)=>{if(before[index]===undefined)delete process.env[key];else process.env[key]=before[index];});}
});
