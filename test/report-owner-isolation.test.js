import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const directory=mkdtempSync(join(tmpdir(),'atenva-report-owners-'));
for(const name of Object.keys(process.env))if(/^(?:ORACLE_|SUPABASE_|SNAPSHOT_|AI_|OPENAI_|VERCEL_)/.test(name)||name==='ATENVA_SNAPSHOT_PROVIDER')delete process.env[name];
Object.assign(process.env,{DATABASE_PATH:join(directory,'crm.sqlite'),NODE_ENV:'test',WHATSAPP_SIMULATE:'true'});
const {db,get,run,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {insightsDashboard}=await import('../src/insights-dashboard.js');
after(()=>{db.close();rmSync(directory,{recursive:true,force:true});});
let serial=0;
function tenant(existingCompany=null){
 const company=existingCompany||Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Report owner fixture',?,'active')",['report-owner-'+ ++serial]).lastInsertRowid);ensureCompanyPipelines(company);
 const stage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='sales' ORDER BY s.local_position,s.id LIMIT 1",[company]).id;
 return {company,stage,report(owner){const url=new URL('https://fixture.test/api/insights/dashboard?start=2026-11-01&end=2026-11-30');if(owner!==undefined)url.searchParams.set('owner',owner);return insightsDashboard(company,url);}};
}
function member(f,{name='Report seller',active=1,membershipActive=1,platform=0}={}){
 const user=Number(run("INSERT INTO users(name,email,role,is_active,is_master) VALUES(?,?,'agent',?,?)",[name,'report-owner-'+ ++serial+'@fixture.test',active,platform]).lastInsertRowid);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',?)",[f.company,user,membershipActive]);return user;
}
function sale(f,owner,value=10000){
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(?,'Report buyer',?,'lead')",[f.company,'report-owner:'+ ++serial]).lastInsertRowid);
 return Number(run("INSERT INTO deals(contact_id,stage_id,owner_id,title,status,value_cents,currency,created_at,closed_at) VALUES(?,?,?,'Report sale','won',?,'BRL','2026-11-01T12:00:00Z','2026-11-20T12:00:00Z')",[contact,f.stage,owner,value]).lastInsertRowid);
}

test('a legacy foreign owner cannot reveal another organization user name through seller results',()=>{
 const f=tenant(),foreign=tenant(),secret='Foreign private seller '+ ++serial,outsider=member(foreign,{name:secret});sale(f,outsider);
 const report=f.report();assert.equal(report.closed.revenue,10000);assert.equal(report.team.length,1);assert.equal(report.team[0].name,'Responsável anterior');assert.equal(report.team[0].revenue,10000);
 assert.ok(!JSON.stringify(report).includes(secret));assert.ok(!report.members.some(person=>person.id===outsider));assert.throws(()=>f.report(outsider),error=>error.statusCode===400);
});

test('inactive users and inactive organization memberships retain seller names in historical results',()=>{
 const f=tenant(),inactiveUser=member(f,{name:'Historical inactive seller',active:0}),inactiveMembership=member(f,{name:'Historical inactive membership',membershipActive:0});sale(f,inactiveUser,10000);sale(f,inactiveMembership,20000);
 const report=f.report();assert.equal(report.closed.revenue,30000);assert.equal(report.team.find(person=>person.owner_id===inactiveUser).name,'Historical inactive seller');assert.equal(report.team.find(person=>person.owner_id===inactiveMembership).name,'Historical inactive membership');
 assert.ok(!report.members.some(person=>[inactiveUser,inactiveMembership].includes(person.id)));for(const owner of [inactiveUser,inactiveMembership])assert.throws(()=>f.report(owner),error=>error.statusCode===400);
});

test('a linked platform administrator is excluded from selectable organization report owners while historical sales stay intact',()=>{
 const f=tenant(),foreign=tenant(),linked=member(f,{name:'Linked platform seller',platform:1}),unlinked=member(foreign,{name:'Other platform seller',platform:1}),deal=sale(f,linked,25000),before=get('SELECT owner_id,title,status,value_cents,created_at,closed_at FROM deals WHERE id=?',[deal]);
 const report=f.report();assert.ok(!report.members.some(person=>[linked,unlinked].includes(person.id)));assert.equal(report.closed.revenue,25000);assert.equal(report.team.find(person=>person.owner_id===linked).name,'Linked platform seller');assert.equal(report.team.find(person=>person.owner_id===linked).revenue,25000);
 for(const owner of [linked,unlinked])assert.throws(()=>f.report(owner),error=>error.statusCode===400);assert.deepEqual(get('SELECT owner_id,title,status,value_cents,created_at,closed_at FROM deals WHERE id=?',[deal]),before);
});

test('the configured platform owner is selectable only in Mais Tração with an active explicit membership',()=>{
 const previous=process.env.PLATFORM_PRIMARY_ADMIN_EMAIL;process.env.PLATFORM_PRIMARY_ADMIN_EMAIL='protected-report-owner@fixture.test';
 try{
  const canonical=get("SELECT id FROM company_profiles WHERE slug='mais-tracao'"),f=tenant(canonical?.id),foreign=tenant();if(!canonical)run("UPDATE company_profiles SET slug='mais-tracao' WHERE id=?",[f.company]);const primary=member(f,{name:'Protected operational owner',platform:1}),otherStaff=member(f,{name:'Other linked platform staff',platform:1});run('UPDATE users SET email=? WHERE id=?',[process.env.PLATFORM_PRIMARY_ADMIN_EMAIL,primary]);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'admin',1)",[foreign.company,primary]);const deal=sale(f,primary,45000),before=get('SELECT * FROM deals WHERE id=?',[deal]);
  assert.deepEqual(f.report().members.find(person=>person.id===primary),{id:primary,name:'Protected operational owner'});assert.ok(!f.report().members.some(person=>person.id===otherStaff));const filtered=f.report(primary);assert.equal(filtered.range.owner,primary);assert.equal(filtered.closed.revenue,45000);assert.equal(filtered.team[0].name,'Protected operational owner');assert.throws(()=>foreign.report(primary),error=>error.statusCode===400);
  run('UPDATE user_company_memberships SET is_active=0 WHERE company_id=? AND user_id=?',[f.company,primary]);assert.ok(!f.report().members.some(person=>person.id===primary));assert.throws(()=>f.report(primary),error=>error.statusCode===400);assert.equal(f.report().closed.revenue,45000);assert.deepEqual(get('SELECT * FROM deals WHERE id=?',[deal]),before);
 }finally{if(previous===undefined)delete process.env.PLATFORM_PRIMARY_ADMIN_EMAIL;else process.env.PLATFORM_PRIMARY_ADMIN_EMAIL=previous;}
});
