import test from 'node:test';import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';import ffmpeg from 'ffmpeg-static';
import {normalizeVoiceAudio} from '../src/voice-audio.js';
const execute=(args,input)=>execFileSync(ffmpeg,['-hide_banner','-loglevel','error',...args],{input,maxBuffer:8000000});
const signal=()=>execute(['-f','lavfi','-i','aevalsrc=(0.18*sin(2*PI*220*t)+0.10*sin(2*PI*1200*t)+0.06*sin(2*PI*3200*t))*(0.65+0.35*sin(2*PI*3*t)):s=48000:d=2','-ac','1','-c:a','pcm_s16le','-f','wav','pipe:1']);
const pcm=bytes=>execute(['-i','pipe:0','-ac','1','-ar','48000','-f','f32le','pipe:1'],bytes);
test('Opus mono é entregue sem nova compressão nem alteração das amostras de voz',async()=>{
 for(const format of ['webm','mp4']){
  const source=execute(['-i','pipe:0','-c:a','libopus','-b:a','48k',...(format==='mp4'?['-movflags','frag_keyframe+empty_moov']:[]),'-f',format,'pipe:1'],signal());
  const prepared=await normalizeVoiceAudio(source.toString('base64'),`audio/${format}`),original=pcm(source),delivered=pcm(Buffer.from(prepared.base64,'base64'));
  assert.equal(prepared.reencoded,false);assert.equal(prepared.mimeType,'audio/ogg');
  assert.ok(delivered.length>=original.length);assert.ok(delivered.length-original.length<=960*4,'somente padding de até um frame Opus no final');
  assert.deepEqual(delivered.subarray(0,original.length),original,'não deve alterar amostras, remover sílabas ou introduzir pausas');
 }
});
test('AAC mantém a duração e não recebe nova compressão de baixa qualidade',async()=>{
 const source=execute(['-i','pipe:0','-c:a','aac','-b:a','48k','-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1'],signal());
 const voice=await normalizeVoiceAudio(source.toString('base64'),'audio/mp4'),a=pcm(source),b=pcm(Buffer.from(voice.base64,'base64'));assert.equal(voice.reencoded,true);assert.equal(a.length,b.length);
 let power=0,error=0,silentWindows=0;
 for(let start=4800;start<a.length/4-4800;start+=960){let windowPower=0;for(let i=start;i<start+960;i++){const original=a.readFloatLE(i*4),delivered=b.readFloatLE(i*4);power+=original**2;error+=(original-delivered)**2;windowPower+=delivered**2;}if(windowPower/960<.000025)silentWindows++;}
 assert.equal(silentWindows,0);assert.ok(10*Math.log10(power/error)>20,'a conversão deve preservar o sinal de referência');
});
