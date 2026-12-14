import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';

const directory=mkdtempSync(join(tmpdir(),'attachment-send-'));
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
Object.assign(process.env,{DATABASE_PATH:join(directory,'test.db'),VERCEL:'1',NODE_ENV:'test',ADMIN_EMAIL:'attachment@example.test',ADMIN_PASSWORD:'AttachmentTest!2026',WHATSAPP_SIMULATE:'false'});
const dbModule=await import('../src/db.js');
const {db,databasePath,closeDatabase,run,get}=dbModule;
const originalPrepare=db.prepare;
let forbidQueries=false,queries=[];
db.prepare=function(sql){
 const statement=originalPrepare.call(this,sql);
 return new Proxy(statement,{get(target,key){const value=Reflect.get(target,key,target);return typeof value==='function'?function(...args){assert.equal(forbidQueries,false,'provider phase must not access SQLite');queries.push(sql);return value.apply(target,args);}:value;}});
};
const {seed}=await import('../src/seed.js');seed();
const {ensureAdminCredentials,login}=await import('../src/auth.js');ensureAdminCredentials();
const fixtureCompany=get('SELECT p.id,p.slug FROM conversations c JOIN contacts ct ON ct.id=c.contact_id JOIN company_profiles p ON p.id=ct.company_id WHERE c.id=1');
assert.ok(fixtureCompany?.slug,'The seeded conversation must belong to an explicit test company');
const auth=login({email:process.env.ADMIN_EMAIL,password:process.env.ADMIN_PASSWORD,companySlug:fixtureCompany.slug});
assert.equal(auth.user.companyId,fixtureCompany.id,'Send regressions must authenticate in the conversation company, not the platform');
run('UPDATE conversations SET customer_window_until=?',[new Date(Date.now()+86400000).toISOString()]);
const {saveMetaConfig,testMetaConnection}=await import('../src/integrations.js');
saveMetaConfig({phone_number_id:'7654321',business_account_id:'1234567',access_token:'fixture-attachment-key',app_secret:'fixture-secret',verify_token:'fixture-verify'});
const originalFetch=globalThis.fetch;
globalThis.fetch=async()=>Response.json({success:true,display_phone_number:'+5561999990001'});
await testMetaConnection();
const {default:handler}=await import('../server.js');
const {prepareConversationAttachmentDelivery,finishConversationAttachmentDelivery}=await import('../src/api.js');
const {bufferTextReceipt}=await import('../src/text-receipts.js');
const {persistWhatsAppEcho}=await import('../src/whatsapp-echo.js');
const file={mime_type:'application/pdf',data_base64:Buffer.from('%PDF-1.4 fixture only').toString('base64'),filename:'fixture.pdf',caption:'Documento de teste'};

function startRequest(method,url,body,headers={}){
 const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);
 Object.assign(req,{method,url,headers:{host:'atenva.test',origin:'https://atenva.test','x-forwarded-proto':'https',cookie:auth.cookie.split(';')[0],'x-csrf-token':auth.csrfToken,...headers},socket:{remoteAddress:'attachment-test'}});
 const result={headersSent:false,statusCode:200,headers:{},chunks:[]},ended=Promise.withResolvers();
 const res={get headersSent(){return result.headersSent;},setHeader(name,value){result.headers[name]=value;},getHeader(name){return result.headers[name];},writeHead(status){result.statusCode=status;result.headersSent=true;},write(chunk){result.chunks.push(chunk);},end(body){const parsed=JSON.parse(body);if(headers.accept==='application/x-ndjson'){result.statusCode=parsed.status;result.body=parsed.payload;}else result.body=parsed;ended.resolve(result);}};
 const done=handler(req,res).then(()=>result);
 return {result,done,ended:ended.promise};
}
const request=async(...args)=>startRequest(...args).done;
async function within(promise,label){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label)),1000);})]);}finally{clearTimeout(timer);}}
function remoteFixture({put=async()=>{},release=async()=>{},messageId='wamid.attachment-durable'}={}){
 dbModule.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
 let bytes=readFileSync(databasePath),etag='"initial-attachment"',version=1;
 Object.assign(process.env,{ORACLE_SNAPSHOT_URL:'http://127.0.0.1:43210/snapshot',ORACLE_SNAPSHOT_KEY:'isolated-test-key-not-a-real-credential'});
 let uploaded;
 return async(input,options={})=>{
  const url=new URL(input),action=url.searchParams.get('action');
  if(url.hostname==='graph.facebook.com'){
   if(url.pathname.endsWith('/media')){uploaded=options.body.get('file');return Response.json({id:'fixture-upload'});}
   if(url.pathname.endsWith('/fixture-upload'))return Response.json({mime_type:uploaded.type,file_size:uploaded.size});
   return Response.json({messages:[{id:messageId}]});
  }
  assert.equal(url.hostname,'127.0.0.1');
  if(action==='acquire')return Response.json({lease:'fixture-lease'});
  if(action==='release'){await release();return Response.json({released:true});}
  if(options.method==='PUT'){await put(options);bytes=Buffer.from(options.body);etag=`"snapshot-${++version}"`;return Response.json({version},{headers:{etag}});}
  if(options.headers['If-None-Match']===etag)return new Response(null,{status:304,headers:{etag}});
  return new Response(bytes,{headers:{etag}});
 };
}
function clearRemote(){delete process.env.ORACLE_SNAPSHOT_URL;delete process.env.ORACLE_SNAPSHOT_KEY;}
function trackBackground(){
 const symbol=Symbol.for('@vercel/request-context'),previous=globalThis[symbol],tasks=[];
 globalThis[symbol]={get:()=>({waitUntil(promise){assert.equal(typeof promise?.then,'function');const task={promise,settled:false};promise.then(()=>{task.settled=true;},()=>{task.settled=true;});tasks.push(task);}})};
 return {tasks,restore(){if(previous===undefined)delete globalThis[symbol];else globalThis[symbol]=previous;}};
}
after(()=>{globalThis.fetch=originalFetch;db.prepare=originalPrepare;closeDatabase();rmSync(directory,{recursive:true,force:true});});

test('attachment upload frees reads and keeps text order, early receipts and provider echo identity',async()=>{
 const uploading=Promise.withResolvers(),release=Promise.withResolvers(),calls=[];
 globalThis.fetch=async(input,options)=>{
  assert.equal(new URL(input).hostname,'graph.facebook.com');
  assert.equal(options.headers.Authorization,'Bearer fixture-attachment-key');
  if(String(input).endsWith('/media')){calls.push('upload');uploading.resolve();await release.promise;return Response.json({id:'fixture-upload'});}
  const payload=JSON.parse(options.body);calls.push(payload.type);
  if(payload.type==='document'){
   bufferTextReceipt(1,{externalId:'wamid.attachment-order',raw:{timestamp:String(Math.floor(Date.now()/1000))}},'read');
   const contact=get('SELECT ct.whatsapp_id,ct.phone FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=1');
   const echo=persistWhatsAppEcho({externalId:'wamid.attachment-order',to:String(contact.phone).replace(/\D/g,''),type:'document',content:'Eco do arquivo',timestamp:new Date().toISOString(),phoneNumberId:'7654321',raw:{document:{id:'fixture-upload',mime_type:file.mime_type}}},1);assert.equal(echo.skipped,undefined);
  }
  return Response.json({messages:[{id:payload.type==='document'?'wamid.attachment-order':'wamid.text-after-attachment'}]});
 };
 const sending=startRequest('POST','/api/conversations/1/attachments',file);
 try{
  await within(uploading.promise,'attachment upload never started');
  const second=startRequest('POST','/api/conversations/1/messages',{content:'Depois do documento'});
  assert.equal((await within(request('GET','/api/conversations'),'provider upload blocked inbox')).statusCode,200);
  assert.deepEqual(calls,['upload']);
  release.resolve();
  const [attachment,text]=await Promise.all([sending.done,second.done]);
  assert.equal(attachment.statusCode,200);assert.equal(text.statusCode,200);
  assert.deepEqual(calls,['upload','document','text']);
  assert.equal(attachment.body.status,'read');assert.equal(attachment.body.message.status,'read');
  assert.equal(attachment.body.message.id,attachment.body.id);assert.equal(attachment.body.message.type,'document');
  assert.equal(attachment.body.message.metadata.attachment.data,undefined);
  assert.equal(attachment.body.message.metadata.media_available,true);
  assert.equal(attachment.body.message.metadata.echo,true);
  assert.equal(attachment.body.message.metadata.media.id,'fixture-upload');
  assert.equal(attachment.body.message.metadata.media.filename,'fixture.pdf');
  assert.equal(attachment.body.message.metadata.media.mime_type,file.mime_type);
  assert.equal(attachment.body.message.metadata.media.caption,file.caption);
  assert.ok(attachment.body.id<text.body.id);
  assert.equal(get('SELECT COUNT(*) n FROM messages WHERE whatsapp_message_id=?',['wamid.attachment-order']).n,1);
  assert.equal(JSON.parse(get('SELECT metadata FROM messages WHERE id=?',[attachment.body.id]).metadata).attachment.data,`data:${file.mime_type};base64,${file.data_base64}`);
  assert.match(attachment.headers['Server-Timing'],/message_provider/);
 }finally{release.resolve();globalThis.fetch=originalFetch;}
});

test('prepare reads no conversation history and provider delivery uses only captured tenant data',async()=>{
 queries=[];
 const input=prepareConversationAttachmentDelivery(1,{id:1},1,file);
 assert.ok(!queries.some(sql=>/SELECT m\.\*|FROM (tasks|activities|scheduled_messages)/i.test(sql)));
 let calls=0;
 globalThis.fetch=async(url,options)=>{assert.equal(options.headers.Authorization,'Bearer fixture-attachment-key');calls++;return Response.json(String(url).endsWith('/media')?{id:'captured-upload'}:{messages:[{id:'wamid.captured-attachment'}]});};
 forbidQueries=true;
 let sent;try{sent=await input.send();}finally{forbidQueries=false;globalThis.fetch=originalFetch;}
 assert.equal(calls,2);
 const once=finishConversationAttachmentDelivery(input,sent),twice=finishConversationAttachmentDelivery(input,sent);
 assert.equal(once.id,twice.id);assert.equal(get('SELECT COUNT(*) n FROM messages WHERE whatsapp_message_id=?',[sent.id]).n,1);
});

test('voice, text and attachment requests share provider and commit order without blocking reads',async()=>{
 const uploading=Promise.withResolvers(),release=Promise.withResolvers(),calls=[];
 let uploaded;
 globalThis.fetch=async(input,options)=>{
  assert.equal(new URL(input).hostname,'graph.facebook.com');
  if(String(input).endsWith('/media')){
   uploaded=options.body.get('file');calls.push(uploaded.type.startsWith('audio/')?'audio-upload':'document-upload');
   if(uploaded.type.startsWith('audio/')){uploading.resolve();await release.promise;}
   return Response.json({id:'mixed-upload'});
  }
  if(String(input).endsWith('/mixed-upload'))return Response.json({mime_type:uploaded.type,file_size:uploaded.size});
  const payload=JSON.parse(options.body);calls.push(payload.type);
  return Response.json({messages:[{id:'wamid.mixed-'+payload.type}]});
 };
 const sending=startRequest('POST','/api/conversations/1/audio',{data_base64:readFileSync(new URL('./fixtures/voice.ogg',import.meta.url)).toString('base64'),mime_type:'audio/ogg',voice_note:true,client_request_id:'mixed-audio-fixture-00001'});
 try{
  await within(uploading.promise,'voice upload never started');
  const text=startRequest('POST','/api/conversations/1/messages',{content:'Depois do áudio'});
  const attachment=startRequest('POST','/api/conversations/1/attachments',file);
  assert.equal((await within(request('GET','/api/conversations'),'voice upload blocked inbox')).statusCode,200);
  assert.deepEqual(calls,['audio-upload']);release.resolve();
  const [voice,textResult,document]=await Promise.all([sending.done,text.done,attachment.done]);
  assert.equal(voice.statusCode,200);assert.equal(textResult.statusCode,200);assert.equal(document.statusCode,200);
  assert.deepEqual(calls,['audio-upload','audio','text','document-upload','document']);
  assert.ok(voice.body.id<textResult.body.id&&textResult.body.id<document.body.id);
  assert.equal(voice.body.delivery_pending,false);assert.equal(voice.body.message.metadata.audio_data,undefined);
  assert.equal(voice.body.message.metadata.media_available,true);assert.ok(JSON.stringify(voice.body).length<20000);
 }finally{release.resolve();await sending.done;globalThis.fetch=originalFetch;}
});

test('waiting attachments revalidate consent, service window and session before contacting provider',async()=>{
 const own=get('SELECT contact_id,customer_window_until FROM conversations WHERE id=1');
 const session=get('SELECT id,expires_at FROM sessions WHERE csrf_token=?',[auth.csrfToken]);
 for(const reason of ['consent','window','session']){
  const began=Promise.withResolvers(),release=Promise.withResolvers();let calls=0;
  globalThis.fetch=async(input,options)=>{
   assert.equal(new URL(input).hostname,'graph.facebook.com');
   calls++;assert.equal(JSON.parse(options.body).type,'text');began.resolve();await release.promise;
   return Response.json({messages:[{id:'wamid.before-revocation-'+reason}]});
  };
  const sending=startRequest('POST','/api/conversations/1/messages',{content:'Envio já autorizado '+reason});let waiting;
  try{
   await within(began.promise,'first text never started');
   waiting=startRequest('POST','/api/conversations/1/attachments',file);
   await within(request('GET','/api/conversations'),'could not read before revocation');
   if(reason==='consent')run("UPDATE contacts SET consent_status='revoked' WHERE id=?",[own.contact_id]);
   else if(reason==='window')run("UPDATE conversations SET customer_window_until='2000-01-01T00:00:00Z' WHERE id=1");
   else run("UPDATE sessions SET expires_at='2000-01-01T00:00:00Z' WHERE id=?",[session.id]);
   release.resolve();assert.equal((await sending.done).statusCode,200);
   const rejected=await waiting.done;assert.equal(rejected.statusCode,reason==='session'?401:400);assert.equal(calls,1);
  }finally{
   release.resolve();await sending.done;if(waiting)await waiting.done;
   run("UPDATE contacts SET consent_status='unknown' WHERE id=?",[own.contact_id]);
   run('UPDATE conversations SET customer_window_until=? WHERE id=1',[own.customer_window_until]);
   run('UPDATE sessions SET expires_at=? WHERE id=?',[session.expires_at,session.id]);
   globalThis.fetch=originalFetch;
  }
 }
});

test('CSRF, tenant, consent, service window and file validation reject before provider access',async()=>{
 globalThis.fetch=async()=>assert.fail('invalid request reached provider');
 try{
  assert.equal((await request('POST','/api/conversations/1/attachments',file,{'x-csrf-token':'wrong'})).statusCode,403);
  assert.equal((await request('POST','/api/conversations/1/attachments',file,{origin:'https://other.test'})).statusCode,403);
  const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Outro','attachment-foreign','active')").lastInsertRowid);
  const contact=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES (?,'Privado','+5511999999988')",[company]).lastInsertRowid);
  const conversation=Number(run('INSERT INTO conversations(contact_id) VALUES (?)',[contact]).lastInsertRowid);
  assert.equal((await request('POST',`/api/conversations/${conversation}/attachments`,file)).statusCode,404);
  assert.equal((await request('POST','/api/conversations/1/attachments',{...file,mime_type:'application/javascript'})).statusCode,400);
  const own=get('SELECT contact_id,customer_window_until FROM conversations WHERE id=1');
  run("UPDATE contacts SET consent_status='revoked' WHERE id=?",[own.contact_id]);
  assert.equal((await request('POST','/api/conversations/1/attachments',file)).statusCode,400);
  run("UPDATE contacts SET consent_status='unknown' WHERE id=?",[own.contact_id]);
  run("UPDATE conversations SET customer_window_until='2000-01-01T00:00:00Z' WHERE id=1");
  assert.equal((await request('POST','/api/conversations/1/attachments',file)).body.code,'WHATSAPP_WINDOW_CLOSED');
  run('UPDATE conversations SET customer_window_until=? WHERE id=1',[own.customer_window_until]);
 }finally{globalThis.fetch=originalFetch;}
});

test('HTTP success waits for durable attachment bytes and does not wait for lease cleanup',async()=>{
 const committing=Promise.withResolvers(),commit=Promise.withResolvers(),releasing=Promise.withResolvers(),released=Promise.withResolvers();
 const background=trackBackground();
 let uploadedBytes;
 globalThis.fetch=remoteFixture({put:async options=>{uploadedBytes=Buffer.from(options.body);committing.resolve();await commit.promise;},release:async()=>{releasing.resolve();await released.promise;}});
 const sending=startRequest('POST','/api/conversations/1/attachments',file);
 try{
  await within(committing.promise,'durable commit never started');assert.equal(sending.result.headersSent,false);
  commit.resolve();
  const result=await within(sending.ended,'confirmation waited for lease cleanup');
  assert.equal(result.statusCode,200);assert.equal(result.body.message.type,'document');
  await within(releasing.promise,'lease cleanup never started');
  assert.equal(background.tasks.length,1);assert.equal(background.tasks[0].settled,false);
  writeFileSync(join(directory,'committed.db'),uploadedBytes);
  const persisted=new DatabaseSync(join(directory,'committed.db'),{readOnly:true});
  try{const saved=persisted.prepare('SELECT * FROM messages WHERE id=?').get(result.body.id);assert.equal(saved.whatsapp_message_id,result.body.provider_message_id);assert.equal(JSON.parse(saved.metadata).attachment.data,`data:${file.mime_type};base64,${file.data_base64}`);}finally{persisted.close();}
  assert.match(result.headers['Server-Timing'],/message_commit/);
 }finally{commit.resolve();released.resolve();await sending.done;await Promise.all(background.tasks.map(task=>task.promise));background.restore();clearRemote();globalThis.fetch=originalFetch;}
 assert.equal(background.tasks[0].settled,true);
});

test('voice acknowledgement follows durable claim and acceptance while final lease cleanup continues',async()=>{
 const committing=Promise.withResolvers(),commit=Promise.withResolvers(),releasing=Promise.withResolvers(),released=Promise.withResolvers();
 const background=trackBackground();
 let commits=0,releases=0,uploadedBytes;
 globalThis.fetch=remoteFixture({messageId:'wamid.audio-durable',put:async options=>{commits++;uploadedBytes=Buffer.from(options.body);if(commits===2){committing.resolve();await commit.promise;}},release:async()=>{if(++releases===2){releasing.resolve();await released.promise;}}});
 const sending=startRequest('POST','/api/conversations/1/audio',{data_base64:readFileSync(new URL('./fixtures/voice.ogg',import.meta.url)).toString('base64'),mime_type:'audio/ogg',voice_note:true,client_request_id:'durable-voice-fixture-0001'});
 try{
  await within(committing.promise,'final voice commit never started');assert.equal(sending.result.headersSent,false);
  commit.resolve();const result=await within(sending.ended,'voice acknowledgement waited for final lease cleanup');
  assert.equal(result.statusCode,200);assert.equal(result.body.delivery_pending,false);assert.equal(result.body.message.whatsapp_message_id,'wamid.audio-durable');
  assert.equal(result.body.message.metadata.audio_data,undefined);assert.equal(result.body.message.metadata.media_available,true);
  await within(releasing.promise,'final voice lease release never started');
  assert.equal(background.tasks.length,1);assert.equal(background.tasks[0].settled,false);
  writeFileSync(join(directory,'voice-committed.db'),uploadedBytes);
  const persisted=new DatabaseSync(join(directory,'voice-committed.db'),{readOnly:true});
  try{const saved=persisted.prepare('SELECT * FROM messages WHERE id=?').get(result.body.id);assert.equal(saved.whatsapp_message_id,'wamid.audio-durable');assert.equal(saved.status,'sent');assert.ok(JSON.parse(saved.metadata).audio_data);}finally{persisted.close();}
  assert.equal(commits,2);assert.equal(releases,2);
 }finally{commit.resolve();released.resolve();await sending.done;await Promise.all(background.tasks.map(task=>task.promise));background.restore();clearRemote();globalThis.fetch=originalFetch;}
 assert.equal(background.tasks[0].settled,true);
});

test('text acknowledgement retains its Vercel invocation through final lease cleanup',async()=>{
 const committing=Promise.withResolvers(),commit=Promise.withResolvers(),releasing=Promise.withResolvers(),released=Promise.withResolvers(),background=trackBackground();
 globalThis.fetch=remoteFixture({messageId:'wamid.text-lifecycle',put:async()=>{committing.resolve();await commit.promise;},release:async()=>{releasing.resolve();await released.promise;}});
 const sending=startRequest('POST','/api/conversations/1/messages',{content:'Fixture lifecycle de texto'});
 try{
  await within(committing.promise,'text commit never started');assert.equal(sending.result.headersSent,false);
  commit.resolve();const result=await within(sending.ended,'text acknowledgement waited for lease cleanup');
  assert.equal(result.statusCode,200);assert.equal(result.body.message.whatsapp_message_id,'wamid.text-lifecycle');
  await within(releasing.promise,'text lease cleanup never started');
  assert.ok(background.tasks.length>=1);assert.ok(background.tasks.some(task=>!task.settled),'Vercel must retain the snapshot writer until final lease cleanup completes');
 }finally{commit.resolve();released.resolve();await sending.done;await Promise.all(background.tasks.map(task=>task.promise));background.restore();clearRemote();globalThis.fetch=originalFetch;}
 assert.ok(background.tasks.every(task=>task.settled));
});

test('provider and persistence failures do not acknowledge success or retry a provider send',async()=>{
 let providers=0;
 globalThis.fetch=async()=>{providers++;return Response.json({error:{message:'Upload indisponível'}},{status:400});};
 const before=get('SELECT COUNT(*) n FROM messages').n;
 assert.equal((await request('POST','/api/conversations/1/attachments',file)).statusCode,503);
 assert.equal(providers,1);assert.equal(get('SELECT COUNT(*) n FROM messages').n,before);
 const remote=remoteFixture();providers=0;
 globalThis.fetch=async(input,options)=>{
  if(new URL(input).hostname==='graph.facebook.com'){providers++;return Response.json(String(input).endsWith('/media')?{id:'commit-failure-upload'}:{messages:[{id:'wamid.attachment-commit-failure'}]});}
  if(options?.method==='PUT')return Response.json({error:'Fixture storage denied'},{status:403});
  return remote(input,options);
 };
 try{const result=await request('POST','/api/conversations/1/attachments',file);assert.equal(result.statusCode,503);assert.equal(result.body.message,undefined);assert.equal(providers,2);}finally{clearRemote();globalThis.fetch=originalFetch;}
});

test('attachment progress acknowledges provider acceptance before slow history persistence',async()=>{
 const committing=Promise.withResolvers(),allowCommit=Promise.withResolvers();
 const remote=remoteFixture({put:async()=>{committing.resolve();await allowCommit.promise;},messageId:'wamid.attachment-progress'});globalThis.fetch=remote;
 const sending=startRequest('POST','/api/conversations/1/attachments',file,{accept:'application/x-ndjson'});
 try{
  await within(committing.promise,'history persistence did not begin');
  assert.equal(sending.result.headersSent,true);assert.deepEqual(sending.result.chunks.map(s=>JSON.parse(s).type),['provider_accepted']);assert.equal(sending.result.body,undefined);
  allowCommit.resolve();const result=await sending.done;assert.equal(result.statusCode,200);assert.equal(result.body.provider_message_id,'wamid.attachment-progress');assert.ok(get('SELECT id FROM messages WHERE whatsapp_message_id=?',['wamid.attachment-progress']));
 }finally{allowCommit.resolve();await sending.done;clearRemote();globalThis.fetch=originalFetch;}
});
