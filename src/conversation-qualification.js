import {createHash} from 'node:crypto';
import {all,asJson,get,now,run,transaction} from './db.js';
import {collectProfileUpdates,invalidCollectedProfileFields,profileEvidenceText} from './lead-profile.js';
import {refreshContactLeadScores} from './lead-scoring.js';
import {recalculateContactQualification} from './qualification.js';

// This factual collection is independent from whether the WhatsApp reply agent
// is enabled. It never treats an assistant assertion or a hypothetical answer as
// evidence: every captured value is a literal statement in a customer's message.
export function refreshConversationQualification(companyId,conversationId){return transaction(()=>{
 const conversation=get("SELECT c.id,c.contact_id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id JOIN company_profiles cp ON cp.id=ct.company_id WHERE c.id=? AND ct.company_id=? AND cp.deleted_at IS NULL AND(cp.status='active' OR(cp.status='trial' AND(cp.trial_ends_at IS NULL OR julianday(cp.trial_ends_at)>julianday('now'))))",[conversationId,companyId]);if(!conversation)return null;
 const contact=get('SELECT * FROM contacts WHERE id=? AND company_id=?',[conversation.contact_id,companyId]),invalid=invalidCollectedProfileFields(contact);
 if(invalid.length){const custom=asJson(contact.custom_fields,{});for(const item of invalid){if(item.direct){run(`UPDATE contacts SET ${item.field}=?,updated_at=? WHERE id=? AND company_id=?`,[item.field==='name'?'Novo contato':null,now(),contact.id,companyId]);delete custom.profile_sources[item.field];}else delete custom.commercial[item.field];}run('UPDATE contacts SET custom_fields=?,updated_at=? WHERE id=? AND company_id=?',[JSON.stringify(custom),now(),contact.id,companyId]);}
 const key=`qualification-profile-evidence:${companyId}:${conversation.id}`,previous=asJson(get('SELECT value FROM settings WHERE key=?',[key])?.value,{}),seen=previous.messages&&typeof previous.messages==='object'?previous.messages:{},messages=all(`SELECT id,conversation_id,direction,sender_type,type,content,status,metadata FROM messages WHERE conversation_id=? AND direction='inbound' AND sender_type='contact' ORDER BY id DESC LIMIT 100`,[conversation.id]).reverse(),next={},changes=[];let examined=0;
 for(const message of messages){
  const text=profileEvidenceText(message);if(!text)continue;
  const digest=createHash('sha256').update(`${message.id}:${message.type}:${text}`).digest('base64url');next[message.id]=digest;if(seen[message.id]===digest)continue;
  changes.push(...collectProfileUpdates(conversation.contact_id,{...message,content:text}));examined++;
 }
 if(examined||JSON.stringify(seen)!==JSON.stringify(next))run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[key,JSON.stringify({messages:next,last_evaluated_at:now()}),now()]);
 let score=null,qualification=null;if(changes.length||invalid.length){score=refreshContactLeadScores(conversation.contact_id,{companyId});qualification=recalculateContactQualification(conversation.contact_id);}
 return {company_id:Number(companyId),conversation_id:conversation.id,contact_id:conversation.contact_id,examined_messages:examined,collected_fields:[...new Set(changes.map(item=>item.field))],invalidated_fields:invalid.map(item=>item.field),score:score?.score??null,qualification};
});}
