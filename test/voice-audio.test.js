import test from 'node:test';import assert from 'node:assert/strict';import ffmpeg from 'ffmpeg-static';
import {execFileSync} from 'node:child_process';import {mkdtempSync,readFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {normalizeVoiceAudio,voiceAudioReady} from '../src/voice-audio.js';
const directory=mkdtempSync(join(tmpdir(),'atenva-voice-test-'));
test('preserva áudios compatíveis e prepara AAC/M4A para WebM e MP4/Opus, sem converter para OGG',async()=>{
 try{
  assert.equal(voiceAudioReady(),true);
  for(const [extension,mime,codec] of [['webm','audio/webm;codecs=opus','libopus'],['mp4','audio/mp4','libopus'],['m4a','audio/mp4','aac'],['ogg','audio/ogg','libopus']]){
   const input=join(directory,`test.${extension}`);execFileSync(ffmpeg,['-nostdin','-hide_banner','-loglevel','error','-f','lavfi','-i','sine=frequency=440:duration=0.3','-ac',extension==='ogg'?'1':'2','-c:a',codec,'-y',input]);
   const original=readFileSync(input);const voice=await normalizeVoiceAudio(original.toString('base64'),mime);const bytes=Buffer.from(voice.base64,'base64');
   if(extension==='ogg'||extension==='m4a'){assert.deepEqual(bytes,original);assert.equal(voice.converted,false);}else{assert.equal(voice.converted,true);assert.equal(bytes.toString('ascii',4,8),'ftyp');assert.equal(voice.mimeType,'audio/mp4');assert.equal(voice.codec,'aac');}
   assert.equal(voice.waveform.length,40);assert.ok(voice.waveform.every(value=>Number.isInteger(value)&&value>=0&&value<=100));assert.ok(voice.durationSeconds>=.29&&voice.durationSeconds<.6);

  }
 }finally{rmSync(directory,{recursive:true,force:true});}
});
test('áudios inválidos são recusados antes de chamar qualquer provedor',async()=>{
 await assert.rejects(()=>normalizeVoiceAudio('','audio/ogg'),error=>error.statusCode===400);
 await assert.rejects(()=>normalizeVoiceAudio(Buffer.from('não é áudio').toString('base64'),'audio/mp4'),error=>error.statusCode===400);
 await assert.rejects(()=>normalizeVoiceAudio('a'.repeat(2600001),'audio/ogg'),error=>error.statusCode===400);
 await assert.rejects(()=>normalizeVoiceAudio('!!!!','audio/ogg'),error=>error.statusCode===400);
 await assert.rejects(()=>normalizeVoiceAudio('dGVzdA==','application/x-mpegURL'),error=>error.statusCode===400);
});
