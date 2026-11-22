import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequestPool } from '../public/request-pool.js';

test('concurrent reads share work, but later reads get fresh data', async () => {
  const pool = createRequestPool();
  let calls = 0;
  let finish;
  const first = pool.read('tenant:contacts', () => { calls++; return new Promise(resolve => { finish = resolve; }); });
  const second = pool.read('tenant:contacts', () => { calls++; });
  assert.equal(first, second);
  await Promise.resolve();
  finish({ count: 1 });
  assert.deepEqual(await second, { count: 1 });
  assert.equal(calls, 1);
  assert.equal(await pool.read('tenant:contacts', () => ++calls), 2);
});

test('switching companies discards late responses even when the transport ignores abort', async () => {
  const pool = createRequestPool();
  let finish;
  let signal;
  const old = pool.read('contacts', input => { signal = input; return new Promise(resolve => { finish = resolve; }); });
  await Promise.resolve();
  pool.invalidate();
  assert.equal(signal.aborted, true);
  const fresh = pool.read('contacts', () => 'new company');
  finish('old company');
  await assert.rejects(old, error => error.staleRequest === true);
  assert.equal(await fresh, 'new company');
});

test('a failed read can be retried and different tenants do not share responses', async () => {
  const pool = createRequestPool();
  await assert.rejects(pool.read('a:contacts', () => { throw new Error('offline'); }), /offline/);
  assert.deepEqual(await Promise.all([
    pool.read('a:contacts', () => 'a'), pool.read('b:contacts', () => 'b')
  ]), ['a', 'b']);
});

test('reference cache expires, isolates returned objects and leaves ordinary reads fresh', async () => {
  let time=1000,calls=0;
  const pool=createRequestPool({now:()=>time});
  const execute=()=>({users:[{name:'Original'}],version:++calls});
  const first=await pool.read('a:users',execute,{maxAge:15000});
  first.users[0].name='Changed by a screen';
  const next=await pool.read('a:users',execute,{maxAge:15000});
  assert.equal(next.users[0].name,'Original');assert.equal(calls,1);
  next.users.length=0;
  assert.equal((await pool.read('a:users',execute,{maxAge:15000})).users.length,1);
  time+=15000;
  assert.equal((await pool.read('a:users',execute,{maxAge:15000})).version,2);
  assert.equal((await pool.read('a:users',execute)).version,3);
});

test('a mutation prevents late reads from repopulating the reference cache', async () => {
  const pool=createRequestPool();let finish,calls=0;
  const old=pool.read('a:users',()=>new Promise(resolve=>{finish=resolve;}),{maxAge:15000});
  await Promise.resolve();pool.clearCache();finish('old reference');await old;
  assert.equal(await pool.read('a:users',()=>{calls++;return 'new reference';},{maxAge:15000}),'new reference');
  assert.equal(calls,1);
  pool.invalidate();
  assert.equal(await pool.read('a:users',()=>{calls++;return 'another session';},{maxAge:15000}),'another session');
  assert.equal(calls,2);
});

test('reference cache stays bounded and never retains failed responses', async () => {
  const pool=createRequestPool({maxEntries:2});let calls=0;
  for(const key of ['a','b','c'])await pool.read(key,()=>++calls,{maxAge:15000});
  assert.equal(await pool.read('c',()=>++calls,{maxAge:15000}),3);
  assert.equal(await pool.read('a',()=>++calls,{maxAge:15000}),4);
  await assert.rejects(pool.read('failed',()=>{throw new Error('denied');},{maxAge:15000}),/denied/);
  assert.equal(await pool.read('failed',()=> 'recovered',{maxAge:15000}),'recovered');
});

test('targeted business updates keep unrelated reference reads reusable even while those reads are in flight',async()=>{
 const pool=createRequestPool();let completeUsers,completeInbox,userReads=0;
 const users=pool.read('company:a:users',()=>{userReads++;return new Promise(resolve=>completeUsers=resolve);},{maxAge:15000});
 const inbox=pool.read('company:a:inbox',()=>new Promise(resolve=>completeInbox=resolve),{maxAge:5000});
 await Promise.resolve();pool.clearCache(key=>key==='company:a:inbox');completeUsers([{id:1,name:'Atendente'}]);completeInbox('before mutation');await Promise.all([users,inbox]);
 assert.deepEqual(await pool.read('company:a:users',()=>{userReads++;return [];},{maxAge:15000}),[{id:1,name:'Atendente'}]);assert.equal(userReads,1);
 assert.equal(await pool.read('company:a:inbox',()=> 'after mutation',{maxAge:5000}),'after mutation');
 pool.invalidate();assert.deepEqual(await pool.read('company:b:users',()=>[{id:2,name:'Outra empresa'}],{maxAge:15000}),[{id:2,name:'Outra empresa'}]);
});
