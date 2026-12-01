import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const folder=mkdtempSync(join(tmpdir(),'agent-transcription-'));
process.env.DATABASE_PATH=join(folder,'db');
for(const key of Object.keys(process.env))if(/^(?:ORACLE_|SUPABASE_|SNAPSHOT_)/.test(key)||key==='ATENVA_SNAPSHOT_PROVIDER')delete process.env[key];
const {prepareAgentTranscription,agentTranscriptResult,MAX_AGENT_AUDIO_BYTES}=await import('../src/agent-transcription.js');
const {runWithRequestContext}=await import('../src/request-context.js');
const {db}=await import('../src/db.js');
const nativeFetch=globalThis.fetch;
after(()=>{globalThis.fetch=nativeFetch;db.close();rmSync(folder,{recursive:true,force:true});});
const audio=Buffer.from([0x1a,0x45,0xdf,0xa3,0,1,2,3]).toString('base64');
test('operator audio validates bounded real container bytes and never accepts URLs or disguised documents',()=>{
 assert.equal(prepareAgentTranscription({audio_base64:audio,mime_type:'audio/webm;codecs=opus'}).bytes,8);
 for(const body of [{audio_base64:audio,mime_type:'text/plain'},{audio_base64:Buffer.from('<html>fake</html>').toString('base64'),mime_type:'audio/webm'},{audio_base64:'https://private.invalid/audio',mime_type:'audio/webm'},{audio_base64:'%',mime_type:'audio/webm'}])assert.throws(()=>prepareAgentTranscription(body),error=>error.statusCode===400);
 assert.throws(()=>prepareAgentTranscription({audio_base64:Buffer.alloc(MAX_AGENT_AUDIO_BYTES+1).toString('base64'),mime_type:'audio/webm'}),error=>error.statusCode===413);
});
test('request-scoped Vercel identity transcribes an operator audio without a static API key or any database mutation',async()=>{
 for(const key of ['TRANSCRIPTION_API_KEY','OPENAI_API_KEY','AI_API_URL','AI_API_KEY','AI_GATEWAY_API_KEY','VERCEL_OIDC_TOKEN'])delete process.env[key];
 let called=0;const before=db.prepare('SELECT total_changes() AS n').get().n;
 globalThis.fetch=async(url,options)=>{called++;assert.equal(url,'https://ai-gateway.vercel.sh/v4/ai/transcription-model');assert.equal(options.headers.Authorization,'Bearer synthetic-request-identity');assert.equal(options.headers['ai-model-id'],'openai/whisper-1');assert.deepEqual(JSON.parse(options.body),{audio,mediaType:'audio/webm'});return Response.json({text:'Use perguntas objetivas.'});};
 const result=await runWithRequestContext({headers:{'x-vercel-oidc-token':'synthetic-request-identity'}},()=>prepareAgentTranscription({audio_base64:audio,mime_type:'audio/webm'}).transcribe());
 assert.equal(agentTranscriptResult(result),'Use perguntas objetivas.');assert.equal(called,1);assert.equal(db.prepare('SELECT total_changes() AS n').get().n,before);
});
test('unavailable or unintelligible audio never becomes a fake successful transcript or an agent instruction',async()=>{
 globalThis.fetch=()=>assert.fail('No credentials must not contact a provider');
 const fallback=await prepareAgentTranscription({audio_base64:audio,mime_type:'audio/webm'}).transcribe();assert.throws(()=>agentTranscriptResult(fallback),error=>error.statusCode===503);
 for(const text of ['', '  ','Áudio sem fala identificável.','[Áudio sem transcrição] Ouça manualmente'])assert.throws(()=>agentTranscriptResult(text),error=>error.statusCode===503);
});
