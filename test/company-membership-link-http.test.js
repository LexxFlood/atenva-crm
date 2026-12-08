import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';

process.env.TMPDIR='/workspace/work/atenva-membership-dec8-tmp';
mkdirSync(process.env.TMPDIR,{recursive:true});
const directory=mkdtempSync(join(process.env.TMPDIR,'membership-link-http-'));
for(const key of Object.keys(process.env))if(/^(ORACLE_|SUPABASE_|META_|WHATSAPP_|AI_)/.test(key))delete process.env[key];
Object.assign(process.env,{DATABASE_PATH:join(directory,'fixture.sqlite'),NODE_ENV:'test',VERCEL:'1',SESSION_SECRET:'synthetic-membership-link-http',ADMIN_EMAIL:'primary@membership-link-http.test',ADMIN_PASSWORD:'SyntheticMembership!2026',PLATFORM_PRIMARY_ADMIN_EMAIL:'primary@membership-link-http.test',BOOTSTRAP_MASTER_EMAILS:'',ATENVA_SNAPSHOT_PROVIDER:'',SNAPSHOT_SYNC_KEY:'',WHATSAPP_SIMULATE:'true',RESEND_API_KEY:'',TRUST_PROXY:'true'});
const nativeFetch=globalThis.fetch,originalError=console.error;let externalCalls=0;
globalThis.fetch=async()=>{externalCalls++;throw Error('External services forbidden by membership HTTP fixture');};
console.error=(error,...details)=>{if(error?.statusCode>=400&&error.statusCode<500)return;originalError(error,...details);};
const {run,get,all,ensureCompanyPipelines,closeDatabase}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {hashPassword}=await import('../src/auth.js');
const {default:handler}=await import('../server.js');
const handlers=new Set(),server=createServer((request,response)=>{const pending=Promise.resolve(handler(request,response));handlers.add(pending);pending.finally(()=>handlers.delete(pending)).catch(()=>{});});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;process.env.PUBLIC_URL=base;
const password='SyntheticMembership!2026';let serial=0,requestId=0;
function company(label,{maxUsers=10,slug}={}){slug??='membership-http-'+label+'-'+ ++serial;const id=Number(run("INSERT INTO company_profiles(name,slug,status,max_users) VALUES(?,?,'active',?)",['HTTP '+label,slug,maxUsers]).lastInsertRowid);ensureCompanyPipelines(id,id);return{id,slug};}
function person(home,role='agent',{master=false,active=true}={}){const n=++serial,email=`person-${n}@membership-link-http.test`,id=Number(run('INSERT INTO users(name,email,password_hash,role,is_active,is_master,active_company_id) VALUES(?,?,?,?,?,?,?)',[`HTTP person ${n}`,email,hashPassword(password),role==='owner'?'admin':role,Number(active),Number(master),home?.id??null]).lastInsertRowid);if(home)run('INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,?,1)',[home.id,id,role]);return{id,email,company:home};}
async function request(path,{actor,method='GET',body,csrf=true,headers={}}={}){const response=await nativeFetch(base+path,{method,headers:{origin:base,'content-type':'application/json','x-forwarded-for':`192.0.2.${++requestId%240+1}`,...(actor?{cookie:actor.cookie,...(actor.company?{'x-atenva-company':actor.company.slug}:{'x-atenva-context':'platform'}),...(csrf?{'x-csrf-token':actor.csrfToken}:{})}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});return{status:response.status,data:await response.json(),headers:response.headers};}
async function signed(person){const result=await request('/api/auth/login',{method:'POST',body:{email:person.email,password,...(person.company?{company_slug:person.company.slug}:{})}});assert.equal(result.status,200,result.data.error);assert.equal(result.data.user.id,person.id);return{...person,cookie:result.headers.get('set-cookie').split(';')[0],csrfToken:result.data.csrfToken};}
async function call(actor,method,path,body,status=200,options={}){const result=await request(path,{actor,method,body,...options});assert.equal(result.status,status,path+': '+(result.data.error||result.status));return result.data;}
const payload=(target,role='agent',key='membership-http-request-'+ ++serial)=>({email:target.email,role,confirm_existing:true,creation_request_id:key});
const membership=(tenant,target)=>get('SELECT * FROM user_company_memberships WHERE company_id=? AND user_id=?',[tenant.id,target.id]);
const total=table=>get(`SELECT COUNT(*) AS n FROM ${table}`).n;
const a=company('alpha'),b=company('beta'),foreign=company('foreign'),adminA=person(a,'owner'),adminB=person(b,'admin'),foreignAdmin=person(foreign,'owner'),target=person(a),other=person(a),staff=person(null,'admin',{master:true});
let signedActors;
const actors=()=>signedActors||=Promise.all([adminA,adminB,foreignAdmin,target,staff].map(signed)).then(([adminA,adminB,foreignAdmin,target,staff])=>({adminA,adminB,foreignAdmin,target,staff}));
after(async()=>{server.closeAllConnections();await Promise.allSettled([...handlers]);await new Promise(resolve=>server.close(resolve));globalThis.fetch=nativeFetch;console.error=originalError;closeDatabase();rmSync(directory,{recursive:true,force:true});assert.equal(externalCalls,0);});

test('tenant administrator links the same login with an independent role and preserves credentials, source access and sessions',async()=>{
 const s=await actors(),beforeUser=get('SELECT * FROM users WHERE id=?',[target.id]),beforeSessions=all('SELECT * FROM sessions WHERE user_id=? ORDER BY id',[target.id]),beforeSource=membership(a,target),beforeUsers=total('users');
 assert.deepEqual((await call(s.target,'GET','/api/companies')).map(row=>row.id),[a.id]);
 const body=payload(target,'manager','membership-http-independent-001'),result=await call(s.adminB,'POST','/api/company/memberships',body);
 assert.deepEqual(result,{linked:true,already_member:false,membership:{company_id:b.id,user_id:target.id,role:'manager',is_active:1}});
 assert.equal(total('users'),beforeUsers);assert.deepEqual(get('SELECT * FROM users WHERE id=?',[target.id]),beforeUser);assert.deepEqual(all('SELECT * FROM sessions WHERE user_id=? ORDER BY id',[target.id]),beforeSessions);assert.deepEqual(membership(a,target),beforeSource);
 assert.equal(membership(b,target).role,'manager');assert.equal(membership(b,target).invited_by,adminB.id);
 assert.deepEqual((await call(s.target,'GET','/api/companies')).map(row=>row.id).sort((x,y)=>x-y),[a.id,b.id].sort((x,y)=>x-y));
 const replay=await call(s.adminB,'POST','/api/company/memberships',body);assert.equal(replay.already_member,true);assert.equal(get('SELECT COUNT(*) AS n FROM user_company_memberships WHERE company_id=? AND user_id=?',[b.id,target.id]).n,1);
 assert.equal((await call(s.target,'GET','/api/auth/me')).user.role,'agent');
 const read=await call(s.target,'GET',`/api/companies/${b.id}/activate`);assert.equal(read.user.role,'manager');assert.equal(read.user.companyRole,'manager');assert.equal(read.csrfToken,s.target.csrfToken);assert.equal(get('SELECT active_company_id FROM users WHERE id=?',[target.id]).active_company_id,a.id);
 const activated=await call(s.target,'POST',`/api/companies/${b.id}/activate`,{});assert.equal(activated.user.role,'manager');assert.equal(activated.csrfToken,s.target.csrfToken);assert.equal(activated.active_company_id,b.id);
 const current=await call({...s.target,company:b},'GET','/api/auth/me');assert.equal(current.user.id,target.id);assert.equal(current.user.role,'manager');assert.equal(current.csrfToken,s.target.csrfToken);
 const original=await call(s.target,'GET','/api/auth/me');assert.equal(original.user.role,'agent');assert.equal(original.user.companyId,a.id);
});

test('HTTP authorization uses fresh current organization role and rejects foreign scope, missing CSRF and foreign origin',async()=>{
 const s=await actors(),before=total('user_company_memberships');
 await call(s.foreignAdmin,'POST','/api/company/memberships',payload(other),403,{headers:{'x-atenva-company':b.slug}});
 await call(s.adminB,'POST','/api/company/memberships',payload(other),403,{csrf:false});
 await call(s.adminB,'POST','/api/company/memberships',payload(other),403,{headers:{origin:'https://foreign-origin.test'}});
 run("UPDATE users SET role='admin' WHERE id=?",[target.id]);
 try{await call({...s.target,company:b},'POST','/api/company/memberships',payload(other),403);}finally{run("UPDATE users SET role='agent' WHERE id=?",[target.id]);}
 run("UPDATE user_company_memberships SET role='agent' WHERE company_id=? AND user_id=?",[b.id,adminB.id]);
 try{await call(s.adminB,'POST','/api/company/memberships',payload(other),403);}finally{run("UPDATE user_company_memberships SET role='admin' WHERE company_id=? AND user_id=?",[b.id,adminB.id]);}
 assert.equal(total('user_company_memberships'),before);assert.equal(membership(b,other),undefined);
 await call(s.adminB,'POST','/api/company/memberships',{...payload(other),company_id:foreign.id},400);
});

test('neutral platform context requires explicit platform route and rejects staff and private destination',async()=>{
 const s=await actors(),destination=company('platform-destination'),privateOrg=company('private',{slug:'padock-camiseteria'}),body=payload(other,'admin','membership-http-platform-001'),beforeUser=get('SELECT * FROM users WHERE id=?',[other.id]);
 await call(s.staff,'POST','/api/company/memberships',payload(other),403);
 await call({...s.staff,company:destination},'POST','/api/company/memberships',payload(other),403);
 const result=await call(s.staff,'POST',`/api/platform/companies/${destination.id}/memberships`,body);assert.equal(result.membership.company_id,destination.id);assert.equal(result.membership.role,'admin');assert.deepEqual(get('SELECT * FROM users WHERE id=?',[other.id]),beforeUser);
 await call(s.adminB,'POST',`/api/platform/companies/${destination.id}/memberships`,payload(target),403);
 await call(s.staff,'POST',`/api/platform/companies/${privateOrg.id}/memberships`,payload(target),403);
 await call(s.staff,'POST',`/api/platform/companies/${destination.id}/memberships`,payload(staff),404);
 await call(s.adminB,'POST','/api/company/memberships',payload(staff),404);
 const disabledStaff=person(null,'admin');run("INSERT INTO settings(key,value) VALUES(?,'1')",['platform-staff-disabled:'+disabledStaff.id]);
 await call(s.adminB,'POST','/api/company/memberships',payload(disabledStaff),404);
 assert.equal(membership(privateOrg,target),undefined);assert.equal(membership(destination,staff),undefined);
});

test('capacity reserves unrelated invitations but replaces matching pending invitation without duplicate seat',async()=>{
 const destination=company('capacity',{maxUsers:2}),admin=person(destination,'owner'),s=await signed(admin),candidate=person(a),otherEmail='pending-other@membership-link-http.test';
 const invite=email=>Number(run("INSERT INTO user_invitations(email,role,company_id,token_hash,invited_by,expires_at,invitation_name) VALUES(?,'agent',?,?,?,'2099-01-01','Pending person')",[email,destination.id,'membership-invite-token-'+ ++serial,admin.id]).lastInsertRowid);
 const matching=invite(candidate.email.toUpperCase()),unrelated=invite(otherEmail),beforeReceipt=total('company_creation_receipts'),beforeAudit=total('security_events');
 const body=payload(candidate,'agent','membership-http-capacity-001');await call(s,'POST','/api/company/memberships',body,409);
 assert.equal(membership(destination,candidate),undefined);assert.equal(total('company_creation_receipts'),beforeReceipt);assert.equal(total('security_events'),beforeAudit);assert.equal(get('SELECT revoked_at FROM user_invitations WHERE id=?',[matching]).revoked_at,null);
 run("UPDATE user_invitations SET revoked_at='2026-01-01' WHERE id=?",[unrelated]);
 const result=await call(s,'POST','/api/company/memberships',body);assert.equal(result.membership.user_id,candidate.id);assert.ok(get('SELECT revoked_at FROM user_invitations WHERE id=?',[matching]).revoked_at);
 const retry=await call(s,'POST','/api/company/memberships',body);assert.equal(retry.already_member,true);
 await call(s,'POST','/api/company/memberships',payload(candidate,'manager'),409);assert.equal(membership(destination,candidate).role,'agent');
});

test('a recorded HTTP retry cannot restore a revoked actor, target, tenant or changed membership',async()=>{
 const destination=company('retry'),admin=person(destination,'owner'),candidate=person(a),s=await signed(admin),body=payload(candidate,'agent','membership-http-revocation-001');await call(s,'POST','/api/company/memberships',body);
 run("UPDATE user_company_memberships SET role='manager' WHERE company_id=? AND user_id=?",[destination.id,admin.id]);
 try{await call(s,'POST','/api/company/memberships',body,403);}finally{run("UPDATE user_company_memberships SET role='owner' WHERE company_id=? AND user_id=?",[destination.id,admin.id]);}
 run('UPDATE users SET is_active=0 WHERE id=?',[candidate.id]);try{await call(s,'POST','/api/company/memberships',body,404);}finally{run('UPDATE users SET is_active=1 WHERE id=?',[candidate.id]);}
 run('UPDATE user_company_memberships SET is_active=0 WHERE company_id=? AND user_id=?',[destination.id,candidate.id]);try{await call(s,'POST','/api/company/memberships',body,409);assert.equal(membership(destination,candidate).is_active,0);}finally{run('UPDATE user_company_memberships SET is_active=1 WHERE company_id=? AND user_id=?',[destination.id,candidate.id]);}
 run("UPDATE company_profiles SET status='suspended' WHERE id=?",[destination.id]);try{await call(s,'POST','/api/company/memberships',body,403);}finally{run("UPDATE company_profiles SET status='active' WHERE id=?",[destination.id]);}
});
