import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {createHmac} from 'node:crypto';
import {spawn} from 'node:child_process';
const folder=mkdtempSync(join(tmpdir(),'atenva-own-app-'));process.env.DATABASE_PATH=join(folder,'test.db');process.env.SESSION_SECRET='own-app-fixture-key';process.env.META_APP_ID='10000';process.env.META_APP_SECRET='central-secret';process.env.WHATSAPP_SIMULATE='true';process.env.PUBLIC_URL='https://atenva.test';
const {db,run,get,all}=await import('../src/db.js');const {routeApi}=await import('../src/api.js');const {saveOwnMetaApplication,disconnectOwnMetaApplication,metaMarketingConfig,metaOauthStatus,metaAuthorizationUrl}=await import('../src/integrations.js');
const {clientMetaApp,clientMetaAppSetup,clientMetaWebhook,clientMetaChallenge,verifyClientMetaSignature,statelessClientMetaChallenge}=await import('../src/meta-client-app.js');
const {configureInstagramWebhook,instagramStatus,processInstagramWebhook}=await import('../src/instagram.js');
let serial=0;function tenant(){return Number(run("INSERT INTO company_profiles(name,slug,status) VALUES (?,?,'active')",[`Empresa ${++serial}`,`empresa-${serial}`]).lastInsertRowid);}
const one=tenant(),two=tenant();let scopes=['ads_read','pages_show_list','leads_retrieval','pages_manage_metadata','instagram_basic','instagram_manage_messages'],invalid=false,expired=false,appMismatch=false;const calls=[],original=globalThis.fetch;
globalThis.fetch=async(url,options={})=>{const parsed=new URL(url),path=parsed.pathname.replace(/^\/v\d+\.\d+/,'');calls.push({path,options,query:parsed.searchParams});if(path==='/debug_token'){const app=options.headers.Authorization.split('Bearer ')[1].split('|')[0];return new Response(JSON.stringify({data:{is_valid:!invalid,app_id:appMismatch?'99999':app,scopes,expires_at:expired?1:0}}));}if(path==='/me/accounts'){const suffix=options.headers.Authorization.includes('second-token')?'2':'1';return new Response(JSON.stringify({data:[{id:`page${suffix}`,name:'Página',access_token:`page-token-${suffix}`,instagram_business_account:{id:`ig${suffix}`,username:'empresa'}}]}));}if(path==='/me/adaccounts')return new Response(JSON.stringify({data:[{id:'act_123',name:'Anúncios'}]}));if(path.endsWith('/subscriptions'))return new Response(JSON.stringify({success:true}));throw Error('Unexpected URL '+path);};
run("INSERT OR IGNORE INTO users(id,name,email,role,is_active,active_company_id) VALUES (1,'Admin','admin@own.test','admin',1,1)");
const ctx=(companyId,role='admin')=>({user:{id:1,companyId,role,isMaster:false}});const call=(companyId,method,path,body={},role='admin')=>routeApi({method,headers:{host:'atenva.test'}},null,new URL(`https://atenva.test${path}`),body,ctx(companyId,role));
test('app credentials are validated before commit, encrypted per tenant and never returned in status',async()=>{
 const input={app_id:'20001',app_secret:'first-secret',access_token:'first-token'};const result=await call(one,'PUT','/api/integrations/meta/own-app',input);
 assert.equal(result.app_id,'20001');assert.equal(clientMetaApp(two),null);assert.equal(metaOauthStatus(one).own_app,true);assert.equal(metaOauthStatus(two).own_app,false);assert.equal(metaOauthStatus(one).lead_retrieval_enabled,true);
 const serialized=JSON.stringify(result);assert.ok(!serialized.includes('first-secret'));assert.ok(!serialized.includes('first-token'));
 const stored=get('SELECT value FROM settings WHERE key=?',[`integration:meta-own-app:${one}`]).value;assert.ok(!stored.includes('first-secret'));assert.equal(metaMarketingConfig(one).accessToken,'first-token');assert.equal(metaMarketingConfig(two).accessToken,'');
 invalid=true;await assert.rejects(()=>saveOwnMetaApplication({...input,access_token:'invalid-token'},one),e=>e.statusCode===403);invalid=false;assert.equal(metaMarketingConfig(one).accessToken,'first-token');
 expired=true;await assert.rejects(()=>saveOwnMetaApplication(input,one),e=>e.statusCode===403);expired=false;
 appMismatch=true;await assert.rejects(()=>saveOwnMetaApplication(input,one),e=>e.statusCode===403);appMismatch=false;
 await assert.rejects(()=>saveOwnMetaApplication(input,two),e=>e.statusCode===409);assert.equal(clientMetaApp(two),null);
 assert.throws(()=>metaAuthorizationUrl(ctx(one).user),e=>e.statusCode===409);
 await assert.rejects(()=>call(one,'GET','/api/integrations/meta/own-app',{},'agent'),e=>e.statusCode===403);
});
test('webhook signatures, challenges and account mappings cannot cross tenants',async()=>{
 await saveOwnMetaApplication({app_id:'20002',app_secret:'second-secret',access_token:'second-token'},two);
 const setup1=clientMetaAppSetup(one,'https://atenva.test'),setup2=clientMetaAppSetup(two,'https://atenva.test');const hook1=clientMetaWebhook(new URL(setup1.webhooks.instagram).pathname),hook2=clientMetaWebhook(new URL(setup2.webhooks.instagram).pathname);
 const signedParams={'hub.mode':'subscribe','hub.verify_token':setup1.verify_token,'hub.challenge':'fast'};assert.equal(statelessClientMetaChallenge(new URL(setup1.webhooks.instagram).pathname,signedParams),'fast');assert.equal(statelessClientMetaChallenge(new URL(setup2.webhooks.instagram).pathname,signedParams),null);assert.equal(statelessClientMetaChallenge(new URL(setup1.webhooks.instagram).pathname,{...signedParams,'hub.verify_token':setup1.verify_token+'x'}),null);
 assert.equal(hook1.companyId,one);assert.equal(hook2.companyId,two);assert.notEqual(hook1.app.hookId,hook2.app.hookId);
 assert.equal(clientMetaChallenge(hook1,{'hub.mode':'subscribe','hub.verify_token':setup1.verify_token,'hub.challenge':'challenge'}),'challenge');assert.equal(clientMetaChallenge(hook1,{'hub.mode':'subscribe','hub.verify_token':setup2.verify_token}),null);
 const raw=Buffer.from('{"object":"instagram","entry":[]}'),signature='sha256='+createHmac('sha256','first-secret').update(raw).digest('hex');assert.equal(verifyClientMetaSignature(hook1,raw,signature),true);assert.equal(verifyClientMetaSignature(hook2,raw,signature),false);assert.equal(verifyClientMetaSignature(hook1,Buffer.from('altered'),signature),false);
 await configureInstagramWebhook('https://atenva.test',one);const subscription=calls.find(call=>call.path==='/20001/subscriptions');assert.equal(subscription.options.headers.Authorization,'Bearer 20001|first-secret');const payload=JSON.parse(subscription.options.body);assert.equal(payload.callback_url,setup1.webhooks.instagram);assert.equal(payload.verify_token,setup1.verify_token);assert.equal(instagramStatus(one).webhook_configured,true);assert.equal(instagramStatus(two).webhook_configured,false);
 // Validate ownership before touching the lead idempotency table.
 const before=get('SELECT COUNT(*) AS count FROM webhook_events').count;
 await assert.rejects(()=>routeApi({method:'POST',clientMetaWebhook:{companyId:one,channel:'leads'}},null,new URL(setup1.webhooks.leads),{object:'page',entry:[{id:'page2',changes:[{field:'leadgen',value:{leadgen_id:'malicious'}}]}]},null),e=>e.statusCode===403);assert.equal(get('SELECT COUNT(*) AS count FROM webhook_events').count,before);
 run("INSERT INTO instagram_connections(company_id,instagram_id,page_id,login_mode,username,token_cipher,connected_at) VALUES (?,?,'page2','facebook','another','fixture',CURRENT_TIMESTAMP)",[two,'ig2']);
 await assert.rejects(()=>processInstagramWebhook({object:'instagram',entry:[{id:'ig2',messaging:[]}]},{expectedCompanyId:one}),e=>e.statusCode===403);
});
test('HTTP callbacks require the tenant signature and reject foreign Instagram payloads without a session',async()=>{
 const child=spawn(process.execPath,['server.js'],{cwd:new URL('..',import.meta.url).pathname,env:{...process.env,PORT:'3349',DATABASE_PATH:join(folder,'test.db'),WHATSAPP_SIMULATE:'true'},stdio:['ignore','pipe','pipe']});let errors='';child.stderr.on('data',chunk=>errors+=String(chunk));
 try{
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Startup timeout '+errors)),8000);child.stdout.on('data',chunk=>{if(String(chunk).includes('Atenva disponível')){clearTimeout(timer);resolve();}});child.on('error',reject);child.on('exit',code=>{clearTimeout(timer);reject(Error('Server exit '+code+' '+errors));});});
  const setup=clientMetaAppSetup(one,'https://atenva.test'),path=new URL(setup.webhooks.instagram).pathname,base='http://127.0.0.1:3349'+path;
  const query=new URLSearchParams({'hub.mode':'subscribe','hub.verify_token':setup.verify_token,'hub.challenge':'own-challenge'});const challenge=await original(base+'?'+query);assert.equal(challenge.status,200);assert.equal(await challenge.text(),'own-challenge');
  const body=JSON.stringify({object:'instagram',entry:[]});assert.equal((await original(base,{method:'POST',headers:{'Content-Type':'application/json'},body})).status,401);
  const signature='sha256='+createHmac('sha256','first-secret').update(body).digest('hex');const valid=await original(base,{method:'POST',headers:{'Content-Type':'application/json','X-Hub-Signature-256':signature},body});assert.equal(valid.status,200);assert.equal((await valid.json()).received,true);
  const foreign=JSON.stringify({object:'instagram',entry:[{id:'ig2',messaging:[]}]});const foreignSignature='sha256='+createHmac('sha256','first-secret').update(foreign).digest('hex');assert.equal((await original(base,{method:'POST',headers:{'Content-Type':'application/json','X-Hub-Signature-256':foreignSignature},body:foreign})).status,403);
 }finally{child.kill();}
});
test('disconnect affects only the selected app, preserves WhatsApp and invalidates its webhook',()=>{
 run('INSERT INTO settings(key,value) VALUES (?,?)',[`integration:meta-whatsapp:${one}`,'{"fixture":"keep"}']);
 const previous=clientMetaAppSetup(one,'https://atenva.test');disconnectOwnMetaApplication(one);assert.equal(clientMetaApp(one),null);assert.equal(clientMetaWebhook(new URL(previous.webhooks.leads).pathname),null);assert.equal(metaMarketingConfig(one).accessToken,'');assert.equal(clientMetaApp(two).appId,'20002');assert.equal(metaMarketingConfig(two).accessToken,'second-token');assert.equal(get('SELECT value FROM settings WHERE key=?',[`integration:meta-whatsapp:${one}`]).value,'{"fixture":"keep"}');assert.ok(get("SELECT id FROM security_events WHERE event_type='client_meta_app_disconnected'"));
});
after(()=>{globalThis.fetch=original;db.close();rmSync(folder,{recursive:true,force:true});});
