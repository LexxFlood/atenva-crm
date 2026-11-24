import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const folder=mkdtempSync(join(tmpdir(),'atenva-meta-media-'));
process.env.DATABASE_PATH=join(folder,'test.db');process.env.SESSION_SECRET='media-test';process.env.TRANSCRIPTION_API_KEY='transcription-fixture';process.env.TRANSCRIPTION_API_URL='https://api.groq.com/openai/v1';
const {db,run,get}=await import('../src/db.js');
const {ensureAdminCredentials}=await import('../src/auth.js');ensureAdminCredentials();
const {saveMetaConfig}=await import('../src/integrations.js');
const {processWebhook,prepareConversationMedia,prepareConversationMediaStream,prepareConversationTranscription,saveConversationTranscription,routeApi}=await import('../src/api.js');
const {richMessageBody}=await import('../public/assets/chat-media.js');
function tenant(slug){const id=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES (?,?,'active')",[slug,slug]).lastInsertRowid);run('INSERT INTO company_agent_config(company_id,enabled,autonomy_level) VALUES (?,0,0)',[id]);return id;}
const own=tenant('media-own'),other=tenant('media-other');
saveMetaConfig({access_token:'meta-fixture',phone_number_id:'123456',business_account_id:'98765',app_secret:'secret'},own);
function payload(type,id){return {entry:[{id:'98765',changes:[{field:'messages',value:{metadata:{phone_number_id:'123456'},contacts:[{wa_id:'5561888800000',profile:{name:'Ana',profile_picture_url:'https://example.test/ana.jpg'}}],messages:[{from:'5561888800000',id,timestamp:'1794435000',type,[type]:{id:type==='audio'?'77776':'77777',mime_type:type==='audio'?'audio/ogg':'image/jpeg',caption:'Uma foto'}}]}}]}]};}
let image,audio;
// A Meta media ID identifies one immutable resource. Different metadata scenarios
// need distinct IDs so the process-local location cache cannot mix test fixtures.
function mediaVariant(message,mediaId){
 const metadata=JSON.parse(message.metadata);metadata.media.id=mediaId;
 const result=run('INSERT INTO messages(conversation_id,direction,sender_type,type,content,status,metadata) SELECT conversation_id,direction,sender_type,type,content,status,? FROM messages WHERE id=?',[JSON.stringify(metadata),message.id]);
 return get('SELECT * FROM messages WHERE id=?',[Number(result.lastInsertRowid)]);
}
test('Cloud API keeps image/audio references and provided avatar even with SDR disabled',async()=>{
 await processWebhook(payload('image','wamid.meta-image'),{deferAgent:true});await processWebhook(payload('audio','wamid.meta-audio'),{deferAgent:true});
 image=get('SELECT * FROM messages WHERE whatsapp_message_id=?',['wamid.meta-image']);audio=get('SELECT * FROM messages WHERE whatsapp_message_id=?',['wamid.meta-audio']);
 assert.equal(JSON.parse(image.metadata).media.id,'77777');assert.equal(JSON.parse(audio.metadata).media.type,'audio');
 const record=await routeApi({method:'GET',headers:{}},null,new URL(`https://test/api/conversations/${image.conversation_id}`),{},{user:{id:1,role:'admin',companyId:own}});
 assert.equal(record.rich_media_enabled,true);assert.equal(record.profile_picture_url,'https://example.test/ana.jpg');
});
test('media access checks tenant ownership before any network request and hides token',async()=>{
 const original=globalThis.fetch;let calls=0;
 globalThis.fetch=async(url,opts)=>{calls++;assert.equal(opts.headers.Authorization,'Bearer meta-fixture');assert.equal(opts.redirect,'error');return String(url).includes('graph.facebook.com')?Response.json({url:'https://lookaside.fbsbx.com/whatsapp_business/file',mime_type:'image/jpeg',file_size:3}):new Response(new Uint8Array([255,216,255]),{headers:{'content-type':'image/jpeg'}});};
 try{
  assert.throws(()=>prepareConversationMedia(other,image.conversation_id,image.id),error=>error.statusCode===404);assert.equal(calls,0);
  const download=prepareConversationMedia(own,image.conversation_id,image.id);assert.equal(calls,0);const file=await download();assert.match(file.data,/^data:image\/jpeg;base64,/);assert.equal(calls,2);assert.ok(!JSON.stringify(file).includes('meta-fixture'));
  const invalid=mediaVariant(image,'77778');globalThis.fetch=async()=>Response.json({url:'https://evil.example/private',file_size:3});await assert.rejects(()=>prepareConversationMedia(own,invalid.conversation_id,invalid.id)(),/inválido/);
  const oversized=mediaVariant(image,'77779');globalThis.fetch=async()=>Response.json({url:'https://lookaside.fbsbx.com/file',file_size:4*1024*1024});await assert.rejects(()=>prepareConversationMedia(own,oversized.conversation_id,oversized.id)(),error=>error.statusCode===413);
 }finally{globalThis.fetch=original;}
});
test('voice playback and on-demand transcription work without enabling automatic responses',async()=>{
 const original=globalThis.fetch;
 globalThis.fetch=async(url,opts)=>{
  if(String(url).includes('/audio/transcriptions')){assert.equal(opts.headers.Authorization,'Bearer transcription-fixture');return Response.json({text:'Olá, esta é a transcrição.'});}
  if(String(url).includes('graph.facebook.com'))return Response.json({url:'https://lookaside.fbsbx.com/file',file_size:3});
  return new Response(new Uint8Array([79,103,103]),{headers:{'content-type':'audio/ogg; codecs=opus'}});
 };
 try{
  const file=await prepareConversationMedia(own,audio.conversation_id,audio.id)();assert.match(file.data,/^data:audio\/ogg;base64,/);
  const result=await prepareConversationTranscription(own,audio.conversation_id,audio.id)();assert.equal(result.transcript,'Olá, esta é a transcrição.');
  saveConversationTranscription(own,audio.conversation_id,audio.id,result.transcript);
  assert.equal(JSON.parse(get('SELECT metadata FROM messages WHERE id=?',[audio.id]).metadata).audio_pending,false);
  assert.equal(get('SELECT autonomy_level FROM company_agent_config WHERE company_id=?',[own]).autonomy_level,0);
  globalThis.fetch=()=>{throw new Error('Cached transcript must not call provider');};assert.deepEqual(await prepareConversationTranscription(own,audio.conversation_id,audio.id)(),result);
  assert.throws(()=>prepareConversationTranscription(other,audio.conversation_id,audio.id),error=>error.statusCode===404);
 }finally{globalThis.fetch=original;}
});
test('voice transcript is collapsed and HTML is escaped in the conversation',()=>{
 const markup=richMessageBody({id:5,type:'audio',metadata:{transcript:'Olá <script>teste</script>'}},true);
 assert.match(markup,/Baixar e reproduzir áudio/);assert.match(markup,/<summary>Transcrição<\/summary>/);assert.doesNotMatch(markup,/<span>Mensagem de voz<\/span>/);assert.match(markup,/voice-speed/);assert.match(markup,/&lt;script&gt;/);assert.doesNotMatch(markup,/<details[^>]*open|<script>/);
 assert.match(richMessageBody({id:6,type:'audio',metadata:{}},true),/data-transcribe/);
});
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});

test('native playback bypasses the buffered preview cap and keeps tenant validation',async()=>{
 const original=globalThis.fetch;let calls=0;
 globalThis.fetch=async(url)=>{calls++;return String(url).includes('graph.facebook.com')?Response.json({url:'https://lookaside.fbsbx.com/large',file_size:2*1024*1024*1024}):new Response('file',{headers:{'content-type':'image/jpeg'}});};
 try{
  const large=mediaVariant(image,'77780');
  assert.throws(()=>prepareConversationMediaStream(other,large.conversation_id,large.id),error=>error.statusCode===404);assert.equal(calls,0);
  await assert.rejects(()=>prepareConversationMedia(own,large.conversation_id,large.id)(),error=>error.statusCode===413);assert.equal(calls,1,'Buffered preview rejects oversized metadata before downloading');
  assert.throws(()=>prepareConversationMediaStream(other,large.conversation_id,large.id),error=>error.statusCode===404);assert.equal(calls,1,'A warm location never bypasses tenant authorization');
  const media=prepareConversationMediaStream(own,large.conversation_id,large.id);assert.equal(media.maxBytes,Infinity);
  const response=await media.open();assert.equal(await response.text(),'file');assert.equal(calls,2);
 }finally{globalThis.fetch=original;}
});
