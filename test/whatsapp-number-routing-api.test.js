import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomBytes,randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const directory=mkdtempSync(join(tmpdir(),'whatsapp-number-routing-api-'));
Object.assign(process.env,{DATABASE_PATH:join(directory,'fixture.db'),SESSION_SECRET:'whatsapp-routing-fixture-only',INTEGRATION_ENCRYPTION_KEY:'whatsapp-routing-encryption-fixture-only',WHATSAPP_SIMULATE:'false',VERCEL:'1',AI_INBOUND_DEBOUNCE_MS:'0',NODE_ENV:'test',ADMIN_EMAIL:'routing-fixture@atenva.test',ADMIN_PASSWORD:'RoutingFixture!2026'});
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','ALLOW_INSECURE_WEBHOOKS'])delete process.env[key];
const {db,get,all,run,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi,processWebhook}=await import('../src/api.js');
const {saveMetaConfig,metaConfig,companyForMetaIdentifiers,testMetaConnection,selectWhatsAppNumber}=await import('../src/integrations.js');
const {storeClientMetaApp,clientMetaAppSetup}=await import('../src/meta-client-app.js');
const {verifySignature}=await import('../src/whatsapp.js');
const nativeFetch=globalThis.fetch;
globalThis.fetch=async input=>assert.fail(`Unexpected provider request: ${new URL(input).hostname}`);
let serial=0,messageSerial=0;
after(()=>{globalThis.fetch=nativeFetch;db.close();rmSync(directory,{recursive:true,force:true});});
const context=(companyId,role='admin')=>({user:{id:1,companyId,role,isMaster:false}});
const api=(companyId,method,path,body={},role='admin')=>routeApi({method,headers:{host:'atenva.test'}},null,new URL('https://atenva.test'+path),body,context(companyId,role));
const routePath=phone=>`/api/administration/whatsapp/numbers/${phone}/route`;
const setRoute=(f,phone,pipeline,stage,role='admin')=>api(f.company,'PUT',routePath(phone),{pipeline_id:pipeline,stage_id:stage},role);
const numberRow=(workspace,phone)=>workspace.numbers.find(number=>number.phone_number_id===phone);
const deals=contactId=>all('SELECT * FROM deals WHERE contact_id=? ORDER BY id',[contactId]);
const visible=contactId=>all('SELECT d.*,s.pipeline_id,p.kind FROM approved_deals d JOIN pipeline_stages s ON s.id=d.stage_id JOIN pipelines p ON p.id=s.pipeline_id WHERE d.contact_id=? ORDER BY d.id',[contactId]);
const contactByPhone=(company,phone)=>get('SELECT * FROM contacts WHERE company_id=? AND phone=?',[company,'+'+phone]);
function webhook(f,phone,{from=`551198${String(++messageSerial).padStart(7,'0')}`,id=`wamid.routing.${++messageSerial}`,text='Olá, quero informações',name='Pessoa no WhatsApp'}={}){
 return {object:'whatsapp_business_account',entry:[{id:f.waba,changes:[{field:'messages',value:{messaging_product:'whatsapp',metadata:{phone_number_id:phone},contacts:[{wa_id:from,profile:{name}}],messages:[{from,id,timestamp:String(Math.floor(Date.now()/1000)),type:'text',text:{body:text}}]}}]}]};
}
const receive=payload=>processWebhook(payload,{deferAgent:true});
const change=payload=>payload.entry[0].changes[0];
function counts(company){return {
 contacts:get('SELECT COUNT(*) AS n FROM contacts WHERE company_id=?',[company]).n,
 conversations:get('SELECT COUNT(*) AS n FROM conversations WHERE contact_id IN(SELECT id FROM contacts WHERE company_id=?)',[company]).n,
 messages:get('SELECT COUNT(*) AS n FROM messages WHERE conversation_id IN(SELECT c.id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE ct.company_id=?)',[company]).n,
 deals:get('SELECT COUNT(*) AS n FROM deals WHERE contact_id IN(SELECT id FROM contacts WHERE company_id=?)',[company]).n
};}
async function fixture(){
 const index=++serial,company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",[`Roteamento ${index}`,`routing-${index}`]).lastInsertRowid);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,1,'owner',1)",[company]);ensureCompanyPipelines(company);
 const first=`88${String(company).padStart(6,'0')}1`,second=`88${String(company).padStart(6,'0')}2`,waba=`77${String(company).padStart(6,'0')}`,secret=`fixture-routing-secret-${company}`;
 for(const phone of [first,second])saveMetaConfig({access_token:`fixture-routing-token-${phone}`,phone_number_id:phone,business_account_id:waba,app_secret:secret,verify_token:`fixture-verify-${company}`,api_version:phone===first?'v25.0':'v26.0'},company);
 run('UPDATE company_agent_config SET enabled=0,autonomy_level=0 WHERE company_id=?',[company]);
 const sales=get("SELECT * FROM pipelines WHERE company_id=? AND kind='sales' ORDER BY is_default DESC,id LIMIT 1",[company]);
 const stages=all('SELECT s.* FROM pipeline_stages s LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=s.company_id WHERE s.company_id=? AND s.pipeline_id=? AND s.is_closed=0 AND COALESCE(ps.is_visible,1)=1 ORDER BY COALESCE(ps.local_position,s.local_position,s.position),s.id',[company,sales.id]);
 const custom=await api(company,'POST','/api/pipelines',{name:`Funil do segundo número ${index}`,stages:['Entrada customizada','Atendimento do segundo número']});
 const customStages=all('SELECT * FROM pipeline_stages WHERE company_id=? AND pipeline_id=? ORDER BY local_position,position,id',[company,custom.id]);
 return {company,first,second,waba,secret,sales,stages,custom,customStages};
}

test('Administration exposes only owned numbers and eligible destinations and configuring them never switches the active sender',async()=>{
 const f=await fixture(),other=await fixture(),active=metaConfig(f.company).activePhoneNumberId;
 const initial=await api(f.company,'GET','/api/administration/whatsapp'),otherBefore=await api(other.company,'GET','/api/administration/whatsapp');assert.deepEqual(initial.numbers.map(number=>number.phone_number_id).sort(),[f.first,f.second]);
 assert.ok(initial.numbers.every(number=>number.route===null&&number.route_state==='default'));assert.ok(initial.pipelines.some(pipeline=>pipeline.id===f.sales.id));assert.ok(initial.pipelines.some(pipeline=>pipeline.id===f.custom.id));
 const customers=get("SELECT id FROM pipelines WHERE company_id=? AND kind='customers'",[f.company]);assert.ok(!initial.pipelines.some(pipeline=>pipeline.id===customers.id));assert.ok(!JSON.stringify(initial).includes(other.first));
 await setRoute(f,f.first,f.sales.id,f.stages[1].id);const saved=await setRoute(f,f.second,f.custom.id,f.customStages[1].id,'manager');
 assert.equal(numberRow(saved,f.first).route.stage_id,f.stages[1].id);assert.equal(numberRow(saved,f.second).route.stage_id,f.customStages[1].id);assert.equal(numberRow(saved,f.second).route_state,'configured');assert.equal(metaConfig(f.company).activePhoneNumberId,active);
 const serialized=JSON.stringify(saved);for(const forbidden of [f.secret,`fixture-routing-token-${f.first}`,`fixture-routing-token-${f.second}`])assert.ok(!serialized.includes(forbidden));
 await assert.rejects(()=>api(f.company,'GET','/api/administration/whatsapp',{},'agent'),error=>error.statusCode===403);
 await assert.rejects(()=>setRoute(f,f.first,f.sales.id,f.stages[0].id,'agent'),error=>error.statusCode===403);
 assert.deepEqual(await api(other.company,'GET','/api/administration/whatsapp'),otherBefore);
});

test('invalid, hidden, closed, foreign and customer destinations cannot overwrite a valid number route',async()=>{
 const f=await fixture(),other=await fixture();await setRoute(f,f.first,f.sales.id,f.stages[1].id);
 const before=get('SELECT value FROM settings WHERE key=?',[`whatsapp-number-routing:${f.company}`]).value;
 const customerStage=get("SELECT s.id,s.pipeline_id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE s.company_id=? AND p.kind='customers' ORDER BY s.id LIMIT 1",[f.company]);
 run('INSERT INTO pipeline_stage_settings(company_id,stage_id,display_name,local_position,is_visible) VALUES(?,?,?,?,0) ON CONFLICT(company_id,stage_id) DO UPDATE SET is_visible=0',[f.company,f.customStages[0].id,'Etapa oculta',1]);
 run('UPDATE pipeline_stages SET is_closed=1 WHERE id=?',[f.customStages[1].id]);
 for(const body of [{pipeline_id:other.sales.id,stage_id:other.stages[0].id},{pipeline_id:f.sales.id,stage_id:f.customStages[0].id},{pipeline_id:f.custom.id,stage_id:f.customStages[0].id},{pipeline_id:f.custom.id,stage_id:f.customStages[1].id},{pipeline_id:customerStage.pipeline_id,stage_id:customerStage.id},{pipeline_id:f.sales.id,stage_id:0},{pipeline_id:f.sales.id,stage_id:true},{pipeline_id:f.sales.id}]){
  await assert.rejects(()=>api(f.company,'PUT',routePath(f.first),body),error=>error.statusCode===400);assert.equal(get('SELECT value FROM settings WHERE key=?',[`whatsapp-number-routing:${f.company}`]).value,before);
 }
 for(const phone of [other.first,'999999999999'])await assert.rejects(()=>setRoute(f,phone,f.sales.id,f.stages[0].id),error=>error.statusCode===404);
 assert.equal(get('SELECT value FROM settings WHERE key=?',[`whatsapp-number-routing:${f.company}`]).value,before);
});

test('each number admits a new eligible lead to its configured stage and that exact business appears once in the selected funnel',async()=>{
 const f=await fixture();await setRoute(f,f.first,f.sales.id,f.stages[1].id);await setRoute(f,f.second,f.custom.id,f.customStages[1].id);
 const a=webhook(f,f.first),b=webhook(f,f.second);await receive({object:'whatsapp_business_account',entry:[{id:f.waba,changes:[change(a),change(b)]}]});
 const contactA=contactByPhone(f.company,change(a).value.messages[0].from),contactB=contactByPhone(f.company,change(b).value.messages[0].from),[dealA]=deals(contactA.id),[dealB]=deals(contactB.id);
 assert.equal(deals(contactA.id).length,1);assert.equal(deals(contactB.id).length,1);assert.equal(dealA.stage_id,f.stages[1].id);assert.equal(dealB.stage_id,f.customStages[1].id);assert.equal(dealA.owner_id,null);assert.equal(dealB.owner_id,null);
 const sales=await api(f.company,'GET',`/api/pipeline?pipeline_id=${f.sales.id}&status=all`),custom=await api(f.company,'GET',`/api/pipeline?pipeline_id=${f.custom.id}&status=all`);
 assert.equal(sales.deals.filter(deal=>deal.id===dealA.id).length,1);assert.ok(!sales.deals.some(deal=>deal.id===dealB.id));assert.equal(custom.deals.filter(deal=>deal.id===dealB.id).length,1);assert.ok(!custom.deals.some(deal=>deal.id===dealA.id));
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date()),insights=await api(f.company,'GET',`/api/insights/dashboard?start=${day}&end=${day}&pipeline=${f.custom.id}`);
 assert.equal(insights.overview.stages.reduce((sum,stage)=>sum+stage.value,0),1,'the routed business is one measurable current-stage fact in its own funnel');
});

test('one contact arriving through two numbers keeps independent conversations and routed businesses; duplicates do not recreate, move or reopen either channel',async()=>{
 const f=await fixture(),from='5511985550001';await setRoute(f,f.first,f.sales.id,f.stages[1].id);await setRoute(f,f.second,f.custom.id,f.customStages[1].id);
 const first=webhook(f,f.first,{from}),second=webhook(f,f.second,{from});await receive(first);const contact=contactByPhone(f.company,from),initial=deals(contact.id)[0];await receive(second);
 const conversations=all('SELECT * FROM conversations WHERE contact_id=? ORDER BY id',[contact.id]),firstConversation=conversations.find(row=>row.phone_number_id===f.first),secondConversation=conversations.find(row=>row.phone_number_id===f.second),secondDeal=deals(contact.id).find(row=>row.id!==initial.id);
 assert.equal(get('SELECT COUNT(*) AS n FROM contacts WHERE company_id=? AND phone=?',[f.company,'+'+from]).n,1);
 assert.equal(deals(contact.id).length,2);assert.equal(deals(contact.id)[0].id,initial.id);assert.equal(deals(contact.id)[0].stage_id,initial.stage_id);assert.equal(initial.stage_id,f.stages[1].id);assert.equal(secondDeal.stage_id,f.customStages[1].id);assert.equal(conversations.length,2);assert.ok(firstConversation);assert.ok(secondConversation);assert.notEqual(firstConversation.id,secondConversation.id);
 for(const [conversation,business]of[[firstConversation,initial],[secondConversation,secondDeal]])assert.equal(get('SELECT deal_id FROM workflow_conversation_deals WHERE company_id=? AND conversation_id=? AND is_primary=1',[f.company,conversation.id]).deal_id,business.id);
 const count=counts(f.company);await receive(second);assert.deepEqual(counts(f.company),count);assert.deepEqual(all('SELECT id,unread_count FROM conversations WHERE contact_id=? ORDER BY id',[contact.id]).map(({id,unread_count})=>[id,unread_count]),conversations.map(({id,unread_count})=>[id,unread_count]));
 const mismatched=structuredClone(first);change(mismatched).value.metadata.phone_number_id=f.second;await assert.rejects(()=>receive(mismatched),error=>error.statusCode===409);assert.deepEqual(counts(f.company),count);
 const other=await fixture(),foreignBefore=counts(other.company),foreignReplay=webhook(other,other.first,{from,id:change(first).value.messages[0].id});await assert.rejects(()=>receive(foreignReplay),error=>error.statusCode===409);assert.deepEqual(counts(other.company),foreignBefore);assert.deepEqual(counts(f.company),count);
 run("UPDATE deals SET status='lost',closed_at=? WHERE id=?",[new Date().toISOString(),initial.id]);run("UPDATE conversations SET status='closed' WHERE id=?",[firstConversation.id]);
 await receive(first);assert.deepEqual(counts(f.company),count,'a replay after closing must not create an empty conversation');
 await receive(webhook(f,f.second,{from}));assert.equal(deals(contact.id).length,2);assert.equal(deals(contact.id)[0].status,'lost');assert.equal(deals(contact.id)[0].stage_id,initial.stage_id);assert.equal(get('SELECT status FROM conversations WHERE id=?',[firstConversation.id]).status,'closed');assert.equal(get('SELECT stage_id FROM deals WHERE id=?',[secondDeal.id]).stage_id,f.customStages[1].id);assert.equal(get('SELECT status FROM deals WHERE id=?',[secondDeal.id]).status,'open');assert.equal(get('SELECT COUNT(*) AS n FROM conversations WHERE contact_id=?',[contact.id]).n,2);
});

test('unconfigured and subsequently invalid destinations use the first visible default sales stage without losing the incoming message',async()=>{
 const f=await fixture();const first=webhook(f,f.first);await receive(first);const contact=contactByPhone(f.company,change(first).value.messages[0].from);assert.equal(deals(contact.id)[0].stage_id,f.stages[0].id);
 await setRoute(f,f.second,f.custom.id,f.customStages[1].id);run('UPDATE pipeline_stages SET is_closed=1 WHERE id=?',[f.customStages[1].id]);
 const state=await api(f.company,'GET','/api/administration/whatsapp');assert.equal(numberRow(state,f.second).route_state,'invalid');assert.equal(numberRow(state,f.second).route,null);
 const next=webhook(f,f.second);await receive(next);const received=contactByPhone(f.company,change(next).value.messages[0].from);assert.equal(deals(received.id)[0].stage_id,f.stages[0].id);assert.ok(get('SELECT id FROM messages WHERE whatsapp_message_id=?',[change(next).value.messages[0].id]));
});

test('inbound routing respects all contact classifications and revoked consent',async()=>{
 const f=await fixture();await setRoute(f,f.first,f.custom.id,f.customStages[1].id);
 for(const type of ['lead','prospect','customer','staff','partner','other']){
  const from=`551197${String(++messageSerial).padStart(7,'0')}`,id=Number(run("INSERT INTO contacts(company_id,name,phone,whatsapp_id,commercial_type,consent_status) VALUES(?,?,?,?,?,'granted')",[f.company,`Pessoa ${type}`,'+'+from,from,type]).lastInsertRowid);
  const payload=webhook(f,f.first,{from});await receive(payload);await receive(payload);const current=visible(id);
  assert.equal(current.length,type==='lead'?1:0,type);if(type==='lead')assert.equal(current[0].stage_id,f.customStages[1].id);else assert.equal(deals(id).length,0,'Incoming non-Lead messages must not create commercial cards');assert.equal(get('SELECT commercial_type FROM contacts WHERE id=?',[id]).commercial_type,type);
  assert.equal(get('SELECT COUNT(*) AS n FROM messages WHERE whatsapp_message_id=?',[change(payload).value.messages[0].id]).n,1);assert.ok(get('SELECT id FROM conversations WHERE contact_id=?',[id]));
 }
 const from='5511975559999',id=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type,consent_status) VALUES(?,?,?,'lead','revoked')",[f.company,'Sem consentimento','+'+from]).lastInsertRowid);await receive(webhook(f,f.first,{from}));assert.equal(deals(id).length,0);assert.ok(get('SELECT id FROM conversations WHERE contact_id=?',[id]));
});

test('each explicit conversation sends through its pinned number even when another number received the latest message or is globally active',async()=>{
 const f=await fixture(),from='5511965550001';await setRoute(f,f.first,f.sales.id,f.stages[1].id);await setRoute(f,f.second,f.custom.id,f.customStages[1].id);
 await receive(webhook(f,f.second,{from}));await receive(webhook(f,f.first,{from}));const contact=contactByPhone(f.company,from),conversationA=get('SELECT * FROM conversations WHERE contact_id=? AND phone_number_id=?',[contact.id,f.first]),conversationB=get('SELECT * FROM conversations WHERE contact_id=? AND phone_number_id=?',[contact.id,f.second]);
 assert.equal(deals(contact.id).length,2);assert.equal(deals(contact.id)[0].stage_id,f.customStages[1].id);assert.equal(metaConfig(f.company).phoneNumberId,f.second);assert.notEqual(conversationA.id,conversationB.id);
 const calls=[],expected=[f.first,f.second,f.second];globalThis.fetch=async(input,options={})=>{const url=new URL(input);assert.equal(url.hostname,'graph.facebook.com');
  const path=url.pathname.replace(/^\/v\d+\.\d+/,'');
  if([`/${f.first}`,`/${f.second}`].includes(path))return Response.json({display_phone_number:'+5511965550000',verified_name:'Empresa fixture',quality_rating:'GREEN'});
  if(path===`/${f.waba}/subscribed_apps`)return Response.json({success:true});
  if(path===`/${f.waba}`&&url.searchParams.get('fields')?.startsWith('analytics.'))return Response.json({analytics:{data:[]}});
  const sender=expected[calls.length];calls.push({url,options});assert.ok(sender,'No unexpected provider delivery is allowed');assert.equal(url.pathname,`/${sender===f.first?'v25.0':'v26.0'}/${sender}/messages`);assert.equal(options.headers.Authorization,`Bearer fixture-routing-token-${sender}`);return Response.json({messages:[{id:'wamid.routing.outbound.'+randomUUID()}]});};
 try{
  await testMetaConnection(f.company);selectWhatsAppNumber(f.company,f.first);await testMetaConnection(f.company);selectWhatsAppNumber(f.company,f.second);
  await receive(webhook(f,f.second,{from}));
  await api(f.company,'POST',`/api/conversations/${conversationA.id}/messages`,{content:'Resposta pelo canal A, apesar da última entrada no B'});assert.equal(metaConfig(f.company).phoneNumberId,f.second);
  await api(f.company,'POST',`/api/conversations/${conversationB.id}/messages`,{content:'Resposta pelo canal B'});assert.equal(metaConfig(f.company).phoneNumberId,f.second);
  selectWhatsAppNumber(f.company,f.first);await api(f.company,'POST',`/api/conversations/${conversationB.id}/messages`,{content:'Resposta pelo B, apesar do número ativo A'});assert.equal(metaConfig(f.company).phoneNumberId,f.first);
 }finally{globalThis.fetch=async input=>assert.fail(`Unexpected provider request: ${new URL(input).hostname}`);}
 assert.equal(calls.length,3);for(const call of calls)assert.equal(JSON.parse(call.options.body).to,from);
});

test('signed private webhooks reject foreign-number batches before any write and invalid signatures never ingest messages',async()=>{
 const f=await fixture(),other=await fixture();await setRoute(f,f.first,f.custom.id,f.customStages[1].id);
 storeClientMetaApp(f.company,{appId:`6600${f.company}`,appSecret:f.secret,hookId:randomBytes(24).toString('base64url'),verifyToken:'routing-private-fixture',permissions:['whatsapp_business_messaging'],verifiedAt:new Date().toISOString()});
 const {default:handler}=await import('../server.js'),handling=[],server=createServer((request,response)=>{const pending=Promise.resolve(handler(request,response));handling.push(pending);void pending.catch(()=>{});});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin=`http://127.0.0.1:${server.address().port}`,path=new URL(clientMetaAppSetup(f.company,origin).webhooks.whatsapp).pathname;
 const post=async(payload,secret=f.secret)=>{const raw=JSON.stringify(payload),signature='sha256='+createHmac('sha256',secret).update(raw).digest('hex');return nativeFetch(origin+path,{method:'POST',headers:{'Content-Type':'application/json','X-Hub-Signature-256':signature},body:raw});};
 try{
  const incoming=webhook(f,f.first),before=counts(f.company),foreignBefore=counts(other.company);
  let response=await post(incoming,'wrong-signature-secret');assert.equal(response.status,401);await response.text();assert.deepEqual(counts(f.company),before);
  const mixed={object:'whatsapp_business_account',entry:[...incoming.entry,...webhook(other,other.first).entry]};response=await post(mixed);assert.equal(response.status,403);await response.text();assert.deepEqual(counts(f.company),before);assert.deepEqual(counts(other.company),foreignBefore);
  const raw=Buffer.from(JSON.stringify(incoming));assert.equal(verifySignature(raw,'sha256='+createHmac('sha256',f.secret).update(raw).digest('hex')),true);assert.equal(companyForMetaIdentifiers({phoneNumberId:f.first,businessAccountId:other.waba}),f.company,'an exact registered number never falls back to another WABA owner');
  response=await post(incoming);assert.equal(response.status,200);await response.json();const person=contactByPhone(f.company,change(incoming).value.messages[0].from);assert.equal(deals(person.id).length,1);assert.equal(deals(person.id)[0].stage_id,f.customStages[1].id);
  response=await post(incoming);assert.equal(response.status,200);await response.json();assert.equal(get('SELECT COUNT(*) AS n FROM messages WHERE whatsapp_message_id=?',[change(incoming).value.messages[0].id]).n,1);
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await Promise.all(handling);}
});


test('account number names persist per owned number and appear in Agent and Knowledge selection metadata without rerouting traffic',async()=>{
 const f=await fixture(),other=await fixture(),namePath=phone=>`/api/administration/whatsapp/numbers/${phone}/name`,vault=get('SELECT value FROM settings WHERE key=?',[`integration:meta-whatsapp:${f.company}`]).value,active=metaConfig(f.company).activePhoneNumberId;
 await setRoute(f,f.first,f.custom.id,f.customStages[0].id);const routeBefore=get('SELECT value FROM settings WHERE key=?',[`whatsapp-number-routing:${f.company}`]).value,countsBefore=counts(f.company);
 const renamed=await api(f.company,'PUT',namePath(f.first),{friendly_name:'  Produtora   Comercial '});assert.equal(numberRow(renamed,f.first).friendly_name,'Produtora Comercial');assert.equal(numberRow(renamed,f.second).friendly_name,null);
 const catalog=await api(f.company,'GET','/api/agent/channels');assert.equal(catalog.channels.find(number=>number.phone_number_id===f.first).friendly_name,'Produtora Comercial');assert.equal(numberRow(await api(f.company,'GET','/api/administration/whatsapp'),f.first).friendly_name,'Produtora Comercial');
 assert.equal(numberRow(await api(other.company,'GET','/api/administration/whatsapp'),other.first).friendly_name,null);
 await assert.rejects(()=>api(f.company,'PUT',namePath(other.first),{friendly_name:'Outra conta'}),error=>error.statusCode===404);
 await assert.rejects(()=>api(f.company,'PUT',namePath(f.first),{friendly_name:'Sem permissão'},'agent'),error=>error.statusCode===403);
 await assert.rejects(()=>api(f.company,'PUT',namePath(f.first),{friendly_name:'x'.repeat(81)}),error=>error.statusCode===400);
 assert.equal(numberRow(await api(f.company,'GET','/api/administration/whatsapp'),f.first).friendly_name,'Produtora Comercial');
 assert.equal(get('SELECT value FROM settings WHERE key=?',[`integration:meta-whatsapp:${f.company}`]).value,vault);assert.equal(metaConfig(f.company).activePhoneNumberId,active);assert.equal(get('SELECT value FROM settings WHERE key=?',[`whatsapp-number-routing:${f.company}`]).value,routeBefore);assert.deepEqual(counts(f.company),countsBefore);
 const cleared=await api(f.company,'PUT',namePath(f.first),{friendly_name:''});assert.equal(numberRow(cleared,f.first).friendly_name,null);assert.equal(numberRow(cleared,f.first).route.stage_id,f.customStages[0].id);
});
