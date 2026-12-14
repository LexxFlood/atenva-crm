import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'atenva-creation-'));process.env.DATABASE_PATH=join(dir,'test.db');process.env.SESSION_SECRET='fixture-creation-secret';
const {db,run,get}=await import('../src/db.js');const {routeApi}=await import('../src/api.js');
const {creationPayload,submitCompanyOnce}=await import('../public/assets/company-creation.js');
const id=Number(run("INSERT INTO users(name,email,role,is_master) VALUES ('Master','master@creation.test','admin',1)").lastInsertRowid);
const context={user:{id,name:'Master',role:'admin',isMaster:true,companyId:1}};
const call=(path,body,ctx=context)=>routeApi({method:'POST',headers:{host:'atenva.test'}},null,new URL('http://atenva.test'+path),body,ctx);
const count=()=>get('SELECT COUNT(*) AS n FROM company_profiles').n;
test('repeated creation returns one company and keeps its memberships and pipelines',async()=>{
 const body={name:'Cliente repetido',creation_request_id:'creation-request-001'};const before=count();const first=await call('/api/companies',body),second=await call('/api/companies',body);assert.equal(first.id,second.id);assert.equal(count(),before+1);assert.equal(get('SELECT COUNT(*) AS n FROM user_company_memberships WHERE company_id=?',[first.id]).n,1);
 await assert.rejects(call('/api/companies',{...body,name:'Outra empresa'}),{statusCode:409});assert.equal(count(),before+1);
});
test('retry after a lost onboarding response preserves the original invite, user and company',async()=>{
 const body={name:'Cadastro com convite',admin_name:'Pessoa',admin_email:'pessoa@creation.test',creation_request_id:'creation-request-002'};const before=count();const [a,b]=await Promise.all([call('/api/clients',body),call('/api/clients',body)]);assert.equal(a.company.id,b.company.id);assert.equal(a.invitation.invite_url,b.invitation.invite_url);assert.equal(count(),before+1);assert.equal(get('SELECT COUNT(*) AS n FROM user_invitations WHERE company_id=?',[a.company.id]).n,1);const stored=get('SELECT response FROM company_creation_receipts WHERE request_key=?',[body.creation_request_id]).response;assert.equal(stored.includes(a.invitation.invite_url),false);
});
test('password onboarding can be retried even though the first attempt already created the administrator',async()=>{
 const body={name:'Cadastro senha',admin_name:'Pessoa',admin_email:'password@creation.test',admin_password:'FixturePassword2026!',creation_request_id:'creation-request-003'};const a=await call('/api/clients',body),b=await call('/api/clients',body);assert.equal(a.company.id,b.company.id);assert.equal(a.administrator.id,b.administrator.id);assert.equal(get('SELECT COUNT(*) AS n FROM users WHERE email=?',[body.admin_email]).n,1);assert.equal(get('SELECT response FROM company_creation_receipts WHERE request_key=?',[body.creation_request_id]).response.includes(body.admin_password),false);
});
test('old clients without attempt IDs are deduplicated during the retry window; explicit new operations remain possible',async()=>{
 const body={name:'Cliente legado'};const a=await call('/api/companies',body),b=await call('/api/companies',body);assert.equal(a.id,b.id);const c=await call('/api/companies',{...body,creation_request_id:'explicit-new-request-001'});assert.notEqual(a.id,c.id);
 run("UPDATE company_creation_receipts SET created_at=datetime('now','-11 minutes') WHERE request_key LIKE 'legacy:%'");const d=await call('/api/companies',body);assert.notEqual(a.id,d.id);
});
test('permission checks run before receipt lookup and failed validation leaves no creation receipt',async()=>{
 await assert.rejects(call('/api/companies',{name:'Cliente repetido',creation_request_id:'creation-request-001'},{user:{...context.user,isMaster:false}}),{statusCode:403});
 const before=count();await assert.rejects(call('/api/clients',{name:'Incompleto',creation_request_id:'creation-request-004'}),{statusCode:400});assert.equal(count(),before);assert.equal(get('SELECT 1 FROM company_creation_receipts WHERE request_key=?',['creation-request-004']),undefined);
});
test('UI prevents concurrent and completed submissions, and keeps the same attempt on retry',async()=>{
 const buttons=[{disabled:false},{disabled:true}],form={dataset:{},querySelectorAll:()=>buttons};let release,calls=0;const task=()=>{calls++;return new Promise(resolve=>release=resolve);};
 const first=submitCompanyOnce(form,task);await submitCompanyOnce(form,task);assert.equal(calls,1);assert.equal(buttons[0].disabled,true);release();await first;await submitCompanyOnce(form,task);assert.equal(calls,1);
 const other={dataset:{},querySelectorAll:()=>buttons};let ids=0;const uuid=()=>`fixture-creation-id-${++ids}`;const a=creationPayload(other,{name:'A'},uuid);await assert.rejects(submitCompanyOnce(other,async()=>{throw Error('Timeout');}));assert.equal(creationPayload(other,{name:'A'},uuid).creation_request_id,a.creation_request_id);assert.notEqual(creationPayload(other,{name:'B'},uuid).creation_request_id,a.creation_request_id);
});
test.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
