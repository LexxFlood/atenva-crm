import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const folder=mkdtempSync(join(tmpdir(),'atenva-intelligence-status-'));
process.env.DATABASE_PATH=join(folder,'fixture.db');for(const key of Object.keys(process.env))if(key.startsWith('ORACLE_')||key.startsWith('SUPABASE_')||key.startsWith('SNAPSHOT_')||key.startsWith('AI_')||key==='VERCEL_OIDC_TOKEN')delete process.env[key];
const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Runtime status must not contact providers');};
const {db,run,get,all}=await import('../src/db.js');const {seed}=await import('../src/seed.js');seed();
const {platformIntelligenceRuntime}=await import('../src/intelligence-status.js');
after(()=>{globalThis.fetch=originalFetch;db.close();rmSync(folder,{recursive:true,force:true});});
const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Status owner','status-owner','active')").lastInsertRowid),foreign=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Foreign status','status-foreign','active')").lastInsertRowid);
const put=(key,value)=>run('INSERT INTO settings(key,value) VALUES(?,?)',[key,JSON.stringify(value)]);

test('all four operational status reads leave configuration and queues byte-for-byte unchanged',()=>{
 const before=all('SELECT * FROM settings ORDER BY key'),changes=get('SELECT total_changes() AS n').n,result=platformIntelligenceRuntime(company);
 assert.deepEqual(Object.keys(result),['conversation_summary','channel_attribution','automatic_advancement','qualification']);assert.equal(result.conversation_summary.status,'unavailable');assert.equal(result.channel_attribution.status,'disabled');
 assert.deepEqual(all('SELECT * FROM settings ORDER BY key'),before);assert.equal(get('SELECT total_changes() AS n').n,changes);assert.equal(get('SELECT * FROM company_qualification_config WHERE company_id=?',[company]),undefined);assert.equal(get('SELECT * FROM company_agent_config WHERE company_id=?',[company]),undefined);
});

test('foreign queues and sensitive job payloads never appear in another organization operational DTO',()=>{
 put(`conversation-summary-job:v1:${foreign}:999`,{status:'completed',last_completed_at:'2099-01-01T10:00:00Z',error:'Foreign private message',conversation_id:999,provider_key:'secret-provider-key'});
 put(`conversation-summary-job:v1:${company}:7`,{status:'queued',company_id:company,error:'Own private message',conversation_id:7,provider_key:'own-provider-key'});
 const before=get('SELECT total_changes() AS n').n,result=platformIntelligenceRuntime(company);assert.equal(result.conversation_summary.pending_count,1);assert.equal(result.conversation_summary.last_completed_at,null);assert.doesNotMatch(JSON.stringify(result),/private|provider-key|2099|999|conversation_id/);assert.equal(get('SELECT total_changes() AS n').n,before);
 assert.equal(platformIntelligenceRuntime(foreign).conversation_summary.last_completed_at,'2099-01-01T10:00:00Z');
 assert.throws(()=>platformIntelligenceRuntime(-1),error=>error.statusCode===404);assert.throws(()=>platformIntelligenceRuntime(99999999),error=>error.statusCode===404);
});
