import {recordAgentHumanIntervention} from './agent-operating-policy.js';
import {MAX_CHAT_UPLOAD_BASE64,CHAT_UPLOAD_LIMIT_LABEL} from '../public/assets/chat-upload-policy.js';
import {createHash,randomUUID} from 'node:crypto';
import {get,run,asJson,now,transaction} from './db.js';
import {normalizeVoiceAudio} from './voice-audio.js';
import {prepareWhatsAppAudioDelivery} from './whatsapp.js';
import {takeAudioReceipt} from './audio-receipts.js';
import {messageForClient} from './message-for-client.js';
const fail=(message,statusCode=400,code='INVALID_AUDIO')=>Object.assign(new Error(message),{statusCode,code});
function ownedConversation(companyId,id){
 const item=get(`SELECT c.id,c.contact_id,ct.phone,ct.whatsapp_id,EXISTS(SELECT 1 FROM instagram_bindings ib WHERE ib.conversation_id=c.id AND ib.company_id=ct.company_id) AS instagram FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?`,[id,companyId]);
 if(!item)throw fail('Conversa não encontrada.',404);if(item.instagram)throw fail('Mensagens de voz disponíveis em conversas do WhatsApp.',409);return item;
}
function resultFor(row){const metadata=row.metadata&&typeof row.metadata==='object'&&!Array.isArray(row.metadata)?row.metadata:asJson(row.metadata,{}),sender=get('SELECT name,avatar FROM users WHERE id=?',[row.sender_id]);return {id:row.id,provider_message_id:row.whatsapp_message_id||null,simulated:Boolean(metadata.simulated),status:row.status,delivery_pending:metadata.audio_delivery?.state==='sending',message:messageForClient({...row,metadata,sender_name:sender?.name||null,sender_avatar:sender?.avatar||null})};}
function existing(input){
 const saved=asJson(get('SELECT value FROM settings WHERE key=?',[input.key])?.value,null);if(!saved)return null;
 if(saved.hash!==input.hash)throw fail('Esta solicitação já pertence a outro arquivo de áudio.',409,'AUDIO_REQUEST_CONFLICT');
 const row=get('SELECT * FROM messages WHERE id=? AND conversation_id=? AND sender_id=?',[saved.id,input.conversationId,input.userId]);if(!row)throw fail('Solicitação já registrada. Confira o histórico antes de reenviar.',409);
 if(row.status==='failed')throw fail('O envio anterior não foi confirmado. Confira o WhatsApp antes de gravar e enviar novamente.',409,'AUDIO_PREVIOUS_ATTEMPT');return resultFor(row);
}
export function prepareConversationAudioInput(companyId,userId,conversationId,body){
 ownedConversation(companyId,conversationId);
 if(body?.voice_note!==undefined&&typeof body.voice_note!=='boolean')throw fail('Tipo de áudio inválido.');
 const encoded=String(body?.data_base64||'').replace(/^data:[^,]+;base64,/,''),sourceMime=String(body?.mime_type||'audio/ogg').trim().toLowerCase(),voiceNote=body?.voice_note!==false;
 if(!encoded||encoded.length>MAX_CHAT_UPLOAD_BASE64)throw fail(`O áudio deve ter até ${CHAT_UPLOAD_LIMIT_LABEL}.`);
 const requestId=body?.client_request_id===undefined?randomUUID():String(body.client_request_id);if(!/^[a-zA-Z0-9_-]{16,100}$/.test(requestId))throw fail('Identificador de envio inválido.');
 const hash=createHash('sha256').update(encoded+'\0'+sourceMime+'\0'+voiceNote).digest('hex'),key=`outbound-audio:${companyId}:${userId}:${requestId}`;
 const input={companyId,userId,conversationId,encoded,sourceMime,voiceNote,requestId,hash,key};return {...input,existing:existing(input)};
}
export async function deliverConversationAudio(input,{write=async callback=>callback(),authorize=()=>{},normalize=normalizeVoiceAudio}={}){
 if(input.existing)return input.existing;
 const started=Date.now(),voice=await normalize(input.encoded,input.sourceMime,{voiceNote:input.voiceNote}),preparedAt=Date.now();
 const claim=await write(()=>{
  authorize();const previous=existing(input);if(previous)return {existing:previous};
  const conversation=ownedConversation(input.companyId,input.conversationId),to=/^\d{10,15}$/.test(String(conversation.whatsapp_id||''))?String(conversation.whatsapp_id):String(conversation.phone||'').replace(/\D/g,'');
  const send=prepareWhatsAppAudioDelivery(to,input.companyId,{conversationId:input.conversationId,voiceNote:input.voiceNote});
  const metadata={transcribed:false,voice_note:input.voiceNote,mime_type:input.sourceMime.split(';')[0],provider_mime_type:voice.mimeType,audio_codec:voice.sourceCodec,provider_audio_codec:voice.codec,provider_audio_reencoded:voice.reencoded,duration_seconds:voice.durationSeconds,waveform:voice.waveform,audio_data:`data:${input.sourceMime.split(';')[0]};base64,${input.encoded}`,audio_delivery:{state:'sending',request_id:input.requestId,started_at:now(),prepare_ms:preparedAt-started}};
  const id=transaction(()=>{
   const row=run("INSERT INTO messages(conversation_id,direction,sender_type,sender_id,type,content,status,metadata) VALUES (?,'outbound','human',?,'audio','[Áudio enviado pelo atendente]','queued',?)",[input.conversationId,input.userId,JSON.stringify(metadata)]),id=Number(row.lastInsertRowid);
   run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?)',[input.key,JSON.stringify({id,hash:input.hash}),now()]);
   const mode=recordAgentHumanIntervention(input.companyId,input.conversationId);run("UPDATE conversations SET mode=?,unread_count=0,last_message_at=?,updated_at=? WHERE id=?",[mode,now(),now(),input.conversationId]);return id;
  });return {id,send};
 });
 if(claim.existing)return claim.existing;
 let sent;
 try{sent=await claim.send(voice.base64,voice.mimeType);}
 catch(error){
  await write(()=>{const row=get('SELECT metadata FROM messages WHERE id=? AND conversation_id=?',[claim.id,input.conversationId]);if(!row)return;const metadata=asJson(row.metadata,{});metadata.audio_delivery={...metadata.audio_delivery,state:'failed',finished_at:now()};metadata.delivery_error={code:error.upstreamCode||error.code||null,message:String(error.message||'Envio não confirmado.').slice(0,500)};run("UPDATE messages SET status='failed',metadata=? WHERE id=?",[JSON.stringify(metadata),claim.id]);});throw error;
 }
 try{return await write(()=>{
  const row=get('SELECT * FROM messages WHERE id=? AND conversation_id=? AND sender_id=?',[claim.id,input.conversationId,input.userId]);if(!row)throw fail('Envio aceito; registro pendente de confirmação.',503,'AUDIO_PERSISTENCE_PENDING');
  const metadata=asJson(row.metadata,{}),receipt=takeAudioReceipt(input.companyId,sent.id);
  Object.assign(metadata,{simulated:sent.simulated,provider:sent.provider||'whatsapp',provider_media_id:sent.provider_media_id||null,phone_number_id:sent.provider_phone_number_id||null,audio_delivery:{...metadata.audio_delivery,state:'accepted',finished_at:now(),total_ms:Date.now()-started},...(receipt?.times?{delivery_times:receipt.times}:{}),...(receipt?.error?{delivery_error:receipt.error}:{})});
  run('UPDATE messages SET whatsapp_message_id=?,status=?,metadata=? WHERE id=?',[sent.id,receipt?.status||sent.status,JSON.stringify(metadata),claim.id]);return resultFor({...row,whatsapp_message_id:sent.id,status:receipt?.status||sent.status,metadata});
 });}catch(error){throw fail('O WhatsApp aceitou o áudio, mas a confirmação ainda não foi salva. Confira o histórico antes de reenviar.',503,'AUDIO_PERSISTENCE_PENDING');}
}
