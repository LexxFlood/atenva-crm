import {asJson} from './db.js';

// Keep uploaded bytes in durable storage, never in message-list/send payloads.
export function messageForClient(message){
 const stored=message.metadata;
 const metadata={...(stored&&typeof stored==='object'&&!Array.isArray(stored)?stored:asJson(stored,{}))};
 if(metadata.audio_data){metadata.media_available=true;delete metadata.audio_data;}
 if(metadata.attachment){const {data,...attachment}=metadata.attachment;metadata.attachment=attachment;if(data)metadata.media_available=true;const media=metadata.media||{};metadata.media={...media,type:media.type||attachment.type,mime_type:media.mime_type||attachment.mime_type,filename:media.filename||attachment.filename,caption:media.caption||attachment.caption};}
 return {...message,metadata};
}
