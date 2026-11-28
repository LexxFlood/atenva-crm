import test,{after,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const directory=mkdtempSync(join(tmpdir(),'google-ads-cron-'));
Object.assign(process.env,{DATABASE_PATH:join(directory,'fixture.db'),VERCEL:'1',WHATSAPP_SIMULATE:'true',SESSION_SECRET:'synthetic-google-ads-cron-key',CRON_SECRET:'synthetic-google-ads-cron-secret',ADMIN_EMAIL:'ads-cron@example.test',ADMIN_PASSWORD_B64:Buffer.from('Synthetic!Password123').toString('base64'),GOOGLE_CLIENT_ID:'synthetic-client',GOOGLE_CLIENT_SECRET:'synthetic-secret'});
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,get,run}=await import('../src/db.js');const {syncConnectedGoogleAds,googleAdsStatus,disconnectGoogleAds}=await import('../src/google-ads.js');const {default:handler}=await import('../server.js');
const other=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Other Ads','other-ads-cron','active')").lastInsertRowid);
const key=createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY||process.env.SESSION_SECRET).digest(),at=Date.parse('2026-11-23T12:00:00Z');
const connection=()=>({access_token:'initial-token',refresh_token:'refresh-token',expires_at:at+3600000,selected_account_id:'111',accounts:[{id:'111',name:'Ads',manager:false,manager_id:'999',currency:'BRL'}],report:{previous:true},webhook_key:'preserved-hook'});
function store(companyId,value){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv),bytes=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[`integration:google-ads:${companyId}`,['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),bytes.toString('base64url')].join('.')]);}
function stored(companyId){const [version,iv,tag,data]=get('SELECT value FROM settings WHERE key=?',[`integration:google-ads:${companyId}`]).value.split('.');assert.equal(version,'v1');const cipher=createDecipheriv('aes-256-gcm',key,Buffer.from(iv,'base64url'));cipher.setAuthTag(Buffer.from(tag,'base64url'));return JSON.parse(Buffer.concat([cipher.update(Buffer.from(data,'base64url')),cipher.final()]));}
function phases(){let current='outside';const wrap=kind=>callback=>{assert.equal(current,'outside');current=kind;try{const value=callback();assert.equal(typeof value?.then,'undefined','database phase must be synchronous');return value;}finally{current='outside';}};return {read:wrap('read'),write:wrap('write'),outside:()=>assert.equal(current,'outside','provider network must not hold a database phase')};}
const metric=(id='1')=>({campaign:{id,name:'Campaign',status:'ENABLED'},metrics:{impressions:'100',clicks:'10',costMicros:'20000000',conversions:2}});
beforeEach(()=>run("DELETE FROM settings WHERE key LIKE 'integration:google-ads:%'"));
after(()=>{db.close();rmSync(directory,{recursive:true,force:true});});

test('phased Ads cron fetches complete pages outside database phases and preserves normalized account metrics',async()=>{
 store(1,connection());const phase=phases(),calls=[];
 const result=await syncConnectedGoogleAds({...phase,clock:()=>at,deadline:at+90000,fetchImpl:async(url,options)=>{phase.outside();calls.push({url:String(url),options});const page=JSON.parse(options.body);return Response.json(page.pageToken?{results:[metric()]}:{results:[metric()],nextPageToken:'second'});}});
 assert.deepEqual(result,[{companyId:1,synced:true}]);assert.equal(calls.length,2);assert.equal(calls[0].options.headers['login-customer-id'],'999');assert.equal(calls[0].options.headers['developer-token'],undefined);assert.match(JSON.parse(calls[0].options.body).query,/2026-10-25.*2026-11-23/);
 const report=googleAdsStatus(1).report;assert.equal(report.account_id,'111');assert.equal(report.currency,'BRL');assert.equal(report.totals.cost,40);assert.equal(report.totals.ctr,10);assert.equal(report.totals.cost_per_conversion,10);assert.equal(report.campaigns.length,1);assert.equal(stored(1).webhook_key,'preserved-hook');assert.equal(googleAdsStatus(other).connected,false);
});

test('refreshing an expired token runs outside the database and commits together with the report',async()=>{
 store(1,{...connection(),expires_at:0});const phase=phases(),calls=[];
 const result=await syncConnectedGoogleAds({...phase,clock:()=>at,deadline:at+90000,fetchImpl:async(url,options)=>{phase.outside();calls.push(String(url));if(String(url).includes('/token'))return Response.json({access_token:'refreshed-token',expires_in:3600});assert.equal(options.headers.Authorization,'Bearer refreshed-token');return Response.json({results:[metric()]});}});
 assert.equal(result[0].synced,true);assert.equal(calls.length,2);assert.equal(stored(1).access_token,'refreshed-token');assert.equal(stored(1).expires_at,at+3600000);
});

test('a concurrent disconnect, changed account or replacement credentials cannot be overwritten by a delayed report',async()=>{
 for(const mutate of [()=>disconnectGoogleAds(1),()=>store(1,{...connection(),selected_account_id:'222',accounts:[{id:'222',manager:false,currency:'USD'}]}),()=>store(1,{...connection(),access_token:'new-login-token'})]){
  store(1,connection());const phase=phases();const result=await syncConnectedGoogleAds({...phase,clock:()=>at,deadline:at+90000,fetchImpl:async()=>{phase.outside();phase.write(mutate);return Response.json({results:[metric()]});}});
  assert.equal(result[0].synced,false);assert.match(result[0].error,/conexão mudou/);assert.notEqual(googleAdsStatus(1).report?.totals?.cost,20);
 }
 assert.equal(stored(1).access_token,'new-login-token');
});

test('a provider failure preserves the previous complete report and safely records refreshed credentials',async()=>{
 store(1,{...connection(),expires_at:0});const phase=phases();let page=0;
 const result=await syncConnectedGoogleAds({...phase,clock:()=>at,deadline:at+90000,fetchImpl:async url=>{phase.outside();if(String(url).includes('/token'))return Response.json({access_token:'new-token',expires_in:3600});return ++page===1?Response.json({results:[metric()],nextPageToken:'more'}):Response.json({error:{message:'Provider temporarily unavailable'}},{status:503});}});
 assert.equal(result[0].synced,false);assert.deepEqual(googleAdsStatus(1).report,{previous:true});assert.equal(stored(1).access_token,'new-token');assert.match(googleAdsStatus(1).sync_error,/temporarily unavailable/);
});

test('a global deadline stops pagination and later companies without committing a partial report',async()=>{
 store(1,connection());store(other,connection());const phase=phases();let time=at,calls=0;
 const result=await syncConnectedGoogleAds({...phase,clock:()=>time,deadline:at+12000,fetchImpl:async()=>{phase.outside();calls++;time+=8000;return Response.json({results:[metric()],nextPageToken:'later'});}});
 assert.equal(calls,1);assert.equal(result.length,2);assert.ok(result.every(row=>row.synced===false));assert.deepEqual(googleAdsStatus(1).report,{previous:true});assert.deepEqual(googleAdsStatus(other).report,{previous:true});
});

test('the HTTP Google Ads cron keeps authentication and releases the CRM queue during a slow provider',async()=>{
 store(1,{...connection(),expires_at:Date.now()+3600000});const originalFetch=globalThis.fetch,server=createServer(handler);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}`;let release,notify;const gate=new Promise(resolve=>release=resolve),entered=new Promise(resolve=>notify=resolve);
 globalThis.fetch=async(url,options)=>{if(String(url).startsWith(base))return originalFetch(url,options);assert.match(String(url),/^https:\/\/googleads.googleapis.com\//);notify();await gate;return Response.json({results:[metric()]});};
 try{
  const denied=await originalFetch(base+'/api/cron/google-ads');assert.equal(denied.status,401);await denied.arrayBuffer();
  const companySlug=get('SELECT slug FROM company_profiles WHERE id=1').slug;
  const login=await originalFetch(base+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:process.env.ADMIN_EMAIL,password:'Synthetic!Password123',company_slug:companySlug})});assert.equal(login.status,200);const session=await login.json(),cookie=login.headers.getSetCookie()[0].split(';')[0],headers={cookie,'x-atenva-company':session.user.companySlug};assert.equal(session.user.companyId,1);assert.equal(session.user.companySlug,companySlug);
  const cron=originalFetch(base+'/api/cron/google-ads',{headers:{authorization:`Bearer ${process.env.CRON_SECRET}`}});await entered;
  const within=promise=>Promise.race([promise,new Promise((_,reject)=>{const timer=setTimeout(()=>reject(Error('Ads cron blocked the CRM queue')),2000);timer.unref();})]);
  const contacts=await within(originalFetch(base+'/api/contacts',{headers}));assert.equal(contacts.status,200);await contacts.arrayBuffer();
  const saved=await within(originalFetch(base+'/api/user/preferences/sidebar-order',{method:'PUT',headers:{...headers,'content-type':'application/json','x-csrf-token':session.csrfToken},body:JSON.stringify({order:{main:[],intelligence:[]}})}));assert.equal(saved.status,200);await saved.arrayBuffer();
  release();const response=await cron;assert.equal(response.status,200);assert.deepEqual(await response.json(),[{companyId:1,synced:true}]);
 }finally{release();globalThis.fetch=originalFetch;server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
