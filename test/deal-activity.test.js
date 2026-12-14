import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const dir=mkdtempSync(join(tmpdir(),'atenva-deal-timeline-'));
process.env.DATABASE_PATH=join(dir,'fixture.sqlite');for(const key of ['SUPABASE_SNAPSHOT_URL','ORACLE_SNAPSHOT_URL'])delete process.env[key];
const {db,run,get,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {dealActivity}=await import('../src/deal-activity.js');
after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
let serial=0;
function fixture(){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Timeline',?,'active')",['timeline-'+ ++serial]).lastInsertRowid);ensureCompanyPipelines(company);
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(?,'Pessoa',?)",[company,'timeline-phone-'+serial]).lastInsertRowid);
 const stage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='sales' ORDER BY s.local_position LIMIT 1",[company]).id;
 const id=Number(run("INSERT INTO deals(contact_id,stage_id,title,created_at) VALUES(?,?,'Negócio','2026-11-01T12:00:00Z')",[contact,stage]).lastInsertRowid),uuid=get('SELECT workflow_uuid FROM deals WHERE id=?',[id]).workflow_uuid;
 return {company,contact,stage,id,uuid,read:input=>dealActivity(company,id,{expected_deal_uuid:uuid,...input})};
}
const activity=(f,text,{metadata={company_id:f.company,deal_uuid:f.uuid},date='2026-11-02T12:00:00Z',contact=f.contact,actor=null}={})=>run("INSERT INTO activities(contact_id,deal_id,actor_type,actor_id,action,description,metadata,created_at) VALUES(?,?,'human',?,'deal_updated',?,?,?)",[contact,f.id,actor,text,JSON.stringify(metadata),date]);

test('timeline keeps one permanent business identity and accepts only verifiable same-contact legacy history',()=>{
 const f=fixture(),foreign=fixture();activity(f,'Alteração correta');activity(f,'Legado correto',{metadata:{}});activity(f,'UUID antigo',{metadata:{company_id:f.company,deal_uuid:'recycled-old-business'}});activity(f,'Outra organização',{metadata:{company_id:foreign.company,deal_uuid:f.uuid}});activity(f,'Outro contato',{contact:foreign.contact});activity(f,'Anterior à criação',{metadata:{},date:'2026-10-30T12:00:00Z'});
 const foreignUser=Number(run("INSERT INTO users(name,email,role) VALUES('Nome privado externo',?,'agent')",['timeline-user-'+serial+'@example.test']).lastInsertRowid);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',1)",[foreign.company,foreignUser]);activity(f,'Autor externo não vaza',{actor:foreignUser});
 const result=f.read(),json=JSON.stringify(result);assert.match(json,/Alteração correta/);assert.match(json,/Legado correto/);assert.match(json,/Autor externo não vaza/);assert.doesNotMatch(json,/UUID antigo|Outra organização|Outro contato|Anterior à criação|Nome privado externo/);assert.equal(result.deal_uuid,f.uuid);
 assert.throws(()=>f.read({expected_deal_uuid:foreign.uuid}),error=>error.statusCode===409);assert.throws(()=>dealActivity(foreign.company,f.id,{expected_deal_uuid:f.uuid}),error=>error.statusCode===404);
});

test('timeline merges task facts and note edit/delete audits without exposing raw private metadata',()=>{
 const f=fixture();
 run("INSERT INTO tasks(company_id,contact_id,deal_id,title,status,created_at,completed_at) VALUES(?,?,?,'Reunião combinada','completed','2026-11-03T10:00:00Z','2026-11-04T11:00:00Z')",[f.company,f.contact,f.id]);
 run("INSERT INTO security_events(event_type,details,created_at) VALUES('deal_note_deleted',?,'2026-11-05T12:00:00Z')",[JSON.stringify({company_id:f.company,deal_id:f.id,deal_uuid:f.uuid,note_id:23,secret:'PRIVATE_RAW_AUDIT'})]);
 const result=f.read(),titles=result.entries.map(entry=>entry.title);assert.ok(titles.includes('Tarefa criada'));assert.ok(titles.includes('Tarefa concluída'));assert.ok(titles.includes('Anotação excluída'));assert.match(JSON.stringify(result),/Reunião combinada/);assert.doesNotMatch(JSON.stringify(result),/PRIVATE_RAW_AUDIT/);
});

test('stable cursors return every activity once even when many sources share a timestamp',()=>{
 const f=fixture();for(let i=0;i<55;i++)activity(f,'Evento '+i);
 const seen=[],ids=new Set();let before=null;
 do{const page=f.read({limit:7,...(before?{before}:{})});for(const entry of page.entries){assert.ok(!ids.has(entry.id));ids.add(entry.id);seen.push(entry);}before=page.has_more?page.next_before:null;}while(before);
 assert.equal(seen.filter(entry=>/^Evento /.test(entry.description)).length,55);
 const foreign=fixture(),first=f.read({limit:2});assert.throws(()=>foreign.read({before:first.next_before}),error=>error.statusCode===400);assert.throws(()=>f.read({before:'not-a-cursor'}),error=>error.statusCode===400);
});

test('physical deletion and recycled numeric ids cannot resurrect another business history',()=>{
 const f=fixture();activity(f,'Histórico antigo exclusivo');run('DELETE FROM deals WHERE id=?',[f.id]);
 run("INSERT INTO deals(id,contact_id,stage_id,title,created_at) VALUES(?,?,?,'Novo negócio','2026-11-10T12:00:00Z')",[f.id,f.contact,f.stage]);const next=get('SELECT workflow_uuid FROM deals WHERE id=?',[f.id]).workflow_uuid;assert.notEqual(next,f.uuid);
 const result=dealActivity(f.company,f.id,{expected_deal_uuid:next});assert.doesNotMatch(JSON.stringify(result),/Histórico antigo exclusivo/);assert.ok(result.entries.every(entry=>!entry.description?.includes('Histórico antigo exclusivo')));assert.throws(()=>f.read(),error=>error.statusCode===409);
});
