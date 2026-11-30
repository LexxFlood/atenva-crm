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
function tenant(){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Report owner fixture',?,'active')",['report-owner-'+ ++serial]).lastInsertRowid);ensureCompanyPipelines(company);
 const stage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='sales' ORDER BY s.local_position,s.id LIMIT 1",[company]).id;
 return {company,stage,report(owner){const url=new URL('https://fixture.test/api/insights/dashboard?start=2026-11-01&end=2026-11-30');if(owner!==undefined)url.searchParams.set('owner',owner);return insightsDashboard(company,url);}};
}
function member(f,{name='Report seller',active=1,membershipActive=1,platform=0}={}){
 const user=Number(run("INSERT INTO users(name,email,role,is_active,is_master) VALUES(?,?,'agent',?,?)",[name,'report-owner-'+ ++serial+'@fixture.test',active,platform]).lastInsertRowid);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',?)",[f.company,user,membershipActive]);return user;
}
function sale(f,owner,value=10000){
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(?,'Report buyer',?,'lead')",[f.company,'report-owner:'+ ++serial]).lastInsertRowid);
 run("INSERT INTO deals(contact_id,stage_id,owner_id,title,status,value_cents,currency,created_at,closed_at) VALUES(?,?,?,'Report sale','won',?,'BRL','2026-11-01T12:00:00Z','2026-11-20T12:00:00Z')",[contact,f.stage,owner,value]);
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

test('a platform administrator with explicit active membership appears in the organization owner filter',()=>{
 const f=tenant(),foreign=tenant(),linked=member(f,{name:'Linked platform seller',platform:1}),unlinked=member(foreign,{name:'Other platform seller',platform:1});sale(f,linked,25000);
 const report=f.report();assert.deepEqual(report.members.find(person=>person.id===linked),{id:linked,name:'Linked platform seller'});assert.ok(!report.members.some(person=>person.id===unlinked));
 const filtered=f.report(linked);assert.equal(filtered.range.owner,linked);assert.equal(filtered.closed.revenue,25000);assert.equal(filtered.team[0].name,'Linked platform seller');assert.throws(()=>f.report(unlinked),error=>error.statusCode===400);
});
