// Native WhatsApp voice notes require mono Ogg/Opus, not an MP3 audio attachment.
export function assertVoiceNoteFormat(bytes,mimeType){
 const type=String(mimeType||'').split(';')[0].trim().toLowerCase();
 const header=bytes.indexOf(Buffer.from('OpusHead'));
 if(type!=='audio/ogg'||bytes.subarray(0,4).toString('ascii')!=='OggS'||header<0||header>64||bytes[header+9]!==1){
  throw Object.assign(new Error('A mensagem de voz deve usar OGG/Opus mono. Grave novamente pelo microfone.'),{statusCode:400,code:'INVALID_WHATSAPP_VOICE_NOTE'});
 }
}
