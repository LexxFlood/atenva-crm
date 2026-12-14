import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {crc32,deflateSync} from 'node:zlib';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import ffmpeg from 'ffmpeg-static';

const directory=mkdtempSync(join(tmpdir(),'atenva-support-'));
Object.assign(process.env,{DATABASE_PATH:join(directory,'test.sqlite'),NODE_ENV:'test',PLATFORM_PRIMARY_ADMIN_EMAIL:'support-owner@fixture.test',SESSION_SECRET:'synthetic-support-fixture-only'});
for(const key of ['ATENVA_SNAPSHOT_PROVIDER','SUPABASE_DELTA_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY','SUPABASE_SNAPSHOT_URL','ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY'])process.env[key]='';
const database=await import('../src/db.js');const {run,get,all}=database;
const {applySupportSchema}=await import('../src/support-schema.js');applySupportSchema(database.db);
const {supportLimits,listSupportTickets,createSupportTicket,getSupportTicket,getSupportAttachment,updateSupportTicket,prepareSupportTicket,uploadSupportTicketMedia,finishSupportTicket,cleanupSupportTicketMedia,loadSupportAttachment,validateSupportAttachment}=await import('../src/support.js');
Object.assign(process.env,{SUPABASE_DELTA_URL:'https://support-storage.invalid/functions/v1/database-snapshot-delta',SUPABASE_ANON_KEY:'sb_publishable_support_fixture',SNAPSHOT_SYNC_KEY:'synthetic-support-storage-key-long-enough',SNAPSHOT_COMPANY:'snapshot-test-123456abcdef'});
const originalFetch=globalThis.fetch,objects=new Map();globalThis.fetch=async(input,options={})=>{
 const url=new URL(input);assert.equal(url.hostname,'support-storage.invalid');assert.equal(url.pathname,'/functions/v1/support-media');assert.equal(url.searchParams.get('company'),process.env.SNAPSHOT_COMPANY);assert.equal(options.headers['x-atenva-sync-key'],process.env.SNAPSHOT_SYNC_KEY);const action=url.searchParams.get('action'),path=url.searchParams.get('path');
 if(action==='put'){const bytes=Buffer.from(options.body),mime_type=options.headers['content-type'],sha256=createHash('sha256').update(bytes).digest('hex');assert.equal(options.headers['x-atenva-sha256'],sha256);objects.set(path,{bytes,mime_type});return Response.json({stored:true,path,size:bytes.length,sha256,mime_type});}
 if(action==='get'){const value=objects.get(path);return value?new Response(value.bytes,{headers:{'content-type':value.mime_type}}):Response.json({error:'not found'},{status:404});}
 if(action==='delete'){for(const key of JSON.parse(options.body).paths)objects.delete(key);return Response.json({deleted:true});}
 throw Error('Support fixtures must never use external providers');
};
after(()=>{globalThis.fetch=originalFetch;database.closeDatabase();rmSync(directory,{recursive:true,force:true});});
let serial=0;
function fixture({master=false,companyId,role='agent'}={}){
 const index=++serial,company=companyId||Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",[`Support company ${index}`,`support-company-${index}`]).lastInsertRowid);
 const id=Number(run('INSERT INTO users(name,email,role,is_active,is_master,active_company_id) VALUES(?,?,?,1,?,?)',[`Support person ${index}`,`support-person-${index}@fixture.test`,role,master?1:0,master?null:company]).lastInsertRowid);
 if(!master)run('INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,?,1)',[company,id,role]);
 return {user:{id,companyId:master?null:company,role,isMaster:master,isPlatformAdmin:master},companyId:company};
}
const global=fixture({master:true,role:'admin'}),globalContext={user:global.user};
const context=f=>({user:f.user});
function chunk(type,bytes){const header=Buffer.alloc(8),end=Buffer.alloc(4);header.writeUInt32BE(bytes.length);header.write(type,4);end.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type),bytes])));return Buffer.concat([header,bytes,end]);}
function png(width=1,height=1){const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(width);ihdr.writeUInt32BE(height,4);ihdr[8]=8;ihdr[9]=6;return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(Buffer.from([0,255,0,0,255]))),chunk('IEND',Buffer.alloc(0))]);}
const pngBytes=png(),webpBytes=readFileSync(new URL('../public/assets/atenva-mark-green.webp',import.meta.url));
const jpegBytes=execFileSync(ffmpeg,['-hide_banner','-loglevel','error','-f','lavfi','-i','color=white:s=2x2','-frames:v','1','-threads','1','-filter_threads','1','-f','image2pipe','-vcodec','mjpeg','pipe:1'],{timeout:5000,maxBuffer:1000000});
const image=(bytes=pngBytes,mime='image/png',name='print.png')=>({name,mime_type:mime,data_base64:bytes.toString('base64')});
const body=(changes={})=>({description:'O sistema apresentou um erro ao abrir a conversa.',client_request_id:randomUUID(),attachments:[image()],...changes});
const count=()=>get('SELECT count(*) n FROM support_tickets').n;
const rejects=(fn,status)=>assert.throws(fn,error=>error.statusCode===status);
async function created(ctx,input){const prepared=prepareSupportTicket(ctx,input);try{const receipts=await uploadSupportTicketMedia(prepared);return finishSupportTicket(ctx,prepared,receipts);}catch(error){await cleanupSupportTicketMedia(prepared);throw error;}}

test('active tenant members create shared scoped support with private external images and metadata-only lists',async()=>{
 const f=fixture(),peer=fixture({companyId:f.companyId}),input=body({attachments:[image(),image(jpegBytes,'image/jpeg','photo.jpg'),image(webpBytes,'image/webp','screen.webp')]}),ticket=await created(context(f),input);
 assert.equal(ticket.status,'open');assert.equal(ticket.status_label,'Em aberto');assert.equal(ticket.created_by,f.user.id);assert.equal(ticket.creator_name,get('SELECT name FROM users WHERE id=?',[f.user.id]).name);assert.equal(ticket.company_name,get('SELECT name FROM company_profiles WHERE id=?',[f.companyId]).name);assert.equal(ticket.attachments.length,3);assert.ok(ticket.ticket_uuid);
 for(const metadata of ticket.attachments){assert.match(metadata.url,new RegExp(`^/api/support/tickets/${ticket.id}/attachments/`));assert.ok(metadata.width>0&&metadata.height>0);assert.ok(metadata.size<=supportLimits.imageBytes);assert.ok(!Object.hasOwn(metadata,'content'));assert.ok(!Object.hasOwn(metadata,'data_base64'));}
 const beforeReads=get('SELECT total_changes() n').n;
 assert.equal(listSupportTickets(context(peer))[0].id,ticket.id);assert.equal(listSupportTickets(globalContext,{platform:true}).find(row=>row.id===ticket.id).attachments[0].url,`/api/platform/support/tickets/${ticket.id}/attachments/${ticket.attachments[0].id}`);
 const prepared=getSupportAttachment(context(peer),ticket.id,ticket.attachments[0].id),loaded=await loadSupportAttachment(prepared);assert.equal(validateSupportAttachment(context(peer),prepared),true);assert.equal(loaded.data_base64,input.attachments[0].data_base64);assert.equal(loaded.mime_type,'image/png');
 assert.ok(!all('PRAGMA table_info(support_attachments)').some(column=>column.type.toLowerCase()==='blob'));const stored=get('SELECT storage_provider,storage_key FROM support_attachments WHERE id=?',[loaded.id]);assert.equal(stored.storage_provider,'supabase');assert.ok(objects.has(stored.storage_key));assert.ok(!JSON.stringify(ticket).includes(stored.storage_key));
 assert.ok(!JSON.stringify(listSupportTickets(context(f))).includes(input.attachments[2].data_base64));assert.equal(get('SELECT total_changes() n').n,beforeReads,'ticket and screenshot reads never write');assert.deepEqual(all('PRAGMA foreign_key_check'),[]);
});

test('ticket and image ownership cannot cross tenants, guessed IDs, creator fields, or forged platform flags',async()=>{
 const one=fixture(),two=fixture(),ticket=await created(context(one),body());
 assert.equal(listSupportTickets(context(two)).length,0);rejects(()=>getSupportTicket(context(two),ticket.id),404);rejects(()=>getSupportAttachment(context(two),ticket.id,ticket.attachments[0].id),404);rejects(()=>getSupportAttachment(context(one),ticket.id,999999),404);
 rejects(()=>createSupportTicket(context(one),body({company_id:two.companyId})),403);rejects(()=>createSupportTicket(context(one),body({created_by:two.user.id})),403);
 const forged={user:{...two.user,isMaster:true,isPlatformAdmin:true,isPlatformOwner:true}};rejects(()=>listSupportTickets(forged,{platform:true}),403);rejects(()=>getSupportAttachment(forged,ticket.id,ticket.attachments[0].id,{platform:true}),403);rejects(()=>updateSupportTicket(forged,ticket.id,{status:'completed'}),403);
 const canonical=await created(context(one),body({creator_name:'Forged user',creator_email:'forged@fixture.test',status:'completed'}));assert.notEqual(canonical.creator_name,'Forged user');assert.notEqual(canonical.creator_email,'forged@fixture.test');assert.equal(canonical.status,'open');
});

test('membership, company and user revocations are checked again for every read, image and write',async()=>{
 for(const change of ['membership','user','suspended','deleted','expired-trial']){
  const f=fixture(),ticket=await created(context(f),body());
  if(change==='membership')run('UPDATE user_company_memberships SET is_active=0 WHERE user_id=?',[f.user.id]);if(change==='user')run('UPDATE users SET is_active=0 WHERE id=?',[f.user.id]);if(change==='suspended')run("UPDATE company_profiles SET status='suspended' WHERE id=?",[f.companyId]);if(change==='deleted')run('UPDATE company_profiles SET deleted_at=CURRENT_TIMESTAMP WHERE id=?',[f.companyId]);if(change==='expired-trial')run("UPDATE company_profiles SET status='trial',trial_ends_at='2001-01-01' WHERE id=?",[f.companyId]);
  for(const action of [()=>listSupportTickets(context(f)),()=>getSupportTicket(context(f),ticket.id),()=>getSupportAttachment(context(f),ticket.id,ticket.attachments[0].id),()=>createSupportTicket(context(f),body())])rejects(action,403);
 }
 rejects(()=>createSupportTicket(null,body()),401);rejects(()=>createSupportTicket(globalContext,body()),403);
 const staff=fixture({master:true,role:'admin'});run('UPDATE users SET is_master=0 WHERE id=?',[staff.user.id]);rejects(()=>listSupportTickets(context(staff),{platform:true}),403);
});

test('screenshots enforce count, decoded sizes, MIME and content validation without partially saving a ticket',async()=>{
 const f=fixture(),before=count(),badPng=Buffer.from(pngBytes);badPng[30]^=1;
 const invalid=[
  [body({attachments:Array.from({length:7},()=>image())}),413],
  [body({attachments:[image(Buffer.alloc(250001))]}),413],
  [body({attachments:[{...image(),mime_type:'image/svg+xml'}]}),400],
  [body({attachments:[image(Buffer.from('<svg onload="alert(1)"></svg>'))]}),400],
  [body({attachments:[image(pngBytes,'image/jpeg')]}),400],
  [body({attachments:[image(badPng)]}),400],
  [body({attachments:[image(png(16000,16000))]}),400],
  [body({attachments:[{...image(),data_base64:'data:image/png;base64,'+pngBytes.toString('base64')}]}),400],
  [body({attachments:[{...image(),data_base64:'not base64!'}]}),400],
  [body({attachments:[{url:'https://must-not-fetch.invalid/image.png',mime_type:'image/png'}]}),400],
  [body({description:' '.repeat(20)}),400],[body({description:'x'.repeat(6001)}),400],[body({client_request_id:'not-a-uuid'}),400]
 ];for(const[input,status]of invalid){rejects(()=>createSupportTicket(context(f),input),status);assert.equal(count(),before);}
 const safe=await created(context(f),body({attachments:[image(pngBytes,'image/png','../../test\r\n.html')]}));assert.match(safe.attachments[0].name,/\.png$/);assert.ok(!/[\/\\\r\n<>]/.test(safe.attachments[0].name));
});

test('creation is idempotent per company and creator, rejects conflicting replays, and leaves no duplicate audit or object references',async()=>{
 const f=fixture(),peer=fixture({companyId:f.companyId}),input=body(),one=await created(context(f),input),two=createSupportTicket(context(f),input);assert.equal(one.id,two.id);assert.equal(one.ticket_uuid,two.ticket_uuid);assert.equal(get('SELECT count(*) n FROM support_attachments WHERE ticket_id=?',[one.id]).n,1);
 rejects(()=>createSupportTicket(context(f),{...input,description:'Different contents'}),409);assert.equal(get("SELECT count(*) n FROM security_events WHERE event_type='support_ticket_created' AND json_extract(details,'$.ticket_id')=?",[one.id]).n,1);
 assert.notEqual((await created(context(peer),input)).id,one.id);assert.ok(createSupportTicket(context(f),body({attachments:[]})).id);
});

test('fresh global staff complete and reopen tickets with shared timestamps, identity, version and idempotent status changes',async()=>{
 const f=fixture(),ticket=await created(context(f),body()),done=updateSupportTicket(globalContext,ticket.id,{status:'completed',version:ticket.version});assert.equal(done.status_label,'Suporte Concluído');assert.equal(done.completed_by,global.user.id);assert.equal(done.completed_by_name,get('SELECT name FROM users WHERE id=?',[global.user.id]).name);assert.ok(done.completed_at);assert.equal(done.version,ticket.version+1);assert.equal(getSupportTicket(context(f),ticket.id).completed_at,done.completed_at);
 const audit=get("SELECT count(*) n FROM security_events WHERE event_type='support_ticket_status_updated'").n;assert.deepEqual(updateSupportTicket(globalContext,ticket.id,{status:'completed'}),done);assert.equal(get("SELECT count(*) n FROM security_events WHERE event_type='support_ticket_status_updated'").n,audit);
 rejects(()=>updateSupportTicket(globalContext,ticket.id,{status:'open',version:ticket.version}),409);rejects(()=>updateSupportTicket(globalContext,ticket.id,{status:'invalid'}),400);rejects(()=>updateSupportTicket(context(f),ticket.id,{status:'open'}),403);
 const open=updateSupportTicket(globalContext,ticket.id,{status:'open',version:done.version});assert.equal(open.completed_at,null);assert.equal(open.completed_by,null);assert.equal(open.version,done.version+1);
 const removed=fixture({master:true,role:'admin'});run('UPDATE users SET is_active=0 WHERE id=?',[removed.user.id]);rejects(()=>updateSupportTicket(context(removed),ticket.id,{status:'completed'}),403);
});

test('ticket plus external-image references and status audit changes roll back atomically on an audit failure',async()=>{
 const f=fixture(),ticket=await created(context(f),body()),before=count(),blobCount=get('SELECT count(*) n FROM support_attachments').n;
 run("CREATE TEMP TRIGGER reject_support_audit BEFORE INSERT ON security_events WHEN NEW.event_type IN('support_ticket_created','support_ticket_status_updated') BEGIN SELECT RAISE(ABORT,'synthetic support audit refusal'); END");
 try{await assert.rejects(created(context(f),body()),/synthetic support audit refusal/);assert.equal(count(),before);assert.equal(get('SELECT count(*) n FROM support_attachments').n,blobCount);assert.throws(()=>updateSupportTicket(globalContext,ticket.id,{status:'completed'}),/synthetic support audit refusal/);assert.equal(getSupportTicket(context(f),ticket.id).status,'open');assert.equal(getSupportTicket(context(f),ticket.id).version,ticket.version);}
 finally{run('DROP TRIGGER reject_support_audit');}
});

test('corrupt stored bytes are not returned and durable ticket references survive a fresh startup without embedding image bytes',async()=>{
 const f=fixture(),ticket=await created(context(f),body()),attachment=ticket.attachments[0],stored=get('SELECT storage_key FROM support_attachments WHERE id=?',[attachment.id]),corrupt=Buffer.from(pngBytes);corrupt[20]^=1;objects.get(stored.storage_key).bytes=corrupt;await assert.rejects(loadSupportAttachment(getSupportAttachment(context(f),ticket.id,attachment.id)),error=>error.statusCode===503);objects.get(stored.storage_key).bytes=pngBytes;
 database.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();const moduleURL=new URL('../src/db.js',import.meta.url).href;
 const script=`const d=await import(${JSON.stringify(moduleURL)});const row=d.db.prepare('SELECT t.status,a.mime_type,a.byte_size AS size,a.sha256,a.storage_key FROM support_tickets t JOIN support_attachments a ON a.ticket_id=t.id WHERE t.id=?').get(${ticket.id});process.stdout.write(JSON.stringify(row));d.closeDatabase();`;
 const row=JSON.parse(execFileSync(process.execPath,['--input-type=module','--eval',script],{env:process.env,timeout:10000,stdio:'pipe'}).toString());assert.equal(row.status,'open');assert.equal(row.mime_type,'image/png');assert.equal(row.size,pngBytes.length);assert.equal(row.sha256,createHash('sha256').update(pngBytes).digest('hex'));assert.deepEqual(all('PRAGMA foreign_key_check'),[]);
});

test('uploads are reauthorized before finalization and unlinked attempts can be removed without leaving ticket rows',async()=>{
 const f=fixture(),before=count(),prepared=prepareSupportTicket(context(f),body()),receipts=await uploadSupportTicketMedia(prepared);assert.ok(objects.has(receipts[0].storage_key));
 run('UPDATE user_company_memberships SET is_active=0 WHERE user_id=?',[f.user.id]);rejects(()=>finishSupportTicket(context(f),prepared,receipts),403);assert.equal(count(),before);assert.equal(await cleanupSupportTicketMedia(prepared),true);assert.equal(objects.has(receipts[0].storage_key),false);
});

test('concurrent idempotent attempts have separate object paths and cleanup never removes a committed or ambiguously persisted winner',async()=>{
 const f=fixture(),input=body(),one=prepareSupportTicket(context(f),input),two=prepareSupportTicket(context(f),input);assert.notEqual(one.ticket_uuid,two.ticket_uuid);
 const [a,b]=await Promise.all([uploadSupportTicketMedia(one),uploadSupportTicketMedia(two)]);assert.notEqual(a[0].storage_key,b[0].storage_key);
 const winner=finishSupportTicket(context(f),one,a),replay=finishSupportTicket(context(f),two,b);assert.equal(replay.id,winner.id);assert.equal(await cleanupSupportTicketMedia(two),true);assert.equal(objects.has(b[0].storage_key),false);assert.equal(await cleanupSupportTicketMedia(one),false);assert.equal(objects.has(a[0].storage_key),true);
 // Even if an outer snapshot ACK were lost after this SQLite finalization,
 // the attempt remains protected rather than risking loss of linked prints.
 assert.equal((await loadSupportAttachment(getSupportAttachment(context(f),winner.id,winner.attachments[0].id))).data_base64,input.attachments[0].data_base64);
});

test('a completed media read still requires fresh membership and forged persisted object references fail before download',async()=>{
 const f=fixture(),ticket=await created(context(f),body()),attachment=ticket.attachments[0],prepared=getSupportAttachment(context(f),ticket.id,attachment.id);await loadSupportAttachment(prepared);
 run('UPDATE user_company_memberships SET is_active=0 WHERE user_id=?',[f.user.id]);rejects(()=>validateSupportAttachment(context(f),prepared),403);run('UPDATE user_company_memberships SET is_active=1 WHERE user_id=?',[f.user.id]);
 const original=get('SELECT storage_key FROM support_attachments WHERE id=?',[attachment.id]).storage_key,foreign=original.replace(`/${f.companyId}/`, '/999999/');run('UPDATE support_attachments SET storage_key=? WHERE id=?',[foreign,attachment.id]);rejects(()=>getSupportAttachment(context(f),ticket.id,attachment.id),503);run('UPDATE support_attachments SET storage_key=? WHERE id=?',[original,attachment.id]);
});

test('image submissions never fall back to SQLite bytes when the storage service or phased handler is unavailable',async()=>{
 const f=fixture(),before=count(),input=body();rejects(()=>createSupportTicket(context(f),input),503);assert.equal(count(),before);
 const prepared=prepareSupportTicket(context(f),input),url=process.env.SUPABASE_DELTA_URL;process.env.SUPABASE_DELTA_URL='';
 try{await assert.rejects(uploadSupportTicketMedia(prepared),error=>error.code==='SUPPORT_MEDIA_UNAVAILABLE');assert.equal(count(),before);}
 finally{process.env.SUPABASE_DELTA_URL=url;}
 assert.ok(!all('PRAGMA table_info(support_attachments)').some(column=>column.type.toLowerCase()==='blob'));
});
