import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {rmSync} from 'node:fs';
const file=join(process.cwd(),'data','google-ads.test.db');
for(const suffix of ['','-wal','-shm'])rmSync(file+suffix,{force:true});
process.env.DATABASE_PATH=file;
process.env.WHATSAPP_SIMULATE='true';
const {get,run,db}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
const {googleAdsAuthorizationUrl,googleAdsStatus,completeGoogleAdsAuthorization,googleAdsWebhookConfig,importGoogleAdsLead,discoverGoogleAdsAccounts,selectGoogleAdsAccount,disconnectGoogleAds}=await import('../src/google-ads.js');
const other=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Google Ads isolado','google-ads-isolado','active')").lastInsertRowid);
const context={user:{id:1,role:'admin',companyId:other}};
const envKeys=['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GOOGLE_ADS_DEVELOPER_TOKEN'];
const previous=Object.fromEntries(envKeys.map(k=>[k,process.env[k]]));
process.env.GOOGLE_CLIENT_ID='ads-client';process.env.GOOGLE_CLIENT_SECRET='ads-secret';process.env.GOOGLE_ADS_DEVELOPER_TOKEN='developer-test';
const originalFetch=globalThis.fetch;
const calls=[];
function mockFetch(url,options={}){const address=String(url);calls.push({address,options});
  if(address.includes('oauth2.googleapis.com/token'))return Promise.resolve({ok:true,json:async()=>({access_token:'access-secret',refresh_token:'refresh-secret',expires_in:3600,scope:'https://www.googleapis.com/auth/adwords'})});
  if(address.includes('customers:listAccessibleCustomers'))return Promise.resolve({ok:true,json:async()=>({resourceNames:['customers/1111111111']})});
  const query=JSON.parse(options.body||'{}').query||'';
  if(query.includes('customer_client'))return Promise.resolve({ok:true,json:async()=>({results:[{customerClient:{id:'1111111111',descriptiveName:'Cliente Google',currencyCode:'BRL',manager:false}}]})});
  return Promise.resolve({ok:true,json:async()=>({results:[{campaign:{id:'999',name:'Campanha de leads',status:'ENABLED'},segments:{date:'2026-11-01'},metrics:{impressions:'1000',clicks:'20',costMicros:'100000000',conversions:2}}]})});
}
test('OAuth Google Ads assinado por usuário e empresa, contas autorizadas e métricas reais normalizadas',async()=>{
 globalThis.fetch=mockFetch;
 const url=new URL(googleAdsAuthorizationUrl(context.user));const state=url.searchParams.get('state');
 assert.equal(url.searchParams.get('scope'),'https://www.googleapis.com/auth/adwords');
 assert.equal(url.searchParams.get('prompt'),'select_account consent');
 assert.equal(url.searchParams.has('login_hint'),false);
 assert.match(url.searchParams.get('redirect_uri'),/\/api\/integrations\/google\/callback$/);
 await assert.rejects(()=>completeGoogleAdsAuthorization({code:'code',state,user:{...context.user,companyId:1}}),/outro perfil/);
 await assert.rejects(()=>completeGoogleAdsAuthorization({code:'code',state:state+'x',user:context.user}),/inválido/);
 const result=await completeGoogleAdsAuthorization({code:'code',state,user:context.user});
 assert.equal(result.connected,true);assert.equal(result.initial_sync.synced,true);
 assert.equal(result.selected_account_id,'1111111111');assert.equal(result.report.totals.cost,100);
 assert.equal(result.report.totals.ctr,2);assert.equal(result.report.totals.cost_per_conversion,50);
 assert.equal(JSON.stringify(result).includes('access-secret'),false);
 assert.equal(googleAdsStatus(1).connected,false);
 await assert.rejects(()=>selectGoogleAdsAccount(other,'2222222222'),/autorizada/);
 assert.ok(calls.filter(c=>c.address.includes('googleads.googleapis.com')).every(c=>!('developer-token' in c.options.headers)));

});

test('OAuth e relatórios funcionam sem Developer Token no acesso gerenciado pelo Cloud',async()=>{
 delete process.env.GOOGLE_ADS_DEVELOPER_TOKEN;
 const result=await completeGoogleAdsAuthorization({code:'code',state:new URL(googleAdsAuthorizationUrl(context.user)).searchParams.get('state'),user:context.user});
 assert.equal(result.connected,true);assert.equal(result.initial_sync.synced,true);
 assert.equal(result.report.totals.cost,100);
 assert.equal(calls.filter(c=>c.address.includes('googleads.googleapis.com')).every(c=>!('developer-token' in c.options.headers)),true);
});

test('recusa de acesso pelo Google Cloud preserva OAuth e mostra o erro para conclusão posterior',async()=>{
 globalThis.fetch=async(url,options)=>String(url).includes('googleads.googleapis.com')?{ok:false,status:403,json:async()=>({error:{message:'CLOUD_PROJECT_NOT_APPROVED_FOR_PRODUCTION'}})}:mockFetch(url,options);
 const result=await completeGoogleAdsAuthorization({code:'code',state:new URL(googleAdsAuthorizationUrl(context.user)).searchParams.get('state'),user:context.user});
 assert.equal(result.connected,true);assert.equal(result.initial_sync.synced,false);
 assert.match(result.sync_error,/CLOUD_PROJECT_NOT_APPROVED_FOR_PRODUCTION/);
 globalThis.fetch=mockFetch;
 await discoverGoogleAdsAccounts(other);await selectGoogleAdsAccount(other,'1111111111');
});

test('lead form valida chave, ignora testes e importa contato, negócio e tarefa sem duplicar ou misturar clientes',async()=>{
 const config=googleAdsWebhookConfig(other,'https://atenva.com.br',{create:true});
 const second=googleAdsWebhookConfig(1,'https://atenva.com.br',{create:true});
 const payload={lead_id:'lead-1',google_key:config.key,campaign_id:123,form_id:456,gcl_id:'click-id',user_column_data:[{column_id:'FULL_NAME',string_value:'Cliente Anúncio'},{column_id:'PHONE_NUMBER',string_value:'+55 11 99999-7777'},{column_id:'EMAIL',string_value:'lead@example.test'}]};
 assert.throws(()=>importGoogleAdsLead(other,{...payload,google_key:'wrong'}),/inválida/);
 assert.throws(()=>importGoogleAdsLead(1,payload),/inválida/);
 const contactsBefore=get('SELECT COUNT(*) AS n FROM contacts').n;
 assert.equal(importGoogleAdsLead(other,{...payload,lead_id:'test-lead',is_test:true}).test,true);
 assert.equal(get('SELECT COUNT(*) AS n FROM contacts').n,contactsBefore);
 const result=await routeApi({method:'POST'},null,new URL(config.url),payload,null);
 const contact=get('SELECT * FROM contacts WHERE id=?',[result.contactId]);
 assert.equal(contact.company_id,other);assert.equal(contact.source,'google_ads');assert.equal(contact.phone,'+5511999997777');
 assert.ok(get('SELECT id FROM tasks WHERE company_id=? AND contact_id=?',[other,contact.id]));
 assert.ok(get('SELECT id FROM contact_attribution_events WHERE company_id=? AND contact_id=? AND source=?',[other,contact.id,'google_ads']));
 assert.equal(importGoogleAdsLead(other,payload).duplicate,true);
 assert.equal(get('SELECT COUNT(*) AS n FROM deals WHERE contact_id=?',[contact.id]).n,1);
 const same=importGoogleAdsLead(1,{...payload,google_key:second.key});
 assert.notEqual(same.contactId,result.contactId);
 const raw=get('SELECT payload FROM webhook_events WHERE external_id=?',[`google-lead:${other}:lead-1`]).payload;
 assert.equal(raw.includes(config.key),false);
 assert.equal(get('SELECT COUNT(*) AS n FROM conversations WHERE contact_id=?',[contact.id]).n,0);
});

test('importação é atômica e pode ser repetida depois de uma falha',()=>{
 const config=googleAdsWebhookConfig(other,'https://atenva.com.br');
 const payload={google_key:config.key,lead_id:'retry-lead',user_column_data:[]};
 assert.throws(()=>importGoogleAdsLead(other,payload),/telefone ou e-mail/);
 assert.equal(get('SELECT id FROM webhook_events WHERE external_id=?',[`google-lead:${other}:retry-lead`]),undefined);
 const result=importGoogleAdsLead(other,{...payload,user_column_data:[{column_id:'EMAIL',string_value:'retry@example.test'}]});assert.equal(result.received,true);
});
test('somente gestores configuram a conexão e desconectar não apaga o receptor de formulários',async()=>{
 await assert.rejects(()=>routeApi({method:'POST'},null,new URL('http://local/api/integrations/google-ads/webhook'),{},{user:{id:3,role:'agent',companyId:other}}),/permissão/i);
 const before=googleAdsWebhookConfig(other,'https://atenva.com.br');
 disconnectGoogleAds(other);assert.equal(googleAdsStatus(other).connected,false);
 assert.equal(googleAdsWebhookConfig(other,'https://atenva.com.br').key,before.key);
});
test.after(()=>{globalThis.fetch=originalFetch;for(const k of envKeys){if(previous[k]===undefined)delete process.env[k];else process.env[k]=previous[k];}db.close();for(const suffix of ['','-wal','-shm'])rmSync(file+suffix,{force:true});});


test('OAuth Ads normaliza espaços e quebras de linha no callback compartilhado com Gmail',()=>{
 const keys=['GOOGLE_ADS_REDIRECT_URI','GOOGLE_REDIRECT_URI','GOOGLE_ADS_CLIENT_ID','GOOGLE_ADS_CLIENT_SECRET'];
 const before=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 Object.assign(process.env,{GOOGLE_ADS_REDIRECT_URI:'',GOOGLE_REDIRECT_URI:'https://registered.test/api/integrations/google/callback\r\n',GOOGLE_ADS_CLIENT_ID:' client-trim \r\n',GOOGLE_ADS_CLIENT_SECRET:' secret-trim \r\n'});
 try{const url=new URL(googleAdsAuthorizationUrl({id:1,companyId:other}));assert.equal(url.searchParams.get('client_id'),'client-trim');assert.equal(url.searchParams.get('redirect_uri'),'https://registered.test/api/integrations/google/callback');}
 finally{for(const k of keys){if(before[k]===undefined)delete process.env[k];else process.env[k]=before[k];}}
});
