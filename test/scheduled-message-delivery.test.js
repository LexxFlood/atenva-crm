import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {createCipheriv,createHash,randomBytes,randomUUID} from 'node:crypto';
const directory=mkdtempSync('/workspace/scheduled-delivery-');
for(const key of Object.keys(process.env))if(/^(?:ORACLE_|SUPABASE_|SNAPSHOT_|AI_|OPENAI_|TRANSCRIPTION_)/.test(key)||key==='ATENVA_SNAPSHOT_PROVIDER')delete process.env[key];
Object.assign(process.env,{DATABASE_PATH:join(directory,'fixture.db'),NODE_ENV:'test',WHATSAPP_SIMULATE:'false',INTEGRATION_ENCRYPTION_KEY:'schedule-synthetic-fixture-only'});
const {db,run,get,all}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi,processScheduledMessages}=await import('../src/api.js');
const {ensureAgentChannels}=await import('../src/agent-channel-scope.js');
const originalFetch=globalThis.fetch;let calls=[],respond=null,serial=0;
globalThis.fetch=async(url,options={})=>{
 const address=new URL(url);assert.equal(address.hostname,'graph.facebook.com','Real network is forbidden');assert.match(address.pathname,/\/messages$/);assert.equal(options.method,'POST');
 const call={url:address,body:JSON.parse(options.body),authorization:options.headers.Authorization};calls.push(call);
 return respond?respond(call):Response.json({messages:[{id:`wamid.schedule.fixture.${randomUUID()}`} ]});
};
after(()=>{globalThis.fetch=originalFetch;db.close();rmSync(directory,{recursive:true,force:true});});
const future=()=>new Date(Date.now()+3600000).toISOString(),past=()=>new Date(Date.now()-60000).toISOString();
function fixture({type='lead',activeConnected=true,conversationConnected=true}={}){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Scheduler',?,'active')",[`schedule-${++serial}`]).lastInsertRowid);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,1,'owner',1)",[company]);
 const phone=`99000${company}1`,other=`99000${company}2`,recipient=`5511999${String(company).padStart(6,'0')}`;
 const number=(id,connected)=>({phoneNumberId:id,businessAccountId:`88000${company}`,accessToken:`fixture-token-${id}`,appSecret:'synthetic-app',verifyToken:'synthetic-verify',apiVersion:'v26.0',...(connected?{connectedAt:'2026-01-01T00:00:00Z',webhooksSubscribed:true}:{connectedAt:null,webhooksSubscribed:false})});
 const numbers=[number(phone,conversationConnected),number(other,activeConnected)],payload={...numbers[1],activePhoneNumberId:other,numbers},iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY).digest(),iv),bytes=Buffer.concat([cipher.update(JSON.stringify(payload)),cipher.final()]);
 run('INSERT INTO settings(key,value) VALUES(?,?)',[`integration:meta-whatsapp:${company}`,['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),bytes.toString('base64url')].join('.')]);ensureAgentChannels(company);
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone,whatsapp_id,consent_status,commercial_type) VALUES(?,'Person',?,?,'granted',?)",[company,'+'+recipient,recipient,type]).lastInsertRowid),conversation=Number(run("INSERT INTO conversations(contact_id,phone_number_id,mode,assigned_to,customer_window_until) VALUES(?,?,'human',1,?)",[contact,phone,new Date(Date.now()+86400000).toISOString()]).lastInsertRowid);
 const context={user:{id:1,companyId:company,role:'admin',companyRole:'owner',isMaster:true}},api=(method,path,body={})=>routeApi({method},null,new URL('http://fixture'+path),body,context);
 return {company,phone,other,recipient,contact,conversation,api,save:body=>api('POST',`/api/conversations/${conversation}/schedules`,body)};
}
async function schedule(f,entry={}){const result=await f.save({client_request_id:randomUUID(),items:[{kind:'followup',send_at:future(),content:'Mensagem agendada',...entry}]});return result.created[0].id;}
const due=id=>run('UPDATE scheduled_messages SET send_at=? WHERE id=?',[past(),id]);
const row=id=>get('SELECT * FROM scheduled_messages WHERE id=?',[id]);
const messages=id=>all("SELECT * FROM messages WHERE json_valid(metadata) AND json_extract(metadata,'$.scheduled_message_id')=?",[id]);
const processDue=f=>processScheduledMessages(f.company,{inboundResult:{processed:0,failed:0,results:[]},withDatabase:async callback=>callback()});
function template(f,body='Olá {{1}}, seu pedido {{2}} está pronto.'){return Number(run("INSERT INTO message_templates(company_id,meta_name,provider_name,display_name,category,body,status,source) VALUES(?,?,?,'Modelo','utility',?,'approved','meta')",[f.company,`schedule_template_${f.company}_${++serial}`,`provider_${serial}`,body]).lastInsertRowid);}

test('save and worker retain exact tenant and conversation source despite another selected number',async()=>{
 calls=[];respond=null;const f=fixture({type:'supplier',activeConnected:false}),foreign=fixture(),request={client_request_id:randomUUID(),items:[{kind:'followup',send_at:future(),content:'Somente empresa certa'}]};
 const first=await f.save(request),again=await f.save(request),id=first.created[0].id;assert.deepEqual(again,first);
 const payload=JSON.parse(row(id).payload);assert.equal(payload.company_id,f.company);assert.equal(payload.phone_number_id,f.phone);
 await processDue(f);assert.equal(calls.length,0);due(id);const foreignId=await schedule(foreign);due(foreignId);
 await Promise.all([processDue(f),processDue(f)]);assert.equal(calls.length,1);assert.equal(calls[0].url.pathname,`/v26.0/${f.phone}/messages`);assert.equal(calls[0].body.to,f.recipient);assert.equal(calls[0].authorization,`Bearer fixture-token-${f.phone}`);assert.equal(row(id).status,'sent');assert.equal(row(foreignId).status,'scheduled');assert.equal(messages(id).length,1);
 await processDue(f);assert.equal(calls.length,1);assert.equal(get('SELECT mode FROM conversations WHERE id=?',[f.conversation]).mode,'human');
 await assert.rejects(()=>foreign.api('DELETE',`/api/scheduled-messages/${id}`),error=>error.statusCode===404);
 await assert.rejects(()=>foreign.api('POST',`/api/conversations/${f.conversation}/schedules`,request),error=>error.statusCode===404);
 const disconnected=fixture({conversationConnected:false});await assert.rejects(()=>schedule(disconnected),error=>error.statusCode===409);
});

test('invalid template identifiers, foreign templates, consent and future windows reject before any save',async()=>{
 const f=fixture(),foreign=fixture(),foreignTemplate=template(foreign),count=()=>get('SELECT COUNT(*) AS count FROM scheduled_messages').count,before=count();
 for(const template_id of ['bad',0,-1,true,1.5,foreignTemplate])await assert.rejects(()=>schedule(f,{template_id}),error=>error.statusCode===400);
 await assert.rejects(()=>schedule(f,{send_at:new Date(Date.now()+172800000).toISOString()}),/24 horas/);
 run("UPDATE contacts SET consent_status='revoked' WHERE id=?",[f.contact]);await assert.rejects(()=>schedule(f),error=>error.statusCode===409);
 assert.equal(count(),before);
});

test('cancel prevents delivery; cancellation after claim is rejected while concurrent workers never resend',async()=>{
 calls=[];respond=null;const f=fixture(),cancelled=await schedule(f);due(cancelled);assert.deepEqual(await f.api('DELETE',`/api/scheduled-messages/${cancelled}`),{cancelled:true});await processDue(f);assert.equal(calls.length,0);
 const id=await schedule(f);due(id);let release,entered;const started=new Promise(resolve=>entered=resolve),gate=new Promise(resolve=>release=resolve);
 respond=async()=>{entered();await gate;return Response.json({messages:[{id:'wamid.claimed.fixture'}]});};
 const pending=processDue(f);await started;try{await assert.rejects(()=>f.api('DELETE',`/api/scheduled-messages/${id}`),error=>error.statusCode===409);await processDue(f);assert.equal(calls.length,1);}finally{release();await pending;respond=null;}
 assert.equal(row(id).status,'sent');assert.equal(messages(id).length,1);
});

test('source change, revoked consent and closed window are rechecked when a message becomes due',async()=>{
 calls=[];respond=null;
 for(const change of ['source','recipient','consent','window']){
  const f=fixture(),id=await schedule(f);due(id);
  if(change==='source')run('UPDATE conversations SET phone_number_id=? WHERE id=?',[f.other,f.conversation]);
  if(change==='recipient')run('UPDATE contacts SET phone=?,whatsapp_id=? WHERE id=?',['+5511988887777','5511988887777',f.contact]);
  if(change==='consent')run("UPDATE contacts SET consent_status='revoked' WHERE id=?",[f.contact]);
  if(change==='window')run('UPDATE conversations SET customer_window_until=? WHERE id=?',[past(),f.conversation]);
  await processDue(f);assert.equal(row(id).status,['source','recipient'].includes(change)?'cancelled':'failed');assert.equal(messages(id).length,0);
 }
 assert.equal(calls.length,0);
});

test('approved templates deliver after 24 hours with exact variables and history matches provider content',async()=>{
 calls=[];respond=null;const f=fixture(),templateId=template(f);run('UPDATE conversations SET customer_window_until=? WHERE id=?',[past(),f.conversation]);
 run('INSERT INTO settings(key,value) VALUES(?,?)',[`message-signature:${f.company}:1:conversation:${f.conversation}`,JSON.stringify({enabled:true,attendant_id:1})]);
 const id=await schedule(f,{template_id:templateId,variables:['Maria','123'],content:''});due(id);await processDue(f);
 assert.equal(row(id).status,'sent',row(id).last_error);assert.equal(calls.length,1);assert.equal(calls[0].body.type,'template');assert.deepEqual(calls[0].body.template.components,[{type:'body',parameters:[{type:'text',text:'Maria'},{type:'text',text:'123'}]}]);assert.equal(messages(id)[0].content,'Olá Maria, seu pedido 123 está pronto.');
 const changed=await schedule(f,{template_id:templateId,variables:['Ana','456']});due(changed);let claimed=false;
 await processScheduledMessages(f.company,{inboundResult:{processed:0,failed:0},withDatabase:async callback=>{const value=callback();if(!claimed&&row(changed).claimed_at){claimed=true;run("UPDATE message_templates SET status='draft' WHERE id=?",[templateId]);}return value;}});
 assert.equal(claimed,true);assert.equal(row(changed).status,'failed');assert.equal(calls.length,1);
});

test('explicit provider rejection retries once safely; unknown acceptance fails without automatic replay',async()=>{
 calls=[];const f=fixture(),retry=await schedule(f);due(retry);let attempt=0;
 respond=()=>++attempt===1?Response.json({error:{message:'Limit',code:130429}},{status:429}):Response.json({messages:[{id:'wamid.retried.fixture'}]});
 await processDue(f);assert.equal(row(retry).status,'scheduled');assert.equal(row(retry).claimed_at,null);assert.equal(row(retry).attempts,1);assert.ok(new Date(row(retry).send_at).getTime()>Date.now());
 due(retry);await processDue(f);assert.equal(row(retry).status,'sent');assert.equal(row(retry).attempts,2);assert.equal(messages(retry).length,1);await processDue(f);assert.equal(calls.length,2);
 const unknown=await schedule(f);due(unknown);respond=()=>{throw Error('Connection lost after request');};await processDue(f);assert.equal(row(unknown).status,'failed');await processDue(f);assert.equal(calls.length,3);assert.equal(messages(unknown).length,0);respond=null;
});

test('manual retry never replays known accepted parts or persisted outbound messages',async()=>{
 const f=fixture(),foreign=fixture();
 for(const persisted of [false,true]){
  const id=await schedule(f);run("UPDATE scheduled_messages SET status='failed',payload=json_set(payload,'$.accepted_parts',?) WHERE id=?",[persisted?0:1,id]);
  if(persisted)run("INSERT INTO messages(conversation_id,direction,sender_type,content,status,metadata) VALUES(?,'outbound','system','Já enviado','sent',?)",[f.conversation,JSON.stringify({scheduled_message_id:id})]);
  await assert.rejects(()=>f.api('POST',`/api/automations/scheduled/${id}/retry`,{reviewed_delivery:true}),error=>error.statusCode===409);assert.equal(row(id).status,'failed');
  await assert.rejects(()=>foreign.api('POST',`/api/automations/scheduled/${id}/retry`,{reviewed_delivery:true}),error=>error.statusCode===404);
 }
});
