import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {initializeSnapshotStore,SnapshotStore,digest} from '../deploy/oracle-snapshots/store.mjs';
import {createSnapshotServer} from '../deploy/oracle-snapshots/server.mjs';

test('Oracle acquisition recovery distinguishes a granted HTTP 200 from an ambiguous transport failure',async t=>{
 const directory=mkdtempSync(join(tmpdir(),'snapshot-acquire-recovery-')),source=join(directory,'source.sqlite'),path=join(directory,'store.sqlite'),company='isolated-acquire-recovery',key='synthetic-only-snapshot-acquire-key-32-characters';
 const names=['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SNAPSHOT_COMPANY','SUPABASE_SNAPSHOT_URL'],original=Object.fromEntries(names.map(name=>[name,process.env[name]]));
 let store,backend,proxy;
 try{
  const database=new DatabaseSync(source);
  for(const table of ['company_profiles','users','user_company_memberships','sessions','contacts','conversations','messages'])database.exec(`CREATE TABLE ${table}(id INTEGER PRIMARY KEY,value TEXT);INSERT INTO ${table} VALUES(1,'synthetic only');`);
  database.close();
  initializeSnapshotStore({path,sourcePath:source,company,version:1,expectedSha256:digest(readFileSync(source))});
  store=new SnapshotStore({path,company});backend=createSnapshotServer({store,company,key});await new Promise(resolve=>backend.listen(0,'127.0.0.1',resolve));
  const backendUrl=`http://127.0.0.1:${backend.address().port}`,owners=[],grants=[],releases=[],proxyErrors=[],acquireRequests=[];
  let nextAcquireResponse='truncated-200';
  // Forward to the real authenticated Oracle HTTP service first. HTTP 200
  // headers prove acquisition has already completed before its JSON body is cut.
  proxy=createServer(async(request,response)=>{
   try{
    const chunks=[];for await(const chunk of request)chunks.push(chunk);const body=Buffer.concat(chunks),url=new URL(request.url,backendUrl),action=url.searchParams.get('action');
    if(action==='acquire'){
     acquireRequests.push(JSON.parse(body).owner);
     if(nextAcquireResponse==='http-503'){nextAcquireResponse='normal';response.writeHead(503,{'content-type':'application/json'});response.end(JSON.stringify({error:'Synthetic unavailable gateway'}));return;}
    }
    const headers=Object.fromEntries(['x-atenva-sync-key','x-atenva-snapshot-lease','content-type'].filter(name=>request.headers[name]).map(name=>[name,request.headers[name]]));
    const upstream=await fetch(url,{method:request.method,headers,...(body.length?{body}:{})}),bytes=Buffer.from(await upstream.arrayBuffer());
    if(action==='acquire'){
     assert.equal(upstream.status,200);owners.push(JSON.parse(body).owner);grants.push(JSON.parse(bytes).lease);
     if(['truncated-200','stalled-200'].includes(nextAcquireResponse)){
      const stalled=nextAcquireResponse==='stalled-200';nextAcquireResponse='normal';response.writeHead(200,{'content-type':'application/json','content-length':String(bytes.length)});response.flushHeaders();response.write(bytes.subarray(0,8));if(!stalled)setTimeout(()=>response.destroy(),10);return;
     }
     if(nextAcquireResponse==='no-headers'){nextAcquireResponse='normal';response.socket.destroy();return;}
    }
    if(action==='release')releases.push({token:request.headers['x-atenva-snapshot-lease'],status:upstream.status});
    response.writeHead(upstream.status,Object.fromEntries(upstream.headers));response.end(bytes);
   }catch(error){proxyErrors.push(error);if(!response.destroyed){response.writeHead(500,{'content-type':'application/json'});response.end(JSON.stringify({error:'Synthetic proxy failed'}));}}
  });
  await new Promise(resolve=>proxy.listen(0,'127.0.0.1',resolve));
  Object.assign(process.env,{ORACLE_SNAPSHOT_URL:`http://127.0.0.1:${proxy.address().port}/snapshot`,ORACLE_SNAPSHOT_KEY:key,SNAPSHOT_COMPANY:company});delete process.env.SUPABASE_SNAPSHOT_URL;
  const {withSynchronizedDatabase}=await import('../src/remote-snapshot.js?snapshot-acquire-recovery-test');
  const callbacks=[],reloads=[];
  const write=label=>withSynchronizedDatabase({write:true,reload:async token=>{assert.ok(token);assert.equal(store.head(token).version,1);reloads.push(token);}},()=>{callbacks.push(label);return label;});
  await t.test('known HTTP 200 with a lost JSON body recovers and releases exactly the same lease',async()=>{
   const began=performance.now();assert.equal(await write('recovered'),'recovered');
   assert.equal(owners.length,2,'one body retry recovers the known granted acquisition');assert.equal(owners[0],owners[1],'recovery must retain the original unpredictable owner');assert.equal(grants[0],grants[1],'Oracle returns the already committed lease for the same owner');assert.equal(reloads.length,1);assert.equal(reloads[0],grants[0]);assert.deepEqual(callbacks,['recovered']);assert.deepEqual(releases,[{token:grants[0],status:200}]);
   assert.equal(store.db.prepare('SELECT lease_token IS NULL AS unlocked FROM snapshots WHERE company=?').get(company).unlocked,1);
   assert.equal(await write('successor'),'successor');
   assert.equal(owners.length,3);assert.notEqual(owners[2],owners[0]);assert.notEqual(grants[2],grants[0]);assert.deepEqual(callbacks,['recovered','successor']);assert.equal(releases.length,2);assert.equal(releases[1].token,grants[2]);assert.equal(releases[1].status,200);assert.deepEqual(proxyErrors,[]);
   assert.equal(store.db.prepare('SELECT lease_token IS NULL AS unlocked FROM snapshots WHERE company=?').get(company).unlocked,1);assert.ok(performance.now()-began<5000,'local acquire recovery must stay bounded');
  });
  await t.test('a body that stalls after known HTTP 200 is bounded without applying a pre-header retry',async()=>{
   nextAcquireResponse='stalled-200';const before={owners:owners.length,callbacks:callbacks.length,releases:releases.length},began=performance.now();
   assert.equal(await write('stalled-body'),'stalled-body');assert.equal(owners.length,before.owners+2);assert.equal(owners.at(-1),owners.at(-2));assert.equal(grants.at(-1),grants.at(-2));assert.equal(callbacks.length,before.callbacks+1);assert.equal(callbacks.at(-1),'stalled-body');assert.equal(releases.length,before.releases+1);assert.equal(releases.at(-1).token,grants.at(-1));assert.equal(releases.at(-1).status,200);assert.ok(performance.now()-began<5000);assert.deepEqual(proxyErrors,[]);
  });
  await t.test('HTTP 503 is never retried as if it proved acquisition',async()=>{
   nextAcquireResponse='http-503';const before={requests:acquireRequests.length,owners:owners.length,callbacks:callbacks.length,releases:releases.length};
   await assert.rejects(()=>write('unavailable'),/reservar banco persistente \(503\)/);
   assert.equal(acquireRequests.length,before.requests+1);assert.equal(owners.length,before.owners);assert.equal(callbacks.length,before.callbacks);assert.equal(releases.length,before.releases);assert.equal(store.db.prepare('SELECT lease_token IS NULL AS unlocked FROM snapshots WHERE company=?').get(company).unlocked,1);
  });
  await t.test('an ambiguous connection loss before headers is never retried or mistaken for known acquisition',async()=>{
   nextAcquireResponse='no-headers';const before={owners:owners.length,reloads:reloads.length,callbacks:callbacks.length,releases:releases.length};
   await assert.rejects(()=>write('ambiguous'),error=>error instanceof TypeError||error.code==='SNAPSHOT_TIMEOUT');
   assert.equal(owners.length,before.owners+1,'an unconfirmed upstream request must not create a competing late retry');assert.equal(reloads.length,before.reloads);assert.equal(callbacks.length,before.callbacks);assert.equal(releases.length,before.releases,'no client token exists to release safely');assert.deepEqual(proxyErrors,[]);
  });
 }finally{
  for(const server of [proxy,backend])if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  store?.close();for(const name of names)if(original[name]===undefined)delete process.env[name];else process.env[name]=original[name];rmSync(directory,{recursive:true,force:true});
 }
});
