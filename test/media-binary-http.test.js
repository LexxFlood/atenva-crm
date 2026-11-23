import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable,Writable} from 'node:stream';
const folder=mkdtempSync(join(tmpdir(),'atenva-binary-http-'));
Object.assign(process.env,{DATABASE_PATH:join(folder,'test.db'),NODE_ENV:'test',VERCEL:'1',SESSION_SECRET:'binary-http-test',ADMIN_EMAIL:'binary-admin@example.test',ADMIN_PASSWORD:'Fixture123!'});
const {default:handler}=await import('../server.js');
const {db,run,get}=await import('../src/db.js');
const {login,hashPassword}=await import('../src/auth.js');
const {saveMetaConfig,testMetaConnection}=await import('../src/integrations.js');
const {messageForClient,routeApi}=await import('../src/api.js');
function tenant(slug){return Number(run("INSERT INTO company_profiles(name,slug,status) VALUES (?,?,'active')",[slug,slug]).lastInsertRowid);}
const own=tenant('binary-own'),other=tenant('binary-other');
saveMetaConfig({access_token:'fixture-binary-token',phone_number_id:'883311',business_account_id:'778822',app_secret:'fixture-secret'},own);
const contact=Number(run("INSERT INTO contacts(company_id,phone,name) VALUES (?,'+5561999990022','Media')",[own]).lastInsertRowid);
const conversation=Number(run("INSERT INTO conversations(contact_id,mode) VALUES (?,'human')",[contact]).lastInsertRowid);
const video=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,metadata) VALUES (?,'inbound','contact','video','[video]',?)",[conversation,JSON.stringify({provider:'meta',phone_number_id:'883311',media:{type:'video',id:'881122',mime_type:'video/mp4'}})]).lastInsertRowid);
const user=Number(run("INSERT INTO users(name,email,password_hash,role,is_active,is_master,active_company_id) VALUES ('Agent','binary-agent@example.test',?,'agent',1,0,?)",[hashPassword('Agent123!'),own]).lastInsertRowid);
run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (?,?,'agent',1)",[own,user]);
const session=login({email:'binary-agent@example.test',password:'Agent123!',companySlug:'binary-own',ip:'test',userAgent:'test'}),cookie=session.cookie.split(';')[0];
const path=`/api/conversations/${conversation}/messages/${video}/media?binary=1&company=binary-own`;
async function request(url=path,headers={},method='GET',body=null){
 const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);Object.assign(req,{method,url,headers:{host:'atenva.test',...headers},socket:{remoteAddress:'test'}});
 const chunks=[];const response=new Writable({write(chunk,encoding,next){chunks.push(Buffer.from(chunk));next();}});response.headersSent=false;response.writeHead=(status,headers)=>{response.statusCode=status;response.headers=headers;response.headersSent=true;};await handler(req,response);return {status:response.statusCode,headers:response.headers,body:Buffer.concat(chunks)};
}
test('binary media is scoped to signed-in company membership, supports >3 MB and HTTP revalidation',async()=>{
 const original=globalThis.fetch;let metadataCalls=0,fileCalls=0;const bytes=Buffer.alloc(5*1024*1024,7);
 globalThis.fetch=async(url,options)=>{assert.equal(options.headers.Authorization,'Bearer fixture-binary-token');assert.equal(options.redirect,'error');if(String(url).includes('graph.facebook.com')){metadataCalls++;return Response.json({url:'https://lookaside.fbsbx.com/media/binary',file_size:bytes.length});}fileCalls++;return new Response(bytes,{headers:{'content-type':'video/mp4','content-length':String(bytes.length)}});};
 try{
  assert.equal((await request()).status,401);
  assert.equal((await request(path.replace('binary-own','binary-other'),{cookie})).status,403);
  assert.equal((await request(path.replace(`/messages/${video}`,`/messages/${video+999}`),{cookie})).status,404);
  assert.equal(metadataCalls,0);assert.equal(fileCalls,0);
  const result=await request(path,{cookie});assert.equal(result.status,200);assert.equal(result.body.length,bytes.length);assert.match(result.headers['Cache-Control'],/^private/);assert.equal(result.headers.Vary,'Cookie');assert.ok(!JSON.stringify(result.headers).includes('fixture-binary-token'));
  const cached=await request(path,{cookie,'if-none-match':result.headers.ETag});assert.equal(cached.status,304);assert.equal(fileCalls,1);
  const partial=await request(path,{cookie,range:'bytes=100-1099'});assert.equal(partial.status,206);assert.equal(partial.body.length,1000);assert.equal(metadataCalls,1);
  assert.equal((await request(path,{cookie,range:'bytes=0-3,10-12'})).status,416);
  assert.equal((await request(path,{cookie,'sec-fetch-site':'cross-site'})).status,403);
  const head=await request(path,{cookie},'HEAD');assert.equal(head.status,200);assert.equal(head.body.length,0);
 }finally{globalThis.fetch=original;}
});
test('history excludes inline bytes and unchanged inbox lists do not repeat their payload',async()=>{
 const data='data:image/jpeg;base64,'+Buffer.alloc(1024*1024).toString('base64');
 const compact=messageForClient({id:9,type:'image',metadata:JSON.stringify({attachment:{type:'image',data,filename:'foto.jpg'}})});assert.ok(JSON.stringify(compact).length<400);assert.equal(compact.metadata.media.type,'image');assert.equal(compact.metadata.attachment.data,undefined);
 run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,metadata) VALUES (?,'outbound','human','image','foto',?)",[conversation,JSON.stringify({attachment:{type:'image',data,filename:'foto.jpg'}})]);
 const ctx={user:{id:user,role:'agent',companyId:own}};
 const boot=await routeApi({method:'GET',headers:{}},null,new URL('https://test/api/inbox/bootstrap?open_first=1'),{},ctx);assert.ok(JSON.stringify(boot).length<20000);assert.equal(boot.conversation.messages.at(-1).metadata.media_available,true);
 const result=await routeApi({method:'GET',headers:{}},null,new URL(`https://test/api/inbox/updates?list_version=${boot.list_version}&conversation_id=${conversation}&after_id=99999`),{},ctx);assert.equal(result.conversations,null);assert.equal(result.messages.length,0);
});
test('already parsed media metadata is sanitized without parsing again or mutating its source',()=>{
 const metadata=Object.freeze({audio_data:'data:audio/ogg;base64,T2dnUw==',attachment:Object.freeze({type:'document',mime_type:'application/pdf',filename:'fixture.pdf',caption:'Documento',data:'data:application/pdf;base64,JVBERi0='}),media:Object.freeze({id:'provider-media-id',filename:'provider-filename.pdf'}),audio_delivery:Object.freeze({state:'accepted'})});
 const source=Object.freeze({id:987,type:'audio',metadata}),before=JSON.stringify(source),parse=JSON.parse;
 let compact;
 JSON.parse=()=>assert.fail('object metadata must not be parsed again');
 try{compact=messageForClient(source);}finally{JSON.parse=parse;}
 assert.equal(JSON.stringify(source),before);
 assert.notEqual(compact.metadata,metadata);assert.notEqual(compact.metadata.attachment,metadata.attachment);assert.notEqual(compact.metadata.media,metadata.media);
 assert.equal(compact.metadata.audio_data,undefined);assert.equal(compact.metadata.attachment.data,undefined);assert.equal(compact.metadata.media_available,true);
 assert.equal(compact.metadata.media.id,'provider-media-id');assert.equal(compact.metadata.media.filename,'provider-filename.pdf');assert.equal(compact.metadata.media.caption,'Documento');
 assert.deepEqual(compact,messageForClient({...source,metadata:JSON.stringify(metadata)}));
});
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});

test('HTTP attachment upload above the old body limit succeeds with tenant and CSRF checks',async()=>{
 const {MAX_CHAT_UPLOAD_BYTES}=await import('../public/assets/chat-upload-policy.js');
 const bytes=Buffer.alloc(MAX_CHAT_UPLOAD_BYTES,65);bytes.write('%PDF-1.4');
 const body={mime_type:'application/pdf',data_base64:bytes.toString('base64'),filename:'fixture.pdf'};
 const endpoint=`/api/conversations/${conversation}/attachments`,original=globalThis.fetch;let uploaded=0,sent=0;
 run('UPDATE conversations SET customer_window_until=? WHERE id=?',[new Date(Date.now()+86400000).toISOString(),conversation]);
 globalThis.fetch=async()=>Response.json({display_phone_number:'+5561888888888',verified_name:'Fixture',success:true});await testMetaConnection(own);
 globalThis.fetch=async(url,options)=>{assert.ok(String(url).startsWith('https://graph.facebook.com/'));if(String(url).endsWith('/media')){uploaded++;assert.equal(options.body.get('file').size,MAX_CHAT_UPLOAD_BYTES);return Response.json({id:'123456789'});}sent++;return Response.json({messages:[{id:'wamid.fixture-3mb-upload'}]});};
 try{
  assert.equal((await request(endpoint,{cookie},'POST',body)).status,403);assert.equal(uploaded,0);
  const result=await request(endpoint,{cookie,'x-csrf-token':session.csrfToken,origin:'https://atenva.test','content-type':'application/json'},'POST',body);
  assert.equal(result.status,200,result.body.toString());assert.equal(uploaded,1);assert.equal(sent,1);
  const record=get('SELECT metadata FROM messages WHERE whatsapp_message_id=?',['wamid.fixture-3mb-upload']);
  assert.equal(Buffer.from(JSON.parse(record.metadata).attachment.data.split(',')[1],'base64').length,MAX_CHAT_UPLOAD_BYTES);
 }finally{globalThis.fetch=original;}
});
