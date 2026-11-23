import test,{after} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,readFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const folder=mkdtempSync(join(tmpdir(),'atenva-audio-send-'));process.env.DATABASE_PATH=join(folder,'test.db');process.env.WHATSAPP_SIMULATE='true';
const {run,get,db}=await import('../src/db.js');const {seed}=await import('../src/seed.js');const {ensureAdminCredentials}=await import('../src/auth.js');seed();ensureAdminCredentials();
const {routeApi,processWebhook,prepareConversationMedia}=await import('../src/api.js');
const {prepareConversationAudioInput,deliverConversationAudio}=await import('../src/outbound-audio.js');const {normalizeVoiceAudio}=await import('../src/voice-audio.js');const {assertVoiceNoteFormat}=await import('../src/voice-note-format.js');
const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Envio de áudio','audio-phases','active')").lastInsertRowid);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (?,1,'owner',1)",[company]);
const context={user:{id:1,companyId:company,role:'admin',companyRole:'owner',isMaster:true}},api=(method,path,body)=>routeApi({method},null,new URL('http://local'+path),body,context),original=globalThis.fetch;
const contact=Number(run("INSERT INTO contacts(company_id,name,phone,whatsapp_id) VALUES (?,'Contato','+5511987654321','5511987654321')",[company]).lastInsertRowid),conversation=Number(run('INSERT INTO conversations(contact_id,customer_window_until) VALUES (?,?)',[contact,new Date(Date.now()+3600000).toISOString()]).lastInsertRowid);
const fixture=readFileSync(new URL('./fixtures/voice.ogg',import.meta.url));
const body=id=>({data_base64:fixture.toString('base64'),mime_type:'audio/ogg',voice_note:true,client_request_id:id});
after(()=>{globalThis.fetch=original;db.close();rmSync(folder,{recursive:true,force:true});});
test('prepara a conexão oficial usada pelos testes',async()=>{
 await api('PUT','/api/meta/config',{access_token:'audio-test-token',phone_number_id:'222222',business_account_id:'333333',app_secret:'test-app-secret',verify_token:'test-verify-token',api_version:'v23.0'});
 globalThis.fetch=async()=>({ok:true,json:async()=>({display_phone_number:'+5511888888888',verified_name:'Audio Company',success:true})});await api('POST','/api/meta/test',{});
});
test('upload e preparação não seguram a escrita; confirmação adiantada não se perde; repetir não duplica',async()=>{
 let writing=false,calls=0,posts=0,notify,release;const started=new Promise(r=>notify=r),wait=new Promise(r=>release=r);let uploaded;
 const write=async callback=>{assert.equal(writing,false);writing=true;try{return await callback();}finally{writing=false;}};
 globalThis.fetch=async(url,options={})=>{assert.equal(writing,false,'nenhuma chamada externa deve manter o banco bloqueado');calls++;if(String(url).endsWith('/media')){uploaded=options.body.get('file');assertVoiceNoteFormat(Buffer.from(await uploaded.arrayBuffer()),uploaded.type);return {ok:true,json:async()=>({id:'media-audio'})};}if(String(url).endsWith('/media-audio'))return {ok:true,json:async()=>({mime_type:uploaded.type,file_size:uploaded.size})};posts++;assert.deepEqual(JSON.parse(options.body).audio,{id:'media-audio',voice:true});notify();await wait;
  await write(()=>processWebhook({object:'whatsapp_business_account',entry:[{id:'333333',changes:[{field:'messages',value:{metadata:{phone_number_id:'222222'},statuses:[{id:'wamid.audio-test',status:'delivered',timestamp:String(Math.floor(Date.now()/1000))}]}}]}]},{resolveCompany:()=>company}));
  return {ok:true,json:async()=>({messages:[{id:'wamid.audio-test'}]})};
 };
 const input=prepareConversationAudioInput(company,1,conversation,body('native-audio-request-0001'));
 const sending=deliverConversationAudio(input,{write,normalize:async(...args)=>{assert.equal(writing,false);return normalizeVoiceAudio(...args);}});await started;
 assert.equal(writing,false);const pending=get("SELECT id,metadata FROM messages WHERE conversation_id=? AND type='audio' ORDER BY id DESC LIMIT 1",[conversation]);assert.equal(JSON.parse(pending.metadata).audio_delivery.state,'sending');
 await write(()=>run("UPDATE contacts SET notes='Outro trabalho não foi bloqueado' WHERE id=?",[contact]));
 const repeated=await deliverConversationAudio(prepareConversationAudioInput(company,1,conversation,body('native-audio-request-0001')),{write,normalize:()=>{throw Error('Não deve reprocessar');}});assert.equal(repeated.id,pending.id);assert.equal(repeated.delivery_pending,true);assert.equal(posts,1);assert.equal(repeated.message.id,pending.id);assert.equal(repeated.message.status,'queued');assert.equal(repeated.message.metadata.audio_data,undefined);assert.equal(repeated.message.metadata.media_available,true);
 const stale=await deliverConversationAudio({...input,existing:null},{write});assert.equal(stale.id,pending.id);assert.equal(stale.delivery_pending,true);assert.equal(posts,1);
 release();const result=await sending;assert.equal(result.id,pending.id);assert.equal(result.status,'delivered');assert.equal(result.provider_message_id,'wamid.audio-test');assert.equal(result.delivery_pending,false);assert.equal(result.message.status,'delivered');assert.equal(result.message.whatsapp_message_id,result.provider_message_id);assert.equal(result.message.conversation_id,conversation);assert.equal(result.message.metadata.audio_data,undefined);assert.equal(result.message.metadata.media_available,true);assert.equal(result.message.metadata.delivery_times.delivered!==undefined,true);
 assert.equal((await deliverConversationAudio(prepareConversationAudioInput(company,1,conversation,body('native-audio-request-0001')))).id,result.id);assert.equal(calls,3);
 assert.equal(get('SELECT COUNT(*) AS n FROM settings WHERE key LIKE ?',[`audio-receipt:${company}:%`]).n,0);
 const file=await prepareConversationMedia(company,conversation,result.id)();assert.equal(file.filename,'mensagem-de-voz.ogg');assertVoiceNoteFormat(Buffer.from(file.data.split(',')[1],'base64'),file.mime_type);
 const compatible=await prepareConversationMedia(company,conversation,result.id,{playback:true})();assert.equal(compatible.filename,'mensagem-de-voz.mp3');assert.equal(compatible.mime_type,'audio/mpeg');assert.equal(Buffer.from(compatible.data.split(',')[1],'base64').subarray(0,3).toString(),'ID3');
 assert.throws(()=>prepareConversationMedia(1,conversation,result.id),e=>e.statusCode===404);
});
test('autorização e identidade do arquivo são revalidadas antes de qualquer envio',async()=>{
 let calls=0;globalThis.fetch=async()=>{calls++;throw Error('Não chamar');};
 const changed={...body('native-audio-request-0001'),voice_note:false};assert.throws(()=>prepareConversationAudioInput(company,1,conversation,changed),e=>e.statusCode===409);
 assert.throws(()=>prepareConversationAudioInput(1,1,conversation,body('native-audio-request-0002')),e=>e.statusCode===404);
 await assert.rejects(()=>deliverConversationAudio(prepareConversationAudioInput(company,1,conversation,body('native-audio-request-0002')),{authorize:()=>{throw Object.assign(Error('Acesso revogado'),{statusCode:403});}}),e=>e.statusCode===403);assert.equal(calls,0);
});
test('falha de upload permanece registrada e nova tentativa não reenvia silenciosamente',async()=>{
 let uploads=0;globalThis.fetch=async()=>{uploads++;return {ok:false,json:async()=>({error:{message:'Upload indisponível'}})};};
 const request=body('native-audio-request-0003');await assert.rejects(()=>deliverConversationAudio(prepareConversationAudioInput(company,1,conversation,request)),/Upload indisponível/);
 assert.throws(()=>prepareConversationAudioInput(company,1,conversation,request),e=>e.code==='AUDIO_PREVIOUS_ATTEMPT');assert.equal(uploads,1);
});
test('accepted voice metadata is serialized only for storage and reused for the compact result',async()=>{
 let uploaded,calls=0,acceptedWrites=0,acceptedReads=0,pendingReads=0;
 globalThis.fetch=async(url,options={})=>{calls++;if(String(url).endsWith('/media')){uploaded=options.body.get('file');return Response.json({id:'metadata-reuse-upload'});}if(String(url).endsWith('/metadata-reuse-upload'))return Response.json({mime_type:uploaded.type,file_size:uploaded.size});return Response.json({messages:[{id:'wamid.metadata-reuse'}]});};
 const input=prepareConversationAudioInput(company,1,conversation,body('metadata-reuse-audio-0001')),parse=JSON.parse,stringify=JSON.stringify;
 JSON.parse=function(value,...args){const parsed=parse(value,...args);if(parsed?.audio_data){if(parsed.audio_delivery?.state==='accepted')acceptedReads++;if(parsed.audio_delivery?.state==='sending')pendingReads++;}return parsed;};
 JSON.stringify=function(value,...args){if(value?.audio_data&&value.audio_delivery?.state==='accepted')acceptedWrites++;return stringify(value,...args);};
 let result;
 try{result=await deliverConversationAudio(input);}finally{JSON.parse=parse;JSON.stringify=stringify;}
 assert.equal(acceptedWrites,1);assert.equal(acceptedReads,0);assert.equal(pendingReads,1);
 assert.equal(calls,3);assert.equal(result.status,'sent');assert.equal(result.message.metadata.audio_data,undefined);assert.equal(result.message.metadata.media_available,true);
 const stored=get('SELECT * FROM messages WHERE id=?',[result.id]),metadata=JSON.parse(stored.metadata);
 assert.equal(stored.whatsapp_message_id,'wamid.metadata-reuse');assert.equal(metadata.audio_data,`data:audio/ogg;base64,${input.encoded}`);assert.equal(metadata.audio_delivery.state,'accepted');
 assert.deepEqual(metadata.audio_delivery,result.message.metadata.audio_delivery);
 const repeated=await deliverConversationAudio(prepareConversationAudioInput(company,1,conversation,body('metadata-reuse-audio-0001')));
 assert.equal(repeated.id,result.id);assert.equal(repeated.delivery_pending,false);assert.equal(calls,3);
});
