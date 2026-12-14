import {all,get,run,asJson,now} from './db.js';
import {sendWhatsAppReaction,sendWhatsAppText,sendWhatsAppMedia,sendWhatsAppAudio} from './whatsapp.js';
import {normalizeVoiceAudio} from './voice-audio.js';
import {validateChatAttachment} from './chat-attachments.js';
const recipientOf=contact=>/^\d{10,15}$/.test(String(contact.whatsapp_id||''))?String(contact.whatsapp_id):String(contact.phone||'').replace(/\D/g,'');
const fail=(text,statusCode=400)=>Object.assign(new Error(text),{statusCode});
const key=(companyId,userId,id)=>`conversation-ui:${companyId}:${userId}:${id}`;
export function messagePreferences(companyId,userId,id){return asJson(get('SELECT value FROM settings WHERE key=?',[key(companyId,userId,id)])?.value,{favorites:[],pinned:[],hidden:[]});}
export function ownedMessage(companyId,conversationId,messageId){
 const row=get(`SELECT m.*,CASE WHEN EXISTS(SELECT 1 FROM instagram_bindings ib WHERE ib.conversation_id=c.id AND ib.company_id=ct.company_id) THEN 'instagram' ELSE 'whatsapp' END AS channel,ct.company_id,ct.whatsapp_id,ct.phone,ct.id AS contact_id FROM messages m JOIN conversations c ON c.id=m.conversation_id JOIN contacts ct ON ct.id=c.contact_id WHERE m.id=? AND c.id=? AND ct.company_id=?`,[messageId,conversationId,companyId]);
 if(!row)throw fail('Mensagem não encontrada nesta conversa.',404);
 return {...row,metadata:asJson(row.metadata,{})};
}
export function replyContext(companyId,conversationId,id){
 if(!id)return null;const source=ownedMessage(companyId,conversationId,id);
 if(!source.whatsapp_message_id||['failed','pending'].includes(source.status))throw fail('Aguarde a confirmação desta mensagem antes de responder.');
 return {message_id:source.whatsapp_message_id,local_id:source.id,content:String(source.content).slice(0,500),sender:source.direction==='outbound'?'Você':'Contato'};
}
export async function messageAction({companyId,userId,conversationId,messageId,body,loadMedia}){
 const source=ownedMessage(companyId,conversationId,messageId),action=body?.action;
 if(['favorite','pin','hide','restore'].includes(action)){
  const preferences=messagePreferences(companyId,userId,conversationId),field={favorite:'favorites',pin:'pinned',hide:'hidden',restore:'hidden'}[action];
  const values=new Set(preferences[field]||[]),enabled=action==='restore'?false:body.enabled===true;
  if(enabled)values.add(messageId);else values.delete(messageId);
  if(values.size>500)throw fail('Limite de 500 mensagens nesta seleção.');preferences[field]=[...values];
  run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[key(companyId,userId,conversationId),JSON.stringify(preferences),now()]);
  return {preferences};
 }
 if(action==='note'){
  const description=String(source.content||source.metadata.attachment?.filename||'Mensagem de voz').slice(0,10000);
  const previous=String(get('SELECT notes FROM contacts WHERE id=? AND company_id=?',[source.contact_id,companyId])?.notes||'');
  const notes=[previous,description].filter(Boolean).join('\n\n');if(notes.length>50000)throw fail('O contato atingiu o limite de notas. Revise as notas existentes antes de adicionar.');
  run('UPDATE contacts SET notes=? WHERE id=? AND company_id=?',[notes,source.contact_id,companyId]);
  const result=run("INSERT INTO activities(contact_id,conversation_id,actor_type,actor_id,action,description,metadata) VALUES (?,?,'human',?,'message_note',?,?)",[source.contact_id,conversationId,userId,description,JSON.stringify({message_id:messageId})]);
  return {note_id:Number(result.lastInsertRowid),contact_notes:notes};
 }
 if(action==='reaction'){
  if(source.channel==='instagram')throw fail('Reações disponíveis em conversas do WhatsApp.',409);
  const emoji=String(body.emoji??'');if(emoji.length>32||(emoji&&(!/[\p{Extended_Pictographic}\p{Regional_Indicator}\u20e3]/u.test(emoji)||[...new Intl.Segmenter('pt',{granularity:'grapheme'}).segment(emoji)].length!==1)))throw fail('Escolha um emoji válido.');
  if(!source.whatsapp_message_id||source.status==='failed')throw fail('Não é possível reagir a uma mensagem sem confirmação.');
  const sent=await sendWhatsAppReaction(recipientOf(source),source.whatsapp_message_id,emoji,companyId,{conversationId});
  const metadata={...source.metadata,reaction:emoji,reaction_actor:userId};
  run('UPDATE messages SET metadata=? WHERE id=?',[JSON.stringify(metadata),messageId]);
  return {reaction:emoji,simulated:sent.simulated};
 }
 if(action==='forward'){
  const targetId=Number(body.target_conversation_id);
  const target=get(`SELECT c.*,CASE WHEN EXISTS(SELECT 1 FROM instagram_bindings ib WHERE ib.conversation_id=c.id AND ib.company_id=ct.company_id) THEN 'instagram' ELSE 'whatsapp' END AS channel,ct.whatsapp_id,ct.phone FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?`,[targetId,companyId]);
  if(!target)throw fail('Conversa de destino não encontrada.',404);
  if(target.channel==='instagram'||source.channel==='instagram')throw fail('Encaminhamento disponível entre conversas do WhatsApp.',409);
  const recipient=recipientOf(target),options={conversationId:targetId};let sent,type=source.type,metadata={forwarded:true};
  if(type==='text')sent=await sendWhatsAppText(recipient,source.content,companyId,options);
  else if(['image','video','document','audio'].includes(type)){
   let file=source.metadata.attachment?{data:source.metadata.attachment.data,mime_type:source.metadata.attachment.mime_type,filename:source.metadata.attachment.filename}:source.metadata.audio_data?{data:source.metadata.audio_data,mime_type:source.metadata.mime_type||String(source.metadata.audio_data).slice(5).split(';')[0]}:await loadMedia(companyId,conversationId,messageId)();
   const base64=String(file.data).split(',')[1];
   if(type==='audio'){const voiceNote=source.metadata.voice_note===true;const voice=await normalizeVoiceAudio(base64,file.mime_type,{voiceNote});sent=await sendWhatsAppAudio(recipient,voice.base64,companyId,voice.mimeType,{...options,voiceNote});metadata={...metadata,voice_note:voiceNote,audio_data:file.data,mime_type:file.mime_type,duration_seconds:voice.durationSeconds,waveform:voice.waveform};}
   else{const media=validateChatAttachment({data_base64:base64,mime_type:file.mime_type,filename:file.filename,caption:source.metadata.attachment?.caption||source.metadata.media?.caption||''});sent=await sendWhatsAppMedia(recipient,media,companyId,options);metadata.attachment={type:media.type,mime_type:media.mime,filename:media.filename,caption:media.caption,data:file.data};}
  }else throw fail('Este tipo de mensagem não pode ser encaminhado pela integração.');
  metadata.simulated=sent.simulated;
  const inserted=run("INSERT INTO messages(conversation_id,whatsapp_message_id,direction,sender_type,sender_id,type,content,status,metadata) VALUES (?,?,'outbound','human',?,?,?,?,?)",[targetId,sent.id,userId,type,source.content,sent.status,JSON.stringify(metadata)]);
  run("UPDATE conversations SET mode='human',unread_count=0,last_message_at=?,updated_at=? WHERE id=?",[now(),now(),targetId]);
  return {id:Number(inserted.lastInsertRowid),target_conversation_id:targetId,status:sent.status};
 }
 throw fail('Ação não disponível pela API do WhatsApp.',409);
}
