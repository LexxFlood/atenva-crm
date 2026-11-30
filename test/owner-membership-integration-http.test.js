import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const directory=mkdtempSync(join(tmpdir(),'atenva-owner-membership-http-'));
for(const key of Object.keys(process.env))if(/^(ORACLE_|SUPABASE_|META_|WHATSAPP_|AI_)/.test(key))delete process.env[key];
Object.assign(process.env,{DATABASE_PATH:join(directory,'fixture.sqlite'),NODE_ENV:'test',VERCEL:'1',SESSION_SECRET:'synthetic-owner-membership',ADMIN_EMAIL:'primary@owner-membership-http.test',ADMIN_PASSWORD:'SyntheticContact!2026',PLATFORM_PRIMARY_ADMIN_EMAIL:'primary@owner-membership-http.test',BOOTSTRAP_MASTER_EMAILS:'',ATENVA_SNAPSHOT_PROVIDER:'',SNAPSHOT_SYNC_KEY:'',WHATSAPP_SIMULATE:'true',RESEND_API_KEY:'',TRUST_PROXY:'true'});
const nativeFetch=globalThis.fetch,originalError=console.error;let externalCalls=0;
globalThis.fetch=async()=>{externalCalls++;throw Error('External services are forbidden by this HTTP fixture');};
console.error=(error,...details)=>{if(error?.statusCode>=400&&error.statusCode<500)return;originalError(error,...details);};
const {run,get,all,ensureCompanyPipelines,closeDatabase}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();const {hashPassword}=await import('../src/auth.js');
const {default:handler}=await import('../server.js');
const handlers=new Set(),server=createServer((request,response)=>{const pending=Promise.resolve(handler(request,response));handlers.add(pending);pending.finally(()=>handlers.delete(pending)).catch(()=>{});});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;process.env.PUBLIC_URL=base;const password='SyntheticContact!2026';let serial=0,requestId=0;
function company(label){const slug='owner-membership-http-'+label,id=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",['HTTP '+label,slug]).lastInsertRowid);ensureCompanyPipelines(id);return{id,slug};}
function person(company,role='agent',{active=true,membership=true}={}){const email=`person-${++serial}@owner-membership-http.test`,id=Number(run('INSERT INTO users(name,email,password_hash,role,is_active,active_company_id) VALUES(?,?,?,?,?,?)',[`HTTP person ${serial}`,email,hashPassword(password),role,active?1:0,company.id]).lastInsertRowid);run('INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,?,?)',[company.id,id,role==='admin'?'owner':role,membership?1:0]);return{id,email,company};}
const a=company('aurora'),b=company('boreal'),owner=person(a,'admin'),old=person(a,'manager'),agent=person(a),otherAgent=person(a),foreign=person(b,'admin'),inactive=person(a,'agent',{active:false}),removed=person(a,'agent',{membership:false});
async function request(path,{actor,method='GET',body,csrf=true,headers={}}={}){const response=await nativeFetch(base+path,{method,headers:{origin:base,'content-type':'application/json','x-forwarded-for':`192.0.2.${++requestId%240+1}`,...(actor?{cookie:actor.cookie,'x-atenva-company':actor.company.slug,...(csrf?{'x-csrf-token':actor.csrfToken}:{})}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});return{status:response.status,data:await response.json(),headers:response.headers};}
async function signed(person){const result=await request('/api/auth/login',{method:'POST',body:{email:person.email,password,company_slug:person.company.slug}});assert.equal(result.status,200);assert.equal(result.data.user.id,person.id);assert.equal(result.data.user.companyId,person.company.id);return{...person,cookie:result.headers.get('set-cookie').split(';')[0],csrfToken:result.data.csrfToken};}
async function call(actor,method,path,body,status=200,options={}){const result=await request(path,{actor,method,body,...options});assert.equal(result.status,status,path+': '+(result.data.error||result.status));return result.data;}
let sessions;const actors=()=>sessions||=Promise.all([owner,agent,otherAgent,foreign].map(signed)).then(([owner,agent,otherAgent,foreign])=>({owner,agent,otherAgent,foreign}));
function fixture(company=a){
 const previousOwner=company.id===a.id?old.id:foreign.id,n=++serial,phone='+551199'+String(n).padStart(7,'0'),contact=Number(run("INSERT INTO contacts(company_id,name,whatsapp_profile_name,phone,custom_fields,commercial_type,consent_status) VALUES(?,'Old CRM name','Original WhatsApp identity',?,'{\"tracking_context\":{\"click\":\"preserved\"},\"commercial\":{\"need\":\"preserved\"}}','lead','granted')",[company.id,phone]).lastInsertRowid),pipeline=get("SELECT id FROM pipelines WHERE company_id=? AND kind='sales' ORDER BY id LIMIT 1",[company.id]).id,stage=get('SELECT id FROM pipeline_stages WHERE pipeline_id=? AND is_closed=0 ORDER BY local_position,id LIMIT 1',[pipeline]).id;
 const conversations=['open','closed'].map(status=>Number(run("INSERT INTO conversations(contact_id,assigned_to,status,mode,customer_window_until) VALUES(?,?,?,'human','2099-01-01')",[contact,previousOwner,status]).lastInsertRowid));
 const deals=['open','open','lost'].map((status,i)=>Number(run('INSERT INTO deals(contact_id,stage_id,owner_id,title,status) VALUES(?,?,?,?,?)',[contact,stage,previousOwner,`Independent commercial title ${i}`,status]).lastInsertRowid));
 const message=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,sender_id,content,status) VALUES(?,'outbound','human',?,'Preserved author history','read')",[conversations[0],previousOwner]).lastInsertRowid);
 const tasks=[['pending',{contact_id:contact}],['pending',{deal_id:deals[0]}],['pending',{conversation_id:conversations[1]}],['completed',{contact_id:contact}],['cancelled',{contact_id:contact}]].map(([status,relation])=>Number(run('INSERT INTO tasks(company_id,contact_id,deal_id,conversation_id,assigned_to,title,status) VALUES(?,?,?,?,?,?,?)',[company.id,relation.contact_id||null,relation.deal_id||null,relation.conversation_id||null,previousOwner,'Task '+status,status]).lastInsertRowid));
 return{contact,pipeline,stage,conversations,deals,message,tasks,phone};
}
function digest(f){return createHash('sha256').update(JSON.stringify({contact:get('SELECT * FROM contacts WHERE id=?',[f.contact]),conversations:all('SELECT * FROM conversations WHERE contact_id=? ORDER BY id',[f.contact]),deals:all('SELECT * FROM deals WHERE contact_id=? ORDER BY id',[f.contact]),tasks:all('SELECT * FROM tasks ORDER BY id'),activities:all('SELECT * FROM activities WHERE contact_id=? ORDER BY id',[f.contact])})).digest('hex');}
function assigned(f,userId){for(const id of f.conversations)assert.equal(get('SELECT assigned_to FROM conversations WHERE id=?',[id]).assigned_to,userId);for(const id of f.deals.slice(0,2))assert.equal(get('SELECT owner_id FROM deals WHERE id=?',[id]).owner_id,userId);assert.equal(get('SELECT owner_id FROM deals WHERE id=?',[f.deals[2]]).owner_id,old.id);for(const id of f.tasks.slice(0,3))assert.equal(get('SELECT assigned_to FROM tasks WHERE id=?',[id]).assigned_to,userId);for(const id of f.tasks.slice(3))assert.equal(get('SELECT assigned_to FROM tasks WHERE id=?',[id]).assigned_to,old.id);assert.equal(get('SELECT sender_id FROM messages WHERE id=?',[f.message]).sender_id,old.id);}
after(async()=>{server.closeAllConnections();await Promise.allSettled([...handlers]);await new Promise(resolve=>server.close(resolve));globalThis.fetch=nativeFetch;console.error=originalError;closeDatabase();rmSync(directory,{recursive:true,force:true});assert.equal(externalCalls,0);});

const accountAdmin=person(a,'admin'),platformMember=person(a,'admin'),platformUnlinked=person(b,'admin');
run("UPDATE user_company_memberships SET role='admin' WHERE company_id=? AND user_id=?",[a.id,accountAdmin.id]);
run("UPDATE users SET status='offline' WHERE id=?",[accountAdmin.id]);
run('UPDATE users SET is_master=1 WHERE id IN(?,?)',[platformMember.id,platformUnlinked.id]);
run("UPDATE user_company_memberships SET role='manager' WHERE company_id=? AND user_id=?",[a.id,platformMember.id]);
const expectedIds=[owner.id,old.id,agent.id,otherAgent.id,accountAdmin.id].sort((a,b)=>a-b);
const ids=rows=>rows.map(row=>row.id).sort((a,b)=>a-b);
const operations=['business','conversation','transfer','bulk'];
async function change(actor,f,operation,target,{key=crypto.randomUUID(),status=200,csrf=true,extras={}}={}){
 const method=operation==='business'||operation==='conversation'?'PATCH':'POST',path=operation==='business'?`/api/deals/${f.deals[0]}`:operation==='conversation'?`/api/conversations/${f.conversations[0]}`:operation==='transfer'?`/api/conversations/${f.conversations[0]}/transfer`:'/api/deals/bulk';
 const body=operation==='bulk'?{pipeline_id:f.pipeline,ids:[f.deals[0]],action:'owner',owner_id:target,...extras}:operation==='conversation'?{assigned_to:target,...extras}:{owner_id:target,...extras};
 return call(actor,method,path,body,status,{csrf,headers:{'Idempotency-Key':key}});
}
async function grants(actor,values){const policy=await call(actor,'GET','/api/company/role-permissions');Object.assign(policy.roles.agent,values);await call(actor,'PUT','/api/company/role-permissions',policy);}

test('responsible-owner HTTP catalogs include active organization roles and exclude linked or unlinked platform staff',async()=>{
 const s=await actors(),f=fixture(),before=digest(f);
 for(const actor of [s.owner,s.agent]){const catalog=await call(actor,'GET','/api/users?scope=owners');assert.deepEqual(ids(catalog),expectedIds);assert.ok(catalog.every(row=>row.is_active===1&&row.company_id===a.id&&row.owner_assignment_allowed===1));assert.equal(catalog.find(row=>row.id===accountAdmin.id).role,'admin');for(const row of catalog){assert.equal('password_hash' in row,false);}
  const transfer=await call(actor,'GET',`/api/conversations/${f.conversations[0]}/transfer`);assert.deepEqual(ids(transfer.owners),expectedIds);assert.equal(transfer.contact_id,f.contact);
 }
 const foreignCatalog=await call(s.foreign,'GET','/api/users?scope=owners');assert.ok(!ids(foreignCatalog).some(id=>expectedIds.includes(id)));assert.ok(!foreignCatalog.some(row=>row.id===platformUnlinked.id));await call(s.foreign,'GET',`/api/conversations/${f.conversations[0]}/transfer`,undefined,404);assert.equal(digest(f),before);
});

test('all manual owner HTTP paths accept active administrator, manager and attendant roles and retain null assignment',async()=>{
 const s=await actors();for(const target of [accountAdmin,old,otherAgent])for(const operation of operations){const f=fixture();await change(s.owner,f,operation,target.id);assigned(f,target.id);await change(s.owner,f,operation,null);assigned(f,null);assert.equal(get('SELECT sender_id FROM messages WHERE id=?',[f.message]).sender_id,old.id);}
});

test('owner HTTP writes recheck active users and active organization memberships after listing and reject cross-tenant targets atomically',async()=>{
 const s=await actors();for(const operation of operations){const f=fixture();assert.ok((await call(s.owner,'GET','/api/users?scope=owners')).some(row=>row.id===accountAdmin.id));const before=digest(f);
  run('UPDATE users SET is_active=0 WHERE id=?',[accountAdmin.id]);try{await change(s.owner,f,operation,accountAdmin.id,{status:400});assert.equal(digest(f),before);}finally{run('UPDATE users SET is_active=1 WHERE id=?',[accountAdmin.id]);}
  run('UPDATE user_company_memberships SET is_active=0 WHERE company_id=? AND user_id=?',[a.id,accountAdmin.id]);try{await change(s.owner,f,operation,accountAdmin.id,{status:400});assert.equal(digest(f),before);}finally{run('UPDATE user_company_memberships SET is_active=1 WHERE company_id=? AND user_id=?',[a.id,accountAdmin.id]);}
  for(const target of [foreign,inactive,removed,platformMember,platformUnlinked]){await change(s.owner,f,operation,target.id,{status:400});assert.equal(digest(f),before);}
 }
});

test('replayed owner assignments cannot select a newly disabled target while ordinary historical saves and unassignment remain available',async()=>{
 const s=await actors();for(const operation of operations){const f=fixture(),key=crypto.randomUUID();await change(s.owner,f,operation,accountAdmin.id,{key});assigned(f,accountAdmin.id);const before=digest(f);run('UPDATE users SET is_active=0 WHERE id=?',[accountAdmin.id]);try{await change(s.owner,f,operation,accountAdmin.id,{key,status:400});assert.equal(digest(f),before);await change(s.owner,f,operation,accountAdmin.id,{status:400});assert.equal(digest(f),before);const title='Histórico permanece editável '+operation;await call(s.owner,'PATCH',`/api/deals/${f.deals[0]}`,{title});assert.equal(get('SELECT title,owner_id FROM deals WHERE id=?',[f.deals[0]]).owner_id,accountAdmin.id);await change(s.owner,f,operation,null);assigned(f,null);}finally{run('UPDATE users SET is_active=1 WHERE id=?',[accountAdmin.id]);}}
});

test('manual ownership checks fresh actor permissions and CSRF before writes or replay acknowledgements',async()=>{
 const s=await actors();for(const operation of operations){const f=fixture(),key=crypto.randomUUID();await change(s.agent,f,operation,accountAdmin.id,{key});const before=digest(f);await grants(s.owner,{'deals.edit':false,'conversations.edit':false});try{await change(s.agent,f,operation,accountAdmin.id,{key,status:403});await change(s.agent,f,operation,otherAgent.id,{status:403});assert.equal(digest(f),before);}finally{await grants(s.owner,{'deals.edit':true,'conversations.edit':true});}await change(s.owner,f,operation,otherAgent.id,{status:403,csrf:false});assert.equal(digest(f),before);}
});

test('protected platform owner is assignable only with active membership in the canonical Mais Tracao organization',async()=>{
 const mt=company('principal-exception');run("UPDATE company_profiles SET slug='mais-tracao' WHERE id=?",[mt.id]);mt.slug='mais-tracao';
 const tenantOwner=await signed(person(mt,'admin')),principal=get('SELECT id,email FROM users WHERE lower(email)=?',[process.env.PLATFORM_PRIMARY_ADMIN_EMAIL]);assert.ok(principal);
 for(const companyId of [mt.id,a.id])run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'admin',1)",[companyId,principal.id]);
 const lookalike=company('same-name');run("UPDATE company_profiles SET name='Grupo Mais Tração' WHERE id=?",[lookalike.id]);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'admin',1)",[lookalike.id,principal.id]);const lookalikeOwner=await signed(person(lookalike,'admin'));
 const catalog=await call(tenantOwner,'GET','/api/users?scope=owners'),exception=catalog.find(row=>row.id===principal.id);assert.equal(exception?.owner_assignment_allowed,1);assert.equal(exception?.operational_assignment_exception,1);
 assert.ok(!(await call((await actors()).owner,'GET','/api/users?scope=owners')).some(row=>row.id===principal.id));assert.ok(!(await call(lookalikeOwner,'GET','/api/users?scope=owners')).some(row=>row.id===principal.id));
 for(const operation of operations){const f=fixture(mt);await change(tenantOwner,f,operation,principal.id);assert.equal(get('SELECT owner_id FROM deals WHERE id=?',[f.deals[0]]).owner_id,principal.id);assert.equal(get('SELECT assigned_to FROM conversations WHERE id=?',[f.conversations[0]]).assigned_to,principal.id);await change(tenantOwner,f,operation,null);}
 const f=fixture(mt),before=digest(f);run('UPDATE user_company_memberships SET is_active=0 WHERE company_id=? AND user_id=?',[mt.id,principal.id]);try{assert.ok(!(await call(tenantOwner,'GET','/api/users?scope=owners')).some(row=>row.id===principal.id));for(const operation of operations){await change(tenantOwner,f,operation,principal.id,{status:400});assert.equal(digest(f),before);}}finally{run('UPDATE user_company_memberships SET is_active=1 WHERE company_id=? AND user_id=?',[mt.id,principal.id]);}
 for(const operation of operations){const foreignFixture=fixture(a),unchanged=digest(foreignFixture);await change((await actors()).owner,foreignFixture,operation,principal.id,{status:400});assert.equal(digest(foreignFixture),unchanged);}
});

test('historical platform assignees remain visible and unrelated deal edits work without allowing fresh assignment',async()=>{
 const s=await actors();for(const operation of operations){const f=fixture();run("UPDATE deals SET owner_id=? WHERE contact_id=? AND status='open'",[platformMember.id,f.contact]);run('UPDATE conversations SET assigned_to=? WHERE contact_id=?',[platformMember.id,f.contact]);
  const detail=await call(s.owner,'GET',`/api/deals/${f.deals[0]}`);assert.equal(detail.owner_id,platformMember.id);assert.equal(detail.owner_name,get('SELECT name FROM users WHERE id=?',[platformMember.id]).name);
  const title='Historical global assignee retained '+operation;await call(s.owner,'PATCH',`/api/deals/${f.deals[0]}`,{title,owner_id:platformMember.id});assert.deepEqual({...get('SELECT title,owner_id FROM deals WHERE id=?',[f.deals[0]])},{title,owner_id:platformMember.id});
  const before=digest(f);await change(s.owner,f,operation,platformMember.id,{status:400});assert.equal(digest(f),before);await change(s.owner,f,operation,null);assert.equal(get('SELECT owner_id FROM deals WHERE id=?',[f.deals[0]]).owner_id,null);assert.equal(get('SELECT sender_id FROM messages WHERE id=?',[f.message]).sender_id,old.id);
 }
});
