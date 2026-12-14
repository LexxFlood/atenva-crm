import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {initializeSnapshotStore,SnapshotStore,digest} from '../deploy/oracle-snapshots/store.mjs';
import {createSnapshotServer} from '../deploy/oracle-snapshots/server.mjs';
const directory=mkdtempSync(join(tmpdir(),'atenva-access-capacity-'));
process.env.DATABASE_PATH=join(directory,'app.sqlite');process.env.WHATSAPP_SIMULATE='true';process.env.PLATFORM_PRIMARY_ADMIN_EMAIL='principal@capacity.test';
delete process.env.RESEND_API_KEY;
const data=await import('../src/db.js');const {hashPassword,login}=await import('../src/auth.js');const {routeApi}=await import('../src/api.js');
const {withSynchronizedDatabase,persistDatabaseSnapshot}=await import('../src/remote-snapshot.js');
const principal=Number(data.run("INSERT INTO users(name,email,password_hash,role,is_active,is_master,active_company_id) VALUES ('Principal','principal@capacity.test',?,'admin',1,1,1)",[hashPassword('AcessoSeguro123')]).lastInsertRowid);
data.run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (1,?,'owner',1)",[principal]);
const company=Number(data.run("INSERT INTO company_profiles(name,slug,status) VALUES ('Cliente','capacity-client','active')").lastInsertRowid);
data.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
const path=join(directory,'store.sqlite'),companyKey='capacity-test',key='capacity-service-key-which-is-only-a-test';
initializeSnapshotStore({path,sourcePath:data.databasePath,company:companyKey,version:1,expectedSha256:digest(readFileSync(data.databasePath))});
const store=new SnapshotStore({path,company:companyKey,maximumBytes:15_000_000});const server=createSnapshotServer({store,key,company:companyKey});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
Object.assign(process.env,{ORACLE_SNAPSHOT_URL:`http://127.0.0.1:${server.address().port}/snapshot`,ORACLE_SNAPSHOT_KEY:key,SNAPSHOT_COMPANY:companyKey});
const context={user:{id:principal,companyId:1,isMaster:true,role:'admin'}};
const api=(method,path,body)=>routeApi({method,headers:{host:'capacity.test'}},null,new URL(`https://capacity.test${path}`),body,context);
const write=callback=>withSynchronizedDatabase({write:true,reload:data.reloadDatabaseFromSnapshot},async()=>{const result=await callback();await persistDatabaseSnapshot(data.databasePath,data.db);return result;});
function withCommittedSnapshot(callback){
 const file=join(directory,'verified.sqlite'),snapshot=store.read();
 writeFileSync(file,snapshot.body);
 const verified=new DatabaseSync(file,{readOnly:true});
 try{return callback(verified,snapshot);}finally{verified.close();}
}
function payloadThatFitsOnlyAfterRepacking(){
 // Measure the actual schema overhead instead of assuming a fixed number of
 // tables. Keep the payload close to the provider limit at 2048-byte pages.
 const maximumBytes=15_000_000,pageSize=2048,file=join(directory,'packing-probe.sqlite');
 data.db.prepare('VACUUM INTO ?').run(file);
 const probe=new DatabaseSync(file);
 try{
  probe.exec('PRAGMA journal_mode=DELETE; PRAGMA page_size=2048; VACUUM');
  let payloadBytes=maximumBytes-statSync(file).size,packedBytes;
  assert.ok(payloadBytes>0);
  probe.prepare('INSERT INTO transient_capacity_fixture VALUES (zeroblob(?))').run(payloadBytes);
  for(let attempt=0;attempt<8;attempt++){
   probe.exec('VACUUM');packedBytes=statSync(file).size;
   if(packedBytes<=maximumBytes)break;
   payloadBytes-=Math.ceil((packedBytes-maximumBytes)/pageSize)*pageSize;
   assert.ok(payloadBytes>0);
   probe.prepare('UPDATE transient_capacity_fixture SET value=zeroblob(?)').run(payloadBytes);
  }
  assert.ok(packedBytes<=maximumBytes,'the measured payload must fit with 2048-byte pages');
  probe.exec('PRAGMA page_size=4096; VACUUM');
  assert.ok(statSync(file).size>maximumBytes,'the same payload must exceed the limit with compact 4096-byte pages');
  return payloadBytes;
 }finally{probe.close();rmSync(file,{force:true});}
}

test('creating and editing access survives compaction, confirmed Oracle persistence and a worker reload',async()=>{
 const original=data.get('SELECT password_hash FROM users WHERE id=?',[principal]).password_hash;
 const created=await write(async()=>{
  data.db.exec('CREATE TABLE transient_capacity_fixture(value BLOB); INSERT INTO transient_capacity_fixture VALUES (zeroblob(16000000)); DELETE FROM transient_capacity_fixture;');
  assert.ok(statSync(data.databasePath).size>15_000_000);
  return api('POST','/api/users',{name:'Equipe Nova',email:'nova@capacity.test',password:'AcessoSeguro123',role:'admin',company_id:company});
 });
 await withCommittedSnapshot(verified=>{assert.equal(verified.prepare('SELECT email FROM users WHERE id=?').get(created.id).email,'nova@capacity.test');assert.equal(verified.prepare('SELECT password_hash FROM users WHERE id=?').get(principal).password_hash,original);assert.equal(verified.prepare('PRAGMA quick_check').get().quick_check,'ok');});
 assert.ok(store.read().body.length<15_000_000);
 await write(()=>api('PATCH',`/api/platform/users/${created.id}`,{name:'Equipe Editada',email:'editada@capacity.test'}));
 await data.reloadDatabaseFromSnapshot();
 assert.equal(login({email:'editada@capacity.test',password:'AcessoSeguro123',ip:'fixture'}).user.name,'Equipe Editada');
 await withCommittedSnapshot(verified=>assert.equal(verified.prepare('SELECT name FROM users WHERE id=?').get(created.id).name,'Equipe Editada'));
});
test('page repacking preserves records and WAL when fragmentation compaction alone does not fit',async()=>{
 const fixtureBytes=payloadThatFitsOnlyAfterRepacking();
 const principalBefore=data.get('SELECT name,email,password_hash FROM users WHERE id=?',[principal]);
 try{
  await write(()=>{
   assert.equal(data.db.prepare('PRAGMA page_size').get().page_size,4096);
   data.db.prepare('INSERT INTO transient_capacity_fixture VALUES (zeroblob(?))').run(fixtureBytes);
   data.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
   assert.ok(statSync(data.databasePath).size>15_000_000);
  });
  assert.equal(data.db.prepare('PRAGMA journal_mode').get().journal_mode,'wal');
  await withCommittedSnapshot(verified=>{
   assert.equal(verified.prepare('PRAGMA page_size').get().page_size,2048);
   assert.equal(verified.prepare('PRAGMA quick_check').get().quick_check,'ok');
   assert.equal(verified.prepare('SELECT length(value) AS bytes FROM transient_capacity_fixture').get().bytes,fixtureBytes);
   assert.deepEqual({...verified.prepare('SELECT name,email,password_hash FROM users WHERE id=?').get(principal)},{...principalBefore});
  });
  assert.ok(store.read().body.length<15_000_000);
 }finally{await write(()=>data.db.exec('DELETE FROM transient_capacity_fixture'));}
});
test('a genuinely full database never uploads or overwrites the confirmed snapshot',async()=>{
 const before=store.read();
 await assert.rejects(()=>write(()=>{data.db.exec('INSERT INTO transient_capacity_fixture VALUES (zeroblob(16000000))');}),error=>error.code==='SNAPSHOT_TOO_LARGE'&&error.statusCode===507);
 const after=store.read();assert.equal(after.version,before.version);assert.equal(after.digest,before.digest);
 await data.reloadDatabaseFromSnapshot();assert.equal(data.get('SELECT count(*) AS total FROM transient_capacity_fixture').total,0);
});
test('permanent upstream capacity failures are returned once rather than retried for 15 seconds',async()=>{
 const originalFetch=globalThis.fetch;let writes=0;
 globalThis.fetch=async(url,options)=>{assert.equal(options.method,'PUT');writes++;return Response.json({error:'Capacity limit'},{status:507});};
 try{data.run('UPDATE users SET name=? WHERE id=?',['Principal Atualizado',principal]);await assert.rejects(()=>persistDatabaseSnapshot(data.databasePath,data.db),/507/);assert.equal(writes,1);}finally{globalThis.fetch=originalFetch;}
});
after(async()=>{const closing=new Promise(resolve=>server.close(resolve));server.closeAllConnections();await closing;data.closeDatabase();store.close();rmSync(directory,{recursive:true,force:true});});
