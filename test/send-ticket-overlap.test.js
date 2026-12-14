import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';

const directory=mkdtempSync(join(tmpdir(),'send-ticket-overlap-'));
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY'])delete process.env[key];
Object.assign(process.env,{DATABASE_PATH:join(directory,'db'),VERCEL:'1',NODE_ENV:'test',ADMIN_EMAIL:'ticket@example.test',ADMIN_PASSWORD:'TicketFixture!2026',WHATSAPP_SIMULATE:'false'});
const database=await import('../src/db.js');const {run,get,databasePath,closeDatabase}=database;
const {seed}=await import('../src/seed.js');seed();const {ensureAdminCredentials,login}=await import('../src/auth.js');ensureAdminCredentials();
const fixtureCompany=get('SELECT p.id,p.slug FROM conversations c JOIN contacts ct ON ct.id=c.contact_id JOIN company_profiles p ON p.id=ct.company_id WHERE c.id=1');
assert.ok(fixtureCompany?.slug,'The seeded conversation must belong to an explicit test company');
const auth=login({email:process.env.ADMIN_EMAIL,password:process.env.ADMIN_PASSWORD,companySlug:fixtureCompany.slug});
assert.equal(auth.user.companyId,fixtureCompany.id,'Send regressions must authenticate in the conversation company, not the platform');run('UPDATE conversations SET customer_window_until=?',[new Date(Date.now()+86400000).toISOString()]);
const {saveMetaConfig,testMetaConnection}=await import('../src/integrations.js');saveMetaConfig({phone_number_id:'7654321',business_account_id:'1234567',access_token:'ticket-fixture-key',app_secret:'fixture-secret',verify_token:'fixture-verify'});
const fetchBefore=globalThis.fetch;globalThis.fetch=async()=>Response.json({success:true,display_phone_number:'+5561999990001'});await testMetaConnection();
const {default:handler}=await import('../server.js');
const file={mime_type:'application/pdf',data_base64:Buffer.from('%PDF-1.4 fixture').toString('base64'),filename:'fixture.pdf'};
function request(path,body,method='POST'){
 const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);Object.assign(req,{method,url:path,headers:{host:'ticket.test',origin:'https://ticket.test',cookie:auth.cookie.split(';')[0],'x-csrf-token':auth.csrfToken},socket:{remoteAddress:'ticket-fixture'}});
 const result={headersSent:false},ended=Promise.withResolvers();const response={get headersSent(){return result.headersSent;},writeHead(status){result.status=status;result.headersSent=true;},end(bytes){result.body=JSON.parse(bytes);ended.resolve(result);}};
 return{result,ended:ended.promise,done:handler(req,response).then(()=>result)};
}
async function within(promise,label){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label)),1500);})]);}finally{clearTimeout(timer);}}
async function registeredWaiters(){await new Promise(resolve=>setImmediate(resolve));assert.equal((await request('/api/users?scope=team',null,'GET').done).status,200);}
function snapshotFixture(name,kind,{failPut=false,batchNext=false}={}){
 database.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();let bytes=readFileSync(databasePath),etag=`"${name}-initial"`,version=1,uploaded;
 const state={acquires:0,puts:0,releases:0,providers:[],snapshot:()=>bytes,firstProvider:Promise.withResolvers(),allowProvider:Promise.withResolvers(),secondProvider:Promise.withResolvers(),thirdProvider:Promise.withResolvers(),nextAcquire:Promise.withResolvers(),allowNextAcquire:Promise.withResolvers(),releasing:Promise.withResolvers(),allowRelease:Promise.withResolvers()};
 Object.assign(process.env,{ORACLE_SNAPSHOT_URL:'https://snapshot.invalid/ticket',ORACLE_SNAPSHOT_KEY:'isolated-ticket-fixture-key-not-secret'});
 globalThis.fetch=async(input,options={})=>{
  const url=new URL(input),action=url.searchParams.get('action');
  if(url.hostname==='graph.facebook.com'){
   if(url.pathname.endsWith('/media')){uploaded=options.body.get('file');return Response.json({id:'fixture-upload'});}
   if(url.pathname.endsWith('/fixture-upload'))return Response.json({mime_type:uploaded.type,file_size:uploaded.size});
   const body=JSON.parse(options.body),label=body.type==='text'&&body.text.body.startsWith('Second')?'second':body.type==='text'&&body.text.body.startsWith('Third')?'third':'first';
   state.providers.push(label);
   if(label==='first'){state.firstProvider.resolve();await state.allowProvider.promise;}
   if(label==='second')state.secondProvider.resolve();
   if(label==='third')state.thirdProvider.resolve();
   return Response.json({messages:[{id:`wamid.${name}-${label}`}]});
  }
  assert.equal(url.hostname,'snapshot.invalid');
  if(action==='acquire'){state.acquires++;if(batchNext&&state.acquires===(kind==='audio'?3:2)){state.nextAcquire.resolve();await state.allowNextAcquire.promise;}return Response.json({lease:`fixture-lease-${state.acquires}`});}
  if(action==='release'){state.releases++;if(state.releases===(kind==='audio'?2:1)){state.releasing.resolve();await state.allowRelease.promise;}return Response.json({released:true});}
  if(options.method==='PUT'){state.puts++;if(failPut&&state.puts===1)return Response.json({error:'Fixture storage refused'},{status:403});bytes=Buffer.from(options.body);etag=`"${name}-${++version}"`;return Response.json({version},{headers:{etag}});}
  if(options.headers?.['If-None-Match']===etag)return new Response(null,{status:304,headers:{etag}});
  return new Response(bytes,{headers:{etag}});
 };
 return state;
}
function cleanup(){delete process.env.ORACLE_SNAPSHOT_URL;delete process.env.ORACLE_SNAPSHOT_KEY;globalThis.fetch=fetchBefore;}
after(()=>{cleanup();closeDatabase();rmSync(directory,{recursive:true,force:true});});

for(const kind of ['text','attachment','audio'])test(`${kind}: accepted providers overlap lease cleanup while durable acknowledgements and commits stay ordered`,async()=>{
 const state=snapshotFixture('overlap-'+kind,kind,{batchNext:true}),firstBody=kind==='text'?{content:'First'}:kind==='attachment'?file:{mime_type:'audio/ogg',data_base64:readFileSync(new URL('./fixtures/voice.ogg',import.meta.url)).toString('base64'),voice_note:true,client_request_id:'overlap-audio-fixture-0001'};
 const first=request('/api/conversations/1/'+({text:'messages',attachment:'attachments',audio:'audio'})[kind],firstBody);let second,third;
 try{
  await within(state.firstProvider.promise,'first provider did not start');
  second=request('/api/conversations/1/messages',{content:'Second'});third=request('/api/conversations/1/messages',{content:'Third'});await registeredWaiters();
  assert.deepEqual(state.providers,['first']);state.allowProvider.resolve();
  assert.equal((await within(first.ended,'first message was not acknowledged')).status,200);await within(state.releasing.promise,'first final release did not start');
  await within(state.secondProvider.promise,'second provider waited unnecessarily for prior release');
  const firstWrites=kind==='audio'?2:1;assert.equal(state.puts,firstWrites);assert.equal(state.acquires,firstWrites);assert.equal(second.result.headersSent,false);assert.deepEqual(state.providers,['first','second']);
  state.allowRelease.resolve();await within(Promise.all([state.nextAcquire.promise,state.thirdProvider.promise]),'queued text sends did not reach the pending reservation');await registeredWaiters();
  assert.equal(second.result.headersSent,false);assert.equal(third.result.headersSent,false);state.allowNextAcquire.resolve();
  const results=await Promise.all([first.done,second.done,third.done]);assert.ok(results.every(item=>item.status===200));assert.deepEqual(state.providers,['first','second','third']);
  assert.ok(results[0].body.id<results[1].body.id&&results[1].body.id<results[2].body.id);assert.equal(state.acquires,firstWrites+1);assert.equal(state.puts,firstWrites+1);
  // The two accepted text sends share one reservation and durable snapshot.
  const snapshotPath=join(directory,`committed-${kind}.db`);writeFileSync(snapshotPath,state.snapshot());const persisted=new DatabaseSync(snapshotPath,{readOnly:true});
  try{for(const result of results){assert.equal(get('SELECT whatsapp_message_id FROM messages WHERE id=?',[result.body.id]).whatsapp_message_id,result.body.provider_message_id);assert.equal(persisted.prepare('SELECT COUNT(*) AS n FROM messages WHERE whatsapp_message_id=?').get(result.body.provider_message_id).n,1);assert.equal(persisted.prepare('SELECT whatsapp_message_id FROM messages WHERE id=?').get(result.body.id).whatsapp_message_id,result.body.provider_message_id);}}finally{persisted.close();}
 }finally{state.allowProvider.resolve();state.allowRelease.resolve();state.allowNextAcquire.resolve();await Promise.allSettled([first.done,second?.done,third?.done].filter(Boolean));cleanup();}
});

test('accepted text releases the next provider but failed durability never acknowledges history success',async()=>{
 const state=snapshotFixture('failed-durability','text',{failPut:true}),first=request('/api/conversations/1/messages',{content:'First'});let second;
 try{
  await within(state.firstProvider.promise,'first provider did not start');second=request('/api/conversations/1/messages',{content:'Second'});await registeredWaiters();state.allowProvider.resolve();
  await within(state.releasing.promise,'failed commit cleanup did not start');await registeredWaiters();
  assert.equal(first.result.headersSent,false);assert.equal(second.result.headersSent,false);assert.deepEqual(state.providers,['first','second']);
  state.allowRelease.resolve();assert.equal((await first.done).status,503);assert.equal((await second.done).status,200);assert.deepEqual(state.providers,['first','second']);
  assert.equal(get("SELECT COUNT(*) n FROM messages WHERE whatsapp_message_id='wamid.failed-durability-first'").n,0);
 }finally{state.allowProvider.resolve();state.allowRelease.resolve();await Promise.allSettled([first.done,second?.done].filter(Boolean));cleanup();}
});

test('an ambiguous provider result is not retried or acknowledged and does not release a still-pending attempt',async()=>{
 const state=snapshotFixture('ambiguous-provider','text'),provider=globalThis.fetch;
 globalThis.fetch=async(input,options)=>{
  if(new URL(input).hostname==='graph.facebook.com'&&JSON.parse(options.body).text?.body.startsWith('First')){
   state.providers.push('first');state.firstProvider.resolve();await state.allowProvider.promise;throw TypeError('Fixture connection interrupted');
  }
  return provider(input,options);
 };
 const first=request('/api/conversations/1/messages',{content:'First'});let second;
 try{
  await within(state.firstProvider.promise,'first provider did not start');second=request('/api/conversations/1/messages',{content:'Second'});await registeredWaiters();
  assert.deepEqual(state.providers,['first']);assert.equal(state.puts,0);assert.equal(state.acquires,0);assert.equal(second.result.headersSent,false);
  state.allowRelease.resolve();state.allowProvider.resolve();
  const failed=await first.done;assert.equal(failed.status,503);assert.equal(failed.body.code,'DELIVERY_UNKNOWN');assert.equal((await second.done).status,200);
  assert.deepEqual(state.providers,['first','second']);assert.equal(state.puts,1);assert.equal(state.acquires,1);
  assert.equal(get("SELECT COUNT(*) n FROM messages WHERE whatsapp_message_id='wamid.ambiguous-provider-first'").n,0);
 }finally{state.allowProvider.resolve();state.allowRelease.resolve();await Promise.allSettled([first.done,second?.done].filter(Boolean));cleanup();}
});
