import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash,createCipheriv,randomBytes} from 'node:crypto';

const directory=mkdtempSync(join(tmpdir(),'atenva-deal-email-history-'));
for(const key of Object.keys(process.env))if(key.startsWith('ORACLE_')||key.startsWith('SUPABASE_')||key.startsWith('SNAPSHOT_')||key==='ATENVA_SNAPSHOT_PROVIDER')delete process.env[key];
process.env.DATABASE_PATH=join(directory,'fixture.db');process.env.INTEGRATION_ENCRYPTION_KEY='deal-email-history-fixture-only';
const {db,run,get,all,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
const realFetch=globalThis.fetch;let mode='sent',calls=[];
globalThis.fetch=async(input,options={})=>{const url=new URL(input);assert.equal(url.origin,'https://gmail.googleapis.com','only the synthetic Gmail provider may be called');calls.push({url:url.href,body:JSON.parse(options.body)});if(mode==='fail')return Response.json({error:{message:'Synthetic rejection'}},{status:400});if(mode==='unconfirmed')return Response.json({});return Response.json(url.pathname.endsWith('/drafts')?{id:'fixture-draft',message:{id:'fixture-message'}}:{id:'fixture-sent',threadId:'fixture-thread'});};
after(()=>{globalThis.fetch=realFetch;db.close();rmSync(directory,{recursive:true,force:true});});
let serial=0;
function fixture(){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Deal mail',?,'active')",[`deal-mail-${++serial}`]).lastInsertRowid);ensureCompanyPipelines(company);
 const owner=Number(run("INSERT INTO users(name,email,role,is_active,active_company_id) VALUES('Scoped mail operator',?,'admin',1,?)",[`mail-operator-${serial}@fixture.test`,company]).lastInsertRowid);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'owner',1)",[company,owner]);
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone,email) VALUES(?,'Mail person',?,'person@example.test')",[company,`mail-fixture-${serial}`]).lastInsertRowid),stage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='sales' ORDER BY s.id LIMIT 1",[company]).id;
 const id=Number(run("INSERT INTO deals(contact_id,stage_id,title) VALUES(?,?,'Scoped mail deal')",[contact,stage]).lastInsertRowid),deal=get('SELECT * FROM deals WHERE id=?',[id]),context={user:{id:owner,companyId:company,role:'admin',companyRole:'owner'}};
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY).digest(),iv),encrypted=Buffer.concat([cipher.update(JSON.stringify({access_token:'fixture-only-access',expires_at:Date.now()+3600000})),cipher.final()]),value=['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),encrypted.toString('base64url')].join('.');
 run('INSERT INTO settings(key,value) VALUES(?,?)',[`integration:google-calendar:${company}`,value]);
 return {company,contact,deal,owner,call:(method,path,body={})=>routeApi({method},null,new URL('http://local/api/'+path),body,context)};
}
const mail=f=>({deal_id:f.deal.id,expected_deal_uuid:f.deal.workflow_uuid,to:'person@example.test',subject:'Synthetic proposal',body:'Synthetic content'});
test('confirmed mail and drafts appear in the exact business history with the permanent identity',async()=>{
 const f=fixture();mode='sent';calls=[];
 assert.equal((await f.call('POST','email/send',mail(f))).sent,true);assert.equal((await f.call('POST','email/drafts',mail(f))).draft,true);assert.equal(calls.length,2);
 const history=await f.call('GET',`deals/${f.deal.id}/activity?expected_deal_uuid=${f.deal.workflow_uuid}`);assert.equal(history.deal_uuid,f.deal.workflow_uuid);assert.ok(history.entries.some(row=>row.title==='E-mail enviado'));assert.ok(history.entries.some(row=>row.title==='Rascunho de e-mail salvo'));
 for(const row of all("SELECT metadata FROM activities WHERE deal_id=? AND action IN('email_sent','email_draft_saved')",[f.deal.id])){const metadata=JSON.parse(row.metadata);assert.equal(metadata.deal_uuid,f.deal.workflow_uuid);assert.equal(metadata.company_id,f.company);}
});
test('foreign or stale business identities fail before the provider, and rejected/unconfirmed effects never become successful history',async()=>{
 const f=fixture(),other=fixture();calls=[];
 await assert.rejects(()=>f.call('POST','email/send',{...mail(f),deal_id:other.deal.id,expected_deal_uuid:other.deal.workflow_uuid}),error=>error.statusCode===404);
 await assert.rejects(()=>f.call('POST','email/send',{...mail(f),expected_deal_uuid:'stale-identity'}),error=>error.statusCode===409);assert.equal(calls.length,0);
 for(mode of ['fail','unconfirmed'])await assert.rejects(()=>f.call('POST','email/send',mail(f)),error=>[400,502].includes(error.statusCode));
 assert.equal(get("SELECT COUNT(*) AS n FROM activities WHERE deal_id=? AND action='email_sent'",[f.deal.id]).n,0);
});
test('new generic task activities receive their business UUID without modifying unrelated historical activities',async()=>{
 const f=fixture();run("INSERT INTO activities(contact_id,deal_id,actor_type,action,description) VALUES(?,?,'human','legacy_test','Earlier entry')",[f.contact,f.deal.id]);const previous=get('SELECT MAX(id) id FROM activities').id;
 const result=await f.call('POST','tasks',{title:'Synthetic linked task',contact_id:f.contact,deal_id:f.deal.id,assigned_to:f.owner,type:'followup',priority:'normal',due_at:new Date(Date.now()+3600000).toISOString()});assert.ok(result.id);
 const rows=all('SELECT metadata FROM activities WHERE id>? AND deal_id=?',[previous,f.deal.id]);assert.ok(rows.length);for(const row of rows)assert.equal(JSON.parse(row.metadata).deal_uuid,f.deal.workflow_uuid);
 assert.equal(JSON.parse(get('SELECT metadata FROM activities WHERE id=?',[previous]).metadata).deal_uuid,undefined);
});
