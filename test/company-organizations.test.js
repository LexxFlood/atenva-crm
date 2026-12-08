import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const directory=mkdtempSync(join(tmpdir(),'atenva-organizations-'));
for(const key of Object.keys(process.env))if(/^(ORACLE_|SUPABASE_|META_|WHATSAPP_|AI_)/.test(key))delete process.env[key];
Object.assign(process.env,{DATABASE_PATH:join(directory,'fixture.sqlite'),NODE_ENV:'test',SESSION_SECRET:'synthetic-organization-creation',ATENVA_SNAPSHOT_PROVIDER:'',SNAPSHOT_SYNC_KEY:''});
const {db,get,all,run,closeDatabase}=await import('../src/db.js');
const {createCompanyOrganization,canCreateCompanyOrganization}=await import('../src/company-organizations.js');
const {privateCompanySlug}=await import('../src/private-company.js');
let serial=0;
function company(name='Source organization'){
  const id=Number(run("INSERT INTO company_profiles(name,slug,status,plan,max_users,primary_color) VALUES(?,?,'active','scale',99,'#123456')",[name,'org-source-'+ ++serial]).lastInsertRowid);
  return {id,name};
}
function person(source,role='owner',{membership=true,master=false}={}){
  const id=Number(run("INSERT INTO users(name,email,password_hash,role,is_active,is_master,active_company_id) VALUES(?,?,?,'admin',1,?,?)",['Existing administrator '+ ++serial,`existing-${serial}@organization.test`,'preserved-password-hash',Number(master),source.id]).lastInsertRowid);
  if(membership)run('INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,?,1)',[source.id,id,role]);
  return {user:{id,companyId:source.id,companyRole:'owner',role:'admin',isMaster:true,isPlatformAdmin:true,permissions:{'*':true,'account.manage':true}}};
}
function uniqueSlug(name){
  const base=name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,100)||'empresa';
  let slug=base,suffix=1;
  while(get('SELECT 1 FROM company_profiles WHERE slug=?',[slug]))slug=base+'-'+ ++suffix;
  return slug;
}
const create=(actor,body,options={})=>createCompanyOrganization(actor,body,{uniqueSlug,accessUrl:company=>'https://atenva.test/'+company.slug,...options});
const counts=()=>Object.fromEntries(['company_profiles','users','user_company_memberships','company_creation_receipts','pipelines','pipeline_stages','company_agent_config','company_qualification_config','security_events','contacts','knowledge_documents'].map(table=>[table,get(`SELECT COUNT(*) AS total FROM ${table}`).total]));
const source=company(),owner=person(source),accountAdmin=person(source,'admin');
after(()=>{closeDatabase();rmSync(directory,{recursive:true,force:true});});

test('same existing login owns a clean independent organization without changing source billing or credentials',()=>{
  const beforeSource=get('SELECT * FROM company_profiles WHERE id=?',[source.id]);
  const beforeUser=get('SELECT * FROM users WHERE id=?',[owner.user.id]);
  const beforeUsers=get('SELECT COUNT(*) AS total FROM users').total;
  run("UPDATE pipelines SET name='Private tenant pipeline name' WHERE company_id=1 AND kind='sales'");
  run("INSERT INTO company_agent_config(company_id,company_name,tone,objective,enabled) VALUES(?,'Source account','Private source tone','Private source objective',1)",[source.id]);
  const sourcePerson=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(?,'Private source person','source-person')",[source.id]).lastInsertRowid);
  run("INSERT INTO knowledge_documents(company_id,title,content) VALUES(?,'Private source knowledge','Never copy source knowledge')",[source.id]);
  const started=Date.now(),result=create(owner,{name:'New independent account',creation_request_id:'organization-clean-001'}),created=result.company;
  assert.equal(result.created,true);assert.notEqual(created.id,source.id);assert.equal(created.membership_role,'owner');assert.equal(created.status,'trial');assert.equal(created.plan,'business');assert.equal(created.max_users,10);
  assert.ok(Date.parse(created.trial_ends_at)>=started+14*86_400_000);assert.ok(Date.parse(created.trial_ends_at)<=Date.now()+14*86_400_000);
  assert.equal(created.access_url,'https://atenva.test/new-independent-account');assert.equal(created.primary_color,'#103923');
  assert.deepEqual(get('SELECT * FROM users WHERE id=?',[owner.user.id]),beforeUser);assert.equal(get('SELECT COUNT(*) AS total FROM users').total,beforeUsers);assert.deepEqual(get('SELECT * FROM company_profiles WHERE id=?',[source.id]),beforeSource);
  assert.deepEqual(all('SELECT user_id,role,is_active,invited_by FROM user_company_memberships WHERE company_id=?',[created.id]).map(row=>({...row})),[{user_id:owner.user.id,role:'owner',is_active:1,invited_by:owner.user.id}]);
  assert.equal(get('SELECT created_by FROM company_profiles WHERE id=?',[created.id]).created_by,owner.user.id);
  assert.deepEqual(all('SELECT name FROM pipelines WHERE company_id=? ORDER BY is_default DESC,id',[created.id]).map(row=>row.name),['Vendas','Clientes']);
  const agentConfig=get('SELECT enabled,tone,objective,company_name FROM company_agent_config WHERE company_id=?',[created.id]);assert.equal(agentConfig.enabled,0);assert.equal(agentConfig.tone,'claro, acolhedor e objetivo');assert.equal(agentConfig.objective,'qualificar leads e agendar demonstrações');assert.equal(agentConfig.company_name,created.name);
  const qualification=get('SELECT * FROM company_qualification_config WHERE company_id=?',[created.id]);assert.equal(qualification.mql_min_score,55);assert.equal(qualification.sql_min_score,80);
  for(const stageId of [qualification.mql_stage_id,qualification.sql_stage_id])assert.equal(get('SELECT company_id FROM pipeline_stages WHERE id=?',[stageId]).company_id,created.id);
  for(const table of ['contacts','organizations','knowledge_documents','user_invitations','agent_channel_configs','instagram_connections'])assert.equal(get(`SELECT COUNT(*) AS total FROM ${table} WHERE company_id=?`,[created.id]).total,0,table);
  assert.equal(get('SELECT 1 FROM settings WHERE key=?',['whatsapp-number-routing:'+created.id]),undefined);
  assert.equal(get('SELECT company_id FROM contacts WHERE id=?',[sourcePerson]).company_id,source.id);
  assert.ok(get('SELECT COUNT(*) AS total FROM company_lead_sources WHERE company_id=?',[created.id]).total>0);assert.ok(get('SELECT COUNT(*) AS total FROM company_loss_reasons WHERE company_id=?',[created.id]).total>0);
  assert.equal('password_hash' in created,false);assert.equal('source_company_id' in created,false);assert.equal('created_by' in created,false);
});

test('fresh organization owner and admin membership authorize creation without trusting public role claims',()=>{
  const nonPrivilegedClaims={user:{...accountAdmin.user,role:'agent',companyRole:'agent',isMaster:false,isPlatformAdmin:false,permissions:{}}};
  assert.equal(canCreateCompanyOrganization(nonPrivilegedClaims),true);
  const result=create(nonPrivilegedClaims,{name:'Account administrator child',creation_request_id:'organization-admin-001'});assert.equal(result.company.membership_role,'owner');
  for(const role of ['manager','agent']){
    const actor=person(source,role);assert.equal(canCreateCompanyOrganization(actor),false);const before=counts();assert.throws(()=>create(actor,{name:'Forbidden',creation_request_id:'organization-role-'+role}),{statusCode:403});assert.deepEqual(counts(),before);
  }
  const support=person(source,'owner',{membership:false,master:true});assert.equal(canCreateCompanyOrganization(support),false);assert.throws(()=>create(support,{name:'Forbidden platform bypass'}),{statusCode:403});
});

test('only name and attempt identifier are accepted; body cannot choose identity, source, privilege or billing',()=>{
  const before=counts();
  for(const extra of ['company_id','companyId','user_id','created_by','admin_email','password','role','is_master','status','plan','max_users','trial_ends_at','slug'])assert.throws(()=>create(owner,{name:'Rejected fields',creation_request_id:'organization-fields-001',[extra]:'forged'}),{statusCode:400},extra);
  for(const body of [null,[],{}, {name:42},{name:'A'},{name:'A'.repeat(121)},{name:'Invalid\u0000name'},{name:'Valid',creation_request_id:'short'}])assert.throws(()=>create(owner,body),{statusCode:400});
  assert.deepEqual(counts(),before);
});

test('idempotent retries return the same owner link while source scoping prevents cross-account replay',()=>{
  const body={name:'Retry account',creation_request_id:'organization-replay-001'},before=counts();
  const first=create(owner,body),again=create(owner,body,{accessUrl:company=>'https://another-allowed-host.test/'+company.slug});
  assert.equal(first.company.id,again.company.id);assert.equal(again.company.access_url,'https://another-allowed-host.test/retry-account');assert.equal(counts().company_profiles,before.company_profiles+1);assert.equal(counts().company_creation_receipts,before.company_creation_receipts+1);
  assert.throws(()=>create(owner,{...body,name:'Different operation'}),{statusCode:409});
  const otherSource=company('Another administered source');run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'admin',1)",[otherSource.id,owner.user.id]);
  const other=create({user:{...owner.user,companyId:otherSource.id}},body);assert.notEqual(other.company.id,first.company.id);
  const receipt=get('SELECT response FROM company_creation_receipts WHERE user_id=? AND route=? AND request_key=?',[owner.user.id,'/api/company/organizations:'+source.id,body.creation_request_id]);assert.equal(receipt.response.includes('Retry account'),false);
});

test('stale active/admin DTOs, missing membership and foreign/private tenant context are rejected before receipt replay',()=>{
  const local=company('Revocation source'),actor=person(local),body={name:'Revocable child',creation_request_id:'organization-revocation-001'};create(actor,body);
  const updates=[
    ["UPDATE user_company_memberships SET role='manager' WHERE company_id=? AND user_id=?",[local.id,actor.user.id],"UPDATE user_company_memberships SET role='owner' WHERE company_id=? AND user_id=?"],
    ['UPDATE user_company_memberships SET is_active=0 WHERE company_id=? AND user_id=?',[local.id,actor.user.id],'UPDATE user_company_memberships SET is_active=1 WHERE company_id=? AND user_id=?'],
    ['UPDATE users SET is_active=0 WHERE id=?',[actor.user.id],'UPDATE users SET is_active=1 WHERE id=?'],
    ["UPDATE company_profiles SET status='suspended' WHERE id=?",[local.id],"UPDATE company_profiles SET status='active' WHERE id=?"],
    ["UPDATE company_profiles SET status='trial',trial_ends_at='2000-01-01' WHERE id=?",[local.id],"UPDATE company_profiles SET status='active',trial_ends_at=NULL WHERE id=?"],
    ["UPDATE company_profiles SET deleted_at='2026-01-01' WHERE id=?",[local.id],'UPDATE company_profiles SET deleted_at=NULL WHERE id=?']
  ];
  for(const [disable,params,restore] of updates){run(disable,params);const before=counts();try{assert.equal(canCreateCompanyOrganization(actor),false);assert.throws(()=>create(actor,body),{statusCode:403});assert.deepEqual(counts(),before);}finally{run(restore,params);}}
  const foreign=company('Foreign organization');assert.throws(()=>create({user:{...actor.user,companyId:foreign.id}},body),{statusCode:403});
  run('UPDATE company_profiles SET slug=? WHERE id=?',[privateCompanySlug,foreign.id]);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'owner',1)",[foreign.id,actor.user.id]);
  assert.throws(()=>create({user:{...actor.user,companyId:foreign.id}},body),{statusCode:403});run('UPDATE company_profiles SET slug=? WHERE id=?',['private-source-removed-'+foreign.id,foreign.id]);
  for(const user of [{...actor.user,id:true},{...actor.user,companyId:true},{...actor.user,id:'1 OR 1=1'},{...actor.user,companyId:null}])assert.throws(()=>create({user},body),{statusCode:403});
});

test('retries never restore removed access or expose a deleted/inactive created organization',()=>{
  const body={name:'Target replay guard',creation_request_id:'organization-target-001'},created=create(owner,body).company;
  run('UPDATE user_company_memberships SET is_active=0 WHERE company_id=? AND user_id=?',[created.id,owner.user.id]);const before=counts();
  assert.throws(()=>create(owner,body),{statusCode:409});assert.deepEqual(counts(),before);assert.equal(get('SELECT is_active FROM user_company_memberships WHERE company_id=? AND user_id=?',[created.id,owner.user.id]).is_active,0);
  run('UPDATE user_company_memberships SET is_active=1 WHERE company_id=? AND user_id=?',[created.id,owner.user.id]);
  for(const change of ["status='cancelled'","status='trial',trial_ends_at='2000-01-01'","deleted_at='2026-01-01'"]){
    run('UPDATE company_profiles SET '+change+' WHERE id=?',[created.id]);assert.throws(()=>create(owner,body),{statusCode:409});run("UPDATE company_profiles SET status='trial',trial_ends_at=?,deleted_at=NULL WHERE id=?",[created.trial_ends_at,created.id]);
  }
  run("UPDATE user_company_memberships SET role='manager' WHERE company_id=? AND user_id=?",[created.id,owner.user.id]);assert.throws(()=>create(owner,body),{statusCode:409});
});

test('an initializer failure rolls back the company, membership, defaults, audit and receipt together',()=>{
  const before=counts(),body={name:'Atomic initializer rollback',creation_request_id:'organization-rollback-001'};
  db.exec("CREATE TRIGGER organization_init_failure BEFORE INSERT ON company_agent_config BEGIN SELECT RAISE(ABORT,'SYNTHETIC_ORGANIZATION_INIT_FAILURE'); END");
  try{assert.throws(()=>create(owner,body),/SYNTHETIC_ORGANIZATION_INIT_FAILURE/);assert.deepEqual(counts(),before);}finally{db.exec('DROP TRIGGER organization_init_failure');}
  assert.throws(()=>create(owner,body,{accessUrl:()=>{throw Error('SYNTHETIC_RESULT_FAILURE_AFTER_RECEIPT');}}),/SYNTHETIC_RESULT_FAILURE_AFTER_RECEIPT/);assert.deepEqual(counts(),before);
  const created=create(owner,body);assert.equal(counts().company_profiles,before.company_profiles+1);assert.equal(created.company.membership_role,'owner');
});

test('the special private workspace slug cannot be claimed on an installation without that tenant',()=>{
  assert.equal(get('SELECT 1 FROM company_profiles WHERE slug=?',[privateCompanySlug]),undefined);
  const result=create(owner,{name:'Padock Camiseteria',creation_request_id:'organization-private-slug-001'});
  assert.equal(result.company.slug,'padock-camiseteria-cliente');assert.equal(result.company.membership_role,'owner');
});
