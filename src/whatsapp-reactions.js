import {get,run,asJson} from './db.js';
export function persistWhatsAppReaction(event,companyId,{outbound=false}={}){
 const reaction=event.raw?.reaction||event.reaction,targetId=String(reaction?.message_id||reaction?.messageId||'');
 const peer=String(outbound?event.to:event.from||'').replace(/\D/g,''),emoji=typeof reaction?.emoji==='string'?reaction.emoji.slice(0,32):'';
 if(!targetId||!/^\d{7,15}$/.test(peer))return {kind:'reaction',updated:false};
 const target=get(`SELECT m.id,m.metadata FROM messages m JOIN conversations c ON c.id=m.conversation_id JOIN contacts ct ON ct.id=c.contact_id
   WHERE m.whatsapp_message_id=? AND ct.company_id=? AND (ct.whatsapp_id=? OR replace(replace(replace(replace(replace(ct.phone,'+',''),' ',''),'-',''),'(',''),')','')=?)`,[targetId,companyId,peer,peer]);
 if(!target)return {kind:'reaction',updated:false};
 const metadata=asJson(target.metadata,{}),field=outbound?'reaction':'reaction_received',timestamp=Date.parse(event.timestamp||''),previous=Date.parse(metadata[field+'_updated_at']||'');
 if(Number.isFinite(timestamp)&&Number.isFinite(previous)&&Math.floor(timestamp/1000)<Math.floor(previous/1000))return {kind:'reaction',updated:false,stale:true};
 metadata[field]=emoji;if(Number.isFinite(timestamp))metadata[field+'_updated_at']=new Date(timestamp).toISOString();
 run('UPDATE messages SET metadata=? WHERE id=?',[JSON.stringify(metadata),target.id]);
 return {kind:'reaction',updated:true,messageId:target.id};
}
