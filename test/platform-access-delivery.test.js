import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';

const directory=mkdtempSync(join(tmpdir(),'atenva-access-delivery-'));
for(const key of Object.keys(process.env))if(key.startsWith('ORACLE_')||key.startsWith('SUPABASE_')||key.startsWith('SNAPSHOT_')||key==='ATENVA_SNAPSHOT_PROVIDER')delete process.env[key];
Object.assign(process.env,{DATABASE_PATH:join(directory,'fixture.sqlite'),NODE_ENV:'test',PUBLIC_URL:'https://access.fixture.test',RESEND_API_KEY:'synthetic-not-a-real-provider-key',EMAIL_FROM:'Atenva <fixture@access.fixture.test>',PLATFORM_PRIMARY_ADMIN_EMAIL:'owner@access.fixture.test'});
const {db,get,all,run}=await import('../src/db.js');
const {hashPassword,verifyPassword}=await import('../src/auth.js');
const {platformUsers,deletePlatformUser}=await import('../src/platform-administration.js');
const {privateOwnerEmail}=await import('../src/private-company.js');
const {preparePlatformAccessEmail,validatePlatformAccessEmail,sendPlatformAccessEmail,finishPlatformAccessEmail,prunePlatformAccessEmails}=await import('../src/platform-access-delivery.js');
const originalFetch=globalThis.fetch,provider=[];let responseMode='sent',beforeProvider=null;
globalThis.fetch=async(url,options)=>{assert.equal(url,'https://api.resend.com/emails');provider.push({url,options,body:JSON.parse(options.body)});beforeProvider?.();if(responseMode==='timeout')throw Object.assign(Error('fixture timeout'),{name:'TimeoutError'});return {ok:responseMode!=='failed',json:async()=>responseMode==='sent'?{id:'fixture-provider-'+provider.length}:responseMode==='unconfirmed'?{}:{message:'fixture rejected'}};};
after(()=>{globalThis.fetch=originalFetch;db.close();rmSync(directory,{recursive:true,force:true});});
let sequence=0;
const company=(slug,status='active')=>Number(run('INSERT INTO company_profiles(name,slug,status) VALUES(?,?,?)',['Company '+slug,slug,status]).lastInsertRowid);
const ordinary=company('access-fixture-ordinary'),suspended=company('access-fixture-suspended','suspended'),privateId=company('padock-camiseteria');
function user({master=false,email,active=1,password=true,companyId=ordinary,membershipActive=1,role='agent'}={}){const n=++sequence,id=Number(run('INSERT INTO users(name,email,password_hash,role,is_active,is_master) VALUES(?,?,?,?,?,?)',[`Person ${n}`,email||`person-${n}@access.fixture.test`,password?hashPassword('OriginalPassword123'):null,master?'admin':role,active,Number(master)]).lastInsertRowid);if(companyId!==null)run('INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,?,?)',[companyId,id,role,membershipActive]);return id;}
const owner=user({email:process.env.PLATFORM_PRIMARY_ADMIN_EMAIL,master:true,companyId:null}),operator=user({master:true,companyId:null}),ordinaryUser=user(),inactiveUser=user({active:0}),invitedUser=user({password:false}),revokedUser=user({membershipActive:0}),suspendedUser=user({companyId:suspended}),privateStaff=user({email:privateOwnerEmail,master:true,companyId:privateId});
function context(id=owner,companyId=null){const actor=get('SELECT * FROM users WHERE id=?',[id]);return {user:{id,companyId,email:actor.email,role:actor.role,isMaster:Boolean(actor.is_master),isPlatformAdmin:Boolean(actor.is_master)}};}
const prepare=(id,input={},actor=context(),key=randomUUID())=>preparePlatformAccessEmail(actor,id,input,{idempotencyKey:key});
const denied=(fn,status)=>assert.throws(fn,error=>error.statusCode===status);
const credentialSnapshot=id=>({user:get('SELECT * FROM users WHERE id=?',[id]),sessions:all('SELECT * FROM sessions WHERE user_id=?',[id]),memberships:all('SELECT * FROM user_company_memberships WHERE user_id=?',[id]),invitations:all('SELECT * FROM user_invitations'),recoveries:all('SELECT * FROM password_recoveries')});

test('the explicit resend capability follows existing platform authority, current activation and login eligibility without exposing internals',()=>{
 const ownerRows=platformUsers(context()),operatorRows=platformUsers(context(operator));
 assert.equal(ownerRows.find(row=>row.id===owner).can_resend_access,true);assert.equal(ownerRows.find(row=>row.id===operator).can_resend_access,true);assert.equal(ownerRows.find(row=>row.id===ordinaryUser).can_resend_access,true);assert.equal(ownerRows.find(row=>row.id===privateStaff).can_resend_access,true);
 for(const id of [inactiveUser,invitedUser,revokedUser,suspendedUser])assert.equal(ownerRows.find(row=>row.id===id).can_resend_access,false,id);
 for(const id of [owner,operator,privateStaff])assert.equal(operatorRows.find(row=>row.id===id).can_resend_access,false,id);assert.equal(operatorRows.find(row=>row.id===ordinaryUser).can_resend_access,true);
 for(const row of ownerRows)for(const key of ['password_hash','_has_password','_can_login_company'])assert.equal(Object.hasOwn(row,key),false,key);
 denied(()=>prepare(owner,{},context(operator)),403);denied(()=>prepare(operator,{},context(operator)),403);denied(()=>prepare(privateStaff,{company_id:privateId}),400);denied(()=>prepare(ordinaryUser,{},context(ordinaryUser,ordinary)),403);
});
test('a confirmed access reminder sends only a sign-in URL and preserves the current password, sessions and invitations',async()=>{
 const id=user(),before=credentialSnapshot(id),key=randomUUID(),prepared=prepare(id,{company_id:ordinary},context(),key);assert.equal(validatePlatformAccessEmail(context(),prepared),true);
 const delivery=await sendPlatformAccessEmail(prepared),result=finishPlatformAccessEmail(prepared,delivery);assert.equal(result.email_sent,true);assert.equal(result.status,'sent');assert.deepEqual(credentialSnapshot(id),before);assert.equal(verifyPassword('OriginalPassword123',get('SELECT password_hash FROM users WHERE id=?',[id]).password_hash),true);
 const sent=provider.at(-1);assert.equal(sent.body.to[0],prepared.to);assert.match(sent.body.text,/senha atual/);assert.match(sent.body.html,/senha atual/);assert.match(sent.body.text,/https:\/\/access\.fixture\.test\/access-fixture-ordinary/);for(const secret of ['OriginalPassword123',before.user.password_hash,'?invite=','temporaryPassword','temporary_hash'])assert.ok(!JSON.stringify(sent.body).includes(secret),secret);
 assert.match(sent.options.headers['Idempotency-Key'],/^atenva-access-[a-f0-9]{64}$/);const calls=provider.length,replay=prepare(id,{company_id:ordinary},context(),key);assert.equal(replay.done,true);assert.equal(replay.result.email_sent,true);assert.equal(provider.length,calls);
 denied(()=>prepare(id,{company_id:ordinary}),429);denied(()=>prepare(id,{company_id:ordinary},{...context(),user:{...context().user,isMaster:false,isPlatformAdmin:false}},key),403);
});
test('an in-flight request is deduplicated and stale actors, identities, memberships and companies are checked before every retry or send',()=>{
 const id=user(),key=randomUUID(),prepared=prepare(id,{},context(),key);denied(()=>prepare(id,{},context(),key),409);
 run('UPDATE users SET email=? WHERE id=?',['changed@access.fixture.test',id]);denied(()=>prepare(id,{},context(),key),409);denied(()=>validatePlatformAccessEmail(context(),prepared),409);
 const revoked=user(),revokedKey=randomUUID(),pending=prepare(revoked,{company_id:ordinary},context(),revokedKey);run('UPDATE user_company_memberships SET is_active=0 WHERE user_id=?',[revoked]);denied(()=>prepare(revoked,{company_id:ordinary},context(),revokedKey),409);denied(()=>validatePlatformAccessEmail(context(),pending),409);
 const fresh=user(),freshPrepared=prepare(fresh);run('UPDATE users SET is_active=0 WHERE id=?',[owner]);denied(()=>validatePlatformAccessEmail(context(),freshPrepared),403);run('UPDATE users SET is_active=1 WHERE id=?',[owner]);
 for(const target of [inactiveUser,invitedUser,revokedUser,suspendedUser])denied(()=>prepare(target),409);denied(()=>prepare(fresh,{company_id:suspended}),409);denied(()=>prepare(fresh,{password:'never allowed'}),400);denied(()=>prepare(fresh,{},context(),'invalid-key'),400);denied(()=>prepare(fresh,{company_id:true}),400);
});
test('provider failure, timeout and missing confirmation are never reported as a sent email and retain stable provider idempotency for a deliberate retry',async()=>{
 for(const mode of ['failed','unconfirmed','timeout']){
  const id=user(),key=randomUUID(),prepared=prepare(id,{},context(),key);responseMode=mode;const result=finishPlatformAccessEmail(prepared,await sendPlatformAccessEmail(prepared));assert.equal(result.email_sent,false);assert.ok(['failed','unconfirmed'].includes(result.status));const firstKey=provider.at(-1).options.headers['Idempotency-Key'];
  const retry=prepare(id,{},context(),key);responseMode='sent';const accepted=finishPlatformAccessEmail(retry,await sendPlatformAccessEmail(retry));assert.equal(accepted.email_sent,true);assert.equal(provider.at(-1).options.headers['Idempotency-Key'],firstKey);
 }
 const id=user(),previous=process.env.RESEND_API_KEY,calls=provider.length;delete process.env.RESEND_API_KEY;try{denied(()=>prepare(id),503);assert.equal(provider.length,calls);}finally{process.env.RESEND_API_KEY=previous;}
});
test('changes after provider acceptance are recorded without confirming the email for a newly changed or disabled recipient',async()=>{
 for(const change of ['email','active','membership']){
  const id=user(),prepared=prepare(id,{company_id:ordinary}),snapshot=credentialSnapshot(id);responseMode='sent';beforeProvider=()=>{if(change==='email')run('UPDATE users SET email=? WHERE id=?',[`changed-${id}@access.fixture.test`,id]);else if(change==='active')run('UPDATE users SET is_active=0 WHERE id=?',[id]);else run('UPDATE user_company_memberships SET is_active=0 WHERE user_id=?',[id]);};
  const delivery=await sendPlatformAccessEmail(prepared);beforeProvider=null;const result=finishPlatformAccessEmail(prepared,delivery);assert.equal(result.email_sent,false);assert.equal(result.status,'unconfirmed');assert.equal(result.email_error,'eligibility_changed');assert.equal(get('SELECT password_hash FROM users WHERE id=?',[id]).password_hash,snapshot.user.password_hash);assert.equal(all('SELECT * FROM user_invitations').length,snapshot.invitations.length);
 }
});
test('accepted delivery survives deletion of its operator without attributing the receipt to a reused user ID',async()=>{
 const recipient=user(),operatorId=user({master:true,companyId:null}),prepared=prepare(recipient,{},context(operatorId));
 assert.equal(Number.isSafeInteger(prepared.audit_event_id),true);assert.equal(get('SELECT user_id FROM security_events WHERE id=?',[prepared.audit_event_id]).user_id,operatorId);
 assert.equal(JSON.parse(get('SELECT value FROM settings WHERE key=?',[prepared.receipt_key]).value).audit_event_id,prepared.audit_event_id);
 assert.equal(deletePlatformUser(context(),operatorId).deleted,true);assert.equal(get('SELECT id FROM users WHERE id=?',[operatorId]),undefined);assert.equal(get('SELECT user_id FROM security_events WHERE id=?',[prepared.audit_event_id]).user_id,null);
 run("INSERT INTO users(id,name,email,password_hash,role,is_active,is_master) VALUES(?,'Replacement operator',? ,?,'admin',1,1)",[operatorId,`replacement-${operatorId}@access.fixture.test`,hashPassword('ReplacementPassword123')]);
 responseMode='sent';const delivery=await sendPlatformAccessEmail(prepared),result=finishPlatformAccessEmail(prepared,delivery);assert.equal(result.email_sent,true);assert.equal(result.status,'sent');
 const record=JSON.parse(get('SELECT value FROM settings WHERE key=?',[prepared.receipt_key]).value),event=get("SELECT user_id,details FROM security_events WHERE event_type='platform_access_email_sent' AND json_extract(details,'$.request_id')=? ORDER BY id DESC LIMIT 1",[JSON.parse(get('SELECT details FROM security_events WHERE id=?',[prepared.audit_event_id]).details).request_id]);
 assert.equal(record.status,'sent');assert.equal(record.provider_id,delivery.id);assert.equal(event.user_id,null);assert.equal(JSON.parse(event.details).actor_user_id,operatorId);assert.equal(JSON.parse(event.details).target_user_id,recipient);
});


test('scheduled cleanup expires only old access receipts with a valid JSON timestamp and respects its batch limit',()=>{
 const prefix='platform-access-email:cleanup-fixture-',old=Date.now()-3*24*60*60_000,recent=Date.now(),calls=provider.length;
 const samples=[['a-old',{created_at:old,status:'sent'}],['b-old',{created_at:old,status:'failed'}],['c-recent',{created_at:recent,status:'sending'}],['d-missing',{status:'sent'}],['e-malformed','{not-json']];
 for(const [suffix,value]of samples)run('INSERT INTO settings(key,value) VALUES(?,?)',[prefix+suffix,typeof value==='string'?value:JSON.stringify(value)]);
 run('INSERT INTO settings(key,value) VALUES(?,?)',['unrelated-cleanup-fixture',JSON.stringify({created_at:old})]);
 assert.equal(prunePlatformAccessEmails({limit:1}),1);assert.equal(get('SELECT key FROM settings WHERE key=?',[prefix+'a-old']),undefined);assert.ok(get('SELECT key FROM settings WHERE key=?',[prefix+'b-old']));
 assert.equal(prunePlatformAccessEmails({limit:100}),1);assert.equal(prunePlatformAccessEmails({limit:100}),0);
 for(const suffix of ['c-recent','d-missing','e-malformed'])assert.ok(get('SELECT key FROM settings WHERE key=?',[prefix+suffix]));
 assert.ok(get('SELECT key FROM settings WHERE key=?',['unrelated-cleanup-fixture']));assert.equal(provider.length,calls,'Housekeeping must never send an access email.');
});
