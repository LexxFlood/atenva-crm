import {transcribeAudio} from './audio-transcription.js';

export const MAX_AGENT_AUDIO_BYTES=3*1024*1024;
export const MAX_AGENT_AUDIO_REQUEST_BYTES=4300000;
const invalid=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const signatures={
 'audio/webm':bytes=>bytes.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3])),
 'audio/ogg':bytes=>bytes.subarray(0,4).toString()==='OggS',
 'audio/mp4':bytes=>bytes.subarray(4,8).toString()==='ftyp',
 'audio/mpeg':bytes=>bytes.subarray(0,3).toString()==='ID3'||(bytes[0]===255&&(bytes[1]&224)===224),
 'audio/wav':bytes=>bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WAVE',
 'audio/aac':bytes=>bytes[0]===255&&(bytes[1]&246)===240,
 'audio/flac':bytes=>bytes.subarray(0,4).toString()==='fLaC',
 'audio/amr':bytes=>bytes.subarray(0,5).toString()==='#!AMR'
};

export function prepareAgentTranscription(body){
 if(!body||typeof body!=='object'||Array.isArray(body))throw invalid('Envie uma gravação de áudio.');
 const mime=String(body.mime_type||'').split(';')[0].trim().toLowerCase();
 const type=({'audio/x-wav':'audio/wav','audio/x-m4a':'audio/mp4','audio/mp3':'audio/mpeg'})[mime]||mime;
 if(!Object.hasOwn(signatures,type))throw invalid('Escolha um arquivo de áudio compatível ou grave pelo microfone.');
 const raw=typeof body.audio_base64==='string'?body.audio_base64:'';
 if(raw.length>Math.ceil(MAX_AGENT_AUDIO_BYTES/3)*4+120)throw invalid('Envie um áudio de até 3 MB.',413);
 const data=raw.replace(/^data:[^,]{1,100};base64,/,'').trim();
 if(data.length>Math.ceil(MAX_AGENT_AUDIO_BYTES/3)*4)throw invalid('Envie um áudio de até 3 MB.',413);
 if(!data||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))throw invalid('A gravação de áudio está vazia ou inválida.');
 const bytes=Buffer.from(data,'base64');
 if(!bytes.length||bytes.length>MAX_AGENT_AUDIO_BYTES)throw invalid('Envie um áudio de até 3 MB.',413);
 if(bytes.toString('base64').replace(/=+$/,'')!==data.replace(/=+$/,'')||!signatures[type](bytes))throw invalid('Não foi possível reconhecer esta gravação. Grave novamente ou escolha outro áudio.');
 return {mimeType:type,bytes:bytes.length,transcribe:()=>transcribeAudio(bytes.toString('base64'),type)};
}

export function agentTranscriptResult(value){
 const text=String(value||'').trim();
 if(!text||/^\[Áudio sem transcrição\]|^Áudio sem fala identificável\./i.test(text))throw invalid('A transcrição não está disponível. Tente novamente ou escreva sua mensagem.',503);
 return text.slice(0,5000);
}
