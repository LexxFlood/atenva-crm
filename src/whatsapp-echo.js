import {persistWhatsAppReaction} from './whatsapp-reactions.js';
import { get, now, run, transaction } from './db.js';

// App-originated sends are human outbound messages. They do not open the
// customer service window, increment unread counts or enqueue the SDR.
export function persistWhatsAppEcho(event, companyId) {
  if(event.type==='reaction')return persistWhatsAppReaction(event,companyId,{outbound:true});
  return transaction(() => {
    const previous=get(`SELECT m.id,m.conversation_id,ct.company_id FROM messages m
      JOIN conversations c ON c.id=m.conversation_id JOIN contacts ct ON ct.id=c.contact_id
      WHERE m.whatsapp_message_id=?`,[event.externalId]);
    if(previous){
      if(Number(previous.company_id)!==Number(companyId))throw Object.assign(new Error('Mensagem associada a outra empresa.'),{statusCode:409});
      return {kind:'duplicate',id:event.externalId};
    }
    const digits=String(event.to||'');
    if(!/^\d{7,15}$/.test(digits)||!event.externalId)return {kind:'echo',skipped:true};
    let contact=get(`SELECT id FROM contacts WHERE company_id=? AND
      (whatsapp_id=? OR replace(replace(replace(replace(replace(phone,'+',''),' ',''),'-',''),'(',''),')','')=?)`,[companyId,digits,digits]);
    if(!contact){
      const created=run(`INSERT INTO contacts(company_id,phone,whatsapp_id,name,consent_status)
        VALUES (?,?,?,'Novo contato','unknown')`,[companyId,`+${digits}`,digits]);
      contact={id:Number(created.lastInsertRowid)};
    }
    let conversation=get('SELECT * FROM conversations WHERE contact_id=? ORDER BY id DESC LIMIT 1',[contact.id]);
    if(!conversation){
      const created=run(`INSERT INTO conversations(contact_id,status,mode,unread_count,last_message_at)
        VALUES (?,'open','human',0,?)`,[contact.id,event.timestamp]);
      conversation={id:Number(created.lastInsertRowid)};
    }
    const message=run(`INSERT INTO messages(conversation_id,whatsapp_message_id,direction,sender_type,type,content,status,created_at,metadata)
      VALUES (?,?,'outbound','human',?,?,'sent',?,?)`,[conversation.id,event.externalId,event.type,event.content,event.timestamp,
      JSON.stringify({phone_number_id:event.phoneNumberId,source:'whatsapp_business_app',echo:true,...(['audio','image','sticker','video','document'].includes(event.type)&&event.raw?.[event.type]?.id?{provider:'meta',media:{type:event.type,id:event.raw[event.type].id,mime_type:event.raw[event.type].mime_type,caption:event.raw[event.type].caption||''}}:{})})]);
    run(`UPDATE conversations SET mode='human',last_message_at=CASE WHEN last_message_at IS NULL OR last_message_at<? THEN ? ELSE last_message_at END,updated_at=? WHERE id=?`,
      [event.timestamp,event.timestamp,now(),conversation.id]);
    run(`UPDATE inbound_agent_jobs SET status='completed',error='Atendimento humano pelo WhatsApp.',updated_at=? WHERE conversation_id=? AND status='pending'`,[now(),conversation.id]);
    run(`UPDATE scheduled_messages SET status='cancelled' WHERE conversation_id=? AND status='scheduled' AND claimed_at IS NULL AND json_extract(payload,'$.automatic')=1`,[conversation.id]);
    return {kind:'echo',conversationId:conversation.id,messageId:Number(message.lastInsertRowid)};
  });
}
