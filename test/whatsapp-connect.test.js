import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const folder=mkdtempSync(join(tmpdir(),'atenva-wa-connect-'));
process.env.DATABASE_PATH=join(folder,'crm.db');
process.env.SESSION_SECRET='isolated-whatsapp-test-session';
process.env.WHATSAPP_SIMULATE='false';
const {db,get,run}=await import('../src/db.js');
const {ensureAdminCredentials}=await import('../src/auth.js');
const {routeApi,processWebhook}=await import('../src/api.js');
const {connectWhatsAppDirect,metaConfig,companyForMetaIdentifiers}=await import('../src/integrations.js');
const {verifySignature}=await import('../src/whatsapp.js');
const {managedWhatsAppVerifyToken,managedWhatsAppChallenge}=await import('../src/whatsapp-verification.js');
ensureAdminCredentials();
let sequence=0;
function tenant(){const index=++sequence;const id=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES (?,?,'active')",[`WhatsApp ${index}`,`wa-${index}`]).lastInsertRowid);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (?,1,'owner',1)",[id]);return id;}
const credentials=(phone='550001')=>({app_id:'123456',app_secret:'fixture-app-secret',access_token:'fixture-access-token',phone_number_id:phone,business_account_id:'440001'});
const json=value=>new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'}});
const callback='https://atenva.test/api/webhooks/whatsapp';
function transport(input,{badToken=false,failSubscription=false,existingSubscription=false}={}){
  const calls=[];
  const fetch=async(address,options={})=>{
    const url=new URL(address);const path=url.pathname;const body=options.body instanceof URLSearchParams?Object.fromEntries(options.body):options.body?JSON.parse(options.body):null;calls.push({path,method:options.method||'GET',body});
    if(path.endsWith('/debug_token'))return json({data:{is_valid:!badToken,app_id:input.app_id,scopes:['whatsapp_business_management','whatsapp_business_messaging'],expires_at:0}});
    if(path.endsWith('/phone_numbers'))return json({data:[{id:input.phone_number_id,display_phone_number:'+55 61 99999-0001',verified_name:'Empresa cliente'}]});
    if(path.endsWith('/subscriptions')&&!body)return json({data:existingSubscription?[{object:'whatsapp_business_account',active:true,callback_url:'https://other.example/webhook',fields:[{name:'messages'}]}]:[]});
    if(path.endsWith('/subscriptions')&&body){assert.equal(managedWhatsAppChallenge({'hub.mode':'subscribe','hub.verify_token':body.verify_token,'hub.challenge':'meta-challenge'}),'meta-challenge');assert.ok(body.fields.split(',').includes('messages'));assert.ok(body.fields.split(',').includes('smb_message_echoes'));return json({success:true});}
    if(path.endsWith('/subscribed_apps')){
      if(failSubscription)return new Response(JSON.stringify({error:{message:'permissão recusada'}}),{status:403});
      if(body){assert.equal(body.override_callback_uri,callback);assert.equal(managedWhatsAppChallenge({'hub.mode':'subscribe','hub.verify_token':body.verify_token,'hub.challenge':'override'}),'override');}
      return json({success:true});
    }
    if(path.endsWith('/messages'))return json({messages:[{id:`wamid.out-${calls.length}`} ]});
    throw new Error(`Unexpected Graph request ${path}`);
  };
  return {fetch,calls};
}
const api=(companyId,method,path,body={},role='admin')=>routeApi({method,headers:{host:'atenva.test','x-forwarded-proto':'https'}},null,new URL(`https://atenva.test${path}`),body,{user:{id:1,role,isMaster:false,companyId}});

test('cliente administrador conecta sua Cloud API e configura webhook sem aprovação de Tech Provider',async()=>{
  const companyId=tenant(),input=credentials();const original=globalThis.fetch;const mock=transport(input);globalThis.fetch=mock.fetch;
  try{
    const result=await api(companyId,'POST','/api/meta/whatsapp/direct-connect',input);
    assert.equal(result.connected,true);assert.equal(result.onboarding_method,'direct_cloud_api');
    assert.equal(result.webhooks_subscribed,true);
    const serialized=JSON.stringify(result);assert.ok(!serialized.includes(input.access_token));assert.ok(!serialized.includes(input.app_secret));
    const stored=get('SELECT value FROM settings WHERE key=?',[`integration:meta-whatsapp:${companyId}`]).value;
    assert.ok(!stored.includes(input.access_token));
    assert.equal(get('SELECT autonomy_level FROM company_agent_config WHERE company_id=?',[companyId]).autonomy_level,0);
    const subscriptions=mock.calls.filter(call=>call.path.endsWith('/subscribed_apps'));
    assert.equal(subscriptions.length,2);assert.equal(subscriptions[0].body,null);assert.equal(subscriptions[1].body.override_callback_uri,callback);
  }finally{globalThis.fetch=original;}
});

test('credencial inválida ou falha da Meta preserva a conexão anterior',async()=>{
  const companyId=tenant(),input=credentials('550002');const original=globalThis.fetch;
  try{
    globalThis.fetch=transport(input).fetch;await connectWhatsAppDirect(input,companyId,callback);
    const previous=get('SELECT value FROM settings WHERE key=?',[`integration:meta-whatsapp:${companyId}`]).value;
    for(const failure of [{badToken:true},{failSubscription:true}]){
      const candidate={...input,access_token:'invalid-new-token'};const mock=transport(candidate,failure);globalThis.fetch=mock.fetch;
      await assert.rejects(()=>connectWhatsAppDirect(candidate,companyId,callback));
      assert.equal(get('SELECT value FROM settings WHERE key=?',[`integration:meta-whatsapp:${companyId}`]).value,previous);
      if(failure.badToken)assert.equal(mock.calls.filter(call=>call.method==='POST').length,0);
    }
  }finally{globalThis.fetch=original;}
});

test('número exato decide o cliente, mesmo quando duas empresas compartilham uma WABA',async()=>{
  const first=tenant(),second=tenant();const original=globalThis.fetch;
  try{
    const a=credentials('550003');globalThis.fetch=transport(a).fetch;await connectWhatsAppDirect(a,first,callback);
    const b=credentials('550004');globalThis.fetch=transport(b).fetch;await connectWhatsAppDirect(b,second,callback);
    assert.equal(companyForMetaIdentifiers({phoneNumberId:a.phone_number_id,businessAccountId:a.business_account_id}),first);
    assert.equal(companyForMetaIdentifiers({phoneNumberId:b.phone_number_id,businessAccountId:b.business_account_id}),second);
    assert.equal(companyForMetaIdentifiers({phoneNumberId:'unbound',businessAccountId:b.business_account_id}),null);
    assert.equal(companyForMetaIdentifiers({businessAccountId:b.business_account_id}),null);
    await assert.rejects(()=>connectWhatsAppDirect(a,second,callback),error=>error.statusCode===409);
  }finally{globalThis.fetch=original;}
});

test('mensagem recebida aparece no feed incremental e resposta sai pelo número de origem',async()=>{
  const companyId=tenant(),a=credentials('550005'),b=credentials('550006');const original=globalThis.fetch;
  const webhook={entry:[{id:a.business_account_id,changes:[{value:{metadata:{phone_number_id:a.phone_number_id},messages:[{from:'5561999900099',id:'wamid.inbound-fixture',timestamp:String(Math.floor(Date.now()/1000)),type:'text',text:{body:'Mensagem nova no WhatsApp'}}]}}]}]};
  try{
    globalThis.fetch=transport(a).fetch;await connectWhatsAppDirect(a,companyId,callback);
    globalThis.fetch=transport(b).fetch;await connectWhatsAppDirect(b,companyId,callback);
    assert.equal(metaConfig(companyId).phoneNumberId,b.phone_number_id);
    const raw=Buffer.from(JSON.stringify(webhook));const signature=`sha256=${createHmac('sha256',a.app_secret).update(raw).digest('hex')}`;
    assert.equal(verifySignature(raw,signature),true);
    await processWebhook(webhook);
    const list=await api(companyId,'GET','/api/conversations');const conversationId=list[0].id;
    const updates=await api(companyId,'GET',`/api/inbox/updates?conversation_id=${conversationId}&after_id=0`);
    assert.equal(updates.messages[0].content,'Mensagem nova no WhatsApp');assert.equal(updates.messages[0].metadata.phone_number_id,a.phone_number_id);
    const mock=transport(a);globalThis.fetch=mock.fetch;
    await api(companyId,'POST',`/api/conversations/${conversationId}/messages`,{content:'Resposta de teste'});
    assert.ok(mock.calls.some(call=>call.path.endsWith(`/${a.phone_number_id}/messages`)));
    assert.ok(!mock.calls.some(call=>call.path.endsWith(`/${b.phone_number_id}/messages`)));
    const incremental=await api(companyId,'GET',`/api/inbox/updates?conversation_id=${conversationId}&after_id=${updates.cursor}`);
    assert.equal(incremental.messages.length,1);assert.equal(incremental.messages[0].direction,'outbound');
    const other=tenant();await assert.rejects(()=>api(other,'GET',`/api/inbox/updates?conversation_id=${conversationId}`),error=>error.statusCode===404);
  }finally{globalThis.fetch=original;}
});

test('desafio de webhook assinado dispensa acesso ao banco e recusa token adulterado',()=>{
  const token=managedWhatsAppVerifyToken(tenant());const query={'hub.mode':'subscribe','hub.verify_token':token,'hub.challenge':'12345'};
  assert.equal(managedWhatsAppChallenge(query),'12345');
  assert.equal(managedWhatsAppChallenge({...query,'hub.verify_token':token.slice(0,-2)+'xx'}),null);
  assert.equal(managedWhatsAppChallenge({...query,'hub.mode':'invalid'}),null);
});

test('atendente não configura credenciais da empresa',async()=>{
  await assert.rejects(()=>api(tenant(),'POST','/api/meta/whatsapp/direct-connect',credentials('550007'),'agent'),error=>error.statusCode===403);
});

function appEcho({id='wamid.app-echo',to='5561999911122',body='Resposta enviada pelo celular',timestamp=String(Math.floor(Date.now()/1000))}={}) {
  return {entry:[{id:'440001',changes:[{field:'smb_message_echoes',value:{messaging_product:'whatsapp',metadata:{phone_number_id:'550008'},message_echoes:[{from:'556181608476',to,id,timestamp,type:'text',text:{body}}]}}]}]};
}

test('mensagens enviadas pelo app aparecem como saída humana no feed sem acionar IA ou abrir janela',async()=>{
  const companyId=tenant();const payload=appEcho();const queued=[];
  const result=await processWebhook(payload,{resolveCompany:()=>companyId,deferAgent:true,onAgentQueued:job=>queued.push(job)});
  assert.equal(result[0].kind,'echo');
  const conversationId=result[0].conversationId;
  const feed=await api(companyId,'GET',`/api/inbox/updates?conversation_id=${conversationId}&after_id=0`);
  assert.equal(feed.messages.length,1);
  assert.equal(feed.messages[0].content,'Resposta enviada pelo celular');
  assert.equal(feed.messages[0].direction,'outbound');
  assert.equal(feed.messages[0].sender_type,'human');
  assert.equal(feed.messages[0].metadata.phone_number_id,'550008');
  const conversation=get('SELECT * FROM conversations WHERE id=?',[conversationId]);
  assert.equal(conversation.mode,'human');assert.equal(conversation.customer_window_until,null);assert.equal(conversation.unread_count,0);
  assert.equal(get('SELECT whatsapp_id FROM contacts WHERE id=?',[conversation.contact_id]).whatsapp_id,'5561999911122');
  assert.equal(queued.length,0);assert.equal(get('SELECT COUNT(*) AS n FROM inbound_agent_jobs WHERE conversation_id=?',[conversationId]).n,0);
  const repeated=await processWebhook(payload,{resolveCompany:()=>companyId});
  assert.equal(repeated[0].kind,'duplicate');
  assert.equal(get('SELECT COUNT(*) AS n FROM messages WHERE conversation_id=?',[conversationId]).n,1);
  const other=tenant();await assert.rejects(()=>processWebhook(payload,{resolveCompany:()=>other}),error=>error.statusCode===409);
  await assert.rejects(()=>api(other,'GET',`/api/inbox/updates?conversation_id=${conversationId}`),error=>error.statusCode===404);
});

test('echo preserva janela e não lidos e encerra trabalhos automáticos pendentes',async()=>{
  const companyId=tenant();const to='5561999911133';
  const first=await processWebhook(appEcho({id:'wamid.app-first',to}),{resolveCompany:()=>companyId});
  const conversationId=first[0].conversationId;
  const window='2026-11-12T23:59:00.000Z';
  run("UPDATE conversations SET customer_window_until=?,unread_count=3,mode='autopilot' WHERE id=?",[window,conversationId]);
  const inbound=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,content) VALUES (?,'inbound','contact','Oi')",[conversationId]).lastInsertRowid);
  run('INSERT INTO inbound_agent_jobs(message_id,conversation_id) VALUES (?,?)',[inbound,conversationId]);
  await processWebhook(appEcho({id:'wamid.app-second',to}),{resolveCompany:()=>companyId});
  const conversation=get('SELECT * FROM conversations WHERE id=?',[conversationId]);
  assert.equal(conversation.customer_window_until,window);assert.equal(conversation.unread_count,3);assert.equal(conversation.mode,'human');
  assert.equal(get('SELECT status FROM inbound_agent_jobs WHERE message_id=?',[inbound]).status,'completed');
});

after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});


test('reações enviadas pelo celular aparecem na mensagem alvo sem bolha reaction nem novo contato',async()=>{
 const companyId=tenant(),payload=appEcho({id:'wamid.reaction.target',body:'Veja https://example.com'});const first=await processWebhook(payload,{resolveCompany:()=>companyId,deferAgent:true}),conversationId=first[0].conversationId;
 const count=get('SELECT COUNT(*) AS n FROM messages').n,contacts=get('SELECT COUNT(*) AS n FROM contacts').n;
 const echo=(emoji,timestamp=String(Math.floor(Date.now()/1000)),to='5561999911122')=>{const value=appEcho({id:'wamid.reaction.echo',to,timestamp});const message=value.entry[0].changes[0].value.message_echoes[0];message.type='reaction';delete message.text;message.reaction={message_id:'wamid.reaction.target',emoji};return value;};
 const result=await processWebhook(echo('❤️'),{resolveCompany:()=>companyId,deferAgent:true});assert.equal(result[0].kind,'reaction');assert.equal(result[0].updated,true);assert.equal(get('SELECT COUNT(*) AS n FROM messages').n,count);assert.equal(get('SELECT COUNT(*) AS n FROM contacts').n,contacts);
 const feed=await api(companyId,'GET',`/api/inbox/updates?conversation_id=${conversationId}&after_id=${first[0].messageId}`);assert.equal(feed.statuses.find(row=>row.id===first[0].messageId).reaction,'❤️');
 await processWebhook(echo('👍',String(Math.floor(Date.now()/1000)-60)),{resolveCompany:()=>companyId});assert.equal(JSON.parse(get('SELECT metadata FROM messages WHERE id=?',[first[0].messageId]).metadata).reaction,'❤️');
 await processWebhook(echo(''),{resolveCompany:()=>companyId});assert.equal(JSON.parse(get('SELECT metadata FROM messages WHERE id=?',[first[0].messageId]).metadata).reaction,'');
 await processWebhook(echo('😮',undefined,'5561999919999'),{resolveCompany:()=>companyId});assert.equal(JSON.parse(get('SELECT metadata FROM messages WHERE id=?',[first[0].messageId]).metadata).reaction,'');
 const foreign=tenant();const rejected=await processWebhook(echo('🔥'),{resolveCompany:()=>foreign});assert.equal(rejected[0].updated,false);
 run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,status) VALUES (?,'outbound','human','reaction','[reaction]','sent')",[conversationId]);
 const detail=await api(companyId,'GET',`/api/conversations/${conversationId}?message_limit=50`);assert.ok(detail.messages.every(message=>message.type!=='reaction'));
 const rows=await api(companyId,'GET','/api/conversations');assert.ok(!rows.find(row=>row.id===conversationId).last_message.includes('[reaction]'));
});
