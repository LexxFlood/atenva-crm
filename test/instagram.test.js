import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCipheriv,createHash,createHmac,randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
const dir=mkdtempSync(join(tmpdir(),'atenva-ig-'));
process.env.DATABASE_PATH=join(dir,'test.db');process.env.SESSION_SECRET='instagram-test-session';process.env.META_APP_ID='123456';process.env.META_APP_SECRET='instagram-test-secret';process.env.WHATSAPP_SIMULATE='true';process.env.META_INSTAGRAM_LOGIN_CONFIG_ID='987654321';
const {db,run,get,all}=await import('../src/db.js');const {seed}=await import('../src/seed.js');seed();
const ig=await import('../src/instagram.js');const {routeApi}=await import('../src/api.js');const wa=await import('../src/whatsapp.js');const {metaAuthorizationUrl}=await import('../src/integrations.js');
after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
let serial=100;
function tenant(){serial++;return Number(run("INSERT INTO company_profiles(name,slug,status) VALUES (?,?,'active')",['Instagram '+serial,'ig-'+serial]).lastInsertRowid);}
function tokenFixture(company,id){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(process.env.SESSION_SECRET).digest(),iv);
 const payload=Buffer.concat([cipher.update(JSON.stringify({accessToken:'user-'+id,apiVersion:'v26.0'}),'utf8'),cipher.final()]);
 run('INSERT INTO settings(key,value) VALUES (?,?)',[`integration:meta-marketing:${company}`,['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),payload.toString('base64url')].join('.')]);
}
const reply=(payload,status=200)=>new Response(JSON.stringify(payload),{status,headers:{'content-type':'application/json'}});
function transport({missing=false,failSubscribe=false,failSend=false}={}){
 const calls=[];const fetch=async(url,opts={})=>{
  const parsed=new URL(url),path=parsed.pathname.replace(/^\/v\d+\.\d+/,'');const auth=opts.headers.Authorization;calls.push({path,auth,opts});
  if(path==='/me/permissions')return reply({data:['instagram_basic','instagram_manage_messages','pages_show_list','pages_manage_metadata'].filter(x=>!missing||x!=='instagram_manage_messages').map(permission=>({permission,status:'granted'}))});
  if(path==='/me/accounts'){const id=auth.replace('Bearer user-','');return reply({data:[{id:'5'+id,name:'Página '+id,access_token:'page-'+id,instagram_business_account:{id:'9'+id,username:'negocio'+id}}]});}
  if(path.endsWith('/subscribed_apps'))return reply(failSubscribe?{error:{message:'Sem acesso'}}:{success:true},failSubscribe?403:200);
  if(path==='/123456/subscriptions')return reply({success:true});
  if(path.endsWith('/messages'))return reply(failSend?{error:{message:'Envio recusado'}}:{message_id:'sent-'+calls.length},failSend?403:200);
  if(/^\/\d+$/.test(path)&&parsed.searchParams.has('fields'))return reply({name:'Pessoa Instagram',username:'pessoa',profile_pic:'https://example.test/avatar.png'});
  throw new Error('Unexpected provider request: '+url);
 };return {calls,fetch};
}
async function linked(company,id){tokenFixture(company,id);return ig.connectInstagram(company,'5'+id);}
const incoming=(account,sender,mid='m1',timestamp=Date.now(),extra={})=>({object:'instagram',entry:[{id:account,messaging:[{sender:{id:sender},recipient:{id:account},timestamp,message:{mid,text:'Quero conhecer',...extra}}]}]});
async function mocked(fn,options){const original=globalThis.fetch;const mock=transport(options);globalThis.fetch=mock.fetch;try{return await fn(mock);}finally{globalThis.fetch=original;}}

test('signed Instagram challenges reject malformed values and signatures reject tampering',()=>{
 const body=Buffer.from('{}'),signature='sha256='+createHmac('sha256',process.env.META_APP_SECRET).update(body).digest('hex');
 assert.equal(ig.verifyInstagramSignature(body,signature),true);assert.equal(ig.verifyInstagramSignature(Buffer.from('{ }'),signature),false);assert.equal(ig.verifyInstagramSignature(body,''),false);
 assert.equal(ig.instagramChallenge({'hub.mode':'subscribe','hub.verify_token':ig.instagramVerifyToken(),'hub.challenge':'123'}),'123');
 assert.equal(ig.instagramChallenge({'hub.mode':'subscribe','hub.verify_token':'é'.repeat(64)}),null);
});
test('linking validates permission, authorized account, subscription and exclusive tenant ownership; tokens stay encrypted',()=>mocked(async()=>{
 const first=tenant(),second=tenant();const status=await linked(first,'101');assert.equal(status.connected,true);assert.ok(!JSON.stringify(status).includes('page-101'));
 const stored=get('SELECT token_cipher FROM instagram_connections WHERE company_id=?',[first]).token_cipher;assert.ok(!stored.includes('page-101'));
 tokenFixture(second,'101');await assert.rejects(ig.connectInstagram(second,'5101'),e=>e.statusCode===409);
 await assert.rejects(ig.connectInstagram(first,'599999'),e=>e.statusCode===403);
}));
test('missing permission or rejected subscription cannot replace a working connection',()=>mocked(async()=>{
 const company=tenant();await linked(company,'102');const old=get('SELECT token_cipher FROM instagram_connections WHERE company_id=?',[company]).token_cipher;
 await mocked(()=>assert.rejects(ig.connectInstagram(company,'5102'),e=>e.statusCode===403),{missing:true});
 await mocked(()=>assert.rejects(ig.connectInstagram(company,'5102'),e=>e.statusCode===403),{failSubscribe:true});
 assert.equal(get('SELECT token_cipher FROM instagram_connections WHERE company_id=?',[company]).token_cipher,old);
}));
test('incoming Direct messages create one lead and conversation, route exact recipients and ignore replays',()=>mocked(async()=>{
 const first=tenant(),second=tenant();await linked(first,'103');await linked(second,'104');
 const payload=incoming('9103','7001','shared');const result=await ig.processInstagramWebhook(payload);assert.equal(result.length,1);const id=result[0].conversation_id;
 const lead=get('SELECT ct.*,c.mode FROM contacts ct JOIN conversations c ON c.contact_id=ct.id WHERE c.id=?',[id]);assert.equal(lead.company_id,first);assert.equal(lead.source,'instagram');assert.equal(lead.mode,'human');assert.match(lead.phone,/^instagram:/);assert.equal(lead.profile_picture_url,'https://example.test/avatar.png');
 assert.equal(get('SELECT COUNT(*) n FROM deals WHERE contact_id=?',[lead.id]).n,1);
 assert.equal((await ig.processInstagramWebhook(payload)).length,0);
 assert.equal(get('SELECT unread_count FROM conversations WHERE id=?',[id]).unread_count,1);
 const wrong=incoming('9103','7001','wrong');wrong.entry[0].messaging[0].recipient.id='9104';assert.equal((await ig.processInstagramWebhook(wrong)).length,0);
 const other=await ig.processInstagramWebhook(incoming('9104','7001','shared'));assert.notEqual(other[0].conversation_id,id);assert.equal(ig.instagramBinding(id,second),undefined);
}));
test('reply goes through Instagram only; expired, disconnected and cross-tenant attempts never call the provider',()=>mocked(async mock=>{
 const company=tenant();await linked(company,'105');const [{conversation_id:id}]=await ig.processInstagramWebhook(incoming('9105','7002'));
 const before=mock.calls.length;const user={id:1,companyId:company,role:'admin'};
 await routeApi({method:'POST'},null,new URL(`https://crm.test/api/conversations/${id}/messages`),{content:'Olá pelo Direct'}, {user});
 const sent=mock.calls.slice(before).find(c=>c.path==='/5105/messages');assert.ok(sent);assert.equal(JSON.parse(sent.opts.body).recipient.id,'7002');assert.equal(sent.auth,'Bearer page-105');
 const msg=get("SELECT * FROM messages WHERE conversation_id=? AND direction='outbound'",[id]);assert.equal(JSON.parse(msg.metadata).provider,'instagram');
 const count=mock.calls.length;
 await assert.rejects(ig.sendInstagramText(tenant(),id,'Resposta'),e=>e.statusCode===404);
 run('UPDATE instagram_bindings SET last_inbound_at=? WHERE conversation_id=?',[new Date(Date.now()-90000000).toISOString(),id]);
 await assert.rejects(ig.sendInstagramText(company,id,'Resposta'),e=>e.statusCode===409);assert.equal(mock.calls.length,count);
 ig.disconnectInstagram(company);await assert.rejects(ig.sendInstagramText(company,id,'Resposta'),e=>e.statusCode===409);
}));
test('out-of-order and echo events cannot extend the customer reply window',()=>mocked(async()=>{
 const company=tenant();await linked(company,'106');const stamp=Date.now()-2000;const [{conversation_id:id}]=await ig.processInstagramWebhook(incoming('9106','7003','new',stamp));
 const before=ig.instagramBinding(id,company).last_inbound_at;
 await ig.processInstagramWebhook(incoming('9106','7003','old',stamp-100000));assert.equal(ig.instagramBinding(id,company).last_inbound_at,before);
 const echo={object:'instagram',entry:[{id:'9106',messaging:[{sender:{id:'9106'},recipient:{id:'7003'},timestamp:Date.now(),message:{mid:'echo',text:'Resposta externa',is_echo:true}}]}]};
 await ig.processInstagramWebhook(echo);assert.equal(ig.instagramBinding(id,company).last_inbound_at,before);
 assert.equal(get("SELECT COUNT(*) n FROM messages WHERE conversation_id=? AND direction='outbound'",[id]).n,1);
}));
test('WhatsApp transports refuse Instagram identities and conversation updates require tenant ownership',()=>mocked(async()=>{
 for(const send of [()=>wa.sendWhatsAppText('instagram:1:2','x'),()=>wa.sendWhatsAppAudio('instagram:1:2','x'),()=>wa.sendWhatsAppTemplate('instagram:1:2',{})])await assert.rejects(send,e=>e.statusCode===409);
 const company=tenant(),other=tenant();await linked(company,'107');const [{conversation_id:id}]=await ig.processInstagramWebhook(incoming('9107','7004'));
 await assert.rejects(routeApi({method:'PATCH'},null,new URL(`https://crm.test/api/conversations/${id}`),{mode:'autopilot'},{user:{id:1,companyId:company,role:'admin'}}),e=>e.statusCode===409);
 await assert.rejects(routeApi({method:'PATCH'},null,new URL(`https://crm.test/api/conversations/${id}`),{status:'closed'},{user:{id:1,companyId:other,role:'admin'}}),e=>e.statusCode===404);
 assert.equal(get('SELECT status FROM conversations WHERE id=?',[id]).status,'open');
}));
test('Instagram uses Unified Login config_id, signed tenant state and a single-use authorization',()=>{
 const user={id:1,companyId:1};const url=new URL(metaAuthorizationUrl(user,'https://crm.test/callback',{instagram:true}));
 assert.equal(url.searchParams.get('config_id'),'987654321');assert.equal(url.searchParams.get('scope'),null);assert.equal(url.searchParams.get('prompt'),'login');
 const state=JSON.parse(Buffer.from(url.searchParams.get('state').split('.')[0],'base64url'));
 assert.equal(state.kind,'instagram');assert.equal(state.companyId,1);assert.ok(get('SELECT nonce_hash FROM instagram_oauth_states WHERE nonce_hash=?',[createHash('sha256').update(state.nonce).digest('hex')]));
});
test('global webhook setup is master-only and records only a confirmed provider response',()=>mocked(async mock=>{
 const url=new URL('https://crm.test/api/integrations/instagram/webhook');
 await assert.rejects(routeApi({method:'POST'},null,url,{}, {user:{id:1,companyId:1,role:'admin',isMaster:false}}),e=>e.statusCode===403);
 const result=await ig.configureInstagramWebhook('https://atenva.com.br');assert.equal(result.configured,true);assert.equal(ig.instagramStatus(1).webhook_configured,true);
 const request=mock.calls.find(c=>c.path==='/123456/subscriptions');assert.equal(JSON.parse(request.opts.body).object,'instagram');
}));

test('Unified Login callback is single-use, protects Ads authorization and discovers accounts without Facebook Pages',async()=>{
 const company=tenant();tokenFixture(company,'legacy');const marketing=get('SELECT value FROM settings WHERE key=?',[`integration:meta-marketing:${company}`]).value;
 const user={id:1,companyId:company};const url=new URL(metaAuthorizationUrl(user,'https://crm.test/callback',{instagram:true}));const state=url.searchParams.get('state');
 const {completeMetaAuthorization}=await import('../src/integrations.js');const original=globalThis.fetch;const calls=[];
 globalThis.fetch=async(url,opts={})=>{
  const path=new URL(url).pathname.replace(/^\/v\d+\.\d+/,'');calls.push(path);
  if(path==='/oauth/access_token')return reply({access_token:'unified-secret'});
  if(path==='/debug_token')return reply({data:{is_valid:true,app_id:'123456',scopes:['instagram_basic','instagram_manage_messages']}});
  if(path==='/me/assigned_instagram_accounts')return reply(new URL(url).searchParams.has('after')?{data:[]}:{data:[{id:'99900',username:'unificado'}],paging:{cursors:{after:'end'}}});
  if(path==='/99900/subscribed_apps')return reply({success:true});
  if(path==='/99900/messages')return reply({message_id:'unified-out'});
  if(path==='/7777')return reply({name:'Pessoa unificada'});
  throw new Error('Unexpected request: '+path);
 };
 try{
  await assert.rejects(completeMetaAuthorization({code:'wrong-owner',state,user:{...user,companyId:1}}),e=>e.statusCode===403);
  const result=await completeMetaAuthorization({code:'valid-code',state,user});assert.equal(result.authorized,true);assert.equal(result.connected,false);
  await assert.rejects(completeMetaAuthorization({code:'replayed-code',state,user}),/já utilizada/);
  assert.equal(get('SELECT value FROM settings WHERE key=?',[`integration:meta-marketing:${company}`]).value,marketing);
  const accounts=await ig.instagramAccounts(company);assert.equal(accounts[0].id,'99900');assert.ok(!JSON.stringify(accounts).includes('unified-secret'));
  await ig.connectInstagram(company,'99900');assert.equal(get('SELECT login_mode FROM instagram_connections WHERE company_id=?',[company]).login_mode,'unified');
  const [{conversation_id:id}]=await ig.processInstagramWebhook(incoming('99900','7777'));
  await ig.sendInstagramText(company,id,'Resposta unificada');assert.ok(calls.includes('/99900/messages'));assert.ok(!calls.includes('/me/accounts'));
  const before=get('SELECT COUNT(*) n FROM messages WHERE conversation_id=?',[id]).n;
  globalThis.fetch=async()=>reply({error:{message:'Recusado'}},403);
  await assert.rejects(routeApi({method:'POST'},null,new URL(`https://crm.test/api/conversations/${id}/messages`),{content:'Falha esperada'},{user:{...user,role:'admin'}}));
  assert.equal(get('SELECT COUNT(*) n FROM messages WHERE conversation_id=?',[id]).n,before);
 }finally{globalThis.fetch=original;}
});

test('HTTP webhook authenticates raw signatures without a CRM session and validates the callback independently',async()=>{
 const env={...process.env,DATABASE_PATH:join(dir,'http.db'),PORT:'3329',HOST:'127.0.0.1',NODE_ENV:'development',SUPABASE_SNAPSHOT_URL:'',SNAPSHOT_SYNC_KEY:'',ADMIN_EMAIL:'admin@fixture.test',ADMIN_PASSWORD:'LocalFixture123!',ADMIN_PASSWORD_B64:'',BOOTSTRAP_MASTER_EMAILS:'',AI_GATEWAY_API_KEY:'',OPENAI_API_KEY:'',PUBLIC_URL:'http://127.0.0.1:3329'};
 const child=spawn(process.execPath,['server.js'],{cwd:new URL('..',import.meta.url),env,stdio:['ignore','pipe','pipe']});let errors='';child.stderr.on('data',chunk=>{errors+=chunk;});
 try{
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Server startup timeout')),5000);child.stdout.on('data',chunk=>{if(String(chunk).includes('Atenva disponível')){clearTimeout(timer);resolve();}});child.on('error',reject);child.on('exit',code=>{clearTimeout(timer);reject(new Error('Server exit '+code+': '+errors));});});
  const base='http://127.0.0.1:3329/api/webhooks/instagram';const raw=JSON.stringify({object:'instagram',entry:[]});const signature='sha256='+createHmac('sha256',process.env.META_APP_SECRET).update(raw).digest('hex');
  assert.equal((await fetch(base,{method:'POST',headers:{'content-type':'application/json'},body:raw})).status,401);
  const valid=await fetch(base,{method:'POST',headers:{'content-type':'application/json','x-hub-signature-256':signature},body:raw});assert.equal(valid.status,200);assert.equal((await valid.json()).received,true);
  const challenge=await fetch(base+'?'+new URLSearchParams({'hub.mode':'subscribe','hub.verify_token':ig.instagramVerifyToken(),'hub.challenge':'fixture'}));assert.equal(challenge.status,200);assert.equal(await challenge.text(),'fixture');
  assert.equal((await fetch(base+'?'+new URLSearchParams({'hub.mode':'subscribe','hub.verify_token':'é'.repeat(64)}))).status,403);
 }finally{child.kill();}
});

test('first owned Instagram connection provisions only the fixed server webhook and refuses unconfirmed setup',async()=>{
 const company=tenant();tokenFixture(company,'909');run("DELETE FROM settings WHERE key='integration:instagram-webhook'");
 const previous=globalThis.fetch;const mock=transport();
 globalThis.fetch=async(url,options)=>String(url).includes('/123456/subscriptions')?reply({error:{message:'Callback não confirmado'}},400):mock.fetch(url,options);
 try{await assert.rejects(ig.connectInstagram(company,'5909'),/Callback não confirmado/);assert.equal(ig.instagramStatus(company).connected,false);
 globalThis.fetch=mock.fetch;await ig.connectInstagram(company,'5909');const setup=mock.calls.find(c=>c.path==='/123456/subscriptions');assert.equal(JSON.parse(setup.opts.body).callback_url,'https://atenva.com.br/api/webhooks/instagram');assert.equal(ig.instagramStatus(company).webhook_configured,true);
 }finally{globalThis.fetch=previous;}
});
