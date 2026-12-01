import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const directory=mkdtempSync(join(tmpdir(),'atenva-contact-type-flow-'));
for(const name of Object.keys(process.env))if(/^(?:ORACLE_|SUPABASE_|SNAPSHOT_|AI_|OPENAI_|VERCEL_)/.test(name)||name==='ATENVA_SNAPSHOT_PROVIDER')delete process.env[name];
Object.assign(process.env,{DATABASE_PATH:join(directory,'crm.sqlite'),NODE_ENV:'test',WHATSAPP_SIMULATE:'true'});
const {db,get,all,run,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {classifyContact,recordContactSale}=await import('../src/contact-classification.js');
const {editContactTypes}=await import('../src/contact-types.js');
const {pipelineContactFilter,pipelineConversationFilter,pipelineDealFilter}=await import('../src/report-pipeline-scope.js');
const {historicalSalesSql}=await import('../src/contact-reporting-policy.js');
const {qualificationTotals}=await import('../src/qualification.js');
const {contactImportPreview,commitContactImport,exportContacts}=await import('../src/contact-transfer.js');
const {businessImportPreview}=await import('../src/business-import.js');
const {routeApi}=await import('../src/api.js');
after(()=>{db.close();rmSync(directory,{recursive:true,force:true});});
let serial=0;
function tenant(){const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Contact catalog flow',?,'active')",['catalog-flow-'+ ++serial]).lastInsertRowid);ensureCompanyPipelines(company);const stage=get("SELECT s.id,s.pipeline_id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='sales' ORDER BY s.local_position,s.id LIMIT 1",[company]);return {company,stage};}
function contact(f,type=null){const id=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(?,'Flow person',?,?)",[f.company,'catalog-flow:'+ ++serial,type]).lastInsertRowid);const conversation=Number(run('INSERT INTO conversations(contact_id) VALUES(?)',[id]).lastInsertRowid);return {id,conversation};}
test('winning records qualification while retaining the selected Lead and financial-report membership',()=>{
 const f=tenant(),person=contact(f);const deal=Number(run("INSERT INTO deals(contact_id,stage_id,title,value_cents) VALUES(?,?,'Preserved sale',50000)",[person.id,f.stage.id]).lastInsertRowid);
 run("UPDATE deals SET status='won' WHERE id=?",[deal]);recordContactSale(f.company,1,person.id,{sourceDealId:deal});
 assert.deepEqual({...get('SELECT commercial_type,qualification,lifecycle FROM contacts WHERE id=?',[person.id])},{commercial_type:'lead',qualification:'customer',lifecycle:'lead'});
 const sales=()=>Number(get(`SELECT COUNT(*) AS n FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE ct.company_id=? AND ${historicalSalesSql()}`,[f.company]).n);
 assert.equal(sales(),1);assert.equal(qualificationTotals(f.company).customer,1);
 classifyContact(f.company,1,person.id,'customer');assert.equal(sales(),0);assert.equal(qualificationTotals(f.company).customer,0);assert.equal(get('SELECT COUNT(*) AS n FROM deals WHERE contact_id=?',[person.id]).n,1);assert.equal(get('SELECT status,value_cents FROM deals WHERE id=?',[deal]).status,'won');
 classifyContact(f.company,1,person.id,'lead');assert.equal(sales(),1);assert.equal(get('SELECT COUNT(*) AS n FROM approved_deals WHERE id=?',[deal]).n,1);
});
test('all-pipeline and selected-pipeline report helpers exclude every nonlead contact and conversation',()=>{
 const f=tenant(),custom=editContactTypes(db,f.company,'POST',null,{label:'Fornecedor dedicado'}).find(item=>item.label==='Fornecedor dedicado');
 const people=[];for(const type of ['lead','prospect','customer','staff','partner','other',custom.key]){const person=contact(f,'lead'),deal=Number(run("INSERT INTO deals(contact_id,stage_id,title) VALUES(?,?,'Existing opportunity')",[person.id,f.stage.id]).lastInsertRowid);classifyContact(f.company,1,person.id,type);people.push({...person,type,deal});}
 for(const pipeline of [null,f.stage.pipeline_id]){
  assert.deepEqual(all(`SELECT ct.id FROM contacts ct WHERE ${pipelineContactFilter(f.company,pipeline)} ORDER BY id`).map(row=>row.id),[people[0].id]);
  assert.deepEqual(all(`SELECT cv.id FROM conversations cv WHERE ${pipelineConversationFilter(f.company,pipeline)} ORDER BY id`).map(row=>row.id),[people[0].conversation]);
  assert.deepEqual(all(`SELECT d.id FROM deals d WHERE ${pipelineDealFilter(f.company,pipeline)} ORDER BY id`).map(row=>row.id),[people[0].deal]);
 }
 assert.equal(get('SELECT COUNT(*) AS n FROM contacts WHERE company_id=?',[f.company]).n,7);assert.equal(get('SELECT COUNT(*) AS n FROM conversations WHERE contact_id IN(SELECT id FROM contacts WHERE company_id=?)',[f.company]).n,7);assert.equal(get('SELECT COUNT(*) AS n FROM deals WHERE contact_id IN(SELECT id FROM contacts WHERE company_id=?)',[f.company]).n,7);
});
test('imports and exports resolve current organization contact names, including custom names and removals',async()=>{
 const f=tenant(),custom=editContactTypes(db,f.company,'POST',null,{label:'Fornecedor especial'}).find(item=>item.label==='Fornecedor especial');
 editContactTypes(db,f.company,'PATCH',custom.key,{label:'Fornecedor renovado'});
 const input={file_name:'contacts.csv',content_base64:Buffer.from('Nome,Telefone,Tipo de contato\nFornecedor importado,+5511999912345,Fornecedor renovado').toString('base64')},preview=await contactImportPreview(f.company,input);assert.equal(preview.summary.error,0);
 const result=await commitContactImport(f.company,1,{...input,mapping:preview.mapping,preview_hash:preview.preview_hash,idempotency_key:'catalog-custom-import-111'}),id=result.rows[0].contact_id;
 assert.equal(get('SELECT commercial_type FROM contacts WHERE id=?',[id]).commercial_type,custom.key);assert.equal(get('SELECT COUNT(*) AS n FROM deals WHERE contact_id=?',[id]).n,0);assert.equal(exportContacts(f.company,{scope:'selected',ids:[id],fields:['commercial_type']}).rows[0].commercial_type,'Fornecedor renovado');
 const business=await businessImportPreview(f.company,{file_name:'business.csv',content_base64:Buffer.from('Nome do negócio,Telefone,Tipo de contato\nNovo negócio,+5511999912346,Fornecedor renovado').toString('base64'),options:{pipeline_id:f.stage.pipeline_id,stage_id:f.stage.id}});assert.equal(business.summary.error,1);assert.match(business.rows[0].errors.join(' '),/Somente contatos classificados como Lead/);
 editContactTypes(db,f.company,'DELETE','prospect',{replacement_key:'other'});assert.equal((await contactImportPreview(f.company,{file_name:'contacts.csv',content_base64:Buffer.from('Nome,Telefone\nDefault,+5511999912347').toString('base64')})).options.default_type,'lead');
 const other=tenant();assert.equal((await contactImportPreview(other.company,input)).summary.error,1);
});
test('catalog API permits scoped selector reads, enforces admin mutations, protects identities and never crosses organizations',async()=>{
 const f=tenant(),foreign=tenant(),call=(method,path,body={},role='admin',company=f.company)=>routeApi({method,headers:{}},null,new URL('http://local/api'+path),body,{user:{id:role==='admin'?1:2,companyId:company,role,companyRole:role,isMaster:false,isPlatformAdmin:false}});
 run('INSERT INTO settings(key,value) VALUES(?,?)',[`company-role-permissions:${f.company}`,JSON.stringify({roles:{agent:{'account.view':false}}})]);
 const created=await call('POST','/contact-types',{label:'Fornecedor da API',company_id:foreign.company}),type=created.find(item=>item.label==='Fornecedor da API');assert.ok(type);assert.equal((await call('GET','/contact-types',{},'admin',foreign.company)).some(item=>item.key===type.key),false);
 const labels=await call('GET','/contact-types',{},'agent');assert.equal(labels.find(item=>item.key===type.key).label,'Fornecedor da API');assert.equal(labels.every(item=>!Object.hasOwn(item,'usage_count')),true);assert.equal((await call('GET','/contact-types')).some(item=>Object.hasOwn(item,'usage_count')),true);
 for(const role of ['agent','manager'])for(const [method,path,body] of [['POST','/contact-types',{label:'Forbidden'}],['PATCH','/contact-types/'+type.key,{label:'Forbidden'}],['DELETE','/contact-types/'+type.key,{replacement_key:'lead'}]])await assert.rejects(()=>call(method,path,body,role),error=>error.statusCode===403);
 await assert.rejects(()=>call('PATCH','/contact-types/'+type.key,{label:'Foreign'},'admin',foreign.company),error=>error.statusCode===404);
 for(const key of ['lead','customer'])await assert.rejects(()=>call('DELETE','/contact-types/'+key,{replacement_key:'other'}),error=>error.statusCode===409);
 await call('PATCH','/contact-types/lead',{label:'Oportunidade da API'});assert.equal((await call('GET','/contact-types')).find(item=>item.key==='lead').protected,true);
 await call('PATCH','/contact-types/'+type.key,{label:'Fornecedor atualizado'});const person=contact(f),deal=Number(run("INSERT INTO deals(contact_id,stage_id,title) VALUES(?,?,'Preserved API opportunity')",[person.id,f.stage.id]).lastInsertRowid);classifyContact(f.company,1,person.id,type.key);assert.equal(get('SELECT id FROM approved_deals WHERE id=?',[deal]),undefined);
 await assert.rejects(()=>call('DELETE','/contact-types/'+type.key,{}),error=>error.statusCode===400);const remaining=await call('DELETE','/contact-types/'+type.key,{replacement_key:'lead'});assert.equal(remaining.some(item=>item.key===type.key),false);assert.equal(get('SELECT commercial_type FROM contacts WHERE id=?',[person.id]).commercial_type,'lead');assert.equal(get('SELECT id FROM approved_deals WHERE id=?',[deal]).id,deal);assert.ok(get('SELECT id FROM conversations WHERE id=?',[person.conversation]));
 await assert.rejects(()=>call('GET','/contact-types',{},'agent',null),error=>error.statusCode===403);
});
