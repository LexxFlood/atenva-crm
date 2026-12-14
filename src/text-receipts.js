import {createHash} from 'node:crypto';
import {get,run,asJson,now} from './db.js';
const keyFor=(company,id)=>`text-receipt:${company}:${createHash('sha256').update(String(id)).digest('hex')}`;
const rank={queued:0,sent:1,delivered:2,read:3,failed:4};
// A provider can acknowledge a text before the final CRM write completes.
export function bufferTextReceipt(company,event,status){
 if(!event.externalId||!(status in rank))return;
 if(get('SELECT m.id FROM messages m JOIN conversations c ON c.id=m.conversation_id JOIN contacts ct ON ct.id=c.contact_id WHERE m.whatsapp_message_id=? AND ct.company_id=?',[event.externalId,company]))return;
 const key=keyFor(company,event.externalId),previous=asJson(get('SELECT value FROM settings WHERE key=?',[key])?.value,{}),times={...previous.times};
 const timestamp=Number(event.raw?.timestamp);if(Number.isFinite(timestamp)&&timestamp>0&&timestamp<8640000000000)times[status]=new Date(timestamp*1000).toISOString();
 const reason=event.raw?.errors?.[0],error=reason?{code:reason.code||null,message:String(reason.error_data?.details||reason.message||reason.title||'Falha no envio').slice(0,500)}:previous.error;
 const strongest=previous.status&&rank[previous.status]>rank[status]?previous.status:status;
 run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[key,JSON.stringify({status:strongest,times,...(error?{error}:{})}),now()]);
 const prefix=`text-receipt:${company}:%`;
 run("DELETE FROM settings WHERE key LIKE ? AND (datetime(updated_at)<datetime('now','-1 day') OR key NOT IN (SELECT key FROM settings WHERE key LIKE ? ORDER BY updated_at DESC,key DESC LIMIT 200))",[prefix,prefix]);
}
export function takeTextReceipt(company,id){const key=keyFor(company,id),receipt=asJson(get('SELECT value FROM settings WHERE key=?',[key])?.value,null);if(receipt)run('DELETE FROM settings WHERE key=?',[key]);return receipt;}
