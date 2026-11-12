import test from 'node:test';import assert from 'node:assert/strict';import ffmpeg from 'ffmpeg-static';
import {execFileSync} from 'node:child_process';import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {normalizeVoiceAudio,voiceAudioReady} from '../src/voice-audio.js';
import {assertVoiceNoteFormat} from '../src/voice-note-format.js';
test('gravações viram mensagens de voz OGG/Opus mono, preservando OGG nativo válido',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'atenva-voice-test-'));
 try{
  assert.equal(voiceAudioReady(),true);
  for(const [name,extension,mime,codec,channels] of [['webm','webm','audio/webm;codecs=opus','libopus',2],['mp4-opus','mp4','audio/mp4','libopus',2],['aac','m4a','audio/mp4','aac',2],['mp3','mp3','audio/mpeg','libmp3lame',2],['wav','wav','audio/wav','pcm_s16le',2],['native','ogg','audio/ogg','libopus',1],['stereo','ogg','audio/ogg','libopus',2],['vorbis','ogg','audio/ogg','libvorbis',1]]){
   const input=join(directory,`${name}.${extension}`);execFileSync(ffmpeg,['-nostdin','-hide_banner','-loglevel','error','-f','lavfi','-i','sine=frequency=440:duration=0.3','-ac',String(channels),'-c:a',codec,'-y',input]);
   const original=readFileSync(input),voice=await normalizeVoiceAudio(original.toString('base64'),mime),bytes=Buffer.from(voice.base64,'base64');
   assert.equal(voice.mimeType,'audio/ogg');assert.equal(voice.codec,'opus');assertVoiceNoteFormat(bytes,voice.mimeType);
   assert.equal(bytes.toString('ascii',0,4),'OggS');assert.equal(bytes[bytes.indexOf('OpusHead')+9],1);
   if(name==='native'){assert.deepEqual(bytes,original);assert.equal(voice.converted,false);}else assert.equal(voice.converted,true);
   const output=join(directory,'prepared.ogg');writeFileSync(output,bytes);execFileSync(ffmpeg,['-hide_banner','-loglevel','error','-i',output,'-f','null','-']);
   assert.equal(voice.waveform.length,40);assert.ok(voice.waveform.every(value=>Number.isInteger(value)&&value>=0&&value<=100));assert.ok(voice.durationSeconds>=.29&&voice.durationSeconds<.6);
  }
 }finally{rmSync(directory,{recursive:true,force:true});}
});
test('arquivos anexados podem continuar como áudio comum; MP3 não pode se passar por mensagem de voz',async()=>{
 const mp3=execFileSync(ffmpeg,['-hide_banner','-loglevel','error','-f','lavfi','-i','sine=frequency=440:duration=0.3','-c:a','libmp3lame','-f','mp3','pipe:1']);
 const file=await normalizeVoiceAudio(mp3.toString('base64'),'audio/mpeg',{voiceNote:false});assert.equal(file.mimeType,'audio/mpeg');assert.deepEqual(Buffer.from(file.base64,'base64'),mp3);
 const original=readFileSync(new URL('./fixtures/voice.ogg',import.meta.url));
 const attached=await normalizeVoiceAudio(original.toString('base64'),'audio/ogg',{voiceNote:false});assert.deepEqual(Buffer.from(attached.base64,'base64'),original);
 assert.throws(()=>assertVoiceNoteFormat(Buffer.from('ID3 fake mp3'),'audio/mpeg'),error=>error.code==='INVALID_WHATSAPP_VOICE_NOTE');
 const stereo=Buffer.from(original);stereo[stereo.indexOf('OpusHead')+9]=2;assert.throws(()=>assertVoiceNoteFormat(stereo,'audio/ogg'),error=>error.statusCode===400);
});
test('áudios inválidos são recusados antes de chamar qualquer provedor',async()=>{
 await assert.rejects(()=>normalizeVoiceAudio('','audio/ogg'),error=>error.statusCode===400);
 await assert.rejects(()=>normalizeVoiceAudio(Buffer.from('não é áudio').toString('base64'),'audio/mp4'),error=>error.statusCode===400);
 await assert.rejects(()=>normalizeVoiceAudio('a'.repeat(2600001),'audio/ogg'),error=>error.statusCode===400);
 await assert.rejects(()=>normalizeVoiceAudio('!!!!','audio/ogg'),error=>error.statusCode===400);
 await assert.rejects(()=>normalizeVoiceAudio('dGVzdA==','application/x-mpegURL'),error=>error.statusCode===400);
});
