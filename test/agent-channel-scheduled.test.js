import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCipheriv,createHash,randomBytes,randomUUID} from 'node:crypto';
const folder=mkdtempSync(join(tmpdir(),'agent-channel-api-'));
Object.assign(process.env,{DATABASE_PATH:join(folder,'db'),INTEGRATION_ENCRYPTION_KEY:'synthetic-channel-api-key',WHATSAPP_SIMULATE:'true',NODE_ENV:'test'});
for(const key of Object.keys(process.env))if(/^(?:ORACLE_|SUPABASE_|SNAPSHOT_)/.test(key)||key==='ATENVA_SNAPSHOT_PROVIDER'||/^(?:AI_|OPENAI_|TRANSCRIPTION_)/.test(key))delete process.env[key];
const {db,run,get,ensureCompanyPipelines}=await import('../src/db.js');const {seed}=await import('../src/seed.js');seed();
const {routeApi,processScheduledMessages,beginAgentCommandMessage,refreshAgentCommandMessage,finishAgentCommandMessage}=await import('../src/api.js');
const {ensureAgentChannels}=await import('../src/agent-channel-scope.js');
const {readAgentBehavior,agentOperatingBehaviorConfigured}=await import('../src/agent-behavior.js');
const {completeAgentCommand,companyAgentConfig}=await import('../src/agent.js');
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
const nativeFetch=globalThis.fetch;after(()=>{globalThis.fetch=nativeFetch;});
let serial=0;
function fixture(){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Channel API',?,'active')",[`channel-api-${++serial}`]).lastInsertRowid);ensureCompanyPipelines(company);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,1,'owner',1)",[company]);
 run("INSERT INTO company_agent_config(company_id,name,enabled,autonomy_level) VALUES(?,'Original',0,0)",[company]);
 const a=String(90000+company*2),b=String(90001+company*2),numbers=[a,b].map(phone=>({phoneNumberId:phone,displayPhoneNumber:'+5511'+phone,accessToken:'fixture-token',appSecret:'fixture-app',verifyToken:'fixture-verify',businessAccountId:'12345'})),config={...numbers[0],numbers,activePhoneNumberId:a},iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY).digest(),iv),bytes=Buffer.concat([cipher.update(JSON.stringify(config)),cipher.final()]);
 run('INSERT INTO settings(key,value) VALUES(?,?)',[`integration:meta-whatsapp:${company}`,['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),bytes.toString('base64url')].join('.')]);ensureAgentChannels(company);
 const context={user:{id:1,companyId:company,role:'admin',companyRole:'owner',isMaster:true}},api=(method,path,body={})=>routeApi({method},null,new URL('http://fixture/api/'+path),body,context);return {company,a,b,context,api};
}
const {agentBehaviorVersion}=await import('../src/agent-runtime.js');
function dialog(f,phone){const contact=Number(run("INSERT INTO contacts(company_id,name,phone,whatsapp_id,consent_status) VALUES(?,'Person',?,?,'granted')",[f.company,'+55119999'+phone,'55119999'+phone]).lastInsertRowid),conversation=Number(run("INSERT INTO conversations(contact_id,phone_number_id,mode,customer_window_until) VALUES(?,?,'autopilot',?)",[contact,phone,new Date(Date.now()+86400000).toISOString()]).lastInsertRowid);run("INSERT INTO messages(conversation_id,direction,sender_type,content,status,metadata) VALUES(?,'inbound','contact','Quero continuar o atendimento.','received',?)",[conversation,JSON.stringify({phone_number_id:phone})]);return conversation;}
function scheduled(f,conversation,phone){return Number(run("INSERT INTO scheduled_messages(conversation_id,send_at,payload) VALUES(?,?,?)",[conversation,new Date(Date.now()-60000).toISOString(),JSON.stringify({automatic:true,phone_number_id:phone,content:'Texto antigo da retomada.',agent_behavior_version:agentBehaviorVersion(f.company,phone)})]).lastInsertRowid);}
function provider(callback){Object.assign(process.env,{AI_API_URL:'https://scheduled-model.fixture.test/v1/chat/completions',AI_API_KEY:'synthetic-only',AI_MODEL:'fixture'});globalThis.fetch=async(url,options)=>{assert.equal(String(url),process.env.AI_API_URL,'Real network is forbidden');const response=await callback(JSON.parse(options.body));return Response.json({choices:[{message:{content:JSON.stringify({response,analysis:{intent:'duvida_geral',confidence:.99},applied_rule_ids:[],source_ids:[],contact_updates:[]})}}]});};}
const outs=conversation=>db.prepare("SELECT * FROM messages WHERE conversation_id=? AND direction='outbound' ORDER BY id").all(conversation);
test('scheduled automatic sends use fresh number instructions, and another disabled number never borrows their enabled agent',async()=>{
 const f=fixture();await f.api('PUT',`agent/config?phone_number_id=${f.a}`,{enabled:true});const a=dialog(f,f.a),b=dialog(f,f.b),one=scheduled(f,a,f.a),two=scheduled(f,b,f.b);
 await f.api('POST',`agent/learning?phone_number_id=${f.a}`,{instruction:'Termine todas as respostas com Até logo Alfa.',approve:true});
 let calls=0;provider(body=>{calls++;assert.match(body.messages[0].content,/Até logo Alfa/);return 'Podemos continuar. Até logo Alfa.';});
 const result=await processScheduledMessages(f.company);assert.equal(result.failed,0);assert.equal(calls,1);assert.equal(get('SELECT status FROM scheduled_messages WHERE id=?',[one]).status,'sent');assert.equal(get('SELECT status FROM scheduled_messages WHERE id=?',[two]).status,'cancelled');assert.equal(outs(b).length,0);assert.equal(outs(a).length,1);assert.match(outs(a)[0].content,/Até logo Alfa/);assert.doesNotMatch(outs(a)[0].content,/Texto antigo/);assert.equal(JSON.parse(outs(a)[0].metadata).phone_number_id,f.a);
 await processScheduledMessages(f.company);assert.equal(outs(a).length,1);
});
test('a knowledge update during follow-up generation discards its old reply before WhatsApp delivery',async()=>{
 const f=fixture();await f.api('PUT',`agent/config?phone_number_id=${f.a}`,{enabled:true});const conversation=dialog(f,f.a),row=scheduled(f,conversation,f.a);
 provider(async()=>{await f.api('POST',`knowledge?phone_number_id=${f.a}`,{title:'Nova política',content:'Nova orientação válida imediatamente.',is_authoritative:true});return 'Resposta que ficou antiga.';});
 await processScheduledMessages(f.company);assert.equal(outs(conversation).length,0);assert.equal(get('SELECT status FROM scheduled_messages WHERE id=?',[row]).status,'cancelled');
});
test('a change on another number cannot cancel an otherwise valid follow-up',async()=>{
 const f=fixture();await f.api('PUT',`agent/config?phone_number_id=${f.a}`,{enabled:true});const conversation=dialog(f,f.a),row=scheduled(f,conversation,f.a);
 provider(async()=>{await f.api('POST',`knowledge?phone_number_id=${f.b}`,{title:'Política Beta',content:'Apenas Beta muda.',is_authoritative:true});return 'Resposta atual de Alfa.';});
 await processScheduledMessages(f.company);assert.equal(outs(conversation).length,1);assert.equal(get('SELECT status FROM scheduled_messages WHERE id=?',[row]).status,'sent');
});
test('an instruction changed after the first accepted part prevents every remaining old part and never replays it',async()=>{
 const f=fixture();await f.api('PUT',`agent/config?phone_number_id=${f.a}`,{enabled:true,behavior:{message_splitting:'split',message_length:'detailed',grouping_seconds:0,operating_hours:{mode:'always'}}});const conversation=dialog(f,f.a),row=scheduled(f,conversation,f.a);let changed=false;
 provider(()=>('Primeira explicação detalhada para continuar o atendimento. '.repeat(8))+'\n\n'+('Segunda explicação detalhada que não deve ser enviada. '.repeat(8)));
 await processScheduledMessages(f.company,{withDatabase:async callback=>{const result=await callback();if(outs(conversation).length===1&&!changed){changed=true;await f.api('POST',`knowledge?phone_number_id=${f.a}`,{title:'Nova regra urgente',content:'Interrompa a orientação anterior e aguarde a próxima resposta.',is_authoritative:true});}return result;}});
 assert.equal(changed,true);assert.equal(outs(conversation).length,1);assert.ok(JSON.parse(outs(conversation)[0].metadata).part_count>1);assert.equal(get('SELECT status FROM scheduled_messages WHERE id=?',[row]).status,'cancelled');await processScheduledMessages(f.company);assert.equal(outs(conversation).length,1);
});
