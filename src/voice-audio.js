import {MAX_CHAT_UPLOAD_BYTES,CHAT_UPLOAD_LIMIT_LABEL} from '../public/assets/chat-upload-policy.js';
import {assertVoiceNoteFormat} from './voice-note-format.js';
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
export async function normalizeVoiceAudio(base64,mimeType,{voiceNote=true,forceMp3=false,maxInputBytes=MAX_CHAT_UPLOAD_BYTES}={}){
 if(forceMp3)voiceNote=false;maxInputBytes=Math.min(3200000,Math.max(1,Number(maxInputBytes)||MAX_CHAT_UPLOAD_BYTES));
 const type=String(mimeType||'').split(';')[0].trim().toLowerCase();
 const format=({'audio/ogg':'ogg','audio/webm':'matroska','audio/mp4':'mov','audio/aac':'aac','audio/mpeg':'mp3','audio/amr':'amr','audio/wav':'wav'})[type];
 if(!format)throw invalid('Formato de gravação não suportado. Grave novamente pelo microfone.');
 const encoded=String(base64||'').replace(/^data:[^,]+;base64,/,'');
 if(!encoded||encoded.length>Math.ceil(maxInputBytes/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))throw invalid(`Áudio vazio, inválido ou maior que o limite de processamento (${CHAT_UPLOAD_LIMIT_LABEL} para envio).`);
 const bytes=Buffer.from(encoded,'base64');if(!bytes.length||bytes.length>maxInputBytes)throw invalid(`O áudio excede o limite de processamento (${CHAT_UPLOAD_LIMIT_LABEL} para envio).`);
 const directory=await mkdtemp(join(tmpdir(),'atenva-voice-'));
 try{
  const input=join(directory,'recording'),output=join(directory,voiceNote?'voice.ogg':'voice.mp3');await writeFile(input,bytes,{mode:0o600});
  let decoded;
  try{decoded=await execute(ffmpegPath,['-nostdin','-hide_banner','-loglevel','info','-threads','1','-protocol_whitelist','file,pipe','-f',format,'-i',input,'-map','0:a:0','-vn','-ac','1','-ar','1000','-t','301','-f','f32le','pipe:1'],{timeout:20000,killSignal:'SIGKILL',maxBuffer:2000000,encoding:'buffer'});}
  catch{throw invalid('Não foi possível ler esta gravação. Grave o áudio novamente antes de enviar.');}
  const pcm=decoded.stdout,duration=pcm.length/4000;
  if(duration>300.1)throw invalid('Grave um áudio de até 5 minutos.');
  if(!duration)throw invalid('A gravação está vazia.');
  const waveform=Array.from({length:40},(_,index)=>{const first=Math.floor(index*pcm.length/160),last=Math.floor((index+1)*pcm.length/160);let sum=0;for(let pos=first;pos<last;pos++)sum+=pcm.readFloatLE(pos*4)**2;return last>first?Math.sqrt(sum/(last-first)):0;});
  const peak=Math.max(...waveform,0.0001);const levels=waveform.map(value=>Math.round(value/peak*100));
  const streamInfo=decoded.stderr.toString();
  const codec=streamInfo.match(/Stream #0:\d+[^\n]*Audio: ([a-z0-9_]+)/i)?.[1]?.toLowerCase();
  let nativeOpus=false;if(type==='audio/ogg'&&codec==='opus'&&/Audio: opus[^\n]*mono/.test(streamInfo)){try{assertVoiceNoteFormat(bytes,type);nativeOpus=true;}catch{}}
  const compatible=forceMp3?(type==='audio/mpeg'&&codec==='mp3'):voiceNote?nativeOpus:((type==='audio/mpeg'&&codec==='mp3')||(type==='audio/amr'&&['amr_nb','amr_wb'].includes(codec))||nativeOpus);
  if(compatible)return {base64:bytes.toString('base64'),mimeType:type,codec,sourceCodec:codec,durationSeconds:duration,waveform:levels,converted:false,reencoded:false};
  // Playback keeps the original bytes. Delivery uses the format required for
  // a native WhatsApp voice note (audio.voice=true), or MP3 for an attached file.
  // Produce a finalized Ogg/Opus stream with fresh headers, timestamps and EOS.
  // Browser WebM/MP4 packets are not reused as a WhatsApp upload container.
  const encoding=voiceNote?['-ac','1','-ar','48000','-af','asetpts=N/SR/TB','-c:a','libopus','-b:a','64k','-vbr','constrained','-application','audio','-frame_duration','20','-f','ogg']:['-ac','1','-ar','44100','-c:a','libmp3lame','-b:a',forceMp3?'64k':'48k','-id3v2_version','3','-write_xing','1','-f','mp3'];
  try{await execute(ffmpegPath,['-nostdin','-hide_banner','-loglevel','error','-threads','1','-protocol_whitelist','file,pipe','-f',format,'-i',input,'-map','0:a:0','-vn',...encoding,'-t','301','-map_metadata','-1','-y',output],{timeout:20000,killSignal:'SIGKILL',maxBuffer:256000});}
  catch{throw invalid('Não foi possível preparar esta gravação para envio. Grave o áudio novamente.');}
  const audio=await readFile(output);
  if(!audio.length||audio.length>(voiceNote||forceMp3?3200000:1900000))throw invalid('A gravação excedeu o tamanho permitido para envio.');
  if(voiceNote)assertVoiceNoteFormat(audio,'audio/ogg');
  return {base64:audio.toString('base64'),mimeType:voiceNote?'audio/ogg':'audio/mpeg',codec:voiceNote?'opus':'mp3',sourceCodec:codec,durationSeconds:duration,waveform:levels,converted:true,reencoded:true};
 }finally{await rm(directory,{recursive:true,force:true});}
}
