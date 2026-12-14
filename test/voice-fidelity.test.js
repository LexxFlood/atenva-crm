import test from 'node:test';import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';import ffmpeg from 'ffmpeg-static';
import {normalizeVoiceAudio} from '../src/voice-audio.js';
import {assertVoiceNoteFormat} from '../src/voice-note-format.js';
const execute=(args,input)=>execFileSync(ffmpeg,['-hide_banner','-loglevel','error',...args],{input,maxBuffer:8000000});
const signal=()=>execute(['-f','lavfi','-i','aevalsrc=(0.18*sin(2*PI*220*t)+0.10*sin(2*PI*1200*t)+0.06*sin(2*PI*3200*t))*(0.65+0.35*sin(2*PI*3*t)):s=48000:d=2','-ac','1','-c:a','pcm_s16le','-f','wav','pipe:1']);
const pcm=bytes=>execute(['-i','pipe:0','-ac','1','-ar','48000','-f','f32le','pipe:1'],bytes);
test('Opus do navegador vira Ogg finalizado e compatível sem cortes de duração',async()=>{
 for(const format of ['webm','mp4']){
  const source=execute(['-i','pipe:0','-c:a','libopus','-b:a','48k',...(format==='mp4'?['-movflags','frag_keyframe+empty_moov']:[]),'-f',format,'pipe:1'],signal());
  const prepared=await normalizeVoiceAudio(source.toString('base64'),`audio/${format}`),original=pcm(source),delivered=pcm(Buffer.from(prepared.base64,'base64'));
  assert.equal(prepared.reencoded,true);assert.equal(prepared.mimeType,'audio/ogg');assertVoiceNoteFormat(Buffer.from(prepared.base64,'base64'),prepared.mimeType);
  assert.equal(delivered.length,original.length,'o arquivo final deve ter exatamente a duração decodificada do original');
  let power=0,error=0;for(let i=4800;i<original.length/4-4800;i++){const a=original.readFloatLE(i*4),b=delivered.readFloatLE(i*4);power+=a*a;error+=(a-b)**2;}assert.ok(10*Math.log10(power/error)>25,'preservar a qualidade do sinal ao gerar o contêiner final');
 }
});
test('AAC mantém a duração e não recebe nova compressão de baixa qualidade',async()=>{
 const source=execute(['-i','pipe:0','-c:a','aac','-b:a','48k','-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1'],signal());
 const voice=await normalizeVoiceAudio(source.toString('base64'),'audio/mp4'),a=pcm(source),b=pcm(Buffer.from(voice.base64,'base64'));assert.equal(voice.reencoded,true);assert.equal(a.length,b.length);
 let power=0,error=0,silentWindows=0;
 for(let start=4800;start<a.length/4-4800;start+=960){let windowPower=0;for(let i=start;i<start+960;i++){const original=a.readFloatLE(i*4),delivered=b.readFloatLE(i*4);power+=original**2;error+=(original-delivered)**2;windowPower+=delivered**2;}if(windowPower/960<.000025)silentWindows++;}
 assert.equal(silentWindows,0);assert.ok(10*Math.log10(power/error)>20,'a conversão deve preservar o sinal de referência');
});

test('arquivos Ogg truncados, com CRC inválido ou sem EOS não podem ser enviados',async()=>{
 const voice=await normalizeVoiceAudio(signal().toString('base64'),'audio/wav'),valid=Buffer.from(voice.base64,'base64');
 assertVoiceNoteFormat(valid,'audio/ogg');
 for(const broken of [valid.subarray(0,valid.length-1),valid.subarray(0,Math.floor(valid.length/2)),(()=>{const copy=Buffer.from(valid);copy[copy.length-8]^=1;return copy;})()])assert.throws(()=>assertVoiceNoteFormat(broken,'audio/ogg'),e=>e.code==='INVALID_WHATSAPP_VOICE_NOTE');
});
test('fallback de reprodução gera MP3 real, não Ogg com extensão trocada',async()=>{
 const voice=await normalizeVoiceAudio(signal().toString('base64'),'audio/wav',{voiceNote:false,forceMp3:true});const bytes=Buffer.from(voice.base64,'base64');assert.equal(voice.mimeType,'audio/mpeg');assert.equal(voice.codec,'mp3');assert.equal(bytes.subarray(0,3).toString(),'ID3');assert.ok(pcm(bytes).length>0);
});
