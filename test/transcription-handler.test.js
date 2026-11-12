import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';

const folder=mkdtempSync(join(tmpdir(),'atenva-transcript-http-'));
process.env.DATABASE_PATH=join(folder,'test.db');process.env.NODE_ENV='test';process.env.VERCEL='1';
process.env.SESSION_SECRET='http-transcription-test';process.env.ADMIN_EMAIL='media-admin@example.test';process.env.ADMIN_PASSWORD='MediaFixture!123';
process.env.TRANSCRIPTION_API_KEY='transcription-test';process.env.TRANSCRIPTION_API_URL='https://api.groq.com/openai/v1';
const {default:handler}=await import('../server.js');
const {db,run,get}=await import('../src/db.js');
const {login}=await import('../src/auth.js');
const companyId=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Media HTTP','media-http','active')").lastInsertRowid);
const contactId=Number(run("INSERT INTO contacts(company_id,phone,name) VALUES (?,'+5561999997711','Teste')",[companyId]).lastInsertRowid);
const conversationId=Number(run("INSERT INTO conversations(contact_id,mode) VALUES (?,'human')",[contactId]).lastInsertRowid);
const messageId=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,metadata) VALUES (?,'inbound','contact','audio','[audio]',?)",[conversationId,JSON.stringify({audio_data:'data:audio/ogg;base64,T2dn'})]).lastInsertRowid);
const session=login({email:process.env.ADMIN_EMAIL,password:process.env.ADMIN_PASSWORD,companySlug:'media-http',ip:'test',userAgent:'test'});
const path=`/api/conversations/${conversationId}/messages/${messageId}/transcription`;
async function request(headers={},url=path){
 const req=Readable.from(['{}']);Object.assign(req,{method:'POST',url,headers:{host:'atenva.test',...headers},socket:{remoteAddress:'test'}});
 const result={headersSent:false,statusCode:200};
 const response={get headersSent(){return result.headersSent;},get statusCode(){return result.statusCode;},writeHead(status,headers){result.statusCode=status;result.headers=headers;result.headersSent=true;},end(body){result.body=JSON.parse(body);}};
 await handler(req,response);return result;
}
test('transcription HTTP route enforces sign-in, CSRF, origin and tenant before invoking the model',async()=>{
 const original=globalThis.fetch;let calls=0;
 globalThis.fetch=async()=>{calls++;return Response.json({text:'Transcrição confirmada.'});};
 const cookie=session.cookie.split(';')[0];const csrf=session.csrfToken;
 try{
  assert.equal((await request()).statusCode,401);
  assert.equal((await request({cookie})).statusCode,403);
  assert.equal((await request({cookie,'x-csrf-token':csrf,origin:'https://other.example'})).statusCode,403);
  assert.equal((await request({cookie,'x-csrf-token':csrf},`/api/conversations/${conversationId+999}/messages/${messageId}/transcription`)).statusCode,404);
  assert.equal(calls,0);
  const response=await request({cookie,'x-csrf-token':csrf,origin:'https://atenva.test'});
  assert.equal(response.statusCode,200);assert.equal(response.body.transcript,'Transcrição confirmada.');assert.equal(calls,1);
  assert.equal(JSON.parse(get('SELECT metadata FROM messages WHERE id=?',[messageId]).metadata).transcribed,true);
  await request({cookie,'x-csrf-token':csrf});assert.equal(calls,1);
 }finally{globalThis.fetch=original;}
});
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
