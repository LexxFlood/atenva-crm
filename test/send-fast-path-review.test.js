import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';

const directory=mkdtempSync(join(tmpdir(),'send-fast-review-'));
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
Object.assign(process.env,{DATABASE_PATH:join(directory,'test.db'),VERCEL:'1',NODE_ENV:'test',ADMIN_EMAIL:'fast-review@example.test',ADMIN_PASSWORD:'FastReview!2026',WHATSAPP_SIMULATE:'false'});
const database=await import('../src/db.js');
const {databasePath,closeDatabase,run,get}=database;
const {seed}=await import('../src/seed.js');seed();
const {ensureAdminCredentials,login}=await import('../src/auth.js');ensureAdminCredentials();
const fixtureCompany=get('SELECT p.id,p.slug FROM conversations c JOIN contacts ct ON ct.id=c.contact_id JOIN company_profiles p ON p.id=ct.company_id WHERE c.id=1');
assert.ok(fixtureCompany?.slug,'The seeded conversation must belong to an explicit test company');
const auth=login({email:process.env.ADMIN_EMAIL,password:process.env.ADMIN_PASSWORD,companySlug:fixtureCompany.slug});
assert.equal(auth.user.companyId,fixtureCompany.id,'Send regressions must authenticate in the conversation company, not the platform');
const foreignCompany=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Fast review foreign','fast-review-foreign','active')").lastInsertRowid);
const foreignContact=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES (?,'Outro contato','+5511998887766')",[foreignCompany]).lastInsertRowid);
const foreignConversation=Number(run('INSERT INTO conversations(contact_id) VALUES (?)',[foreignContact]).lastInsertRowid);
run('UPDATE conversations SET customer_window_until=?',[new Date(Date.now()+86400000).toISOString()]);
const {saveMetaConfig,testMetaConnection}=await import('../src/integrations.js');
const originalFetch=globalThis.fetch;
globalThis.fetch=async()=>Response.json({success:true,display_phone_number:'+5511999990000'});
for(const [companyId,phone,token]of [[1,'710001','review-company-one'],[foreignCompany,'710002','review-company-other']]){
 saveMetaConfig({phone_number_id:phone,business_account_id:'720000'+companyId,access_token:token,app_secret:'fixture-secret',verify_token:'fixture-verify'},companyId);
 await testMetaConnection(companyId);
}
globalThis.fetch=originalFetch;
const {default:handler}=await import('../server.js');
const attachment={mime_type:'application/pdf',filename:'fixture.pdf',caption:'Documento de revisão',data_base64:Buffer.from('%PDF-1.4 isolated review fixture').toString('base64')};
const audio={mime_type:'audio/ogg',voice_note:true,data_base64:readFileSync(new URL('./fixtures/voice.ogg',import.meta.url)).toString('base64'),client_request_id:'fast-review-audio-000001'};

function request(method,path,body,headers={}){
 const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);
 Object.assign(req,{method,url:path,headers:{host:'atenva.test',origin:'https://atenva.test','x-forwarded-proto':'https',cookie:auth.cookie.split(';')[0],'x-csrf-token':auth.csrfToken,...headers},socket:{remoteAddress:'send-fast-review'}});
 const result={statusCode:200,headersSent:false,headers:{}};
 const response={get headersSent(){return result.headersSent;},get statusCode(){return result.statusCode;},setHeader(name,value){result.headers[name]=value;},getHeader(name){return result.headers[name];},writeHead(status,values){result.statusCode=status;result.headersSent=true;Object.assign(result.headers,values);},end(bytes){result.body=JSON.parse(bytes);}};
 return handler(req,response).then(()=>result);
}
async function within(promise,label){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label)),1500);})]);}finally{clearTimeout(timer);}}
function clearRemote(){delete process.env.ORACLE_SNAPSHOT_URL;delete process.env.ORACLE_SNAPSHOT_KEY;}
let providerSequence=0;
function providerFixture(onText=async()=>{}){
 let upload;
 return async(input,options={})=>{
  const url=new URL(input);assert.equal(url.hostname,'graph.facebook.com','the test must never contact a real provider');
  if(url.pathname.endsWith('/media')){upload=options.body.get('file');return Response.json({id:'review-upload'});}
  if(url.pathname.endsWith('/review-upload'))return Response.json({mime_type:upload.type,file_size:upload.size});
  const payload=JSON.parse(options.body);await onText(payload,options,url);
  return Response.json({messages:[{id:'wamid.fast-review-'+ ++providerSequence}]});
 };
}
function snapshotFixture(label){
 database.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
 let bytes=readFileSync(databasePath),version=0,etag=`"review-${label}-0"`,gets=0,puts=0,activeLeases=0,providerCalls=0;
 Object.assign(process.env,{ORACLE_SNAPSHOT_URL:'http://127.0.0.1:43210/snapshot',ORACLE_SNAPSHOT_KEY:'fixture-only-review-snapshot-key'});
 const provider=providerFixture(async()=>{providerCalls++;assert.equal(activeLeases,0,'provider delivery must occur after releasing the SQLite/snapshot write reservation');});
 const fetch=async(input,options={})=>{
  const url=new URL(input),action=url.searchParams.get('action');
  if(url.hostname==='graph.facebook.com'){assert.equal(activeLeases,0,'media upload must not hold a snapshot lease');return provider(input,options);}
  assert.equal(url.hostname,'127.0.0.1','unexpected network access');
  if(action==='acquire'){activeLeases++;return Response.json({lease:'review-lease-'+version});}
  if(action==='release'){activeLeases--;return Response.json({released:true});}
  if(options.method==='PUT'){puts++;bytes=Buffer.from(options.body);etag=`"review-${label}-${++version}"`;return Response.json({version},{headers:{etag}});}
  gets++;return options.headers?.['If-None-Match']===etag?new Response(null,{status:304,headers:{etag}}):new Response(bytes,{headers:{etag}});
 };
 return {fetch,get gets(){return gets;},get puts(){return puts;},get activeLeases(){return activeLeases;},get providerCalls(){return providerCalls;}};
}
after(()=>{clearRemote();globalThis.fetch=originalFetch;closeDatabase();rmSync(directory,{recursive:true,force:true});});

test('idle sends use one preparation snapshot read and keep every durable commit phase',async()=>{
 for(const [kind,body,expectedReads,expectedWrites]of [['messages',{content:'Texto idle'},2,1],['attachments',attachment,2,1],['audio',audio,3,2]]){
  const remote=snapshotFixture(kind);globalThis.fetch=remote.fetch;
  try{
   const result=await request('POST',`/api/conversations/1/${kind}`,body);
   assert.equal(result.statusCode,200,JSON.stringify(result.body));assert.equal(result.body.message.status,'sent');assert.equal(remote.gets,expectedReads,kind+' has no redundant auth-only preparation read');assert.equal(remote.puts,expectedWrites,kind+' retains its durable claim/acceptance writes');assert.equal(remote.activeLeases,0);assert.equal(remote.providerCalls,1);assert.equal(get('SELECT whatsapp_message_id FROM messages WHERE id=?',[result.body.id]).whatsapp_message_id,result.body.provider_message_id);
  }finally{clearRemote();globalThis.fetch=originalFetch;}
 }
});

test('idle preparation errors never reserve or poison the next send position',async()=>{
 for(const [kind,body]of [['messages',{content:''}],['attachments',{...attachment,mime_type:'application/javascript'}],['audio',{...audio,client_request_id:'invalid'}]]){
  const remote=snapshotFixture('invalid-'+kind);globalThis.fetch=remote.fetch;
  try{
   const invalid=await within(request('POST',`/api/conversations/1/${kind}`,body),'invalid preparation hung');assert.equal(invalid.statusCode,400);assert.equal(remote.providerCalls,0);assert.equal(remote.puts,0);assert.equal(remote.gets,1);
   const result=await within(request('POST','/api/conversations/1/messages',{content:'Depois da validação '+kind}),'invalid preparation poisoned the send queue');
   assert.equal(result.statusCode,200);assert.equal(remote.providerCalls,1);assert.equal(remote.gets,3,'the next idle send must still use only two reads');assert.equal(remote.puts,1);assert.equal(remote.activeLeases,0);
  }finally{clearRemote();globalThis.fetch=originalFetch;}
 }
});

test('a queued validation failure frees its successor and preserves provider order',async()=>{
 const began=Promise.withResolvers(),release=Promise.withResolvers(),calls=[];
 globalThis.fetch=providerFixture(async payload=>{calls.push(payload.text.body);if(calls.length===1){began.resolve();await release.promise;}});
 const first=request('POST','/api/conversations/1/messages',{content:'Primeira válida'});let bad,last;
 try{
  await within(began.promise,'first provider send did not start');
  bad=request('POST','/api/conversations/1/messages',{content:''});last=request('POST','/api/conversations/1/messages',{content:'Última válida'});
  assert.equal((await within(request('GET','/api/conversations'),'queued validation held the SQLite read queue')).statusCode,200);assert.deepEqual(calls,['Primeira válida']);
  release.resolve();const [one,rejected,three]=await within(Promise.all([first,bad,last]),'failed queued preparation blocked its successor');assert.equal(one.statusCode,200);assert.equal(rejected.statusCode,400);assert.equal(three.statusCode,200);assert.deepEqual(calls,['Primeira válida','Última válida']);assert.ok(one.body.id<three.body.id);assert.equal(get('SELECT COUNT(*) n FROM messages WHERE content=?',['Última válida']).n,1);
 }finally{release.resolve();await Promise.allSettled([first,bad,last].filter(Boolean));globalThis.fetch=originalFetch;}
});

test('an idle provider failure frees the conversation queue for a later successful request',async()=>{
 let calls=0;const good=providerFixture();globalThis.fetch=async(input,options)=>{calls++;return calls===1?Response.json({error:{message:'Fixture provider rejection'}},{status:400}):good(input,options);};
 try{
  const failed=await within(request('POST','/api/conversations/1/messages',{content:'Provider rejeita'}),'provider error did not finish');assert.equal(failed.statusCode,503);assert.equal(failed.body.message,undefined);
  const accepted=await within(request('POST','/api/conversations/1/messages',{content:'Provider recuperado'}),'provider failure poisoned the queue');assert.equal(accepted.statusCode,200);assert.equal(calls,2);assert.equal(get('SELECT COUNT(*) n FROM messages WHERE content=?',['Provider rejeita']).n,0);
 }finally{globalThis.fetch=originalFetch;}
});

test('a slow provider leaves reads and other conversation/company send queues independent',async()=>{
 const began=Promise.withResolvers(),release=Promise.withResolvers(),calls=[];
 globalThis.fetch=providerFixture(async(payload,options,url)=>{
  calls.push({content:payload.text.body,token:options.headers.Authorization,phone:url.pathname.split('/').at(-2)});
  if(payload.text.body==='Primeiro bloqueado'){began.resolve();await release.promise;}
 });
 const first=request('POST','/api/conversations/1/messages',{content:'Primeiro bloqueado'});let otherConversation,otherCompany;
 try{
  await within(began.promise,'blocking provider request did not start');
  otherConversation=request('POST','/api/conversations/2/messages',{content:'Outra conversa'});
  otherCompany=request('POST',`/api/conversations/${foreignConversation}/messages`,{content:'Outra empresa'},{'x-atenva-company':'fast-review-foreign'});
  const [read,own,foreign]=await within(Promise.all([request('GET','/api/conversations'),otherConversation,otherCompany]),'provider held a global SQLite or send reservation');
  assert.equal(read.statusCode,200);assert.equal(own.statusCode,200,JSON.stringify(own.body));assert.equal(foreign.statusCode,200,JSON.stringify(foreign.body));
  assert.equal(calls.find(call=>call.content==='Outra conversa').token,'Bearer review-company-one');assert.equal(calls.find(call=>call.content==='Outra empresa').token,'Bearer review-company-other');assert.equal(calls.find(call=>call.content==='Outra empresa').phone,'710002');
  const foreignMessage=get('SELECT m.conversation_id,ct.company_id FROM messages m JOIN conversations c ON c.id=m.conversation_id JOIN contacts ct ON ct.id=c.contact_id WHERE m.id=?',[foreign.body.id]);assert.equal(foreignMessage.conversation_id,foreignConversation);assert.equal(foreignMessage.company_id,foreignCompany);
  release.resolve();assert.equal((await first).statusCode,200);
 }finally{release.resolve();await Promise.allSettled([first,otherConversation,otherCompany].filter(Boolean));globalThis.fetch=originalFetch;}
});
