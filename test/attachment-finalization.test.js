import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const directory=mkdtempSync(join(tmpdir(),'attachment-finalization-'));
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY'])delete process.env[key];
Object.assign(process.env,{DATABASE_PATH:join(directory,'db'),NODE_ENV:'test',WHATSAPP_SIMULATE:'true'});
const fetchBefore=globalThis.fetch;globalThis.fetch=async()=>assert.fail('No provider calls permitted');
const {db,run,get,closeDatabase}=await import('../src/db.js');
const prepare=db.prepare;let profileReads=false,metadataReadCharacters=0;
db.prepare=function(sql){const statement=prepare.call(this,sql);return new Proxy(statement,{get(target,key){const value=Reflect.get(target,key,target);return typeof value==='function'?function(...args){const result=value.apply(target,args);if(profileReads&&key==='get'&&typeof result?.metadata==='string')metadataReadCharacters+=result.metadata.length;return result;}:value;}});};
const {seed}=await import('../src/seed.js');seed();
const {prepareConversationAttachmentDelivery,finishConversationAttachmentDelivery,messageForClient}=await import('../src/api.js');
const {bufferTextReceipt}=await import('../src/text-receipts.js');
const large=Buffer.alloc(3*1024*1024,65);large.write('%PDF-1.4');
const body={mime_type:'application/pdf',data_base64:large.toString('base64'),filename:'documento.pdf',caption:'Legenda de teste'};
const input=()=>prepareConversationAttachmentDelivery(1,{id:1},1,body);
after(()=>{globalThis.fetch=fetchBefore;db.prepare=prepare;closeDatabase();rmSync(directory,{recursive:true,force:true});});

test('3 MB attachment finalization reuses metadata without a SQL reread or JSON parse and preserves the full message projection',()=>{
 const prepared=input(),parse=JSON.parse;let parsedUploads=0,result;
 metadataReadCharacters=0;profileReads=true;
 JSON.parse=function(value,...args){const parsed=parse(value,...args);if(parsed?.attachment?.data)parsedUploads++;return parsed;};
 try{result=finishConversationAttachmentDelivery(prepared,{id:'wamid.lightweight-finalization',status:'sent',simulated:true});}finally{JSON.parse=parse;profileReads=false;}
 assert.equal(parsedUploads,0);assert.equal(metadataReadCharacters,0);
 const stored=get('SELECT m.*,u.name AS sender_name,u.avatar AS sender_avatar FROM messages m LEFT JOIN users u ON u.id=m.sender_id WHERE m.id=?',[result.id]);
 assert.deepEqual(result.message,messageForClient(stored));assert.equal(result.message.conversation_id,1);assert.equal(result.message.sender_id,1);assert.ok(result.message.created_at);
 assert.equal(result.message.metadata.attachment.data,undefined);assert.equal(result.message.metadata.media_available,true);assert.equal(result.message.metadata.media.filename,body.filename);
 assert.equal(JSON.parse(stored.metadata).attachment.data,`data:${body.mime_type};base64,${body.data_base64}`);
 assert.ok(Buffer.byteLength(JSON.stringify(result))<2000);
});
test('echo identity, original timestamp, early receipts and duplicate finalization remain intact',()=>{
 const prepared=input(),id=Number(run("INSERT INTO messages(conversation_id,whatsapp_message_id,direction,sender_type,type,content,status,metadata,created_at) VALUES (1,'wamid.echo-finalization','outbound','human','document','Echo','delivered',?,'2026-01-01T10:00:00Z')",[JSON.stringify({echo:true,media:{id:'provider-media-id',type:'document'}})]).lastInsertRowid);
 bufferTextReceipt(1,{externalId:'wamid.unseen-receipt',raw:{timestamp:'1795000000'}},'read');
 const echoed=finishConversationAttachmentDelivery(prepared,{id:'wamid.echo-finalization',status:'sent',simulated:false});
 assert.equal(echoed.id,id);assert.equal(echoed.status,'delivered');assert.equal(echoed.message.created_at,'2026-01-01T10:00:00Z');assert.equal(echoed.message.metadata.echo,true);assert.equal(echoed.message.metadata.media.id,'provider-media-id');assert.equal(echoed.message.metadata.media.filename,body.filename);
 const receipt=finishConversationAttachmentDelivery(prepared,{id:'wamid.unseen-receipt',status:'sent',simulated:false});
 assert.equal(receipt.status,'read');assert.equal(receipt.message.metadata.delivery_times.read,'2026-11-18T11:06:40.000Z');
 const repeated=finishConversationAttachmentDelivery(prepared,{id:'wamid.unseen-receipt',status:'sent',simulated:false});
 assert.equal(repeated.id,receipt.id);assert.equal(repeated.status,'read');assert.equal(get("SELECT COUNT(*) n FROM messages WHERE whatsapp_message_id='wamid.unseen-receipt'").n,1);
});
test('ownership and provider identifier conflicts still fail before modifying any message',()=>{
 const prepared=input(),foreign=Number(run("INSERT INTO messages(conversation_id,whatsapp_message_id,direction,sender_type,content,status) VALUES (2,'wamid.foreign-finalization','outbound','human','Preservar','sent')").lastInsertRowid),before=get('SELECT * FROM messages WHERE id=?',[foreign]);
 assert.throws(()=>finishConversationAttachmentDelivery(prepared,{id:'wamid.foreign-finalization',status:'sent'}),error=>error.statusCode===409);
 assert.deepEqual(get('SELECT * FROM messages WHERE id=?',[foreign]),before);
 assert.throws(()=>finishConversationAttachmentDelivery({...prepared,companyId:99999},{id:'wamid.wrong-tenant',status:'sent'}),error=>error.statusCode===409);
 assert.equal(get("SELECT COUNT(*) n FROM messages WHERE whatsapp_message_id='wamid.wrong-tenant'").n,0);
});
