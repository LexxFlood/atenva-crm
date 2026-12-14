import {all,asJson} from './db.js';
export function logRecentAudioDeliveryFailures(){
 const failures=all("SELECT metadata FROM messages WHERE type='audio' AND direction='outbound' AND status='failed' ORDER BY id DESC LIMIT 5");
 const details=[];const counts=new Map();for(const row of failures){const metadata=asJson(row.metadata,{});const error=typeof metadata.delivery_error==='string'?asJson(metadata.delivery_error,{}):metadata.delivery_error;const code=Number(error?.code);if(Number.isSafeInteger(code)&&code>0){counts.set(code,(counts.get(code)||0)+1);details.push({code,reason:String(error.message||'').replace(/https?:\/\/\S+/g,'[URL]').replace(/[A-Za-z0-9_-]{25,}/g,'[id]').replace(/\d{6,}/g,'[id]').slice(0,500),format:metadata.provider_mime_type||metadata.mime_type||null,codec:metadata.provider_audio_codec||metadata.audio_codec||null});}}
 if(details.length)console.warn('[whatsapp-audio-delivery-details]',JSON.stringify(details));
 if(counts.size)console.warn('[whatsapp-audio-delivery-codes]',JSON.stringify([...counts].map(([code,count])=>({code,count}))));
}
