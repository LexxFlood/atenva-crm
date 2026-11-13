import test,{after} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,readFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {Readable} from 'node:stream';
const directory=mkdtempSync(join(tmpdir(),'request-lifecycle-'));
Object.assign(process.env,{DATABASE_PATH:join(directory,'test.db'),VERCEL:'1',NODE_ENV:'test',ADMIN_EMAIL:'lifecycle@example.test',ADMIN_PASSWORD:'LifecycleTest!2026',WHATSAPP_SIMULATE:'true'});
const {db,closeDatabase}=await import('../src/db.js');const {seed}=await import('../src/seed.js');seed();const {ensureAdminCredentials}=await import('../src/auth.js');ensureAdminCredentials();
db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();const bytes=readFileSync(process.env.DATABASE_PATH);
const {default:entry}=await import('../entry.js');
after(()=>{closeDatabase();rmSync(directory,{recursive:true,force:true});});
test('Vercel keeps the request alive after login responds until its database lease is released',async()=>{
 const symbol=Symbol.for('@vercel/request-context'),before=globalThis[symbol],originalFetch=globalThis.fetch,pending=[];
 Object.assign(process.env,{ORACLE_SNAPSHOT_URL:'https://snapshot.invalid/snapshot',ORACLE_SNAPSHOT_KEY:'test-key-for-request-lifecycle-123456789'});
 let releaseStarted,finishRelease,responseEnded;const releasing=new Promise(resolve=>{releaseStarted=resolve;}),gate=new Promise(resolve=>{finishRelease=resolve;}),ended=new Promise(resolve=>{responseEnded=resolve;});
 globalThis[symbol]={get:()=>({waitUntil:promise=>pending.push(promise)})};
 globalThis.fetch=async(url,options={})=>{
  if(options.method==='POST')return Response.json({lease:'lifecycle-lease'});
  if(options.method==='DELETE'){releaseStarted();await gate;return Response.json({released:true});}
  if(options.method==='PUT')return Response.json({saved:true});
  return new Response(bytes,{headers:{etag:'"test-version"'}});
 };
 try{
  const req=Readable.from([Buffer.from(JSON.stringify({email:process.env.ADMIN_EMAIL,password:process.env.ADMIN_PASSWORD}))]);
  Object.assign(req,{method:'POST',url:'/api/auth/login',headers:{host:'atenva.test','content-type':'application/json'},socket:{remoteAddress:'lifecycle-test'}});
  const result={headersSent:false,statusCode:200};
  const response={get headersSent(){return result.headersSent;},get statusCode(){return result.statusCode;},writeHead(status){result.headersSent=true;result.statusCode=status;},end(body){result.body=JSON.parse(body);responseEnded();}};
  let completed=false;const handling=entry(req,response).then(()=>{completed=true;});
  await ended;await releasing;assert.equal(result.statusCode,200);assert.equal(completed,false);assert.equal(pending.length,1);
  finishRelease();await handling;await pending[0];assert.equal(completed,true);
 }finally{finishRelease();globalThis.fetch=originalFetch;if(before===undefined)delete globalThis[symbol];else globalThis[symbol]=before;delete process.env.ORACLE_SNAPSHOT_URL;delete process.env.ORACLE_SNAPSHOT_KEY;}
});
