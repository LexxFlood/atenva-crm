import ffmpegPath from 'ffmpeg-static';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {accessSync,constants} from 'node:fs';
export function voiceAudioReady(){try{accessSync(ffmpegPath,constants.X_OK);return true;}catch{return false;}}
const execute=promisify(execFile);
const invalid=message=>Object.assign(new Error(message),{statusCode:400});
export async function normalizeVoiceAudio(base64,mimeType){
 const type=String(mimeType||'').split(';')[0].trim().toLowerCase();
 const format=({'audio/ogg':'ogg','audio/webm':'matroska','audio/mp4':'mov','audio/aac':'aac','audio/mpeg':'mp3','audio/amr':'amr','audio/wav':'wav'})[type];
 if(!format)throw invalid('Formato de gravação não suportado. Grave novamente pelo microfone.');
 const encoded=String(base64||'').replace(/^data:[^,]+;base64,/,'');
 if(!encoded||encoded.length>2600000||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))throw invalid('Áudio vazio, inválido ou maior que 1,8 MB.');
 const bytes=Buffer.from(encoded,'base64');if(!bytes.length||bytes.length>1900000)throw invalid('O áudio deve ter até 1,8 MB.');
 const directory=await mkdtemp(join(tmpdir(),'atenva-voice-'));
 try{
  const input=join(directory,'recording'),output=join(directory,'voice.ogg');await writeFile(input,bytes,{mode:0o600});
  try{await execute(ffmpegPath,['-nostdin','-hide_banner','-loglevel','error','-threads','1','-protocol_whitelist','file,pipe','-f',format,'-i',input,'-map','0:a:0','-vn','-ac','1','-ar','48000','-c:a','libopus','-b:a','32k','-vbr','on','-application','voip','-t','301','-f','ogg','-y',output],{timeout:20000,killSignal:'SIGKILL',maxBuffer:256000});}
  catch{throw invalid('Não foi possível preparar esta gravação. Grave o áudio novamente antes de enviar.');}
  const audio=await readFile(output);let last=0n,pos=0;
  while(pos<audio.length){
   if(pos+27>audio.length||audio.toString('ascii',pos,pos+4)!=='OggS')throw invalid('A gravação não gerou um áudio válido.');
   const segments=audio[pos+26];if(pos+27+segments>audio.length)throw invalid('A gravação não gerou um áudio válido.');
   let size=27+segments;for(let index=0;index<segments;index++)size+=audio[pos+27+index];
   if(pos+size>audio.length)throw invalid('A gravação não gerou um áudio válido.');
   const value=audio.readBigUInt64LE(pos+6);if(value!==0xffffffffffffffffn&&value>last)last=value;pos+=size;
  }
  const duration=Number(last)/48000;
  if(duration>300.1)throw invalid('Grave um áudio de até 5 minutos.');
  const head=audio.indexOf('OpusHead');
  if(!audio.length||audio.length>1900000||head<0||audio[head+9]!==1||duration<=0)throw invalid('A gravação não gerou um áudio válido para o WhatsApp.');
  return {base64:audio.toString('base64'),mimeType:'audio/ogg',codec:'opus',durationSeconds:duration};
 }finally{await rm(directory,{recursive:true,force:true});}
}
