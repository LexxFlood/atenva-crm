import {createHash} from 'node:crypto';
import {get,run,asJson,now} from './db.js';
const receiptKey=(companyId,id)=>`audio-receipt:${companyId}:${createHash('sha256').update(String(id)).digest('hex')}`;
const rank={queued:0,sent:1,delivered:2,read:3};
export function bufferAudioReceipt(companyId,event,status){
 const known=get(`SELECT m.id FROM messages m JOIN conversations c ON c.id=m.conversation_id JOIN contacts ct ON ct.id=c.contact_id WHERE m.whatsapp_message_id=? AND ct.company_id=?`,[event.externalId,companyId]);if(known)return;
 const pending=get(`SELECT m.id FROM messages m JOIN conversations c ON c.id=m.conversation_id JOIN contacts ct ON ct.id=c.contact_id WHERE ct.company_id=? AND m.type='audio' AND json_extract(m.metadata,'$.audio_delivery.state')='sending' AND datetime(m.created_at)>datetime('now','-10 minutes') LIMIT 1`,[companyId]);if(!pending)return;
 const key=receiptKey(companyId,event.externalId),existing=asJson(get('SELECT value FROM settings WHERE key=?',[key])?.value,{}),timestamp=Number(event.raw?.timestamp),times={...existing.times};
 if(Number.isFinite(timestamp)&&timestamp>0&&timestamp<8640000000000)times[event.status==='played'?'played':status]=new Date(timestamp*1000).toISOString();
 const reason=event.raw?.errors?.[0],error=reason?{code:reason.code||null,message:String(reason.error_data?.details||reason.message||reason.title||'Falha no envio').slice(0,500)}:existing.error;
 const strongest=existing.status&&rank[existing.status]>rank[status]?existing.status:status;
 run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[key,JSON.stringify({status:strongest,times,...(error?{error}:{})}),now()]);
 run("DELETE FROM settings WHERE key LIKE ? AND datetime(updated_at)<datetime('now','-1 day')",[`audio-receipt:${companyId}:%`]);
}
export function takeAudioReceipt(companyId,id){const key=receiptKey(companyId,id),receipt=asJson(get('SELECT value FROM settings WHERE key=?',[key])?.value,null);if(receipt)run('DELETE FROM settings WHERE key=?',[key]);return receipt;}
