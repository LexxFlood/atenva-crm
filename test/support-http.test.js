import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createHash,randomUUID,webcrypto} from 'node:crypto';
import {crc32,deflateSync} from 'node:zlib';
import {mkdtempSync,readFileSync,writeFileSync,copyFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {runInNewContext} from 'node:vm';
import {transformSync} from 'esbuild';

const directory=mkdtempSync(join(tmpdir(),'atenva-support-http-'));
for(const key of Object.keys(process.env))if(/^(ORACLE_|SUPABASE_|META_|WHATSAPP_)/.test(key))delete process.env[key];
Object.assign(process.env,{DATABASE_PATH:join(directory,'app.sqlite'),NODE_ENV:'test',VERCEL:'1',SESSION_SECRET:'synthetic-support-http-only-secret',ADMIN_EMAIL:'owner@support-http.test',ADMIN_PASSWORD:'SupportFixture!2026',PLATFORM_PRIMARY_ADMIN_EMAIL:'owner@support-http.test',BOOTSTRAP_MASTER_EMAILS:'',TRUST_PROXY:'true',ATENVA_SNAPSHOT_PROVIDER:'',SNAPSHOT_SYNC_KEY:'',RESEND_API_KEY:''});
Object.assign(process.env,{SUPABASE_DELTA_URL:'https://support-storage.invalid/functions/v1/database-snapshot-delta',SNAPSHOT_SYNC_KEY:'synthetic-support-sync-key-at-least-thirty-two',SUPABASE_ANON_KEY:'sb_publishable_synthetic_support_only',SNAPSHOT_COMPANY:'support-http-fixture'});
delete process.env.ADMIN_PASSWORD_B64;
const actualFetch=globalThis.fetch;let remote=null,externalRequests=0,inspectionSerial=0,requestSerial=0;
const originalError=console.error;
console.error=(error,...args)=>{if(error?.statusCode>=400&&error.statusCode<500)return;originalError(error,...args);};
const storage={objects:new Map(),calls:[],gate:null,entered:null,failPut:false};
let edgeHandler;
const edgeSource=transformSync(readFileSync(new URL('../supabase/functions/support-media/index.ts',import.meta.url),'utf8'),{loader:'ts',format:'esm',target:'es2022'}).code;
runInNewContext(edgeSource,{URL,Request,Response,Headers,TextEncoder,TextDecoder,Uint8Array,ReadableStream,AbortController,performance,crypto:webcrypto,setTimeout,clearTimeout,
 Deno:{env:{get:name=>({SUPABASE_URL:'https://support-storage.invalid',SUPABASE_SERVICE_ROLE_KEY:'synthetic-support-service-role'})[name]},serve:handler=>{edgeHandler=handler;}},
 fetch:async(input,options={})=>{
  const url=new URL(input),headers=new Headers(options.headers);storage.calls.push({url,method:options.method||'GET'});
  assert.equal(url.origin,'https://support-storage.invalid');assert.equal(headers.get('apikey'),'synthetic-support-service-role');
  if(url.pathname==='/rest/v1/app_sync_credentials')return Response.json(url.searchParams.get('id')==='eq.support-http-fixture'&&url.searchParams.get('secret_hash')==='eq.'+createHash('sha256').update(process.env.SNAPSHOT_SYNC_KEY).digest('hex')?[{id:'support-http-fixture'}]:[]);
  if(url.pathname==='/storage/v1/bucket/atenva-crm-snapshots')return Response.json({id:'atenva-crm-snapshots',public:false,file_size_limit:50000000,allowed_mime_types:['application/octet-stream']});
  const upload='/storage/v1/object/atenva-crm-snapshots/';
  if(options.method==='POST'&&url.pathname.startsWith(upload)){
   storage.entered?.resolve();if(storage.gate)await storage.gate.promise;
   if(storage.failPut)return Response.json({error:'synthetic-private-storage-failure'},{status:500});
   const path=decodeURIComponent(url.pathname.slice(upload.length));
   if(storage.objects.has(path))return Response.json({statusCode:'409',error:'Duplicate'},{status:400});
   assert.equal(headers.get('content-type'),'application/octet-stream');assert.equal(headers.get('x-upsert'),'false');
   storage.objects.set(path,Buffer.from(options.body));return Response.json({stored:true});
  }
  const download='/storage/v1/object/authenticated/atenva-crm-snapshots/';
  if(url.pathname.startsWith(download)){const bytes=storage.objects.get(decodeURIComponent(url.pathname.slice(download.length)));return bytes?new Response(bytes,{headers:{'content-type':'application/octet-stream','content-length':String(bytes.length)}}):Response.json({error:'not_found'},{status:404});}
  if(options.method==='DELETE'&&url.pathname==='/storage/v1/object/atenva-crm-snapshots'){for(const path of JSON.parse(options.body).prefixes)storage.objects.delete(path);return Response.json([]);}
  assert.fail('Unexpected private Storage operation: '+url.pathname);
 }});
globalThis.fetch=async(input,options={})=>{
 const url=new URL(input);
 if(remote&&url.origin==='http://127.0.0.1:43219')return remote.fetch(url,options);
 if(url.origin==='https://support-storage.invalid'&&url.pathname==='/functions/v1/support-media')return edgeHandler(new Request(url,{...options}));
 externalRequests++;throw Error('Support HTTP tests cannot contact external providers');
};
const {default:handler}=await import('../server.js');
const database=await import('../src/db.js');const {run,get,all}=database;
const {hashPassword,login}=await import('../src/auth.js');
const {withSynchronizedDatabase,persistDatabaseSnapshot}=await import('../src/remote-snapshot.js');
const server=createServer(handler);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;process.env.PUBLIC_URL=base;
function company(slug){return {id:Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",[slug,slug]).lastInsertRowid),slug};}
function person(email,company,{master=false,role='agent'}={}){
 const id=Number(run('INSERT INTO users(name,email,password_hash,role,is_active,is_master,active_company_id) VALUES(?,?,?,?,1,?,?)',[email.split('@')[0],email,hashPassword('SupportFixture!2026'),role,master?1:0,company?.id||null]).lastInsertRowid);
 if(company)run('INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,?,1)',[company.id,id,role==='admin'?'owner':role]);
 const session=login({email,password:'SupportFixture!2026',...(company?{companySlug:company.slug}:{})});
 return {id,email,company,session,platform:master&&!company};
}
const a=company('support-http-company-a'),b=company('support-http-company-b');
const agent=person('agent@support-http.test',a),peer=person('peer@support-http.test',a,{role:'manager'}),foreign=person('foreign@support-http.test',b,{role:'admin'}),staff=person('staff@support-http.test',null,{master:true,role:'admin'});
function chunk(type,content){const header=Buffer.alloc(8),checksum=Buffer.alloc(4);header.writeUInt32BE(content.length);header.write(type,4);checksum.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type),content])));return Buffer.concat([header,content,checksum]);}
function png(width,height,channel){const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;const row=Buffer.alloc(width*4);for(let x=0;x<width;x++){row[x*4+channel]=255;row[x*4+3]=255;}const pixels=Buffer.concat(Array.from({length:height},()=>Buffer.concat([Buffer.from([0]),row])));return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);}
const red=png(2,2,0),green=png(3,2,1),image=(bytes,name)=>({name,mime_type:'image/png',data_base64:bytes.toString('base64')});
const input={description:'O filtro não carrega a conversa. <script>literal fixture</script>',client_request_id:randomUUID(),attachments:[image(red,'first-screen.png'),image(green,'../../second<script>.svg')]};
let ticket;
async function request(path,{method='GET',body,actor,headers={}}={}){
 const response=await actualFetch(base+path,{method,headers:{origin:base,'content-type':'application/json','x-forwarded-for':`192.0.2.${++requestSerial%240+1}`,...(actor?{cookie:actor.session.cookie.split(';')[0],'x-csrf-token':actor.session.csrfToken,...(actor.company?{'x-atenva-company':actor.company.slug}:{}),...(actor.platform?{'x-atenva-context':'platform'}:{})}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
 return {status:response.status,headers:response.headers,data:await response.json()};
}
async function call(actor,method,path,body,status=200,headers={}){const result=await request(path,{actor,method,body,headers});assert.equal(result.status,status,`${method} ${path}: ${result.data.error||result.status}`);return result;}
function inspectSnapshot(callback){const path=join(directory,`verified-${++inspectionSerial}.sqlite`);writeFileSync(path,remote.bytes);const copy=new DatabaseSync(path,{readOnly:true});try{return callback(copy);}finally{copy.close();rmSync(path,{force:true});}}
function startOldSchemaRemote(){
 database.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();const oldPath=join(directory,'old-authoritative.sqlite');copyFileSync(database.databasePath,oldPath);
 const old=new DatabaseSync(oldPath);old.exec('PRAGMA foreign_keys=ON;DROP TABLE IF EXISTS support_attachments;DROP TABLE IF EXISTS support_tickets;DROP TABLE IF EXISTS conversation_learning_jobs;');old.prepare("DELETE FROM settings WHERE key IN('support-schema:v1','conversation-learning:v1','conversation-learning:v2')").run();old.close();
 let bytes=readFileSync(oldPath),version=1,etag='"support-fixture-1"';
 const value={events:[],gate:null,entered:null,get bytes(){return bytes;},fetch:async(url,options)=>{
  const action=url.searchParams.get('action');
  if(action==='acquire'){value.events.push('acquire');return Response.json({lease:'synthetic-support-lease'});}
  if(action==='release'){value.events.push('release');return Response.json({released:true});}
  if(options.method==='PUT'){
   value.events.push('persist-start');value.entered?.resolve();if(value.gate)await value.gate.promise;
   bytes=Buffer.from(options.body);etag=`"support-fixture-${++version}"`;value.events.push('persist-done');return Response.json({version},{headers:{etag}});
  }
  value.events.push('read');const headers={etag,'x-atenva-snapshot-max-bytes':'50000000'};
  return new Headers(options.headers).get('if-none-match')===etag?new Response(null,{status:304,headers}):new Response(bytes,{headers});
 }};
 Object.assign(process.env,{ORACLE_SNAPSHOT_URL:'http://127.0.0.1:43219/snapshot',ORACLE_SNAPSHOT_KEY:'synthetic-support-snapshot-key-at-least-32'});remote=value;return value;
}
async function fixtureWrite(callback){return withSynchronizedDatabase({write:true,reload:database.reloadDatabaseFromSnapshot},async()=>{callback();await persistDatabaseSnapshot(database.databasePath,database.db);});}
async function bounded(promise,label){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label)),3000);})]);}finally{clearTimeout(timer);}}
after(async()=>{remote?.gate?.resolve();storage.gate?.resolve();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));remote=null;globalThis.fetch=actualFetch;console.error=originalError;database.closeDatabase();rmSync(directory,{recursive:true,force:true});assert.equal(externalRequests,0);});

test('an old schema hydrates, Storage uploads release the CRM queue, and durable references precede HTTP success',async()=>{
 const store=startOldSchemaRemote();
 assert.deepEqual((await call(agent,'GET','/api/support/tickets')).data,[]);
 for(const name of ['support_tickets','support_attachments','conversation_learning_jobs'])assert.ok(get("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",[name]),`Missing hydrated table: ${name}`);
 const uploadGate=Promise.withResolvers(),uploadEntered=Promise.withResolvers(),gate=Promise.withResolvers(),entered=Promise.withResolvers();storage.gate=uploadGate;storage.entered=uploadEntered;
 let settled=false;const pending=call(agent,'POST','/api/support/tickets',input);pending.then(()=>{settled=true;},()=>{settled=true;});
 try{
  await bounded(uploadEntered.promise,'support did not reach private Storage');assert.equal(settled,false);
  await bounded(call(agent,'GET','/api/contacts'),'private upload blocked CRM reads');
  await bounded(call(agent,'PUT','/api/user/preferences/theme',{theme:'dark'}),'private upload blocked CRM writes');
  store.gate=gate;store.entered=entered;uploadGate.resolve();
  await bounded(entered.promise,'support did not reach durable persistence');assert.equal(settled,false);
  inspectSnapshot(copy=>assert.equal(copy.prepare('SELECT count(*) n FROM support_tickets').get().n,0));
  gate.resolve();const result=await bounded(pending,'support response did not follow persistence');ticket=result.data;
  assert.equal(ticket.company_id,a.id);assert.equal(ticket.created_by,agent.id);assert.equal(ticket.description,input.description);assert.equal(ticket.status,'open');assert.equal(ticket.attachments.length,2);
  assert.match(result.headers.get('cache-control'),/no-store/);assert.equal(JSON.stringify(ticket).includes(input.attachments[0].data_base64),false);
  inspectSnapshot(copy=>{
   for(const name of ['support_tickets','support_attachments','conversation_learning_jobs'])assert.ok(copy.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name));
   for(const key of ['support-schema:v1','conversation-learning:v2'])assert.ok(copy.prepare('SELECT 1 FROM settings WHERE key=?').get(key));
   assert.equal(copy.prepare('SELECT count(*) n FROM support_tickets').get().n,1);
   const attachments=copy.prepare('SELECT * FROM support_attachments ORDER BY position').all();
   assert.equal('content' in attachments[0],false);assert.equal(attachments[0].storage_provider,'supabase');
   assert.deepEqual(storage.objects.get(attachments[0].storage_key),red);assert.deepEqual(storage.objects.get(attachments[1].storage_key),green);
   assert.equal(attachments[0].byte_size,red.length);assert.equal(attachments[1].mime_type,'image/png');
  });
  assert.equal(store.bytes.includes(red),false);assert.equal(store.bytes.includes(Buffer.from(red.toString('base64'))),false);
 }finally{uploadGate.resolve();gate.resolve();await pending;store.gate=null;store.entered=null;storage.gate=null;storage.entered=null;}
});

test('tenant and global lists expose metadata only; private attachment reads reject another company, guessed IDs and missing authentication',async()=>{
 const own=(await call(peer,'GET','/api/support/tickets')).data;assert.equal(own[0].id,ticket.id);
 const global=(await call(staff,'GET','/api/platform/support/tickets?status=open')).data;assert.equal(global.find(row=>row.id===ticket.id).attachments.length,2);
 for(const list of [own,global])for(const attachment of list[0].attachments){assert.equal('data_base64' in attachment,false);assert.equal('content' in attachment,false);assert.equal(attachment.name.includes('/'),false);assert.equal(attachment.name.includes('<'),false);}
 const path=ticket.attachments[0].url,loaded=await call(peer,'GET',path);
 assert.deepEqual(Buffer.from(loaded.data.data_base64,'base64'),red);assert.equal(loaded.data.sha256,createHash('sha256').update(red).digest('hex'));assert.match(loaded.headers.get('cache-control'),/no-store/);
 const platformPath=global[0].attachments[1].url;assert.deepEqual(Buffer.from((await call(staff,'GET',platformPath)).data.data_base64,'base64'),green);
 await call(foreign,'GET',`/api/support/tickets/${ticket.id}`,undefined,404);await call(foreign,'GET',path,undefined,404);
 await call(agent,'GET',`/api/support/tickets/${ticket.id}/attachments/999999`,undefined,404);
 await call(agent,'GET','/api/platform/support/tickets',undefined,403);
 assert.equal((await request(path)).status,401);
 assert.deepEqual((await call(foreign,'GET',`/api/support/tickets?company_id=${a.id}`)).data,[]);
});

test('confirmed global completion is visible to the original tenant and stale status versions cannot overwrite it',async()=>{
 await call(agent,'PATCH',`/api/platform/support/tickets/${ticket.id}`,{status:'completed',version:ticket.version},403);
 const updated=(await call(staff,'PATCH',`/api/platform/support/tickets/${ticket.id}`,{status:'completed',version:ticket.version})).data;
 assert.equal(updated.status,'completed');assert.equal(updated.status_label,'Suporte Concluído');assert.equal(updated.completed_by,staff.id);
 const own=(await call(agent,'GET',`/api/support/tickets/${ticket.id}`)).data;assert.equal(own.status,'completed');assert.equal(own.completed_at,updated.completed_at);
 await call(staff,'PATCH',`/api/platform/support/tickets/${ticket.id}`,{status:'open',version:ticket.version},409);
 inspectSnapshot(copy=>assert.equal(copy.prepare('SELECT status FROM support_tickets WHERE id=?').get(ticket.id).status,'completed'));
});

test('replayed submissions are idempotent and invalid mixed files, forged ownership, CSRF and foreign origins write nothing',async()=>{
 const replay=(await call(agent,'POST','/api/support/tickets',input)).data;assert.equal(replay.id,ticket.id);
 const count=get('SELECT count(*) n FROM support_tickets').n,images=get('SELECT count(*) n FROM support_attachments').n;
 await call(agent,'POST','/api/support/tickets',{...input,description:'Different description for the same request identifier'},409);
 const fresh=()=>({...input,client_request_id:randomUUID()});
 await call(agent,'POST','/api/support/tickets',{...fresh(),company_id:b.id},403);
 await call(agent,'POST','/api/support/tickets',{...fresh(),created_by:foreign.id},403);
 await call(agent,'POST','/api/support/tickets',{...fresh(),attachments:[input.attachments[0],{name:'invalid.png',mime_type:'image/png',data_base64:Buffer.from('not a PNG').toString('base64')}]},400);
 await call(agent,'POST','/api/support/tickets',{...fresh(),attachments:Array(7).fill(input.attachments[0])},413);
 await call(agent,'POST','/api/support/tickets',fresh(),403,{'x-csrf-token':'forged-token'});
 await call(agent,'POST','/api/support/tickets',fresh(),403,{origin:'https://foreign-origin.invalid'});
 assert.equal(get('SELECT count(*) n FROM support_tickets').n,count);assert.equal(get('SELECT count(*) n FROM support_attachments').n,images);
 inspectSnapshot(copy=>{assert.equal(copy.prepare('SELECT count(*) n FROM support_tickets').get().n,count);assert.equal(copy.prepare('SELECT count(*) n FROM support_attachments').get().n,images);});
});

test('membership, user and global role changes are checked afresh for ticket and image requests',async()=>{
 await fixtureWrite(()=>run('UPDATE user_company_memberships SET is_active=0 WHERE user_id=? AND company_id=?',[agent.id,a.id]));
 await call(agent,'GET','/api/support/tickets',undefined,403);await call(agent,'GET',ticket.attachments[0].url,undefined,403);
 await fixtureWrite(()=>run('UPDATE user_company_memberships SET is_active=1 WHERE user_id=? AND company_id=?',[agent.id,a.id]));
 await fixtureWrite(()=>run('UPDATE users SET is_active=0 WHERE id=?',[agent.id]));
 await call(agent,'GET','/api/support/tickets',undefined,401);
 await fixtureWrite(()=>run('UPDATE users SET is_active=1 WHERE id=?',[agent.id]));
 await fixtureWrite(()=>run('UPDATE users SET is_master=0 WHERE id=?',[staff.id]));
 await call(staff,'GET','/api/platform/support/tickets',undefined,403);
 await call(staff,'PATCH',`/api/platform/support/tickets/${ticket.id}`,{status:'open'},403);
 await call(staff,'GET',`/api/platform/support/tickets/${ticket.id}/attachments/${ticket.attachments[0].id}`,undefined,403);
 await fixtureWrite(()=>run('UPDATE users SET is_master=1 WHERE id=?',[staff.id]));
 assert.equal((await call(staff,'GET','/api/platform/support/tickets?status=completed')).data[0].status,'completed');
 assert.deepEqual(all('PRAGMA foreign_key_check'),[]);
});
