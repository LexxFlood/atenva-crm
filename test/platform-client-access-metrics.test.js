import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const directory=mkdtempSync(join(tmpdir(),'platform-client-metrics-'));
for(const key of Object.keys(process.env))if(/^(ORACLE_|SUPABASE_|SNAPSHOT_)/.test(key))delete process.env[key];
Object.assign(process.env,{DATABASE_PATH:join(directory,'fixture.sqlite'),NODE_ENV:'test',WHATSAPP_SIMULATE:'true',PLATFORM_PRIMARY_ADMIN_EMAIL:'owner@client-metrics.fixture.test'});
const {db,get,run}=await import('../src/db.js');
const {platformWorkspace}=await import('../src/platform-workspace.js');
const {platformAdministrationMarkup}=await import('../public/assets/platform-administration-workspace.js');
after(()=>{db.close();rmSync(directory,{recursive:true,force:true});});
const user=(email,{master=false,active=true}={})=>Number(run("INSERT INTO users(name,email,role,is_master,is_active) VALUES(?,?,'admin',?,?)",[email,email,Number(master),Number(active)]).lastInsertRowid);
const company=slug=>Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",[slug,slug]).lastInsertRowid);
const owner=user(process.env.PLATFORM_PRIMARY_ADMIN_EMAIL,{master:true}),clientCompany=company('client-metrics'),secondCompany=company('second-client-metrics');
const context={user:{id:owner,isMaster:true,isPlatformAdmin:true,role:'admin',companyId:null}},read=()=>platformWorkspace(context);

test('active access metrics count client identities once and keep the Atenva team in its separate field',()=>{
 const before=read(),active=user('active-client@client-metrics.fixture.test'),inactive=user('inactive-client@client-metrics.fixture.test',{active:false});
 for(const id of [active,inactive])for(const companyId of [clientCompany,secondCompany])run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',1)",[companyId,id]);
 const support=user('support@client-metrics.fixture.test',{master:true}),disabledSupport=user('disabled-support@client-metrics.fixture.test',{master:true,active:false});
 // A staff member may have client memberships, which must not double-count it.
 for(const id of [owner,support,disabledSupport])run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'owner',1)",[clientCompany,id]);
 const after=read();assert.equal(after.metrics.users,before.metrics.users+2);assert.equal(after.metrics.active_users,before.metrics.active_users+1);assert.equal(after.metrics.staff,before.metrics.staff+2);
 assert.equal(after.users.length,before.users.length+4,'both customer and team rows remain available for administration');
 run('UPDATE users SET is_active=0 WHERE id=?',[support]);assert.equal(read().metrics.active_users,after.metrics.active_users);assert.equal(read().metrics.staff,after.metrics.staff);
 run('UPDATE users SET is_active=0 WHERE id=?',[active]);assert.equal(read().metrics.active_users,after.metrics.active_users-1);
});

test('a disabled dual-access private staff row stays in Equipe Atenva rather than the client access metric',()=>{
 const privateCompany=company('padock-camiseteria'),before=read(),id=user('daniel10fernandess@gmail.com');
 run('UPDATE users SET active_company_id=? WHERE id=?',[privateCompany,id]);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'owner',1)",[privateCompany,id]);run('INSERT INTO settings(key,value) VALUES(?,?)',[`platform-staff-disabled:${id}`,'1']);
 const after=read();assert.equal(after.users.find(row=>row.id===id).is_platform_staff,true);assert.equal(after.metrics.users,before.metrics.users);assert.equal(after.metrics.active_users,before.metrics.active_users);assert.equal(after.metrics.staff,before.metrics.staff+1);
 const markup=platformAdministrationMarkup(after,{escapeHtml:value=>String(value??''),icon:()=>''});assert.match(markup,/Acessos ativos/);assert.match(markup,/acessos de clientes/);assert.match(markup,/Equipe Atenva/);
 assert.equal(get('SELECT is_active FROM users WHERE id=?',[id]).is_active,1);
});
