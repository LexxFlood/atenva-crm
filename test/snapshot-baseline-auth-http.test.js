import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes,randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {snapshotBlocks} from '../src/snapshot-delta.js';

const run=promisify(execFile),testFile=fileURLToPath(import.meta.url);
const password='SyntheticColdAccess!2026';
const env={NODE_ENV:'test',VERCEL:'1',SESSION_SECRET:'synthetic-baseline-auth-http-secret',ADMIN_EMAIL:'baseline-http-admin@fixture.test',ADMIN_PASSWORD:'BaselineAdmin!2026',PLATFORM_PRIMARY_ADMIN_EMAIL:'baseline-http-admin@fixture.test',BOOTSTRAP_MASTER_EMAILS:'',WHATSAPP_SIMULATE:'true',ORACLE_SNAPSHOT_URL:'',ORACLE_SNAPSHOT_KEY:'',SUPABASE_SNAPSHOT_URL:'',ATENVA_SNAPSHOT_PROVIDER:'',SUPABASE_DELTA_URL:'',SUPABASE_ANON_KEY:'',SNAPSHOT_SYNC_KEY:''};

async function bounded(promise,label){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label)),5000);})]);}finally{clearTimeout(timer);}}

async function worker(config){
 Object.assign(process.env,env,{DATABASE_PATH:config.local,ATENVA_SNAPSHOT_PROVIDER:'supabase-delta',SUPABASE_DELTA_URL:'https://synthetic-baseline.invalid/snapshot',SUPABASE_ANON_KEY:'sb_publishable_synthetic_baseline_only',SNAPSHOT_SYNC_KEY:'synthetic-baseline-auth-key-at-least-32-characters',SNAPSHOT_COMPANY:'baseline-auth-http'});
 const old=readFileSync(config.old),latest=readFileSync(config.current),oldSplit=snapshotBlocks(old),split=snapshotBlocks(latest),objects=new Map(split.blocks);
 let head={...split.manifest,version:7},lease=null,baseline=old;
 let descriptor={...oldSplit.manifest,version:6,cachedAt:'2001-01-01T00:00:00Z',source:'cache'};
 if(config.fault==='baseline-sha')descriptor.sha256='f'.repeat(64);
 if(config.fault==='baseline-hashes')descriptor.hashes=['not-a-hash'];
 if(config.fault==='baseline-future')descriptor.version=8;
 if(config.fault==='head-sha')head.sha256='a'.repeat(64);
 const realFetch=globalThis.fetch,contextSymbol=Symbol.for('@vercel/request-context'),pending=[],gate=Promise.withResolvers(),entered=Promise.withResolvers(),calls=[];
 let refreshSettled=false;
 globalThis[contextSymbol]={get:()=>({waitUntil:promise=>pending.push(promise)})};
 globalThis.fetch=async(input,options={})=>{
  const url=new URL(input);assert.equal(url.hostname,'synthetic-baseline.invalid','no real Supabase or provider calls');
  assert.equal(options.headers['x-atenva-sync-key'],process.env.SNAPSHOT_SYNC_KEY);
  const action=url.searchParams.get('action')||'head';calls.push(action);
  const current={...head,baseline:descriptor,etag:`"delta-${head.version}-${head.sha256.slice(0,16)}"`},headers={'x-atenva-baseline-warm':'v1'};
  if(action==='head')return Response.json(options.headers['x-atenva-snapshot-known']===current.etag?{unchanged:true,etag:current.etag}:current,{headers});
  if(action==='prepare-baseline'){entered.resolve();await gate.promise;refreshSettled=true;return Response.json({warming:true},{status:config.status,headers:{'retry-after':'10'}});}
  if(action==='baseline')return new Response(baseline);
  if(action==='blocks'){const hashes=JSON.parse(options.body);return new Response(Buffer.concat(hashes.map(hash=>{assert.ok(objects.has(hash));return objects.get(hash);})),{headers:{'content-type':'application/octet-stream'}});}
  if(action==='acquire'){assert.equal(lease,null);lease=randomUUID();return Response.json({lease,version:head.version,head:current,lease_until:new Date(Date.now()+300000).toISOString()},{headers});}
  if(action==='release'){assert.equal(options.headers['x-atenva-snapshot-lease'],lease);lease=null;return Response.json({released:true});}
  if(action==='stage'){assert.equal(options.headers['x-atenva-snapshot-lease'],lease);for(const[hash,value]of Object.entries(JSON.parse(options.body).blocks))objects.set(hash,Buffer.from(value,'base64'));return Response.json({staged:true});}
  if(action==='commit'){
   assert.equal(options.headers['x-atenva-snapshot-lease'],lease);const payload=JSON.parse(options.body);assert.equal(payload.base,head.version);
   for(const[hash,value]of Object.entries(payload.blocks))objects.set(hash,Buffer.from(value,'base64'));
   const bytes=Buffer.concat(payload.manifest.hashes.map(hash=>objects.get(hash)));assert.equal(snapshotBlocks(bytes).manifest.sha256,payload.manifest.sha256);
   head={...payload.manifest,version:head.version+1};return Response.json({version:head.version});
  }
  assert.fail('Unexpected synthetic snapshot action');
 };
 const {default:entry}=await import('../entry.js');
 const server=createServer(entry);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}`;
 let response,body;
 try{
  const request=realFetch(base+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json',origin:base},body:JSON.stringify({email:config.email,password,company_slug:config.slug})});
  if(!config.fault||config.fault==='baseline-sha'){
   response=await bounded(request,'cold HTTP login waited for optional baseline refresh');body=await response.json();
   await bounded(entered.promise,'optional baseline refresh was not registered');
   assert.equal(refreshSettled,false);assert.ok(pending.length>0);
   assert.equal(response.status,config.expected,JSON.stringify(body));
   assert.ok(calls.includes('baseline'));assert.ok(calls.includes('blocks'),'new authentication state must come from fresh HEAD blocks');
   if(config.expected===200){
    assert.equal(body.user.id,config.userId);assert.equal(body.user.name,'Latest verified person');
    const cookie=response.headers.get('set-cookie');assert.ok(cookie);
    const who=await bounded(realFetch(base+'/api/auth/me',{headers:{cookie:cookie.split(';')[0]}}),'authenticated current-user read waited for baseline refresh');
    assert.equal(who.status,200);assert.equal((await who.json()).user.name,'Latest verified person');assert.equal(refreshSettled,false);
    // Revoke the newly committed session only in the authoritative next HEAD.
    // The old baseline still contains the active account, so a stale restore
    // must not continue accepting this otherwise valid signed cookie.
    const revoked=config.local+'.revoked';writeFileSync(revoked,Buffer.concat(head.hashes.map(hash=>objects.get(hash))));
    const changed=new DatabaseSync(revoked);changed.prepare('DELETE FROM sessions WHERE user_id=?').run(config.userId);changed.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();changed.close();
    const revokedSplit=snapshotBlocks(readFileSync(revoked));for(const[hash,bytes]of revokedSplit.blocks)objects.set(hash,bytes);
    head={...revokedSplit.manifest,version:head.version+1};
    const denied=await bounded(realFetch(base+'/api/auth/me',{headers:{cookie:cookie.split(';')[0]}}),'fresh session revocation waited for baseline refresh');
    assert.equal(denied.status,401);assert.equal((await denied.json()).user,undefined);assert.equal(refreshSettled,false);
   }else assert.equal(response.headers.get('set-cookie'),null,'revoked old-baseline state cannot issue a session cookie');
  }else{
   // No usable baseline may remain gated; malformed data must never boot the
   // older database or issue an authenticated cookie while failing closed.
   gate.resolve();response=await bounded(request,'counterfeit baseline did not fail closed');body=await response.json();
   assert.equal(response.status,503);assert.equal(response.headers.get('set-cookie'),null);
   assert.equal(existsSync(config.local),false,'unverified bytes must not replace the local SQLite file');
  }
  gate.resolve();await bounded(Promise.allSettled(pending),'background registration did not settle');
  assert.equal(lease,null);
  process.stdout.write(JSON.stringify({status:response.status,calls,refreshSettled,cookie:Boolean(response.headers.get('set-cookie'))})+'\n');
 }finally{
  gate.resolve();await Promise.allSettled(pending);server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
  if(existsSync(config.local)){const database=await import('../src/db.js').catch(()=>null);try{database?.closeDatabase();}catch{}}
  globalThis.fetch=realFetch;delete globalThis[contextSymbol];
 }
}

if(process.env.SNAPSHOT_BASELINE_AUTH_CHILD){
 await worker(JSON.parse(process.env.SNAPSHOT_BASELINE_AUTH_CHILD));
}else{
 const folder=mkdtempSync(join(tmpdir(),'snapshot-baseline-auth-http-'));
 Object.assign(process.env,env,{DATABASE_PATH:join(folder,'seed.sqlite')});
 const data=await import('../src/db.js'),{seed}=await import('../src/seed.js');seed();
 const {hashPassword}=await import('../src/auth.js');
 const email='synthetic-cold-person@fixture.test',slug='baseline-auth-company';
 const companyId=Number(data.run("INSERT INTO company_profiles(name,slug,status) VALUES('Synthetic baseline company',?,'active')",[slug]).lastInsertRowid);
 const userId=Number(data.run("INSERT INTO users(name,email,password_hash,role,is_active,active_company_id) VALUES('Old baseline person',?,?,'agent',1,?)",[email,hashPassword(password),companyId]).lastInsertRowid);
 data.run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',1)",[companyId,userId]);
 data.db.exec('CREATE TABLE synthetic_padding(payload BLOB)');data.db.prepare('INSERT INTO synthetic_padding VALUES(?)').run(randomBytes(1_700_000));
 data.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();data.closeDatabase();
 const old=join(folder,'old.sqlite');copyFileSync(process.env.DATABASE_PATH,old);
 after(()=>rmSync(folder,{recursive:true,force:true}));
 async function check({change='normal',status=202,fault=null,expected=200}={}){
  const current=join(folder,`${randomUUID()}.current`),local=join(folder,`${randomUUID()}.local`);copyFileSync(old,current);
  const database=new DatabaseSync(current);database.prepare("UPDATE users SET name='Latest verified person' WHERE id=?").run(userId);
  if(change==='inactive')database.prepare('UPDATE users SET is_active=0 WHERE id=?').run(userId);
  if(change==='membership')database.prepare('UPDATE user_company_memberships SET is_active=0 WHERE user_id=?').run(userId);
  if(change==='password')database.prepare('UPDATE users SET password_hash=? WHERE id=?').run(hashPassword('ChangedColdSecret!2026'),userId);
  database.close();
  const oldHashes=new Set(snapshotBlocks(readFileSync(old)).manifest.hashes),currentHashes=snapshotBlocks(readFileSync(current)).manifest.hashes;
  assert.ok(currentHashes.some(hash=>oldHashes.has(hash)));assert.ok(currentHashes.some(hash=>!oldHashes.has(hash)));
  const {stdout}=await run(process.execPath,[testFile],{env:{...process.env,NODE_NO_WARNINGS:'1',SNAPSHOT_BASELINE_AUTH_CHILD:JSON.stringify({old,current,local,email,slug,userId,status,fault,expected})},timeout:20000,maxBuffer:100000});
  const result=JSON.parse(stdout.trim().split('\n').at(-1));assert.equal(result.status,fault&&fault!=='baseline-sha'?503:expected);return result;
 }
 test('cold entry logs in and reads the latest authenticated user while old-baseline refresh 202/423 remains pending',async()=>{for(const status of[202,423]){const result=await check({status});assert.equal(result.cookie,true);}});
 test('password changes and deactivated users or memberships in the new HEAD never authorize an old baseline identity',async()=>{for(const change of['password','inactive','membership'])for(const status of[202,423]){const result=await check({change,status,expected:change==='membership'?403:401});assert.equal(result.cookie,false);}});
 test('false baseline digests use verified current blocks; malformed hashes, future baseline versions and bad HEAD digests fail closed',async()=>{await check({fault:'baseline-sha'});for(const fault of['baseline-hashes','baseline-future','head-sha'])await check({fault});});
}
