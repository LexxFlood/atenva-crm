import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCipheriv,createHash,randomBytes} from 'node:crypto';
const folder=mkdtempSync(join(tmpdir(),'atenva-meta-detached-'));
Object.assign(process.env,{DATABASE_PATH:join(folder,'test.db'),VERCEL:'1',NODE_ENV:'test',SESSION_SECRET:'meta-test-fixture-key',ADMIN_EMAIL:'meta-test@example.test',ADMIN_PASSWORD_B64:Buffer.from('Fixture123!Test').toString('base64')});
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {get,run,db,closeDatabase}=await import('../src/db.js');const {default:handler}=await import('../server.js');const {prepareMetaRead,validateMetaRead}=await import('../src/meta-read.js');
const server=createServer(handler);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}`,original=globalThis.fetch;
const companySlug=get('SELECT slug FROM company_profiles WHERE id=1').slug;
const login=await original(base+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'meta-test@example.test',password:'Fixture123!Test',company_slug:companySlug})});assert.equal(login.status,200);const session=await login.json(),headers={cookie:login.headers.getSetCookie()[0].split(';')[0],'x-atenva-company':session.user.companySlug};assert.equal(session.user.companyId,1);assert.equal(session.user.companySlug,companySlug);
function configure(id,token){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(process.env.SESSION_SECRET).digest(),iv),bytes=Buffer.concat([cipher.update(JSON.stringify({accessToken:token,apiVersion:'v26.0'})),cipher.final()]);run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[`integration:meta-marketing:${id}`,['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),bytes.toString('base64url')].join('.')]);}
configure(session.user.companyId,'fixture-meta-a');
after(async()=>{globalThis.fetch=original;server.closeAllConnections();await new Promise(resolve=>server.close(resolve));closeDatabase();rmSync(folder,{recursive:true,force:true});});
test('a slow Meta provider never occupies the CRM database queue',async()=>{
 let release,entered;const gate=new Promise(resolve=>release=resolve),started=new Promise(resolve=>entered=resolve);let calls=0;
 globalThis.fetch=async(url,options)=>{calls++;assert.match(String(url),/^https:\/\/graph.facebook.com\//);assert.equal(options.headers.Authorization,'Bearer fixture-meta-a');entered();await gate;return Response.json({data:[{id:'act_77',name:'Fixture'}]});};
 const pending=original(base+'/api/meta/ads/accounts',{headers});
 let timer;
 try{await started;const response=await Promise.race([original(base+'/api/contacts',{headers}),new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('Meta blocked local CRM reads')),1500))]);clearTimeout(timer);assert.equal(response.status,200);await response.arrayBuffer();}finally{clearTimeout(timer);release();}
 const response=await pending;assert.equal(response.status,200);assert.equal((await response.json())[0].id,'act_77');
 const cached=await original(base+'/api/meta/ads/accounts',{headers});assert.equal(cached.status,200);await cached.arrayBuffer();assert.equal(calls,1);
 assert.equal((await original(base+'/api/meta/ads/accounts')).status,401);
});
test('detached provider reads use captured state, isolate tenants and reject a revoked connection',async()=>{
 const other=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Other','meta-other','active')").lastInsertRowid);configure(other,'fixture-meta-b');
 const prepared=prepareMetaRead(other,new URL('https://fixture/api/meta/ads/accounts'));let calls=0;
 globalThis.fetch=async(url,options)=>{calls++;assert.equal(options.headers.Authorization,'Bearer fixture-meta-b');return Response.json({data:[]});};
 const originalPrepare=db.prepare;db.prepare=()=>assert.fail('provider wait accessed SQLite');
 try{assert.deepEqual(await prepared.execute(),[]);}finally{db.prepare=originalPrepare;}
 assert.equal(calls,1);configure(other,'fixture-meta-renewed');assert.throws(()=>validateMetaRead(prepared),error=>error.statusCode===409);
 const forbidden=await original(base+'/api/meta/ads/accounts',{headers:{...headers,'x-atenva-company':'missing-company'}});assert.equal(forbidden.status,403);await forbidden.arrayBuffer();
});
test('insight requests start daily and ad-level reads together and avoid database writes',async()=>{
 const url=new URL('https://fixture/api/meta/ads/insights?account_id=77&start=2026-11-01&end=2026-11-02'),prepared=prepareMetaRead(session.user.companyId,url);let calls=0,release;
 const gate=new Promise(resolve=>release=resolve);
 globalThis.fetch=async url=>{if(String(url).includes('/campaigns?'))return Response.json({data:[]});if(++calls===3)release();await gate;return Response.json({data:[]});};
 const originalPrepare=db.prepare;db.prepare=()=>assert.fail('detached insights accessed SQLite');
 try{const report=await prepared.execute();assert.equal(calls,3);assert.equal(report.totals.spend,0);assert.deepEqual(report.leads,[]);}finally{release();db.prepare=originalPrepare;}
});
