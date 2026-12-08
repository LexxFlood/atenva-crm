import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const directory=mkdtempSync(join(tmpdir(),'atenva-membership-link-'));
for(const key of Object.keys(process.env))if(/^(ORACLE_|SUPABASE_|META_|WHATSAPP_|AI_)/.test(key))delete process.env[key];
Object.assign(process.env,{DATABASE_PATH:join(directory,'fixture.sqlite'),NODE_ENV:'test',SESSION_SECRET:'synthetic-membership-link',ATENVA_SNAPSHOT_PROVIDER:'',SNAPSHOT_SYNC_KEY:'',ADMIN_EMAIL:'primary@membership-link.test',PLATFORM_PRIMARY_ADMIN_EMAIL:'primary@membership-link.test'});
const {db,get,all,run,closeDatabase}=await import('../src/db.js');
const {linkExistingCompanyMember:link,canLinkExistingCompanyMember:canLink}=await import('../src/company-membership-link.js');
const {configuredPrivateOwnerEmail}=await import('../src/platform-identity.js');
let serial=0;
function company({limit=10,status='active',trial=null,slug}={}){
 const id=Number(run('INSERT INTO company_profiles(name,slug,max_users,status,trial_ends_at) VALUES(?,?,?,?,?)',['Organization '+ ++serial,slug||'membership-org-'+serial,limit,status,trial]).lastInsertRowid);
 return {id};
}
function person(home,role='agent',{active=1,master=0,email,membership=true}={}){
 const n=++serial,id=Number(run('INSERT INTO users(name,email,password_hash,role,is_active,is_master,active_company_id) VALUES(?,?,?,?,?,?,?)',['Existing person '+n,email||'person-'+n+'@membership-link.test','preserved-password-'+n,role==='owner'?'admin':role,active,master,home.id]).lastInsertRowid);
 if(membership)run('INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,?,1)',[home.id,id,role]);
 return {id,email:email||'person-'+n+'@membership-link.test'};
}
const context=(user,home,claims={})=>({user:{id:user.id,companyId:home.id,companyRole:'owner',role:'admin',isMaster:true,isPlatformAdmin:true,...claims}});
const body=(user,role='manager',id='membership-attempt-'+ ++serial)=>({email:user.email,role,confirm_existing:true,creation_request_id:id});
const row=(home,user)=>get('SELECT * FROM user_company_memberships WHERE company_id=? AND user_id=?',[home.id,user.id]);
const digest=()=>JSON.stringify(Object.fromEntries(['users','user_company_memberships','sessions','user_invitations','company_creation_receipts','security_events'].map(table=>[table,all(`SELECT * FROM ${table} ORDER BY 1`)])));
function invitation(home,user,{role='manager',expires='2099-01-01',revoked=null,accepted=null}={}){
 return Number(run('INSERT INTO user_invitations(email,role,company_id,token_hash,invited_by,expires_at,revoked_at,accepted_at) VALUES(?,?,?,?,?,?,?,?)',[user.email,role,home.id,'invite-token-'+ ++serial,admin.id,expires,revoked,accepted]).lastInsertRowid);
}
const source=company(),destination=company(),admin=person(destination,'owner'),target=person(source,'agent');
after(()=>{closeDatabase();rmSync(directory,{recursive:true,force:true});});

test('links one login with an independent destination role while preserving identity, sessions and all other memberships',()=>{
 run('INSERT INTO sessions(user_id,token_hash,csrf_token,expires_at) VALUES(?,?,?,?)',[target.id,'preserved-session','preserved-csrf','2099-01-01']);
 const userBefore=get('SELECT * FROM users WHERE id=?',[target.id]),sessionsBefore=all('SELECT * FROM sessions WHERE user_id=?',[target.id]),sourceBefore=row(source,target),usersBefore=get('SELECT COUNT(*) AS total FROM users').total;
 const result=link(context(admin,destination),body(target));
 assert.deepEqual(result,{linked:true,already_member:false,membership:{company_id:destination.id,user_id:target.id,role:'manager',is_active:1}});
 assert.equal(get('SELECT COUNT(*) AS total FROM users').total,usersBefore);
 assert.deepEqual(get('SELECT * FROM users WHERE id=?',[target.id]),userBefore);
 assert.deepEqual(all('SELECT * FROM sessions WHERE user_id=?',[target.id]),sessionsBefore);
 assert.deepEqual(row(source,target),sourceBefore);
 assert.equal(row(destination,target).role,'manager');assert.equal(row(destination,target).invited_by,admin.id);
 assert.deepEqual(Object.keys(result.membership).sort(),['company_id','is_active','role','user_id']);
 const audit=get("SELECT * FROM security_events WHERE event_type='company_existing_user_linked' ORDER BY id DESC LIMIT 1");
 assert.deepEqual(JSON.parse(audit.details),{company_id:destination.id,target_user_id:target.id,role:'manager',platform:false});
});

test('fresh tenant administrator membership governs linking, regardless of global DTO claims or delegated permissions',()=>{
 const home=company(),owner=person(home,'owner'),accountAdmin=person(home,'admin'),other=person(source,'manager');
 assert.equal(canLink(context(owner,home,{role:'agent',companyRole:'agent',isMaster:false,isPlatformAdmin:false})),true);
 link(context(accountAdmin,home,{role:'agent',companyRole:'agent',isMaster:false,isPlatformAdmin:false}),body(other,'agent'));
 for(const role of ['manager','agent']){
  const actor=person(home,role),ctx=context(actor,home,{permissions:{'account.invite':true,'account.users.manage':true}}),before=digest();
  assert.equal(canLink(ctx),false);assert.throws(()=>link(ctx,body(target)),{statusCode:403});assert.equal(digest(),before);
 }
 const support=person(home,'admin',{master:1,membership:false}),before=digest();
 assert.equal(canLink(context(support,home)),false);assert.throws(()=>link(context(support,home),body(target)),{statusCode:403});assert.equal(digest(),before);
});

test('explicit platform linking requires fresh platform authority and preserves the same shared identity',()=>{
 const home=company(),staff=person(source,'agent',{master:1}),ordinary=person(source,'admin'),other=person(source,'admin');
 const before=get('SELECT * FROM users WHERE id=?',[other.id]);
 const result=link(context(staff,source),body(other,'agent'),{companyId:home.id,platform:true});
 assert.equal(result.membership.role,'agent');assert.equal(row(source,other).role,'admin');assert.deepEqual(get('SELECT * FROM users WHERE id=?',[other.id]),before);
 const unchanged=digest();assert.throws(()=>link(context(ordinary,source),body(target),{companyId:home.id,platform:true}),{statusCode:403});assert.equal(digest(),unchanged);
 run('UPDATE users SET is_master=0 WHERE id=?',[staff.id]);assert.throws(()=>link(context(staff,source),body(target),{companyId:home.id,platform:true}),{statusCode:403});
});

test('only explicit email, tenant role and confirmation are accepted; identity and source overrides make no writes',()=>{
 const ctx=context(admin,destination),before=digest();
 for(const extra of ['name','user_id','company_id','companyId','password','password_hash','is_master','is_active','replace_existing','platform','active_company_id'])assert.throws(()=>link(ctx,{...body(target),[extra]:'forbidden'}),{statusCode:400});
 for(const values of [{confirm_existing:false},{confirm_existing:'true'},{role:'owner'},{role:'master'},{role:'invalid'},{email:'not-an-email'},{creation_request_id:'short'}])assert.throws(()=>link(ctx,{...body(target),...values}),{statusCode:400});
 for(const values of [{id:true},{id:'1 OR 1=1'},{companyId:true},{companyId:null}])assert.throws(()=>link({user:{...ctx.user,...values}},body(target)),{statusCode:403});
 assert.equal(digest(),before);
});

test('missing, inactive, ambiguous and protected staff/private targets have one generic unavailable response',()=>{
 const ctx=context(admin,destination),home=company();
 const unavailable=[{email:'missing@membership-link.test'},person(home,'agent',{active:0}),person(home,'admin',{master:1}),person(home,'agent',{email:configuredPrivateOwnerEmail}),person(home,'admin',{email:'primary@membership-link.test',master:1})];
 const disabled=person(home),removed=person(home);unavailable.push(disabled,removed);
 run("INSERT INTO settings(key,value) VALUES(?,'1')",['platform-staff-disabled:'+disabled.id]);run("INSERT INTO settings(key,value) VALUES(?,'1')",['platform-staff-removed:'+removed.id]);
 const mixed=person(home,'agent',{email:'CaseDuplicate@membership-link.test'});person(home,'agent',{email:'caseduplicate@membership-link.test'});unavailable.push(mixed);
 const messages=[];
 for(const user of unavailable){const before=digest();assert.throws(()=>link(ctx,body(user)),error=>{messages.push(error.message);return error.statusCode===404;});assert.equal(digest(),before);}
 assert.equal(new Set(messages).size,1);
});

test('adding twice is idempotent even at capacity, and cannot edit or reactivate an existing membership',()=>{
 const home=company({limit:2}),owner=person(home,'owner'),other=person(source),ctx=context(owner,home),input=body(other,'agent');
 const first=link(ctx,input),afterFirst=row(home,other),auditCount=get("SELECT COUNT(*) AS total FROM security_events WHERE event_type='company_existing_user_linked'").total;
 const repeat=link(ctx,input);assert.equal(repeat.already_member,true);assert.deepEqual(row(home,other),afterFirst);assert.equal(first.membership.user_id,repeat.membership.user_id);
 assert.equal(link(ctx,body(other,'agent')).already_member,true);
 assert.equal(get("SELECT COUNT(*) AS total FROM security_events WHERE event_type='company_existing_user_linked'").total,auditCount);
 assert.throws(()=>link(ctx,body(other,'manager')),{statusCode:409});assert.equal(row(home,other).role,'agent');
 run('UPDATE user_company_memberships SET is_active=0 WHERE company_id=? AND user_id=?',[home.id,other.id]);
 assert.throws(()=>link(ctx,body(other,'agent')),{statusCode:409});assert.throws(()=>link(ctx,input),{statusCode:409});assert.equal(row(home,other).is_active,0);
 assert.throws(()=>link(ctx,body(owner,'admin')),{statusCode:409});assert.equal(row(home,owner).role,'owner');
});

test('capacity includes active members and other pending invites, then consumes only destination invitations for this email',()=>{
 const home=company({limit:2}),owner=person(home,'owner'),other=person(source),reserved=person(source),ctx=context(owner,home);
 const foreignInvite=invitation(source,other),pending=invitation(home,reserved),replaced=invitation(home,other),expired=invitation(home,reserved,{expires:'2000-01-01'});
 const before=digest();assert.throws(()=>link(ctx,body(other,'agent')),{statusCode:409});assert.equal(digest(),before);
 run('UPDATE user_invitations SET revoked_at=? WHERE id=?',[new Date().toISOString(),pending]);
 link(ctx,body(other,'agent'));
 assert.ok(get('SELECT revoked_at FROM user_invitations WHERE id=?',[replaced]).revoked_at);
 assert.equal(get('SELECT revoked_at FROM user_invitations WHERE id=?',[foreignInvite]).revoked_at,null);
 assert.equal(get('SELECT revoked_at FROM user_invitations WHERE id=?',[expired]).revoked_at,null);
 assert.equal(row(source,other).role,'agent');
});

test('source revocation or unavailable organization defeats replay, and private destinations are always denied',()=>{
 const home=company(),owner=person(home,'owner'),other=person(source),ctx=context(owner,home),input=body(other);link(ctx,input);
 const changes=[
  ["UPDATE user_company_memberships SET role='agent' WHERE company_id=? AND user_id=?",[home.id,owner.id],"UPDATE user_company_memberships SET role='owner' WHERE company_id=? AND user_id=?"],
  ['UPDATE user_company_memberships SET is_active=0 WHERE company_id=? AND user_id=?',[home.id,owner.id],'UPDATE user_company_memberships SET is_active=1 WHERE company_id=? AND user_id=?'],
  ['UPDATE users SET is_active=0 WHERE id=?',[owner.id],'UPDATE users SET is_active=1 WHERE id=?'],
  ["UPDATE company_profiles SET status='suspended' WHERE id=?",[home.id],"UPDATE company_profiles SET status='active' WHERE id=?"],
  ["UPDATE company_profiles SET status='trial',trial_ends_at='2000-01-01' WHERE id=?",[home.id],"UPDATE company_profiles SET status='active',trial_ends_at=NULL WHERE id=?"],
  ["UPDATE company_profiles SET deleted_at='2026-01-01' WHERE id=?",[home.id],'UPDATE company_profiles SET deleted_at=NULL WHERE id=?']
 ];
 for(const [disable,params,restore] of changes){run(disable,params);const before=digest();try{assert.throws(()=>link(ctx,input),{statusCode:403});assert.equal(digest(),before);}finally{run(restore,params);}}
 const privateHome=company({slug:'padock-camiseteria'}),privateOwner=get('SELECT id,email FROM users WHERE email=?',[configuredPrivateOwnerEmail]);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'owner',1)",[privateHome.id,privateOwner.id]);
 assert.throws(()=>link(context(privateOwner,privateHome),body(target)),{statusCode:403});
 const staff=person(source,'agent',{master:1});assert.throws(()=>link(context(staff,source),body(target),{companyId:privateHome.id,platform:true}),{statusCode:403});
});

test('receipts are destination scoped, reject changed input, and never restore a removed or demoted target',()=>{
 const a=company(),b=company(),owner=person(a,'owner'),other=person(source),input=body(other,'agent','membership-cross-destination-001');
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'admin',1)",[b.id,owner.id]);
 link(context(owner,a),input);link(context(owner,b),input);assert.equal(row(a,other).role,'agent');assert.equal(row(b,other).role,'agent');
 assert.throws(()=>link(context(owner,a),{...input,role:'manager'}),{statusCode:409});
 run("UPDATE user_company_memberships SET role='manager' WHERE company_id=? AND user_id=?",[a.id,other.id]);assert.throws(()=>link(context(owner,a),input),{statusCode:409});assert.equal(row(a,other).role,'manager');
 run('DELETE FROM user_company_memberships WHERE company_id=? AND user_id=?',[b.id,other.id]);assert.throws(()=>link(context(owner,b),input),{statusCode:409});assert.equal(row(b,other),undefined);
 const receipt=get('SELECT response FROM company_creation_receipts WHERE request_key=? LIMIT 1',[input.creation_request_id]);assert.equal(receipt.response.includes('target_user_id'),false);
});

test('failed writes roll back the membership, invitations, audit event and receipt together',()=>{
 const home=company(),owner=person(home,'owner'),other=person(source),ctx=context(owner,home),input=body(other);invitation(home,other);
 const before=digest();db.exec("CREATE TRIGGER reject_membership_link BEFORE INSERT ON security_events WHEN NEW.event_type='company_existing_user_linked' BEGIN SELECT RAISE(ABORT,'SYNTHETIC_LINK_FAILURE'); END");
 try{assert.throws(()=>link(ctx,input),/SYNTHETIC_LINK_FAILURE/);assert.equal(digest(),before);}finally{db.exec('DROP TRIGGER reject_membership_link');}
 assert.equal(link(ctx,input).linked,true);
});
