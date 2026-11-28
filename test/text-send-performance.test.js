import test,{after} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,readFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {Readable} from 'node:stream';
const directory=mkdtempSync(join(tmpdir(),'text-performance-'));
Object.assign(process.env,{DATABASE_PATH:join(directory,'test.db'),VERCEL:'1',NODE_ENV:'test',ADMIN_EMAIL:'send@example.test',ADMIN_PASSWORD:'SendTest!2026',WHATSAPP_SIMULATE:'false'});
const {db,databasePath,closeDatabase,run,get}=await import('../src/db.js');const {seed}=await import('../src/seed.js');seed();const {ensureAdminCredentials,login}=await import('../src/auth.js');ensureAdminCredentials();const fixtureCompany=get('SELECT p.id,p.slug FROM conversations c JOIN contacts ct ON ct.id=c.contact_id JOIN company_profiles p ON p.id=ct.company_id WHERE c.id=1');
assert.ok(fixtureCompany?.slug,'The seeded conversation must belong to an explicit test company');
const auth=login({email:process.env.ADMIN_EMAIL,password:process.env.ADMIN_PASSWORD,companySlug:fixtureCompany.slug});
assert.equal(auth.user.companyId,fixtureCompany.id,'Send regressions must authenticate in the conversation company, not the platform');
run('UPDATE conversations SET customer_window_until=?',[new Date(Date.now()+86400000).toISOString()]);
const {saveMetaConfig,testMetaConnection}=await import('../src/integrations.js');
saveMetaConfig({phone_number_id:'7654321',business_account_id:'1234567',access_token:'fixture-key',app_secret:'fixture-app-secret',verify_token:'fixture-verify-token'});
const fetchDuringSetup=globalThis.fetch;
globalThis.fetch=async()=>Response.json({success:true,display_phone_number:'+5561999990001'});
try{await testMetaConnection();}finally{globalThis.fetch=fetchDuringSetup;}
const {default:handler}=await import('../server.js');const {bufferTextReceipt}=await import('../src/text-receipts.js');
async function request(method,url,body,headers={},onEnd=()=>{}){const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);Object.assign(req,{method,url,headers:{host:'atenva.test',origin:'https://atenva.test','x-forwarded-proto':'https',cookie:auth.cookie.split(';')[0],'x-csrf-token':auth.csrfToken,...headers},socket:{remoteAddress:'text-performance'}});const result={headersSent:false,statusCode:200};const res={get headersSent(){return result.headersSent;},get statusCode(){return result.statusCode;},writeHead(status){result.headersSent=true;result.statusCode=status;},end(body){result.body=JSON.parse(body);onEnd(result);}};await handler(req,res);return result;}
after(()=>{closeDatabase();rmSync(directory,{recursive:true,force:true});});
test('slow WhatsApp sends leave inbox reads free, preserve send order and consume early receipts',async()=>{
 const original=globalThis.fetch;let started,release;const began=new Promise(resolve=>{started=resolve;}),gate=new Promise(resolve=>{release=resolve;});const calls=[];
 globalThis.fetch=async(url,options)=>{assert.equal(new URL(url).hostname,'graph.facebook.com');assert.equal(options.headers.Authorization,'Bearer fixture-key');calls.push(JSON.parse(options.body).text.body);if(calls.length===1){started();await gate;}return Response.json({messages:[{id:'wamid.performance-'+calls.length}]});};
 try{
  const first=request('POST','/api/conversations/1/messages',{content:'Primeira'});await began;
  const second=request('POST','/api/conversations/1/messages',{content:'Segunda'});
  const before=performance.now();let timer;
  const inbox=await Promise.race([request('GET','/api/conversations'),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Inbox blocked by provider request')),1000);})]);clearTimeout(timer);
  assert.equal(inbox.statusCode,200);assert.equal(calls.length,1);assert.ok(performance.now()-before<1000);
  bufferTextReceipt(1,{externalId:'wamid.performance-1',raw:{timestamp:String(Math.floor(Date.now()/1000))}},'read');release();
  const [one,two]=await Promise.all([first,second]);assert.equal(one.statusCode,200);assert.equal(two.statusCode,200);assert.equal(one.body.status,'read');assert.equal(two.body.status,'sent');assert.ok(one.body.id<two.body.id);assert.equal(calls.length,2);assert.equal(get("SELECT COUNT(*) AS n FROM messages WHERE whatsapp_message_id='wamid.performance-1'").n,1);
 }finally{release();globalThis.fetch=original;}
});
test('fast text route still rejects wrong CSRF and foreign conversations before provider access',async()=>{
 const previous=globalThis.fetch;globalThis.fetch=async()=>assert.fail('must not call WhatsApp');
 try{assert.equal((await request('POST','/api/conversations/1/messages',{content:'Teste'},{'x-csrf-token':'wrong'})).statusCode,403);assert.equal((await request('POST','/api/conversations/999999/messages',{content:'Teste'})).statusCode,404);}finally{globalThis.fetch=previous;}
});
test('the browser gets confirmation after durable storage without waiting for lease release',async()=>{
 db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
 const initial=readFileSync(databasePath),originalFetch=globalThis.fetch;
 Object.assign(process.env,{ORACLE_SNAPSHOT_URL:'http://127.0.0.1:43210/snapshot',ORACLE_SNAPSHOT_KEY:'local-test-key-for-a-fixture-only'});
 let committed=false,releaseCompleted=false,responseAtCommit=false;
 const release=Promise.withResolvers(),releasing=Promise.withResolvers(),acknowledged=Promise.withResolvers();
 globalThis.fetch=async(input,options={})=>{
  const url=new URL(input),action=url.searchParams.get('action');
  if(url.hostname==='graph.facebook.com')return Response.json({messages:[{id:'wamid.fast-commit'}]});
  if(action==='acquire')return Response.json({lease:'isolated-test-lease'});
  if(action==='release'){releasing.resolve();await release.promise;releaseCompleted=true;return Response.json({released:true});}
  if(options.method==='PUT'){committed=true;return Response.json({version:2});}
  if(options.headers['If-None-Match']==='"initial"')return new Response(null,{status:304,headers:{etag:'"initial"'}});
  return new Response(initial,{headers:{etag:'"initial"'}});
 };
 try{
  const turnaround=request('POST','/api/conversations/1/messages',{content:'Confirmar'}, {},result=>{
   responseAtCommit=committed&&!releaseCompleted&&result.statusCode===200;acknowledged.resolve(result);
  });
  let timer;
  try{await Promise.race([acknowledged.promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Durable acknowledgement waited for lease cleanup')),1000);})]);}
  finally{clearTimeout(timer);}
  assert.equal(responseAtCommit,true);assert.equal(releaseCompleted,false);await releasing.promise;release.resolve();
  const result=await turnaround;
  assert.equal(result.statusCode,200);
  assert.equal(responseAtCommit,true);
  assert.equal(result.body.provider_message_id,'wamid.fast-commit');
 }finally{
  release.resolve();globalThis.fetch=originalFetch;
  delete process.env.ORACLE_SNAPSHOT_URL;delete process.env.ORACLE_SNAPSHOT_KEY;
 }
});
