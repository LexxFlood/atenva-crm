import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const directory=mkdtempSync(join(tmpdir(),'atenva-lead-scoring-'));
process.env.DATABASE_PATH=join(directory,'fixture.sqlite');
for(const key of Object.keys(process.env))if(key.startsWith('ORACLE_')||key.startsWith('SUPABASE_')||key.startsWith('SNAPSHOT_')||key==='ATENVA_SNAPSHOT_PROVIDER')delete process.env[key];
const {db,all,get,run,transaction,ensureCompanyPipelines}=await import('../src/db.js');
const prepare=db.prepare.bind(db),operations=[];
db.prepare=sql=>{const statement=prepare(sql);return new Proxy(statement,{get(target,key){const value=Reflect.get(target,key,target);return typeof value!=='function'?value:(...args)=>{if(['all','get','run'].includes(key))operations.push({sql,method:key});return value.apply(target,args);};}});};
const {seed}=await import('../src/seed.js');seed();
const {leadScore,leadScoreDetails,decorateDealScores,refreshContactLeadScores,refreshCompanyLeadScores,normalizeScoreWeights,qualificationScoreWeights}=await import('../src/lead-scoring.js');
const {qualificationConfig,saveQualificationConfig,recalculateContactQualification}=await import('../src/qualification.js');
const {collectProfileUpdates}=await import('../src/lead-profile.js');
const {ensureLeadSources}=await import('../src/lead-source-schema.js');
after(()=>{db.prepare=prepare;db.close();rmSync(directory,{recursive:true,force:true});});
let serial=0;
function tenant(weights={phone:50,company:50}){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Scoring fixture',?,'active')",['score-fixture-'+ ++serial]).lastInsertRowid);ensureCompanyPipelines(company);ensureLeadSources(db,company);
 const stage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='sales' ORDER BY s.local_position,s.id LIMIT 1",[company]).id;
 const config={mql_min_score:50,sql_min_score:80,mql_stage_id:null,sql_stage_id:null,required_fields:['phone'],sql_required_fields:['need'],auto_move:false,score_weights:weights};saveQualificationConfig(config,company);
 return {company,stage,config};
}
function person(scope,{name='Pessoa real',company=null,score=0,custom={}}={}){
 const id=Number(run('INSERT INTO contacts(company_id,name,phone,company,commercial_type,custom_fields) VALUES(?,?,?,?,?,?)',[scope.company,name,'+55119'+String(++serial).padStart(8,'0'),company,'lead',JSON.stringify(custom)]).lastInsertRowid);
 const deal=Number(run("INSERT INTO deals(contact_id,stage_id,title,score) VALUES(?,?,'Scoring business',?)",[id,scope.stage,score]).lastInsertRowid);
 return {id,deal,contact:()=>get('SELECT * FROM contacts WHERE id=?',[id])};
}

test('fit uses the company criteria and relative weights, preserving zero, missing and placeholder data',()=>{
 const scope=tenant({phone:20,company:80}),item=person(scope);assert.equal(leadScore(item.contact()),20);
 run("UPDATE contacts SET company='Empresa real' WHERE id=?",[item.id]);assert.equal(leadScore(item.contact()),100);
 const details=leadScoreDetails({...item.contact(),name:'Novo contato',email:'inválido',custom_fields:'null'},{score_weights:{name:50,email:50}});assert.equal(details.score,0);assert.equal(details.earned,0);
 assert.equal(leadScore({...item.contact(),name:item.contact().phone},{score_weights:{name:100}}),0);
 assert.equal(leadScore(item.contact(),{score_weights:{phone:1,company:3}}),100);
 assert.equal(leadScore(item.contact(),{score_weights:{}}),0);
 assert.throws(()=>normalizeScoreWeights({phone:'50'}),error=>error.statusCode===400);assert.throws(()=>normalizeScoreWeights({phone:-1}),error=>error.statusCode===400);assert.throws(()=>normalizeScoreWeights({imagined:100}),error=>error.statusCode===400);
 const unnamed=person(scope,{name:'Novo contato'});saveQualificationConfig({...scope.config,required_fields:['name'],score_weights:{phone:100}},scope.company);assert.equal(get('SELECT score FROM deals WHERE id=?',[unnamed.deal]).score,100);assert.equal(unnamed.contact().qualification,'lead','Required real names cannot be satisfied by an automatic placeholder.');
});

test('live decoration is read-only, batched by owned contacts, and never borrows another organization criteria',()=>{
 const scope=tenant({phone:100}),foreign=tenant({company:100}),item=person(scope),other=person(foreign);
 const rows=[{id:item.deal,contact_id:item.id,score:0},{id:other.deal,contact_id:other.id,score:7}],before=JSON.stringify(rows);operations.length=0;
 const decorated=decorateDealScores(scope.company,rows);assert.equal(decorated[0].score,100);assert.equal(decorated[1].score,7);assert.equal(JSON.stringify(rows),before);assert.equal(get('SELECT score FROM deals WHERE id=?',[item.deal]).score,0);
 assert.equal(operations.filter(item=>/^\s*(INSERT|UPDATE|DELETE)\b/i.test(item.sql)).length,0);
 assert.equal(decorateDealScores(scope.company,[{id:item.id}],{contactIdKey:'id'})[0].score,100);
 assert.equal(decorateDealScores(foreign.company,[{contact_id:other.id,score:9}])[0].score,0);
 assert.throws(()=>leadScore(item.contact(),qualificationConfig(foreign.company)),error=>error.statusCode===400);
});

test('profile edits refresh all approved businesses of the contact and avoid no-op writes or foreign updates',()=>{
 const scope=tenant({phone:25,company:75}),foreign=tenant({phone:100}),item=person(scope),other=person(foreign);
 const second=Number(run("INSERT INTO deals(contact_id,stage_id,title,score) VALUES(?,?,'Second business',0)",[item.id,scope.stage]).lastInsertRowid),excluded=Number(run("INSERT INTO deals(contact_id,stage_id,title,score,commercial_excluded) VALUES(?,?,'Excluded legacy',5,1)",[item.id,scope.stage]).lastInsertRowid);
 assert.equal(refreshContactLeadScores(item.id,{companyId:foreign.company}),null);
 assert.equal(refreshContactLeadScores(item.id,{companyId:scope.company}).score,25);assert.deepEqual(all('SELECT score FROM deals WHERE id IN(?,?) ORDER BY id',[item.deal,second]).map(row=>row.score),[25,25]);
 assert.equal(get('SELECT score FROM deals WHERE id=?',[excluded]).score,5);assert.equal(get('SELECT score FROM deals WHERE id=?',[other.deal]).score,0);
 const updated=get('SELECT updated_at FROM deals WHERE id=?',[item.deal]).updated_at;operations.length=0;assert.equal(refreshContactLeadScores(item.id).updated_deals,0);assert.equal(operations.filter(item=>/^\s*UPDATE\b/i.test(item.sql)).length,0);assert.equal(get('SELECT updated_at FROM deals WHERE id=?',[item.deal]).updated_at,updated);
 run("UPDATE contacts SET company='Empresa confirmada' WHERE id=?",[item.id]);assert.equal(refreshContactLeadScores(item.id).score,100);
});

test('saving scoring criteria recalculates fit and MQL/SQL atomically, with required evidence and tenant isolation',()=>{
 const scope=tenant({phone:10,need:90}),foreign=tenant({phone:100}),item=person(scope),other=person(foreign);
 saveQualificationConfig({...scope.config,score_weights:{phone:100}},scope.company);assert.equal(get('SELECT score FROM deals WHERE id=?',[item.deal]).score,100);assert.equal(item.contact().qualification,'mql');assert.equal(get('SELECT score FROM deals WHERE id=?',[other.deal]).score,0);
 const conversation=Number(run('INSERT INTO conversations(contact_id) VALUES(?)',[item.id]).lastInsertRowid),messageId=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,content,status) VALUES(?,'inbound','contact','Quero aumentar as vendas','received')",[conversation]).lastInsertRowid),message=get('SELECT * FROM messages WHERE id=?',[messageId]);
 assert.deepEqual(collectProfileUpdates(item.id,{...message,direction:'outbound'},[{field:'need',value:'Aumentar vendas',evidence:'Quero aumentar as vendas'}]),[]);
 assert.deepEqual(collectProfileUpdates(item.id,message,[{field:'need',value:'Comprar agora',evidence:'evidência inventada'}]),[]);assert.equal(recalculateContactQualification(item.id),'mql');
 assert.equal(collectProfileUpdates(item.id,message,[{field:'need',value:'aumentar as vendas',evidence:'Quero aumentar as vendas'}]).length,1);refreshContactLeadScores(item.id);assert.equal(recalculateContactQualification(item.id),'sql');
 const before=qualificationConfig(scope.company),score=get('SELECT score FROM deals WHERE id=?',[item.deal]).score;
 assert.throws(()=>saveQualificationConfig({...scope.config,score_weights:{phone:101}},scope.company),error=>error.statusCode===400);assert.deepEqual(qualificationConfig(scope.company),before);assert.equal(get('SELECT score FROM deals WHERE id=?',[item.deal]).score,score);assert.equal(qualificationScoreWeights(foreign.company).phone,100);
});

test('company refresh covers multiple batches with bounded reads and no writes for unchanged scores',()=>{
 const scope=tenant({phone:100}),items=[];transaction(()=>{for(let index=0;index<520;index++)items.push(person(scope));});
 operations.length=0;const result=refreshCompanyLeadScores(scope.company),first=[...operations];assert.equal(result.contacts,520);assert.equal(result.updated_deals,520);assert.ok(first.filter(item=>item.method==='all'||item.method==='get').length<12);
 operations.length=0;assert.equal(refreshCompanyLeadScores(scope.company).updated_deals,0);assert.equal(operations.filter(item=>/^\s*UPDATE\b/i.test(item.sql)).length,0);
 assert.equal(get('SELECT score FROM deals WHERE id=?',[items.at(-1).deal]).score,100);
});

test('normalized company data and additional people show the same business fit without read-time writes',async()=>{
 const {contactBrowser,contactRecord,dealRecord}=await import('../src/record-browser.js');
 const scope=tenant({company:50,segment:50}),item=person(scope),organization=Number(run("INSERT INTO organizations(company_id,name,segment) VALUES(?,'Empresa normalizada','Serviços')",[scope.company]).lastInsertRowid);
 run('UPDATE contacts SET organization_id=? WHERE id=?',[organization,item.id]);assert.equal(leadScore(item.contact()),100);
 const secondary=Number(run("INSERT INTO contacts(company_id,name,phone,company,commercial_type) VALUES(?,'Pessoa adicional',?,'','lead')",[scope.company,'+55119'+String(++serial).padStart(8,'0')]).lastInsertRowid);run('INSERT INTO deal_people(company_id,deal_id,contact_id) VALUES(?,?,?)',[scope.company,item.deal,secondary]);
 const noDeal=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(?,'Sem negócio',?,'lead')",[scope.company,'+55119'+String(++serial).padStart(8,'0')]).lastInsertRowid);
 operations.length=0;assert.equal(dealRecord(scope.company,item.deal).score,100);assert.equal(contactRecord(scope.company,secondary).score,100);assert.equal(contactRecord(scope.company,noDeal).score,null);
 const list=contactBrowser(scope.company,new URL('http://fixture/api/contacts/page'));assert.equal(list.items.find(row=>row.id===secondary).score,100);assert.equal(list.items.find(row=>row.id===noDeal).score,null);assert.equal(get('SELECT score FROM deals WHERE id=?',[item.deal]).score,0);assert.equal(operations.filter(item=>/^\s*(INSERT|UPDATE|DELETE)\b/i.test(item.sql)).length,0);
});

test('real pipeline, contact and conversation routes agree immediately for legacy zero scores, then profile edits persist fit',async()=>{
 const {routeApi}=await import('../src/api.js'),scope=tenant({phone:25,company:75}),foreign=tenant({phone:100}),item=person(scope),other=person(foreign),conversation=Number(run('INSERT INTO conversations(contact_id) VALUES(?)',[item.id]).lastInsertRowid),pipeline=get('SELECT pipeline_id FROM pipeline_stages WHERE id=?',[scope.stage]).pipeline_id;
 const context={user:{id:1,role:'admin',companyRole:'owner',companyId:scope.company,isMaster:true}},api=(method,path,body={})=>routeApi({method,headers:{}},null,new URL('http://fixture'+path),body,context);
 operations.length=0;
 assert.equal((await api('GET',`/api/pipeline?pipeline_id=${pipeline}`)).deals.find(row=>row.id===item.deal).score,25);
 assert.equal((await api('GET',`/api/deals/${item.deal}`)).score,25);assert.equal((await api('GET',`/api/contacts/${item.id}`)).score,25);assert.equal((await api('GET','/api/contacts/page')).items.find(row=>row.id===item.id).score,25);
 assert.equal((await api('GET','/api/contacts')).find(row=>row.id===item.id).score,25);
 const inbox=(await api('GET','/api/conversations')).find(row=>row.id===conversation);assert.equal(inbox.score,25);assert.equal(inbox.business.score,25);
 const detail=await api('GET',`/api/conversations/${conversation}?with_summary=0&message_limit=1`);assert.equal(detail.score,25);
 const {conversationBusinessFields}=await import('../src/inbox-business.js'),business=conversationBusinessFields(scope.company,conversation);assert.equal(business.score,25);assert.equal(business.business.score,25);
 assert.equal(get('SELECT score FROM deals WHERE id=?',[item.deal]).score,0);assert.equal(operations.filter(item=>/^\s*(INSERT|UPDATE|DELETE)\b/i.test(item.sql)).length,0);
 await assert.rejects(()=>api('GET',`/api/deals/${other.deal}`),error=>error.statusCode===404);await assert.rejects(()=>api('GET',`/api/contacts/${other.id}`),error=>error.statusCode===404);
 await api('PATCH',`/api/contacts/${item.id}`,{company:'Empresa cadastrada'});assert.equal(get('SELECT score FROM deals WHERE id=?',[item.deal]).score,100);assert.equal((await api('GET',`/api/deals/${item.deal}`)).score,100);assert.equal(get('SELECT score FROM deals WHERE id=?',[other.deal]).score,0);
 const edited=await api('PATCH',`/api/deals/${item.deal}`,{title:'Nome salvo por cliente antigo',score:0});assert.equal(edited.title,'Nome salvo por cliente antigo');assert.equal(edited.score,100);assert.equal(get('SELECT score FROM deals WHERE id=?',[item.deal]).score,100);
});

test('canonical company edits refresh only linked contacts in bounded batches and clearing a canonical segment removes its points',async()=>{
 const {saveOrganizationRecord}=await import('../src/company-records.js'),scope=tenant({segment:100}),foreign=tenant({segment:100});
 saveQualificationConfig({...scope.config,required_fields:[],sql_required_fields:[]},scope.company);
 const organization=Number(run("INSERT INTO organizations(company_id,name) VALUES(?,'Empresa do lote')",[scope.company]).lastInsertRowid),unrelated=person(scope,{score:17}),outsider=person(foreign,{score:9}),linked=[];
 transaction(()=>{for(let index=0;index<270;index++){const item=person(scope);run("UPDATE contacts SET organization_id=?,segment='Segmento legado removido' WHERE id=?",[organization,item.id]);linked.push(item);}});
 operations.length=0;const saved=saveOrganizationRecord(scope.company,{id:organization,segment:'Tecnologia'}),measured=[...operations];assert.ok(measured.filter(item=>['all','get'].includes(item.method)).length<25,'A company edit must reuse configuration and batched profile reads.');
 assert.equal(get('SELECT score FROM deals WHERE id=?',[linked.at(-1).deal]).score,100);assert.equal(linked[0].contact().qualification,'sql');assert.equal(get('SELECT score FROM deals WHERE id=?',[unrelated.deal]).score,17);assert.equal(get('SELECT score FROM deals WHERE id=?',[outsider.deal]).score,9);
 operations.length=0;saveOrganizationRecord(scope.company,{id:organization,segment:'Tecnologia',expected_updated_at:saved.updated_at});assert.equal(operations.filter(item=>/^\s*UPDATE\b/i.test(item.sql)).length,0);
 saveOrganizationRecord(scope.company,{id:organization,segment:''});assert.equal(get('SELECT score FROM deals WHERE id=?',[linked[0].deal]).score,0);assert.equal(linked.at(-1).contact().qualification,'lead');assert.equal(leadScore(linked[0].contact()),0,'A cleared canonical segment must not revive an obsolete contact segment.');
});

test('editing an additional person preserves the primary business fit, while editing its principal person persists and qualifies',async()=>{
 const {updateContactDetails}=await import('../src/contact-details.js'),{contactRecord}=await import('../src/record-browser.js'),scope=tenant({email:100}),primary=person(scope),secondary=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(?,'Pessoa adicional',?,'lead')",[scope.company,'+55119'+String(++serial).padStart(8,'0')]).lastInsertRowid);
 run('INSERT INTO deal_people(company_id,deal_id,contact_id) VALUES(?,?,?)',[scope.company,primary.deal,secondary]);
 updateContactDetails(scope.company,secondary,{email:'pessoa.adicional@atenva.test'});assert.equal(get('SELECT score FROM deals WHERE id=?',[primary.deal]).score,0);assert.equal(contactRecord(scope.company,secondary).score,0);
 updateContactDetails(scope.company,primary.id,{email:'pessoa.principal@atenva.test'});assert.equal(get('SELECT score FROM deals WHERE id=?',[primary.deal]).score,100);assert.equal(primary.contact().qualification,'mql');assert.equal(contactRecord(scope.company,secondary).score,100);
});
