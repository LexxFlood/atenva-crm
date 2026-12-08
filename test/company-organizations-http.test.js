import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const directory=mkdtempSync(join(tmpdir(),'atenva-organizations-http-'));
for(const key of Object.keys(process.env))if(/^(ORACLE_|SUPABASE_|META_|WHATSAPP_|AI_)/.test(key))delete process.env[key];
Object.assign(process.env,{DATABASE_PATH:join(directory,'fixture.sqlite'),NODE_ENV:'test',VERCEL:'1',SESSION_SECRET:'synthetic-organization-http',ADMIN_EMAIL:'primary@organization-http.test',ADMIN_PASSWORD:'SyntheticOrganization!2026',PLATFORM_PRIMARY_ADMIN_EMAIL:'primary@organization-http.test',BOOTSTRAP_MASTER_EMAILS:'',ATENVA_SNAPSHOT_PROVIDER:'',SNAPSHOT_SYNC_KEY:'',WHATSAPP_SIMULATE:'true',RESEND_API_KEY:'',TRUST_PROXY:'true'});
const nativeFetch=globalThis.fetch,originalError=console.error;let externalCalls=0;
globalThis.fetch=async()=>{externalCalls++;throw Error('External services are forbidden by this HTTP fixture');};
console.error=(error,...details)=>{if(error?.statusCode>=400&&error.statusCode<500)return;originalError(error,...details);};
const {run,get,all,closeDatabase}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {hashPassword}=await import('../src/auth.js');
const {default:handler}=await import('../server.js');
const handlers=new Set(),server=createServer((request,response)=>{
  const pending=Promise.resolve(handler(request,response));handlers.add(pending);pending.finally(()=>handlers.delete(pending)).catch(()=>{});
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;process.env.PUBLIC_URL=base;
const password='SyntheticOrganization!2026';let serial=0,requestSerial=0;
const endpoint='/api/company/organizations';
function company(label){const slug='organization-http-'+label,id=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",['HTTP '+label,slug]).lastInsertRowid);return{id,slug};}
function person(company,role='owner'){
  const email=`person-${++serial}@organization-http.test`,id=Number(run("INSERT INTO users(name,email,password_hash,role,is_active,active_company_id) VALUES(?,?,?,'admin',1,?)",['Existing person '+serial,email,hashPassword(password),company.id]).lastInsertRowid);
  run('INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,?,1)',[company.id,id,role]);return{id,email,company};
}
const a=company('aurora'),b=company('boreal'),owner=person(a),admin=person(a,'admin'),manager=person(a,'manager'),agent=person(a,'agent'),foreign=person(b);
run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',1)",[b.id,owner.id]);
const sourceContact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(?,'Private source person','source-http-person','lead')",[a.id]).lastInsertRowid);
run("INSERT INTO knowledge_documents(company_id,title,content) VALUES(?,'Private source playbook','Private HTTP knowledge')",[a.id]);
async function request(path,{actor,method='GET',body,csrf=true,headers={}}={}){
  const response=await nativeFetch(base+path,{method,headers:{origin:base,'content-type':'application/json','x-forwarded-for':`192.0.2.${++requestSerial%240+1}`,...(actor?{cookie:actor.cookie,'x-atenva-company':actor.company.slug,...(csrf?{'x-csrf-token':actor.csrfToken}:{})}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
  return{status:response.status,data:await response.json(),headers:response.headers};
}
async function signed(person){const result=await request('/api/auth/login',{method:'POST',body:{email:person.email,password,company_slug:person.company.slug}});assert.equal(result.status,200);return{...person,cookie:result.headers.get('set-cookie').split(';')[0],csrfToken:result.data.csrfToken};}
async function call(actor,method,path,body,status=200,options={}){const result=await request(path,{actor,method,body,...options});assert.equal(result.status,status,path+': '+(result.data.error||result.status));return result.data;}
let sessions;const actors=()=>sessions||=Promise.all([owner,admin,manager,agent,foreign].map(signed)).then(([owner,admin,manager,agent,foreign])=>({owner,admin,manager,agent,foreign}));
const count=()=>get('SELECT COUNT(*) AS total FROM company_profiles').total;
after(async()=>{server.closeAllConnections();await Promise.allSettled([...handlers]);await new Promise(resolve=>server.close(resolve));globalThis.fetch=nativeFetch;console.error=originalError;closeDatabase();rmSync(directory,{recursive:true,force:true});assert.equal(externalCalls,0);});

test('HTTP creation keeps the same login, creates one isolated owner account, lists it, and switches there and back',async()=>{
  const s=await actors(),beforeUser=get('SELECT * FROM users WHERE id=?',[owner.id]),beforeUsers=get('SELECT COUNT(*) AS total FROM users').total,before=count();
  const body={name:'Second Aurora organization',creation_request_id:'organization-http-create-001'};
  const [first,retry]=await Promise.all([call(s.owner,'POST',endpoint,body),call(s.owner,'POST',endpoint,body)]),created=first.company;
  assert.equal(created.id,retry.company.id);assert.equal(count(),before+1);assert.equal(created.status,'trial');assert.equal(created.membership_role,'owner');assert.equal(created.access_url,base+'/'+created.slug);
  assert.deepEqual(get('SELECT * FROM users WHERE id=?',[owner.id]),beforeUser);assert.equal(get('SELECT COUNT(*) AS total FROM users').total,beforeUsers);
  assert.deepEqual(all('SELECT user_id,role FROM user_company_memberships WHERE company_id=?',[created.id]).map(row=>({...row})),[{user_id:owner.id,role:'owner'}]);
  for(const table of ['contacts','organizations','knowledge_documents','instagram_connections','agent_channel_configs'])assert.equal(get(`SELECT COUNT(*) AS total FROM ${table} WHERE company_id=?`,[created.id]).total,0);
  const listed=await call(s.owner,'GET','/api/companies');assert.ok(listed.some(row=>row.id===created.id&&row.membership_role==='owner'));assert.ok(listed.some(row=>row.id===a.id));
  const activation=await call(s.owner,'GET',`/api/companies/${created.id}/activate`);assert.equal(activation.user.id,owner.id);assert.equal(activation.user.companyId,created.id);assert.equal(activation.user.role,'admin');assert.equal(activation.user.companyRole,'owner');assert.equal(activation.user.isPlatformAdmin,false);assert.equal(activation.csrfToken,s.owner.csrfToken);
  const newContext={...s.owner,company:created};const profile=await call(newContext,'GET','/api/company/profile');assert.equal(profile.id,created.id);
  const persisted=await call(newContext,'POST',`/api/companies/${created.id}/activate`,{});assert.equal(persisted.user.companyId,created.id);assert.equal(get('SELECT active_company_id FROM users WHERE id=?',[owner.id]).active_company_id,created.id);
  const back=await call(newContext,'POST',`/api/companies/${a.id}/activate`,{});assert.equal(back.user.id,owner.id);assert.equal(back.user.companyId,a.id);assert.equal(back.csrfToken,s.owner.csrfToken);
  assert.equal(get('SELECT company_id FROM contacts WHERE id=?',[sourceContact]).company_id,a.id);
  assert.throws(()=>run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'owner',1)",[created.id,owner.id]),/UNIQUE/);
});

test('HTTP creation authorizes actual current owner/admin and never inherits admin status from another tenant',async()=>{
  const s=await actors(),before=count();
  const created=await call(s.admin,'POST',endpoint,{name:'Admin additional organization',creation_request_id:'organization-http-admin-001'});assert.equal(created.company.membership_role,'owner');
  for(const actor of [s.manager,s.agent,{...s.owner,company:b}])await call(actor,'POST',endpoint,{name:'Denied global admin',creation_request_id:'organization-http-denied-001'},403);
  assert.equal(count(),before+1);
  const policy={roles:{manager:{'account.view':true,'account.manage':true,'intelligence.manage':true},agent:{'account.view':true,'account.manage':true,'intelligence.manage':true}}};
  run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',['company-role-permissions:'+a.id,JSON.stringify(policy)]);
  for(const actor of [s.manager,s.agent])await call(actor,'POST',endpoint,{name:'Denied custom permissions'},403);
  for(const path of ['/api/companies','/api/clients'])await call(s.owner,'POST',path,{name:'Still platform only'},403);
});

test('HTTP request requires authenticated same-origin CSRF and cannot assign source, owner or billing through input',async()=>{
  const s=await actors(),body={name:'Security HTTP organization',creation_request_id:'organization-http-csrf-001'},before=count();
  const anonymous=await request(endpoint,{method:'POST',body});assert.equal(anonymous.status,401);
  await call(s.owner,'POST',endpoint,body,403,{csrf:false});await call(s.owner,'POST',endpoint,body,403,{headers:{origin:'https://foreign-origin.test'}});
  for(const forged of [{company_id:b.id},{created_by:foreign.id},{plan:'scale'},{is_master:1},{role:'admin'},{status:'active'},{slug:'forged-slug'}])await call(s.owner,'POST',endpoint,{...body,...forged},400);
  assert.equal(count(),before);
});

test('HTTP receipt replay rechecks current permissions and does not give unrelated users access',async()=>{
  const s=await actors(),body={name:'HTTP replay guarded organization',creation_request_id:'organization-http-replay-001'},created=(await call(s.owner,'POST',endpoint,body)).company,before=count();
  await call(s.owner,'POST',endpoint,{...body,name:'Different payload'},409);
  const foreignList=await call(s.foreign,'GET','/api/companies');assert.ok(!foreignList.some(row=>row.id===created.id));
  await call({...s.foreign,company:created},'GET','/api/company/profile',undefined,403);await call(s.foreign,'GET',`/api/companies/${created.id}/activate`,undefined,403);
  run("UPDATE user_company_memberships SET role='agent' WHERE company_id=? AND user_id=?",[a.id,owner.id]);try{await call(s.owner,'POST',endpoint,body,403);assert.equal(count(),before);}finally{run("UPDATE user_company_memberships SET role='owner' WHERE company_id=? AND user_id=?",[a.id,owner.id]);}
  const again=await call(s.owner,'POST',endpoint,body);assert.equal(again.company.id,created.id);assert.equal(count(),before);
});
