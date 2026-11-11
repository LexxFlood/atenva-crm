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
  const input=join(directory,'recording'),output=join(directory,'voice.m4a');await writeFile(input,bytes,{mode:0o600});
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
  const compatible=(type==='audio/mp4'&&codec==='aac')||(type==='audio/aac'&&codec==='aac')||(type==='audio/mpeg'&&codec==='mp3')||(type==='audio/amr'&&['amr_nb','amr_wb'].includes(codec))||(type==='audio/ogg'&&codec==='opus'&&/Audio: opus[^\n]*mono/.test(streamInfo));
  if(compatible)return {base64:bytes.toString('base64'),mimeType:type,codec,sourceCodec:codec,durationSeconds:duration,waveform:levels,converted:false};
  // WebM and MP4/Opus recordings are not accepted by the Cloud API.
  // Keep the original for playback; use an AAC/M4A copy only for delivery.
  try{await execute(ffmpegPath,['-nostdin','-hide_banner','-loglevel','error','-threads','1','-protocol_whitelist','file,pipe','-f',format,'-i',input,'-map','0:a:0','-vn','-ac','1','-ar','44100','-c:a','aac','-b:a','32k','-t','301','-movflags','+faststart','-f','mp4','-y',output],{timeout:20000,killSignal:'SIGKILL',maxBuffer:256000});}
  catch{throw invalid('Não foi possível preparar esta gravação para envio. Grave o áudio novamente.');}
  const audio=await readFile(output);
  if(!audio.length||audio.length>1900000)throw invalid('A gravação excedeu o tamanho permitido para envio.');
  return {base64:audio.toString('base64'),mimeType:'audio/mp4',codec:'aac',sourceCodec:codec,durationSeconds:duration,waveform:levels,converted:true};
 }finally{await rm(directory,{recursive:true,force:true});}
}
