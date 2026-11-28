import test,{after} from 'node:test';import assert from 'node:assert/strict';
import {createServer} from 'node:http';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {createHash,createCipheriv,randomBytes} from 'node:crypto';
const dir=mkdtempSync(join(tmpdir(),'atenva-meta-scope-'));Object.assign(process.env,{DATABASE_PATH:join(dir,'test.db'),VERCEL:'1',NODE_ENV:'test',SESSION_SECRET:'scope-test-key',ADMIN_EMAIL:'scope@example.test',ADMIN_PASSWORD_B64:Buffer.from('Scope!Fixture123').toString('base64')});for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,get,run,closeDatabase}=await import('../src/db.js');const {default:handler}=await import('../server.js');const {metaAdAccounts,metaPages,metaAdCampaigns,metaAdsInsights,metaBusinesses,selectMetaBusiness,publicMetaConfig}=await import('../src/integrations.js');const {prepareMetaRead}=await import('../src/meta-read.js');
const server=createServer(handler);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}`,original=globalThis.fetch;
const companySlug=get('SELECT slug FROM company_profiles WHERE id=1').slug;
const login=await original(base+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'scope@example.test',password:'Scope!Fixture123',company_slug:companySlug})});assert.equal(login.status,200);const session=await login.json(),headers={cookie:login.headers.getSetCookie()[0].split(';')[0],'x-atenva-company':session.user.companySlug},companyId=session.user.companyId;assert.equal(companyId,1);assert.equal(session.user.companySlug,companySlug);
const config={accessToken:'fixture-scoped-token',apiVersion:'v26.0',selectedBusinessId:'200',accounts:[{id:'act_99',name:'Foreign stored account'}],pages:[{id:'999',name:'Foreign stored page'}],adSnapshots:[]};
function save(value){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(process.env.SESSION_SECRET).digest(),iv),bytes=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[`integration:meta-marketing:${companyId}`,['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),bytes.toString('base64url')].join('.')]);}save(config);
const calls=[];
globalThis.fetch=async(url,options)=>{
 const u=new URL(url);assert.equal(u.hostname,'graph.facebook.com');assert.equal(options.headers.Authorization,'Bearer fixture-scoped-token');calls.push(u.pathname+u.search);
 if(u.pathname.endsWith('/200/owned_ad_accounts'))return Response.json({data:[{id:'act_77',name:'Own Account',business:{id:'200',name:'Own BM'}},{id:'act_99',name:'Foreign injected',business:{id:'300'}}]});
 if(u.pathname.endsWith('/200/owned_pages'))return Response.json({data:[{id:'22'}]});
 if(u.pathname.endsWith('/200'))return Response.json({id:'200',name:'Own BM'});
 if(u.pathname.endsWith('/me/accounts'))return Response.json({data:[{id:'22',name:'Own Page',access_token:'own-page-fixture'},{id:'99',name:'Foreign Page',access_token:'foreign-page-fixture'}]});
 if(u.pathname.endsWith('/act_77/campaigns'))return Response.json({data:[{id:'55',name:'Own campaign',objective:'OUTCOME_LEADS'}]});
 if(u.pathname.endsWith('/act_77/insights'))return Response.json({data:[]});
 assert.fail('An out-of-scope endpoint was contacted: '+u.pathname);
};
after(async()=>{globalThis.fetch=original;server.closeAllConnections();await new Promise(resolve=>server.close(resolve));closeDatabase();rmSync(dir,{recursive:true,force:true});});
test('selected BM restricts businesses, accounts, pages and old broad status snapshots',async()=>{
 assert.deepEqual((await metaAdAccounts(companyId)).map(x=>x.id),['act_77']);assert.deepEqual((await metaBusinesses(companyId)).map(x=>x.id),['200']);const pages=await metaPages(companyId);assert.deepEqual(pages.map(x=>x.id),['22']);assert.ok(!JSON.stringify(pages).includes('fixture'));
 const status=publicMetaConfig(companyId);assert.equal(status.selected_business_id,'200');assert.equal(status.ad_accounts_connected,0);assert.equal(status.pages_connected,0);assert.ok(!calls.some(path=>path.includes('/me/adaccounts')||path.includes('/me/businesses')));
});
test('direct campaign, insights and active-business requests cannot escape the selected BM',async()=>{
 for(const work of [()=>metaAdCampaigns(companyId,'act_99'),()=>metaAdsInsights(companyId,'99','2026-11-01','2026-11-02'),()=>selectMetaBusiness(companyId,'300')])await assert.rejects(work,error=>error.statusCode===403);
 assert.ok(!calls.some(path=>path.includes('/act_99/')||path.includes('/300')));
 for(const route of ['/api/meta/ads/campaigns?account_id=99','/api/meta/ads/insights?account_id=99&start=2026-11-01&end=2026-11-02']){const response=await original(base+route,{headers});assert.equal(response.status,403);assert.ok(!(await response.text()).includes('Foreign'));}
 const changed=await original(base+'/api/meta/businesses/active',{method:'PUT',headers:{...headers,origin:base,'content-type':'application/json','x-csrf-token':session.csrfToken},body:JSON.stringify({business_id:'300'})});assert.equal(changed.status,403);await changed.arrayBuffer();
});
test('campaign filters are checked against the scoped account before querying insights',async()=>{
 const before=calls.filter(path=>path.includes('/insights')).length;await assert.rejects(()=>metaAdsInsights(companyId,'77','2026-11-01','2026-11-02','999',{config,detached:true,leads:[]}),error=>error.statusCode===403);assert.equal(calls.filter(path=>path.includes('/insights')).length,before);
});
test('cached detached reports still enforce business ownership and do not expose unrelated local leads',async()=>{
 const ct=Number(run("INSERT INTO contacts(company_id,name,phone,source,custom_fields) VALUES (?,'Outside campaign','5511999991111','meta_ads',?)",[companyId,JSON.stringify({meta_campaign_id:'999'})]).lastInsertRowid);
 const read=prepareMetaRead(companyId,new URL('https://fixture/api/meta/ads/insights?account_id=77&start=2026-11-01&end=2026-11-02'));
 const report=await read.execute();assert.deepEqual(report.leads,[]);assert.deepEqual(report.authorized_campaign_ids,['55']);assert.equal(report.scope_business_id,'200');assert.equal(report.campaign_profile.type,'leads');
 const forbidden=prepareMetaRead(companyId,new URL('https://fixture/api/meta/ads/insights?account_id=99&start=2026-11-01&end=2026-11-02'));await assert.rejects(()=>forbidden.execute(),error=>error.statusCode===403);
 assert.ok(ct>0);
});
