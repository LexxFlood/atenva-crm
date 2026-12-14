import test,{after} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const folder=mkdtempSync(join(tmpdir(),'contacts-page-'));process.env.DATABASE_PATH=join(folder,'db.sqlite');for(const k of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[k];
const {run,get,all,db,ensureCompanyPipelines}=await import('../src/db.js');const {seed}=await import('../src/seed.js');seed();const {contactBrowser,contactRecord}=await import('../src/record-browser.js');
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
const tenant=Number(run("INSERT INTO company_profiles(name,slug) VALUES('Pagination','pagination-perf')").lastInsertRowid),foreign=Number(run("INSERT INTO company_profiles(name,slug) VALUES('Other','pagination-other')").lastInsertRowid);ensureCompanyPipelines(tenant);
const stages=all('SELECT id,pipeline_id,COALESCE(display_name,name) AS name FROM pipeline_stages WHERE company_id=? ORDER BY id',[tenant]);assert.ok(stages.length>=2);
const organization=Number(run('INSERT INTO organizations(company_id,name) VALUES(?,?)',[tenant,'Empresa Needle%_']).lastInsertRowid),ids=[];
for(let i=0;i<126;i++){
 const id=Number(run('INSERT INTO contacts(company_id,name,phone,company,organization_id,source,lifecycle,qualification,updated_at,notes) VALUES(?,?,?,?,?,?,?,?,?,?)',[tenant,`Contact ${i}`,`+550044${i}`,'Legacy company',i%3===0?organization:null,['whatsapp','google_ads','unknown'][i%3],i%4?'lead':'customer',i%2?'mql':'lead',`2026-11-${String(i%9+1).padStart(2,'0')} 10:00:00`,'Large notes '.repeat(40)]).lastInsertRowid);ids.push(id);
 for(const tag of ['One','Two'])run('INSERT INTO contact_tags(contact_id,tag) VALUES(?,?)',[id,tag]);
 if(i%2===0){const eligible=all("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE s.company_id=? AND p.kind "+(i%4?"<>'customers'":"='customers'")+" ORDER BY s.id LIMIT ?",[tenant,i%4?2:1]);for(const stage of eligible)run('INSERT INTO deals(contact_id,stage_id,title,status,commercial_excluded) VALUES(?,?,?,?,?)',[id,stage.id,'Historical deal','open',i%4?0:1]);}
}
run('INSERT INTO contacts(company_id,name,phone) VALUES(?,?,?)',[foreign,'Contact hidden','+550044foreign']);
assert.equal(get("SELECT COUNT(*) AS n FROM approved_deals d JOIN contacts c ON c.id=d.contact_id WHERE c.company_id=? AND COALESCE(c.commercial_type,c.lifecycle)='customer'",[tenant]).n,0);
const records=ids.map(id=>JSON.parse(JSON.stringify(contactRecord(tenant,id)))).sort((a,b)=>b.updated_at.localeCompare(a.updated_at)||b.id-a.id);
test('id-first pagination preserves complete records, latest-deal filters, linked organizations and ordering',()=>{
 const cases=[{}, {page:2},{page:999},{q:'contact 1'},{q:'needle%_',scope:'company'},{company:organization},{pipeline:stages[1].pipeline_id},{stage:stages[1].name},{stage:'No stage'},{acquisition:'WhatsApp'},{qualification:'mql',lifecycle:'lead'},{q:'contact',pipeline:stages[1].pipeline_id,page:2}];
 for(const filter of cases){let expected=records.filter(row=>{
  if(filter.q&&!((filter.scope==='company'?row.company:row.name+' '+(row.company||'')).toLowerCase().includes(filter.q)))return false;
  return [['company','organization_id'],['pipeline','pipeline_id'],['stage','stage_name'],['acquisition','acquisition_channel'],['qualification','qualification'],['lifecycle','lifecycle']].every(([key,column])=>filter[key]===undefined||String(row[column])===String(filter[key]));
 });const result=contactBrowser(tenant,new URL('http://fixture/?'+new URLSearchParams(filter))),pages=Math.max(1,Math.ceil(expected.length/50)),page=Math.min(filter.page||1,pages);assert.equal(result.total,126);assert.equal(result.matched,expected.length);assert.equal(result.page,page);assert.deepEqual(JSON.parse(JSON.stringify(result.items)),expected.slice((page-1)*50,page*50).map(({deal_count,conversation_id,...record})=>record),JSON.stringify(filter));}
});
test('unfiltered contact ids use the company/order index without a temporary sort',()=>{
 const plan=all('EXPLAIN QUERY PLAN SELECT id FROM contacts WHERE company_id=? ORDER BY updated_at DESC,id DESC LIMIT 50',[tenant]).map(row=>row.detail).join('\n');assert.match(plan,/idx_contacts_company_updated/);assert.doesNotMatch(plan,/TEMP B-TREE/);
});

test('campaign audience returns the same scoped recipients without unrelated contact data',async t=>{
 const {routeApi}=await import('../src/api.js');
 const context={user:{id:1,role:'admin',companyRole:'owner',companyId:tenant,isMaster:true}};
 const read=path=>routeApi({method:'GET'},null,new URL(path,'http://fixture'),{},context);
 const full=await read('/api/contacts');
 const audience=await read('/api/contacts?fields=campaign-audience');
 assert.equal(audience.length,ids.length);
 const expected=new Map(full.map(({id,name,phone,tags,stage_name})=>[id,{id,name,phone,tags,stage_name}]));
 for(const row of audience)assert.deepEqual({...row},expected.get(row.id));
 const fullBytes=Buffer.byteLength(JSON.stringify(full));
 const audienceBytes=Buffer.byteLength(JSON.stringify(audience));
 assert.ok(audienceBytes<fullBytes/4);
 t.diagnostic(JSON.stringify({contacts:audience.length,fullBytes,audienceBytes}));
});
