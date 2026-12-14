import test from 'node:test';
import assert from 'node:assert/strict';
import {transcribeAudio} from '../src/audio-transcription.js';
test('existing gateway key transcribes voice without a new provider credential',async()=>{
 const original=globalThis.fetch;const keys=['TRANSCRIPTION_API_KEY','OPENAI_API_KEY','AI_API_URL','AI_GATEWAY_API_KEY'];const before=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 keys.forEach(k=>delete process.env[k]);process.env.AI_GATEWAY_API_KEY='gateway-fixture';
 globalThis.fetch=async(url,options)=>{assert.equal(url,'https://ai-gateway.vercel.sh/v4/ai/transcription-model');assert.equal(options.headers['ai-model-id'],'openai/whisper-1');assert.equal(options.headers.Authorization,'Bearer gateway-fixture');assert.deepEqual(JSON.parse(options.body),{audio:'T2dn',mediaType:'audio/ogg'});return Response.json({text:'Teste de transcrição.'});};
 try{assert.equal(await transcribeAudio('T2dn','audio/ogg; codecs=opus'),'Teste de transcrição.');}finally{globalThis.fetch=original;for(const k of keys){if(before[k]===undefined)delete process.env[k];else process.env[k]=before[k];}}
});
