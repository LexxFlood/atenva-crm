import test,{after,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createCipheriv,createHash,randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const directory=mkdtempSync(join(tmpdir(),'instagram-detached-'));
Object.assign(process.env,{DATABASE_PATH:join(directory,'fixture.db'),VERCEL:'1',NODE_ENV:'test',SESSION_SECRET:'instagram-detached-test-key',ADMIN_EMAIL:'instagram-detached@example.test',ADMIN_PASSWORD_B64:Buffer.from('Fixture!Password123').toString('base64')});
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {get,run,db,closeDatabase}=await import('../src/db.js');const {default:handler}=await import('../server.js');const {prepareInstagramAccountsRead}=await import('../src/instagram.js');const {prepareMetaRead,validateMetaRead,metaReadPaths}=await import('../src/meta-read.js');
const originalFetch=globalThis.fetch,key=createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY||process.env.SESSION_SECRET).digest();
const other=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Other Instagram','other-instagram-detached','active')").lastInsertRowid);
function configure(company,namespace,value,prefixed=false){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv),bytes=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[`integration:${namespace}:${company}`,[...(prefixed?['v1']:[]),iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),bytes.toString('base64url')].join('.')]);}
const marketing=(company,token='meta-token',business='')=>configure(company,'meta-marketing',{accessToken:token,apiVersion:'v26.0',selectedBusinessId:business},true);
const unified=(company,token='instagram-token')=>configure(company,'instagram-oauth',{token,mode:'unified'});
beforeEach(()=>{run("DELETE FROM settings WHERE key LIKE 'integration:instagram-oauth:%' OR key LIKE 'integration:meta-marketing:%'");globalThis.fetch=originalFetch;});
after(()=>{globalThis.fetch=originalFetch;closeDatabase();rmSync(directory,{recursive:true,force:true});});

test('detached fallback preserves the selected BM filter and exact account shape without using SQLite during provider calls',async()=>{
 marketing(1,'tenant-a','10');marketing(other,'tenant-b','20');const calls=[];
 const prepared=prepareInstagramAccountsRead(1,{fetchImpl:async(url,options)=>{calls.push(String(url));assert.equal(options.headers.Authorization,'Bearer tenant-a');const parsed=new URL(url);if(parsed.pathname.endsWith('/owned_pages'))return Response.json(parsed.searchParams.has('after')?{data:[{id:'12'}]}:{data:[{id:'11'}],paging:{next:'yes',cursors:{after:'next'}}});return Response.json({data:[{id:'11',name:'First',instagram_business_account:{id:'101',username:'first'}},{id:'12',name:'Second',instagram_business_account:{id:'102',name:'Second IG'}},{id:'13',name:'Foreign BM',instagram_business_account:{id:'103'}}]});}});
 const original=db.prepare;db.prepare=()=>assert.fail('Provider discovery accessed SQLite');let accounts;
 try{accounts=await prepared.execute();}finally{db.prepare=original;}
 assert.deepEqual(accounts,[{page_id:'11',page_name:'First',id:'101',username:'first',name:undefined},{page_id:'12',page_name:'Second',id:'102',username:undefined,name:'Second IG'}]);assert.equal(calls.length,3);assert.equal(JSON.stringify(accounts).includes('tenant-a'),false);prepared.validate();
 marketing(1,'tenant-a','20');assert.throws(()=>prepared.validate(),error=>error.statusCode===409);
});

test('unified discovery uses captured authorization, deduplicates pages and rejects a replaced or revoked credential',async()=>{
 unified(1);let calls=0;const prepared=prepareInstagramAccountsRead(1,{fetchImpl:async(url,options)=>{calls++;assert.equal(options.headers.Authorization,'Bearer instagram-token');return Response.json(calls===1?{data:[{id:'101',username:'first'}],paging:{cursors:{after:'next'}}}:{data:[{id:'101',username:'duplicate'},{id:'102',name:'Second'}]});}});
 assert.deepEqual((await prepared.execute()).map(row=>row.id),['101','102']);prepared.validate();unified(1,'new-authorization');assert.throws(()=>prepared.validate(),error=>error.statusCode===409);
 const revoked=prepareInstagramAccountsRead(1);run('DELETE FROM settings WHERE key=?',['integration:instagram-oauth:1']);assert.throws(()=>revoked.validate(),error=>error.statusCode===409);
});

test('pagination caps and the shared deadline fail honestly rather than returning incomplete account lists',async()=>{
 unified(1);let pages=0;const capped=prepareInstagramAccountsRead(1,{fetchImpl:async()=>Response.json({data:[{id:String(++pages)}],paging:{cursors:{after:String(pages)}}})});
 await assert.rejects(()=>capped.execute(),error=>error.statusCode===502&&/páginas/.test(error.message));assert.equal(pages,20);
 let time=1000,calls=0;const expired=prepareInstagramAccountsRead(1,{clock:()=>time,deadline:2000,fetchImpl:async()=>{calls++;time=3000;return Response.json({data:[{id:'101'}],paging:{cursors:{after:'more'}}});}});
 await assert.rejects(()=>expired.execute(),error=>error.statusCode===504);assert.equal(calls,1);
});

test('malformed provider JSON fails instead of silently reporting an empty authorized account list',async()=>{
 for(const business of ['', '10']){marketing(1,'token',business);const prepared=prepareInstagramAccountsRead(1,{fetchImpl:async()=>new Response('{invalid json',{status:200})});await assert.rejects(()=>prepared.execute(),error=>error.statusCode===502&&/resposta inválida/.test(error.message));}
 unified(1);await assert.rejects(()=>prepareInstagramAccountsRead(1,{fetchImpl:async()=>new Response('{invalid json',{status:200})}).execute(),error=>error.statusCode===502);
});

test('the Instagram path joins the authenticated phased provider dispatcher and validates its own fingerprint',async()=>{
 const path='/api/integrations/instagram/accounts';assert.ok(metaReadPaths.has(path));unified(other);globalThis.fetch=async()=>Response.json({data:[]});const prepared=prepareMetaRead(other,new URL('http://local'+path));assert.deepEqual(await prepared.execute(),[]);validateMetaRead(prepared);unified(other,'replacement');assert.throws(()=>validateMetaRead(prepared),error=>error.statusCode===409);
});

test('a slow Instagram account read releases both CRM reads and writes, while revoked sessions cannot receive its result',async()=>{
 marketing(1);const server=createServer(handler);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}`;
 let release,notify,gate=new Promise(resolve=>release=resolve),entered=new Promise(resolve=>notify=resolve);
 globalThis.fetch=async(url,options)=>{if(String(url).startsWith(base))return originalFetch(url,options);assert.match(String(url),/^https:\/\/graph.facebook.com\//);notify();await gate;return Response.json({data:[{id:'11',name:'Page',instagram_business_account:{id:'101',username:'business'}}]});};
 try{
  const companySlug=get('SELECT slug FROM company_profiles WHERE id=1').slug;
  const login=await originalFetch(base+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:process.env.ADMIN_EMAIL,password:'Fixture!Password123',company_slug:companySlug})});assert.equal(login.status,200);const session=await login.json(),headers={cookie:login.headers.getSetCookie()[0].split(';')[0],'x-atenva-company':session.user.companySlug};assert.equal(session.user.companyId,1);assert.equal(session.user.companySlug,companySlug);
  const denied=await originalFetch(base+'/api/integrations/instagram/accounts');assert.equal(denied.status,401);await denied.arrayBuffer();
  const pending=originalFetch(base+'/api/integrations/instagram/accounts',{headers});await entered;
  const within=promise=>Promise.race([promise,new Promise((_,reject)=>{const timer=setTimeout(()=>reject(Error('Instagram blocked the CRM database queue')),1500);timer.unref();})]);
  const contacts=await within(originalFetch(base+'/api/contacts',{headers}));assert.equal(contacts.status,200);await contacts.arrayBuffer();
  const saved=await within(originalFetch(base+'/api/user/preferences/sidebar-order',{method:'PUT',headers:{...headers,'content-type':'application/json','x-csrf-token':session.csrfToken},body:JSON.stringify({order:{main:[],intelligence:[]}})}));assert.equal(saved.status,200);await saved.arrayBuffer();
  release();const response=await pending;assert.equal(response.status,200);assert.equal((await response.json())[0].id,'101');
  gate=new Promise(resolve=>release=resolve);entered=new Promise(resolve=>notify=resolve);const reauthorized=originalFetch(base+'/api/integrations/instagram/accounts',{headers});await entered;run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',1) ON CONFLICT(company_id,user_id) DO UPDATE SET role='agent'",[session.user.companyId,session.user.id]);release();const changedRole=await reauthorized;assert.equal(changedRole.status,403);await changedRole.arrayBuffer();if(session.user.companyRole)run('UPDATE user_company_memberships SET role=? WHERE company_id=? AND user_id=?',[session.user.companyRole,session.user.companyId,session.user.id]);else run('DELETE FROM user_company_memberships WHERE company_id=? AND user_id=?',[session.user.companyId,session.user.id]);
  gate=new Promise(resolve=>release=resolve);entered=new Promise(resolve=>notify=resolve);const stale=originalFetch(base+'/api/integrations/instagram/accounts',{headers});await entered;
  const logout=await within(originalFetch(base+'/api/auth/logout',{method:'POST',headers:{...headers,'content-type':'application/json','x-csrf-token':session.csrfToken},body:'{}'}));assert.equal(logout.status,200);await logout.arrayBuffer();release();const rejected=await stale;assert.equal(rejected.status,403);await rejected.arrayBuffer();
 }finally{release();globalThis.fetch=originalFetch;server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
