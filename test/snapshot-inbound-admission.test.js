import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';

const moduleUrl=new URL('../src/remote-snapshot.js',import.meta.url);
const envNames=['ATENVA_SNAPSHOT_PROVIDER','SUPABASE_DELTA_URL','SUPABASE_SNAPSHOT_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY','SNAPSHOT_COMPANY','ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY'];
const flush=async()=>{for(let index=0;index<80;index++)await Promise.resolve();};
const busy=error=>error.code==='SNAPSHOT_BUSY'&&error.statusCode===503;

async function fixture(t,{provider='supabase-delta',acquire,persist}={}){
 const before=Object.fromEntries(envNames.map(name=>[name,process.env[name]]));
 const originals={fetch:globalThis.fetch,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout,now:Object.getOwnPropertyDescriptor(performance,'now'),warn:console.warn};
 // A local baseline source can replay these identical tests against the
 // audited revision without overwriting the working implementation.
 let adapter;
 if(process.env.ATENVA_ADMISSION_BASELINE_SOURCE){
  const source=readFileSync(process.env.ATENVA_ADMISSION_BASELINE_SOURCE,'utf8').replace(/from\s+(['"])(\.\.?\/[^'"]+)\1/g,(_match,quote,path)=>`from ${quote}${new URL(path,moduleUrl).href}${quote}`);
  adapter=await import(`data:text/javascript;base64,${Buffer.from(`${source}\n// fixture ${randomUUID()}`).toString('base64')}`);
 }else adapter=await import(`${moduleUrl.href}?inbound-admission=${randomUUID()}`);
 for(const name of envNames)delete process.env[name];
 Object.assign(process.env,{SNAPSHOT_COMPANY:'inbound-admission-fixture',...(provider==='supabase-delta'?{
  ATENVA_SNAPSHOT_PROVIDER:'supabase-delta',SUPABASE_DELTA_URL:'https://inbound-admission.invalid/snapshot',SUPABASE_ANON_KEY:'sb_publishable_synthetic_fixture',SNAPSHOT_SYNC_KEY:'synthetic-inbound-admission-fixture-key'
 }:{ORACLE_SNAPSHOT_URL:'https://inbound-admission.invalid/snapshot',ORACLE_SNAPSHOT_KEY:'synthetic-inbound-admission-fixture-key'})});
 let clock=0,nextTimer=0;
 const timers=new Map(),state={acquires:[],releases:[],persists:[],warnings:[]};
 Object.defineProperty(performance,'now',{configurable:true,value:()=>clock});
 globalThis.setTimeout=(callback,ms=0,...args)=>{
  const timer={id:++nextTimer,at:clock+Number(ms),callback:()=>callback(...args),unref(){return this;}};
  timers.set(timer.id,timer);return timer;
 };
 globalThis.clearTimeout=timer=>timers.delete(timer?.id??timer);
 console.warn=(...args)=>state.warnings.push(args);
 globalThis.fetch=async(input,options={})=>{
  const url=new URL(input);assert.equal(url.hostname,'inbound-admission.invalid');assert.equal(url.searchParams.get('company'),'inbound-admission-fixture');
  const action=url.searchParams.get('action');
  if(!action&&options.method==='PUT'&&persist){state.persists.push(clock);return persist(options);}
  if(action==='acquire'){
   assert.equal(options.method,'POST');state.acquires.push(clock);
   if(acquire)return acquire({state,get clock(){return clock;},set clock(value){clock=value;}});
   return Response.json({lease:`synthetic-lease-${state.acquires.length}`});
  }
  assert.equal(action,'release');assert.equal(options.method,'DELETE');
  state.releases.push(options.headers['x-atenva-snapshot-lease']);return Response.json({released:true});
 };
 function observe(promise){const result={settled:false};promise.then(value=>Object.assign(result,{settled:true,value}),error=>Object.assign(result,{settled:true,error}));return result;}
 async function finish(result){
  // Every simulated timeout advances a monotonic clock; real test runtime
  // stays bounded and no provider, database, or customer message is involved.
  for(let iteration=0;iteration<300;iteration++){
   await flush();if(result.settled){if(result.error)throw result.error;return result.value;}
   const next=[...timers.values()].sort((a,b)=>a.at-b.at||a.id-b.id)[0];
   assert.ok(next,'operation stalled without a scheduled retry');
   clock=Math.max(clock,next.at);timers.delete(next.id);next.callback();
  }
  assert.fail('operation exceeded the bounded virtual timer budget');
 }
 t.after(()=>{
  globalThis.fetch=originals.fetch;globalThis.setTimeout=originals.setTimeout;globalThis.clearTimeout=originals.clearTimeout;console.warn=originals.warn;
  if(originals.now)Object.defineProperty(performance,'now',originals.now);else delete performance.now;
  for(const name of envNames)before[name]===undefined?delete process.env[name]:process.env[name]=before[name];
 });
 return {adapter,state,observe,finish,get clock(){return clock;},set clock(value){clock=value;},async fireDue(){await flush();for(const timer of [...timers.values()].sort((a,b)=>a.at-b.at))if(timer.at<=clock&&timers.delete(timer.id))timer.callback();await flush();}};
}

test('inbound admission shares one deadline between a cold local reader and remote contention',{timeout:5000},async t=>{
 const f=await fixture(t,{acquire:()=>new Response(null,{status:423})}),started=Promise.withResolvers(),release=Promise.withResolvers();
 const reader=f.adapter.withSynchronizedDatabase({reload:async()=>{started.resolve();await release.promise;}},()=>{});await started.promise;
 let callbacks=0;
 const writer=f.observe(f.adapter.withSynchronizedDatabase({write:true,leaseWaitMs:20000,reload:async()=>{}},()=>callbacks++));
 await flush();f.clock=19000;release.resolve();await reader;
 await assert.rejects(()=>f.finish(writer),busy);
 assert.equal(callbacks,0);assert.ok(f.state.acquires.length>0);
 assert.ok(f.state.acquires.every(at=>at<20000),`remote attempts after the original deadline: ${f.state.acquires.join(',')}`);
 assert.ok(f.clock<=20000,`local plus remote admission consumed ${f.clock} ms`);
 assert.deepEqual(f.state.releases,[]);
});

for(const latePhase of ['lease','reload'])test(`expired ${latePhase} completion releases its known grant without running a mutation`,{timeout:5000},async t=>{
 const f=await fixture(t,{acquire:context=>{if(latePhase==='lease')context.clock=20001;return Response.json({lease:'synthetic-late-lease'});}});
 let reloads=0,callbacks=0;
 const writer=f.observe(f.adapter.withSynchronizedDatabase({write:true,leaseWaitMs:20000,reload:async()=>{reloads++;if(latePhase==='reload')f.clock=20001;}},()=>callbacks++));
 await assert.rejects(()=>f.finish(writer),busy);
 assert.equal(callbacks,0);assert.equal(reloads,latePhase==='lease'?0:1);
 assert.deepEqual(f.state.releases,['synthetic-late-lease']);
});

test('an explicit short admission budget is honored before taking a distributed lease',{timeout:5000},async t=>{
 const f=await fixture(t),started=Promise.withResolvers(),release=Promise.withResolvers();
 const reader=f.adapter.withSynchronizedDatabase({reload:async()=>{started.resolve();await release.promise;}},()=>{});await started.promise;
 let callbacks=0;
 const writer=f.observe(f.adapter.withSynchronizedDatabase({write:true,leaseWaitMs:1000,reload:async()=>{}},()=>callbacks++));
 await flush();f.clock=1001;release.resolve();await reader;
 await assert.rejects(()=>f.finish(writer),busy);assert.equal(callbacks,0);assert.deepEqual(f.state.acquires,[]);
});

test('an admitted callback retains its grant until durable work finishes beyond the admission deadline',{timeout:5000},async t=>{
 const f=await fixture(t),started=Promise.withResolvers(),release=Promise.withResolvers();
 const writer=f.observe(f.adapter.withSynchronizedDatabase({write:true,leaseWaitMs:1000,reload:async()=>{}},async()=>{started.resolve();await release.promise;return 'durable-work-complete';}));
 await started.promise;f.clock=50000;await f.fireDue();
 assert.equal(writer.settled,false);assert.deepEqual(f.state.releases,[]);
 release.resolve();assert.equal(await f.finish(writer),'durable-work-complete');assert.equal(f.state.releases.length,1);
});

test('webhook opt-in caps busy retries at 500 ms without changing the ordinary writer schedule',{timeout:5000},async t=>{
 for(const retryMaxMs of [500,undefined])await t.test(retryMaxMs?'webhook cap':'ordinary writer',async t=>{
  const f=await fixture(t,{provider:'oracle',acquire:context=>context.clock<12000?new Response(null,{status:423}):Response.json({lease:'synthetic-retry-lease'})});
  const writer=f.observe(f.adapter.withSynchronizedDatabase({write:true,leaseWaitMs:20000,...(retryMaxMs?{leaseRetryMaxMs:retryMaxMs}:{}),reload:async()=>{}},()=>17));
  assert.equal(await f.finish(writer),17);
  const gaps=f.state.acquires.slice(1).map((at,index)=>at-f.state.acquires[index]);
  if(retryMaxMs)assert.ok(gaps.every(ms=>ms<=500),`webhook retry gaps: ${gaps.join(',')}`);
  else assert.deepEqual(gaps,[100,250,500,1000,2000,4000,6000]);
  assert.deepEqual(f.state.releases,['synthetic-retry-lease']);
 });
});

test('synthetic contention: the webhook cap catches a short free window that the ordinary schedule misses',{timeout:5000},async t=>{
 for(const retryMaxMs of [undefined,500])await t.test(retryMaxMs?'capped webhook completes once':'ordinary schedule misses the window',async t=>{
  const directory=mkdtempSync(join(tmpdir(),'atenva-admission-window-')),file=join(directory,'fixture.sqlite'),db=new DatabaseSync(file);
  db.exec('CREATE TABLE received(value TEXT)');
  t.after(()=>{db.close();rmSync(directory,{recursive:true,force:true});});
  let callbacks=0;
  const f=await fixture(t,{provider:'oracle',
   acquire:context=>context.clock>=1350&&context.clock<1500?Response.json({lease:'synthetic-window-lease'}):new Response(null,{status:423}),
   persist:options=>{
    assert.equal(options.headers['x-atenva-snapshot-lease'],'synthetic-window-lease');
    assert.deepEqual(Buffer.from(options.body),readFileSync(file));
    assert.equal(db.prepare('SELECT count(*) AS count FROM received').get().count,1);
    return Response.json({version:2});
   }
  });
  const writer=f.observe(f.adapter.withSynchronizedDatabase({write:true,leaseWaitMs:20000,...(retryMaxMs?{leaseRetryMaxMs:retryMaxMs}:{}),reload:async()=>{}},async()=>{
   callbacks++;db.prepare('INSERT INTO received VALUES(?)').run('synthetic inbound record');
   assert.equal(await f.adapter.persistDatabaseSnapshot(file,db),true);
   return 'durably acknowledged';
  }));
  let value,error;
  try{value=await f.finish(writer);}catch(caught){error=caught;}
  t.diagnostic(`SYNTHETIC virtual milliseconds; free=[1350,1500); retry=${retryMaxMs||'default'}; attempts=[${f.state.acquires.join(',')}]; callbacks=${callbacks}; persisted=${f.state.persists.length}`);
  if(retryMaxMs){
   assert.ifError(error);assert.equal(value,'durably acknowledged');
   assert.deepEqual(f.state.acquires,[0,100,350,850,1350]);assert.equal(callbacks,1);assert.deepEqual(f.state.persists,[1350]);
   assert.deepEqual(f.state.releases,['synthetic-window-lease']);
  }else{
   assert.ok(error&&busy(error));assert.deepEqual(f.state.acquires,[0,100,350,850,1850,3850,7850,13850]);
   assert.equal(callbacks,0);assert.deepEqual(f.state.persists,[]);assert.deepEqual(f.state.releases,[]);
  }
 });
});
