import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PassThrough,Readable} from 'node:stream';
import {MAX_CHAT_UPLOAD_REQUEST_BYTES} from '../public/assets/chat-upload-policy.js';

const source=readFileSync(new URL('../server.js',import.meta.url),'utf8');
const bodySource=source.slice(source.indexOf('const requestBodyReads='),source.indexOf('const serveStatic ='));
assert.ok(bodySource.includes('function readBody('),'exercise the actual production body reader');
const {readBody,requestBodyLimit}=new Function('Buffer','MAX_CHAT_UPLOAD_REQUEST_BYTES',`${bodySource};return {readBody,requestBodyLimit};`)(Buffer,MAX_CHAT_UPLOAD_REQUEST_BYTES);
const directory=mkdtempSync(join(tmpdir(),'request-body-lease-'));
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','SNAPSHOT_SYNC_KEY','SUPABASE_ANON_KEY'])delete process.env[key];
Object.assign(process.env,{DATABASE_PATH:join(directory,'test.db'),VERCEL:'1',NODE_ENV:'test',ADMIN_EMAIL:'body-reader@example.test',ADMIN_PASSWORD:'BodyFixture!2026',WHATSAPP_SIMULATE:'false'});
const {default:handler}=await import('../server.js');
const dbModule=await import('../src/db.js');
const {saveMetaConfig}=await import('../src/integrations.js');
saveMetaConfig({phone_number_id:'7654321',business_account_id:'1234567',access_token:'fixture-only-body-token',app_secret:'fixture-only-body-secret',verify_token:'fixture-body-verify'});
dbModule.run("UPDATE messages SET whatsapp_message_id='wamid.body-fixture' WHERE id=(SELECT MIN(id) FROM messages)");
const originalFetch=globalThis.fetch;
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function bounded(promise){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('body reader did not settle')),1000);})]);}finally{clearTimeout(timer);}}
const signed=raw=>'sha256='+createHmac('sha256','fixture-only-body-secret').update(raw).digest('hex');
function request(stream,{url='/api/webhooks/whatsapp',method='POST',signature,onEnd}={}){
 Object.assign(stream,{method,url,headers:{host:'atenva.test',...(signature?{'x-hub-signature-256':signature}:{})},socket:{remoteAddress:'body-lease-test'}});
 const result={headersSent:false,statusCode:200,headers:{}};
 const response={get headersSent(){return result.headersSent;},get statusCode(){return result.statusCode;},setHeader(key,value){result.headers[key]=value;},getHeader(key){return result.headers[key];},writeHead(status){result.headersSent=true;result.statusCode=status;},end(bytes){result.body=JSON.parse(bytes);onEnd?.(result);}};
 return {result,done:handler(stream,response).then(()=>result)};
}
function snapshotFixture({failPut=false}={}){
 dbModule.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
 let bytes=readFileSync(dbModule.databasePath),etag='"body-initial"',committed=false;const events=[];
 Object.assign(process.env,{ORACLE_SNAPSHOT_URL:'http://127.0.0.1:43210/snapshot',ORACLE_SNAPSHOT_KEY:'isolated-body-snapshot-key-not-a-real-secret'});
 globalThis.fetch=async(input,options={})=>{
  const url=new URL(input);assert.equal(url.hostname,'127.0.0.1','webhook never calls an external provider');
  const action=url.searchParams.get('action');
  if(action==='acquire'){events.push('acquire');return Response.json({lease:'body-fixture-lease'});}
  if(action==='release'){events.push('release');return Response.json({released:true});}
  if(options.method==='PUT'){events.push('persist');if(failPut)return Response.json({error:'fixture storage failure'},{status:400});bytes=Buffer.from(options.body);etag='"body-committed"';committed=true;return Response.json({version:2},{headers:{etag}});}
  events.push('read');if(options.headers?.['If-None-Match']===etag)return new Response(null,{status:304,headers:{etag}});
  return new Response(bytes,{headers:{etag}});
 };
 return {events,get committed(){return committed;},cleanup(){globalThis.fetch=originalFetch;delete process.env.ORACLE_SNAPSHOT_URL;delete process.env.ORACLE_SNAPSHOT_KEY;}};
}
after(()=>{globalThis.fetch=originalFetch;dbModule.closeDatabase();rmSync(directory,{recursive:true,force:true});});

test('body is consumed once and later callers still enforce their own byte limit',async()=>{
 const stream=new PassThrough(),one=readBody(stream,{maxBytes:100}),two=readBody(stream,{maxBytes:50});
 assert.equal(stream.listenerCount('data'),1);assert.equal(stream.listenerCount('end'),1);
 const limited=assert.rejects(two,error=>error.statusCode===413);
 const raw=Buffer.alloc(60,97);stream.end(raw);
 const bytes=await one;await limited;
 assert.deepEqual(bytes,raw);assert.strictEqual(await readBody(stream,{maxBytes:100}),bytes);
 assert.equal(stream.listenerCount('data'),0);assert.equal(stream.listenerCount('end'),0);
});

test('route limits retain 2KB, 16KB and 3MB bounds and enlarged uploads are POST-only',async()=>{
 const token='a'.repeat(32);
 assert.equal(requestBodyLimit(`/api/public/attribution-revoke/${token}`,'POST'),2000);
 assert.equal(requestBodyLimit(`/api/public/attribution-sessions/${token}`,'POST'),16000);
 for(const path of ['/api/revenue/inbound/1','/api/pipeline-events/inbound/1'])assert.equal(requestBodyLimit(path,'POST'),16000);
 assert.equal(requestBodyLimit('/api/contacts','POST'),3_000_000);
 for(const path of ['/api/conversations/1/attachments','/api/conversations/1/audio']){
  assert.equal(requestBodyLimit(path,'POST'),MAX_CHAT_UPLOAD_REQUEST_BYTES);
  for(const method of ['PUT','PATCH','DELETE'])assert.equal(requestBodyLimit(path,method),3_000_000);
 }
 for(const maximum of [2000,16000,3_000_000]){
  const stream=new PassThrough(),reading=readBody(stream,{maxBytes:maximum});
  const rejected=assert.rejects(reading,error=>error.statusCode===413);
  stream.end(Buffer.alloc(maximum+1));await bounded(rejected);assert.equal(stream.destroyed,true);
 }
});

test('aborted, errored and premature-close requests reject every waiter without hanging',async()=>{
 for(const event of ['aborted','close','error']){
  const stream=new PassThrough(),one=readBody(stream),two=readBody(stream);
  const rejected=[assert.rejects(one),assert.rejects(two)];
  stream.write(Buffer.from('partial'));stream.emit(event,event==='error'?Error('fixture disconnect'):undefined);
  await bounded(Promise.all(rejected));
  stream.emit('error',Error('late reset after disconnect'));
  await assert.rejects(readBody(stream));stream.destroy();
 }
 const destroyed=new PassThrough();destroyed.destroy();await assert.rejects(readBody(destroyed),error=>error.code==='REQUEST_ABORTED');
});

test('a slow signed webhook receives all original bytes before acquiring a write lease and ACKs after persistence',async()=>{
 const remote=snapshotFixture();
 const raw=Buffer.from(' { "object": "whatsapp_business_account", "entry": [{"id":"1234567","changes":[{"field":"messages","value":{"metadata":{"phone_number_id":"7654321"},"statuses":[{"id":"wamid.body-fixture","status":"read","timestamp":"1770000000"}]}}]}]}\n');
 let acknowledgedDurably=false;
 const stream=new PassThrough();const running=request(stream,{signature:signed(raw),onEnd:()=>{acknowledgedDurably=remote.committed;}});
 try{
  stream.write(raw.subarray(0,20));await tick();await tick();
  assert.deepEqual(remote.events,[],'partial body must not reserve or reload the shared database');assert.equal(running.result.headersSent,false);
  stream.end(raw.subarray(20));const result=await bounded(running.done);
  assert.equal(result.statusCode,200);assert.equal(acknowledgedDurably,true);assert.ok(remote.events.includes('persist'));
  assert.ok(remote.events.indexOf('acquire')<remote.events.indexOf('persist'));
  assert.equal(dbModule.get("SELECT status FROM messages WHERE whatsapp_message_id='wamid.body-fixture'").status,'read');
 }finally{stream.destroy();remote.cleanup();}
});

test('a generic unsafe request also finishes receiving its body before reserving the database',async()=>{
 const remote=snapshotFixture(),stream=new PassThrough(),running=request(stream,{url:'/api/preferences',method:'PATCH'});
 try{
  stream.write(Buffer.from('{'));await tick();await tick();assert.deepEqual(remote.events,[]);
  stream.end(Buffer.from('}'));const result=await bounded(running.done);
  assert.equal(result.statusCode,401);assert.ok(remote.events.includes('acquire'));assert.equal(remote.committed,false);
 }finally{stream.destroy();remote.cleanup();}
});

test('signature and JSON validation remain mandatory and neither invalid body reaches persistence or provider',async()=>{
 const remote=snapshotFixture();
 try{
  const raw=Buffer.from('{"entry":[]}\n');
  const invalidSignature=await request(Readable.from([raw]),{signature:'sha256='+'0'.repeat(64)}).done;
  assert.equal(invalidSignature.statusCode,401);assert.equal(remote.events.includes('persist'),false);
  remote.events.length=0;
  const malformed=Buffer.from('{');const invalidJson=await request(Readable.from([malformed]),{signature:signed(malformed)}).done;
  assert.equal(invalidJson.statusCode,400);assert.equal(remote.events.includes('persist'),false);
 }finally{remote.cleanup();}
});

test('prebuffer byte errors keep 413 before any lease and failed durable commit cannot return 200',async()=>{
 let remote=snapshotFixture();
 try{
  const token='a'.repeat(32),oversized=await request(Readable.from([Buffer.alloc(2001)]),{url:`/api/public/attribution-revoke/${token}`}).done;
  assert.equal(oversized.statusCode,413);assert.deepEqual(remote.events,[]);
 }finally{remote.cleanup();}
 remote=snapshotFixture({failPut:true});
 try{
  const raw=Buffer.from(JSON.stringify({entry:[{id:'1234567',changes:[{field:'messages',value:{metadata:{phone_number_id:'7654321'},statuses:[{id:'wamid.body-fixture',status:'delivered',timestamp:'1770000100'}]}}]}]}));
  const result=await request(Readable.from([raw]),{signature:signed(raw)}).done;
  assert.equal(result.statusCode,503);assert.ok(result.body.error);assert.equal(result.body.retryable,true);assert.equal(result.body.received,undefined);assert.equal(remote.committed,false);
  assert.deepEqual(remote.events.filter(event=>['acquire','persist','release'].includes(event)),['acquire','persist','release']);
 }finally{remote.cleanup();}
});
