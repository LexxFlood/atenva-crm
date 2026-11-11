import test from 'node:test';import assert from 'node:assert/strict';import ffmpeg from 'ffmpeg-static';
import {execFileSync} from 'node:child_process';import {mkdtempSync,readFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {normalizeVoiceAudio,voiceAudioReady} from '../src/voice-audio.js';
const directory=mkdtempSync(join(tmpdir(),'atenva-voice-test-'));
test('gravações WebM/Opus, MP4/Opus e OGG viram voz OGG/Opus mono',async()=>{
 try{
  assert.equal(voiceAudioReady(),true);
  for(const [extension,mime,codec] of [['webm','audio/webm;codecs=opus','libopus'],['mp4','audio/mp4','libopus'],['m4a','audio/mp4','aac'],['ogg','audio/ogg','libopus']]){
   const input=join(directory,`test.${extension}`);execFileSync(ffmpeg,['-nostdin','-hide_banner','-loglevel','error','-f','lavfi','-i','sine=frequency=440:duration=0.3','-ac','2','-c:a',codec,'-y',input]);
   const voice=await normalizeVoiceAudio(readFileSync(input).toString('base64'),mime);const bytes=Buffer.from(voice.base64,'base64');assert.equal(bytes.subarray(0,4).toString(),'OggS');assert.equal(bytes[bytes.indexOf('OpusHead')+9],1);assert.equal(voice.mimeType,'audio/ogg');assert.equal(voice.codec,'opus');assert.ok(voice.durationSeconds>=.29&&voice.durationSeconds<.5);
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
