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
const {routeApi,beginAgentCommandMessage,refreshAgentCommandMessage,finishAgentCommandMessage}=await import('../src/api.js');
const {ensureAgentChannels}=await import('../src/agent-channel-scope.js');
const {readAgentBehavior,agentOperatingBehaviorConfigured}=await import('../src/agent-behavior.js');
const {completeAgentCommand,companyAgentConfig}=await import('../src/agent.js');
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
let serial=0;
function fixture(){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Channel API',?,'active')",[`channel-api-${++serial}`]).lastInsertRowid);ensureCompanyPipelines(company);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,1,'owner',1)",[company]);
 run("INSERT INTO company_agent_config(company_id,name,enabled,autonomy_level) VALUES(?,'Original',0,0)",[company]);
 const a=String(90000+company*2),b=String(90001+company*2),numbers=[a,b].map(phone=>({phoneNumberId:phone,displayPhoneNumber:'+5511'+phone,accessToken:'fixture-token',appSecret:'fixture-app',verifyToken:'fixture-verify',businessAccountId:'12345'})),config={...numbers[0],numbers,activePhoneNumberId:a},iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY).digest(),iv),bytes=Buffer.concat([cipher.update(JSON.stringify(config)),cipher.final()]);
 run('INSERT INTO settings(key,value) VALUES(?,?)',[`integration:meta-whatsapp:${company}`,['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),bytes.toString('base64url')].join('.')]);ensureAgentChannels(company);
 const context={user:{id:1,companyId:company,role:'admin',companyRole:'owner',isMaster:true}},api=(method,path,body={})=>routeApi({method},null,new URL('http://fixture/api/'+path),body,context);return {company,a,b,context,api};
}
test('multiple-number agent reads require an explicit owned selection while channel metadata stays available',async()=>{
 const f=fixture();assert.equal((await f.api('GET','agent/channels')).channels.length,2);
 for(const path of ['agent/config','agent/workspace','agent/command/sessions','knowledge','knowledge?include=channels'])await assert.rejects(()=>f.api('GET',path),error=>error.statusCode===409&&error.code==='AGENT_CHANNEL_REQUIRED');
 assert.equal((await f.api('GET',`agent/config?phone_number_id=${f.a}`)).phone_number_id,f.a);
 await assert.rejects(()=>f.api('PUT',`agent/config?phone_number_id=${f.a}`,{phone_number_id:f.b,tone:'formal'}),error=>error.statusCode===400);
});
test('channel commands persist original instructions and formatting together, without enabling other agents or operating settings',async()=>{
 const f=fixture(),session=await f.api('POST',`agent/command/sessions?phone_number_id=${f.a}`),client_request_id=randomUUID(),path=`agent/command/sessions/${session.id}/messages?phone_number_id=${f.a}`,content='Use múltiplas perguntas e não use emojis.';
 const result=await f.api('POST',path,{content,client_request_id});assert.ok(result.actions.length>=1);assert.ok(result.actions.every(a=>a.status==='applied'));
 assert.equal(readAgentBehavior(f.company,f.a).questions,'multiple');assert.equal(readAgentBehavior(f.company,f.a).emojis,'off');assert.equal(readAgentBehavior(f.company,f.b).questions,'one');assert.equal(agentOperatingBehaviorConfigured(f.company,f.a),false);
 for(const phone of [f.a,f.b]){const c=companyAgentConfig(f.company,phone);assert.equal(c.enabled,0);assert.equal(c.autonomy_level,0);}
 const rules=await f.api('GET',`agent/learning?phone_number_id=${f.a}`);assert.ok(rules.some(r=>r.instruction===content));assert.equal((await f.api('GET',`agent/learning?phone_number_id=${f.b}`)).length,0);
 const again=await f.api('POST',path,{content,client_request_id});assert.equal(again.message.id,result.message.id);assert.equal(get("SELECT COUNT(*) n FROM agent_command_messages WHERE session_id=? AND role='user'",[session.id]).n,1);
 await assert.rejects(()=>f.api('POST',path,{content:'Outra mensagem',client_request_id}),error=>error.statusCode===409);
 await assert.rejects(()=>f.api('GET',`agent/command/sessions/${session.id}?phone_number_id=${f.b}`),error=>error.statusCode===404);
 await assert.rejects(()=>f.api('POST',path,{content,phone_number_id:f.b}),error=>error.statusCode===400);
});
test('a slow older communication command cannot overwrite a newer already applied instruction in the same channel',async()=>{
 const f=fixture(),session=await f.api('POST',`agent/command/sessions?phone_number_id=${f.a}`),older=beginAgentCommandMessage({sessionId:session.id,content:'Sempre use uma linguagem clara.',phoneNumberId:f.a,context:f.context}),newer=beginAgentCommandMessage({sessionId:session.id,content:'Sempre termine com uma despedida breve.',phoneNumberId:f.a,context:f.context});
 finishAgentCommandMessage({task:newer,plan:await completeAgentCommand(newer.prepared),context:f.context});
 const refreshed=refreshAgentCommandMessage({task:older,context:f.context});assert.throws(()=>finishAgentCommandMessage({task:refreshed,plan:{reply:'Ajuste',actions:[],model:{live:false}},context:f.context}),error=>error.code==='AGENT_COMMAND_SUPERSEDED');
 const rules=await f.api('GET',`agent/learning?phone_number_id=${f.a}`);assert.equal(rules.length,1);assert.match(rules[0].instruction,/despedida/);
});
