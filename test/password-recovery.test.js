import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';import {tmpdir} from 'node:os';
const folder=mkdtempSync(join(tmpdir(),'atenva-recovery-'));Object.assign(process.env,{DATABASE_PATH:join(folder,'db'),WHATSAPP_SIMULATE:'true',RESEND_API_KEY:'synthetic-recovery-key',PUBLIC_URL:'https://atenva.example.test',NODE_ENV:'test'});
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY'])delete process.env[key];
const data=await import('../src/db.js');const {db,get,all,run}=data;
const {hashPassword,verifyPassword}=await import('../src/auth.js');
const {preparePasswordRecovery:prepare,finishPasswordRecovery:finish,verifyPasswordRecovery:verify,completePasswordRecovery:complete,prunePasswordRecoveries:prune}=await import('../src/password-recovery.js');
const {applyPasswordRecoverySchema}=await import('../src/password-recovery-schema.js');const {sendPasswordRecoveryEmail:send}=await import('../src/email.js');
const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Unexpected external request');};
after(()=>{globalThis.fetch=originalFetch;db.close();rmSync(folder,{recursive:true,force:true});});
const oldPassword='ExistingSafe123!',newPassword='NewRecoverySafe123!';let serial=0;
const insert=(sql,params=[])=>Number(run(sql,params).lastInsertRowid);
function fixture({master=false,status='active',trialEnds=null,membership=true,companySlug=null}={}){
 const n=++serial,company=insert('INSERT INTO company_profiles(name,slug,status,trial_ends_at) VALUES(?,?,?,?)',[`Company ${n}`,companySlug||`recovery-${n}`,status,trialEnds]),email=`recovery-${n}@example.test`,user=insert("INSERT INTO users(name,email,password_hash,is_active,is_master,active_company_id) VALUES(?,?,?,1,?,?)",[`Person ${n}`,email,hashPassword(oldPassword),master?1:0,company]);
 if(membership)run("INSERT INTO user_company_memberships(user_id,company_id,role,is_active) VALUES(?,?,'agent',1)",[user,company]);
 run('INSERT INTO sessions(user_id,token_hash,csrf_token,expires_at) VALUES(?,?,?,?)',[user,randomUUID(),randomUUID(),new Date(Date.now()+3600000).toISOString()]);
 return {user,company,email,slug:companySlug||`recovery-${n}`};
}
const credential=p=>({email:p.to,temporaryPassword:p.temporaryPassword,companySlug:p.company_slug});
const age=(id,minutes=2)=>run("UPDATE password_recoveries SET created_at=datetime('now',?) WHERE id=?",[`-${minutes} minutes`,id]);

test('schema applies once without touching users or scanning old records',()=>{
 const f=fixture(),before=get('SELECT * FROM users WHERE id=?',[f.user]),changes=get('SELECT total_changes() n').n;
 assert.equal(applyPasswordRecoverySchema(db),false);assert.equal(get('SELECT total_changes() n').n,changes);assert.deepEqual(get('SELECT * FROM users WHERE id=?',[f.user]),before);assert.deepEqual(all('PRAGMA foreign_key_check'),[]);
});

test('pending or failed mail never replaces a password, revokes a session or yields usable credentials',t=>{
 // Both creation and expiry read the clock separately; freeze this test's Date
 // so the exact 30-minute lifetime is independent of a millisecond tick.
 t.mock.timers.enable({apis:['Date'],now:Date.now()});
 const f=fixture(),before=get('SELECT * FROM users WHERE id=?',[f.user]),p=prepare({email:f.email.toUpperCase(),companySlug:f.slug});assert.ok(p);assert.match(p.temporaryPassword,/^ATV-[A-Za-z0-9_-]{32}$/);assert.equal(p.emailConfigured,true);
 const row=get('SELECT * FROM password_recoveries WHERE id=?',[p.id]);assert.notEqual(row.temporary_hash,p.temporaryPassword);assert.ok(verifyPassword(p.temporaryPassword,row.temporary_hash));assert.equal(row.base_password_hash,before.password_hash);assert.equal(Date.parse(row.expires_at)-Date.parse(row.created_at),30*60000);
 assert.equal(verify(credential(p)),false);assert.equal(finish(p,{sent:true}),false);assert.equal(verify(credential(p)),false);assert.deepEqual(get('SELECT * FROM users WHERE id=?',[f.user]),before);assert.equal(get('SELECT COUNT(*) n FROM sessions WHERE user_id=?',[f.user]).n,1);
 db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();assert.ok(!readFileSync(data.databasePath).includes(Buffer.from(p.temporaryPassword)));assert.ok(!JSON.stringify(all('SELECT * FROM security_events WHERE user_id=?',[f.user])).includes(p.temporaryPassword));
});

test('new successful delivery invalidates older sent credentials only after confirmation',()=>{
 const f=fixture(),p=prepare({email:f.email});assert.equal(finish(p,{sent:true,id:'mail-first'}),true);assert.equal(verify(credential(p)),true);age(p.id);
 const failed=prepare({email:f.email});assert.ok(failed);assert.equal(verify(credential(p)),true);assert.equal(finish(failed,{sent:false,reason:'provider secret should never persist'}),false);assert.equal(verify(credential(p)),true);assert.equal(get('SELECT failure_code FROM password_recoveries WHERE id=?',[failed.id]).failure_code,'email_send_failed');age(failed.id);
 const next=prepare({email:f.email});assert.equal(finish(next,{sent:true,id:'mail-second'}),true);assert.equal(verify(credential(p)),false);assert.equal(verify(credential(next)),true);assert.equal(finish(next,{sent:true,id:'duplicate'}),false);
});

test('an older delayed mail cannot supersede the newer confirmed credential',()=>{
 const f=fixture(),old=prepare({email:f.email});age(old.id);const newest=prepare({email:f.email});assert.ok(newest);assert.equal(finish(newest,{sent:true,id:'newer-confirmed'}),true);assert.equal(finish(old,{sent:true,id:'older-delayed'}),false);assert.equal(get('SELECT failure_code FROM password_recoveries WHERE id=?',[old.id]).failure_code,'superseded');assert.equal(verify(credential(newest)),true);assert.equal(verify(credential(old)),false);
});

test('durable cooldown and three per hour are per user across tenant choices',()=>{
 const f=fixture(),p=prepare({email:f.email});assert.ok(p);assert.equal(prepare({email:f.email}),null);age(p.id);
 const second=prepare({email:f.email});assert.ok(second);age(second.id,3);const third=prepare({email:f.email});assert.ok(third);age(third.id,4);assert.equal(prepare({email:f.email}),null);
 const before=get('SELECT COUNT(*) n FROM password_recoveries').n;for(const input of [{email:'missing@example.test'},{email:'bad'},{email:f.email,companySlug:'foreign'},{email:f.email,companySlug:'x OR 1=1'}])assert.equal(prepare(input),null);assert.equal(get('SELECT COUNT(*) n FROM password_recoveries').n,before);
});

test('only existing live memberships or master access are eligible and scope never grants access',()=>{
 for(const options of [{membership:false},{status:'suspended'},{status:'cancelled'},{status:'trial',trialEnds:'2020-01-01T00:00:00Z'}]){const f=fixture(options);assert.equal(prepare({email:f.email,companySlug:f.slug}),null);}
 const inactive=fixture();run('UPDATE users SET is_active=0 WHERE id=?',[inactive.user]);assert.equal(prepare({email:inactive.email}),null);
 const deleted=fixture();run("UPDATE company_profiles SET deleted_at=CURRENT_TIMESTAMP WHERE id=?",[deleted.company]);assert.equal(prepare({email:deleted.email}),null);
 const master=fixture({master:true,membership:false}),p=prepare({email:master.email,companySlug:master.slug});assert.ok(p);assert.equal(get('SELECT COUNT(*) n FROM user_company_memberships WHERE user_id=?',[master.user]).n,0);
 const privateCompany=get('SELECT id FROM company_profiles WHERE slug=?',['padock-camiseteria'])?.id||insert("INSERT INTO company_profiles(name,slug,status) VALUES('Private','padock-camiseteria','active')");assert.ok(privateCompany);assert.equal(prepare({email:master.email,companySlug:'padock-camiseteria'}),null);
 const trial=fixture({status:'trial',trialEnds:'2099-01-01T00:00:00Z'});assert.ok(prepare({email:trial.email,companySlug:trial.slug}));
});

test('access changes, expiration, tenant mismatch and admin password edits invalidate sent or in-flight mail',()=>{
 for(const mutation of [f=>run('UPDATE users SET is_active=0 WHERE id=?',[f.user]),f=>run('UPDATE user_company_memberships SET is_active=0 WHERE user_id=?',[f.user]),f=>run("UPDATE company_profiles SET status='suspended' WHERE id=?",[f.company]),f=>run('UPDATE users SET password_hash=? WHERE id=?',[hashPassword('AdminChangedSafe123!'),f.user]),f=>run("UPDATE users SET email=? WHERE id=?",[`renamed-${f.user}@example.test`,f.user])]){
  const f=fixture(),p=prepare({email:f.email});mutation(f);assert.equal(finish(p,{sent:true,id:'accepted'}),false);assert.equal(verify(credential(p)),false);
 }
 const f=fixture(),p=prepare({email:f.email});assert.equal(finish(p,{sent:true,id:'valid'}),true);assert.equal(verify({...credential(p),companySlug:'other-company'}),false);run("UPDATE password_recoveries SET expires_at=datetime('now','-1 second') WHERE id=?",[p.id]);assert.equal(verify(credential(p)),false);assert.throws(()=>complete({...credential(p),password:newPassword}),e=>e.code==='PASSWORD_RECOVERY_INVALID');
 const later=fixture(),accepted=prepare({email:later.email});finish(accepted,{sent:true,id:'confirmed'});run('UPDATE users SET password_hash=? WHERE id=?',[hashPassword('OtherAdminSafe123!'),later.user]);assert.equal(verify(credential(accepted)),false);
});

test('temporary proof bypasses login lock only for reset, atomically clears it and revokes all sessions and credentials',()=>{
 const f=fixture(),p=prepare({email:f.email});finish(p,{sent:true,id:'confirmed'});run("UPDATE users SET failed_login_count=10,locked_until=datetime('now','+1 hour') WHERE id=?",[f.user]);assert.equal(verify(credential(p)),true);assert.equal(get('SELECT COUNT(*) n FROM sessions WHERE user_id=?',[f.user]).n,1);
 for(const password of ['short','alllowercase123','ALLUPPERCASE123','NoNumberPassword',p.temporaryPassword])assert.throws(()=>complete({...credential(p),password}),e=>e.code==='PASSWORD_POLICY');assert.equal(verify(credential(p)),true);
 assert.deepEqual(complete({...credential(p),password:newPassword}),{completed:true});const saved=get('SELECT * FROM users WHERE id=?',[f.user]);assert.ok(verifyPassword(newPassword,saved.password_hash));assert.ok(!verifyPassword(oldPassword,saved.password_hash));assert.equal(saved.locked_until,null);assert.equal(saved.failed_login_count,0);assert.equal(saved.is_active,1);assert.equal(get('SELECT COUNT(*) n FROM sessions WHERE user_id=?',[f.user]).n,0);assert.equal(verify(credential(p)),false);assert.equal(get('SELECT status FROM password_recoveries WHERE id=?',[p.id]).status,'used');assert.throws(()=>complete({...credential(p),password:'AnotherSafe123!'}),e=>e.code==='PASSWORD_RECOVERY_INVALID');
});

test('reset failure rolls back password, session revocation, credential state and audit',()=>{
 const f=fixture(),p=prepare({email:f.email});finish(p,{sent:true,id:'confirmed'});const before=get('SELECT password_hash FROM users WHERE id=?',[f.user]);db.exec(`CREATE TRIGGER fixture_recovery_failure BEFORE DELETE ON sessions WHEN OLD.user_id=${f.user} BEGIN SELECT RAISE(ABORT,'rollback fixture'); END;`);
 try{assert.throws(()=>complete({...credential(p),password:newPassword}),/rollback fixture/);}finally{db.exec('DROP TRIGGER fixture_recovery_failure');}
 assert.deepEqual(get('SELECT password_hash FROM users WHERE id=?',[f.user]),before);assert.equal(verify(credential(p)),true);assert.equal(get('SELECT COUNT(*) n FROM sessions WHERE user_id=?',[f.user]).n,1);assert.equal(get("SELECT COUNT(*) n FROM security_events WHERE user_id=? AND event_type='password_recovery_completed'",[f.user]).n,0);
});

test('Resend transport uses canonical escaped mail, stable idempotency, confirmed delivery only and redacted failures',async()=>{
 const f=fixture(),p=prepare({email:f.email});let calls=0,body;
 globalThis.fetch=async(url,options)=>{calls++;assert.equal(url,'https://api.resend.com/emails');assert.ok(options.signal);assert.equal(options.headers['Idempotency-Key'],`atenva-password-recovery-${p.id}`);body=JSON.parse(options.body);return Response.json({id:'confirmed-provider-id'});};
 const mail=await send({...p,name:'<img onerror="secret">',company_name:'A&B <company>'});assert.deepEqual(mail,{sent:true,id:'confirmed-provider-id'});assert.ok(body.text.includes(`Senha temporária: ${p.temporaryPassword}`));assert.ok(body.text.includes(`https://atenva.example.test/${f.slug}`));assert.ok(body.html.includes('&lt;img'));assert.ok(!body.html.includes('<img'));assert.ok(body.html.includes('A&amp;B &lt;company&gt;'));assert.equal(body.to[0],f.email);
 for(const response of [Response.json({message:'PRIVATE provider body'},{status:500}),Response.json({success:true})]){globalThis.fetch=async()=>response;const result=await send(p);assert.equal(result.sent,false);assert.ok(!JSON.stringify(result).includes('PRIVATE'));}
 globalThis.fetch=async()=>{throw Object.assign(new Error('PRIVATE transport'),{name:'TimeoutError'});};assert.deepEqual(await send(p),{sent:false,reason:'email_timeout'});
 const before=calls;process.env.PUBLIC_URL='https://secret@example.test';assert.equal((await send(p)).sent,false);process.env.PUBLIC_URL='https://atenva.example.test';delete process.env.RESEND_API_KEY;assert.deepEqual(await send(p),{sent:false,reason:'email_provider_not_configured'});assert.equal(prepare({email:f.email}),null);process.env.RESEND_API_KEY='synthetic-recovery-key';assert.equal(calls,before);globalThis.fetch=async()=>{throw Error('Unexpected external request');};
});

test('pruning is bounded and removes only old recovery rows',()=>{
 const f=fixture(),p=prepare({email:f.email});run("UPDATE password_recoveries SET expires_at=datetime('now','-2 days') WHERE id=?",[p.id]);assert.equal(prune({limit:1}),1);assert.ok(get('SELECT id FROM users WHERE id=?',[f.user]));assert.ok(get('SELECT id FROM company_profiles WHERE id=?',[f.company]));assert.equal(get('SELECT COUNT(*) n FROM sessions WHERE user_id=?',[f.user]).n,1);
});

test('eligible preparation performs bounded cleanup without removing live recovery credentials',()=>{
 const old=fixture(),expired=prepare({email:old.email});run("UPDATE password_recoveries SET expires_at=datetime('now','-2 days') WHERE id=?",[expired.id]);const live=fixture(),sent=prepare({email:live.email});finish(sent,{sent:true,id:'live-mail'});const another=fixture();assert.ok(prepare({email:another.email}));assert.equal(get('SELECT id FROM password_recoveries WHERE id=?',[expired.id]),undefined);assert.equal(verify(credential(sent)),true);
});
