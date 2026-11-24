import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';

const directory=mkdtempSync(join(tmpdir(),'atenva-global-search-api-'));
process.env.DATABASE_PATH=join(directory,'fixture.db');process.env.WHATSAPP_SIMULATE='true';
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,get,all,run,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
let sequence=0,phoneSequence=0;
const privateMarker='PRIVATE_RECORD_CONTENT_NEVER_A_SEARCH_FIELD';
const context=(companyId,extra={})=>({user:{id:1,companyId,role:'admin',companyRole:'owner',isMaster:false,...extra}});
const api=(company,method,path,body={},extra={})=>routeApi({method,headers:{}},null,new URL('http://fixture'+path),body,context(company,extra));
const search=(f,q,extra={})=>api(f.company,'GET','/api/search?'+new URLSearchParams({q}),{},extra);
const find=(result,type,id)=>result.results.find(item=>item.type===type&&String(item.id)===String(id));
const contact=(company,{name='Pessoa de teste',profile=null,phone,legacy=null,organization=null,classification='lead',notes=privateMarker}={})=>Number(run('INSERT INTO contacts(company_id,name,whatsapp_profile_name,phone,whatsapp_id,company,organization_id,commercial_type,notes,custom_fields) VALUES(?,?,?,?,?,?,?,?,?,?)',[company,name,profile,phone||`+556199${String(++phoneSequence).padStart(7,'0')}`,phone?.replace(/\D/g,'')||null,legacy,organization,classification,notes,JSON.stringify({private:privateMarker})]).lastInsertRowid);
const deal=(company,contactId,stageId,title='Negócio de teste')=>api(company,'POST','/api/deals',{contact_id:contactId,stage_id:stageId,title,value_cents:12000});
const task=(company,title,relations={})=>Number(run('INSERT INTO tasks(company_id,title,description,contact_id,deal_id,conversation_id,due_at,created_by) VALUES(?,?,?,?,?,?,?,\'human\')',[company,title,privateMarker,relations.contact_id||null,relations.deal_id||null,relations.conversation_id||null,'2026-11-24T15:00:00Z']).lastInsertRowid);
after(()=>{db.close();rmSync(directory,{recursive:true,force:true});});

async function fixture(){
 const index=++sequence,company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",[`Busca ${index}`,`global-search-${index}`]).lastInsertRowid);ensureCompanyPipelines(company);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,1,'owner',1)",[company]);
 const pipeline=await api(company,'POST','/api/pipelines',{name:`Funil São José ${index}`,stages:[`Recepção ${index}`,`Negociação Clínica ${index}`,`Etapa Oculta ${index}`]}),stages=all('SELECT id,pipeline_id FROM pipeline_stages WHERE company_id=? AND pipeline_id=? ORDER BY local_position,position,id',[company,pipeline.id]);
 return {company,pipeline,stages,index};
}

test('global search folds accents and case across real contact, WhatsApp, organization and linked-business fields',async()=>{
 const f=await fixture(),organization=Number(run('INSERT INTO organizations(company_id,name,phone,email,website) VALUES(?,?,?,?,?)',[f.company,'Clínica São Miguel','+556130001111','clinica@example.test','https://clinic.example.test']).lastInsertRowid);
 const person=contact(f.company,{name:'João Gonçalves',profile:'Jôão no WhatsApp',phone:'+55 (61) 99998-8776',legacy:'Empresa Legada Açúcar',organization}),business=await deal(f.company,person,f.stages[1].id,'Projeto Órbita Clínica');
 for(const q of ['JOAO GONCALVES','joÃO gonçalves','JÔÃO WHATSAPP','clinica sao miguel','empresa legada acucar']){
  const result=await search(f,q);assert.ok(find(result,'contact',person),`contact for ${q}`);assert.ok(find(result,'deal',business.id),`linked business for ${q}`);
 }
 const result=await search(f,'CLINICA SAO MIGUEL');assert.ok(find(result,'company',organization));assert.equal(find(result,'contact',person).company,'Clínica São Miguel');assert.equal(find(result,'deal',business.id).organization_id,organization);
 const custom=await search(f,'ORBITA CLINICA');assert.ok(find(custom,'deal',business.id));assert.equal(find(custom,'deal',business.id).pipeline_id,f.pipeline.id);assert.equal(find(custom,'deal',business.id).stage_id,f.stages[1].id);
 const legacyPerson=contact(f.company,{name:'Ana da Oficina',legacy:'Oficina Árvore'}),legacyBusiness=await deal(f.company,legacyPerson,f.stages[0].id,'Projeto da oficina');
 const legacy=await search(f,'OFICINA ARVORE');assert.ok(find(legacy,'contact',legacyPerson));assert.ok(find(legacy,'deal',legacyBusiness.id));
});

test('formatted full phones, WhatsApp identifiers and partial digits find contacts and their businesses',async()=>{
 const f=await fixture(),person=contact(f.company,{name:'Pessoa do telefone',phone:'+55 (61) 99998-8776'}),business=await deal(f.company,person,f.stages[0].id,'Projeto sem telefone no título');
 for(const q of ['+55 (61) 99998-8776','5561999988776','999988776','9988','(61) 99998']){
  const result=await search(f,q);assert.ok(find(result,'contact',person),`contact for ${q}`);assert.ok(find(result,'deal',business.id),`business for ${q}`);
 }
});

test('pipeline and displayed-stage names return navigable records alongside matching businesses',async()=>{
 const f=await fixture(),person=contact(f.company,{name:'Pessoa da etapa'}),business=await deal(f.company,person,f.stages[1].id,'Projeto sem nome do funil');
 run('INSERT INTO pipeline_stage_settings(company_id,stage_id,display_name,local_position,is_visible) VALUES(?,?,?,?,1) ON CONFLICT(company_id,stage_id) DO UPDATE SET display_name=excluded.display_name',[f.company,f.stages[1].id,'Orçamento Médico',2]);
 let result=await search(f,`FUNIL SAO JOSE ${f.index}`);assert.ok(find(result,'pipeline',f.pipeline.id));assert.ok(find(result,'deal',business.id));
 result=await search(f,'ORCAMENTO MEDICO');const stage=find(result,'stage',f.stages[1].id);assert.ok(stage);assert.equal(stage.pipeline_id,f.pipeline.id);assert.equal(stage.title,'Orçamento Médico');assert.ok(find(result,'deal',business.id));
 run('INSERT INTO pipeline_stage_settings(company_id,stage_id,display_name,local_position,is_visible) VALUES(?,?,?,?,0) ON CONFLICT(company_id,stage_id) DO UPDATE SET is_visible=0',[f.company,f.stages[2].id,'Etapa Oculta',3]);
 result=await search(f,'ETAPA OCULTA');assert.equal(find(result,'stage',f.stages[2].id),undefined);
 const customerStage=get("SELECT s.id,p.id AS pipeline_id,p.name,s.display_name,s.name AS stored_name FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE s.company_id=? AND p.kind='customers' ORDER BY s.id LIMIT 1",[f.company]);
 const customers=await search(f,customerStage.name);assert.ok(find(customers,'pipeline',customerStage.pipeline_id),'customer workspaces remain searchable');
});

test('contact results never select an arbitrary business when more than one eligible opportunity exists',async()=>{
 const f=await fixture(),person=contact(f.company,{name:'Multi Negócios Únicos'}),one=await deal(f.company,person,f.stages[0].id,'Primeira oportunidade'),two=await deal(f.company,person,f.stages[1].id,'Segunda oportunidade');
 const conversation=Number(run('INSERT INTO conversations(contact_id) VALUES(?)',[person]).lastInsertRowid),result=await search(f,'MULTI NEGOCIOS UNICOS'),row=find(result,'contact',person);
 assert.equal(row.deal_count,2);assert.equal(row.deal_id,null);assert.equal(row.pipeline_id,null);assert.equal(row.stage_id,null);assert.equal(row.conversation_id,conversation);assert.ok(find(result,'deal',one.id));assert.ok(find(result,'deal',two.id));
});

test('fresh contact details expose current eligible-business counts and only that contact’s latest conversation',async()=>{
 const own=await fixture(),foreign=await fixture(),person=contact(own.company,{name:'Fresh navigation person'}),outside=contact(foreign.company,{name:'Foreign navigation person'});
 let current=await api(own.company,'GET',`/api/contacts/${person}`);assert.equal(current.deal_count,0);assert.equal(current.deal_id,null);assert.equal(current.conversation_id,null);
 run('INSERT INTO conversations(contact_id) VALUES(?)',[person]);run('INSERT INTO conversations(contact_id) VALUES(?)',[outside]);
 const latestOwn=Number(run("INSERT INTO conversations(contact_id,status) VALUES(?,'closed')",[person]).lastInsertRowid);run('INSERT INTO conversations(contact_id) VALUES(?)',[outside]);
 current=await api(own.company,'GET',`/api/contacts/${person}`);assert.equal(current.deal_count,0);assert.equal(current.conversation_id,latestOwn);
 const first=await deal(own.company,person,own.stages[0].id,'First eligible business');current=await api(own.company,'GET',`/api/contacts/${person}`);assert.equal(current.deal_count,1);assert.equal(current.deal_id,first.id);assert.equal(current.pipeline_id,own.pipeline.id);assert.equal(current.conversation_id,latestOwn);
 const second=await deal(own.company,person,own.stages[1].id,'Second eligible business');current=await api(own.company,'GET',`/api/contacts/${person}`);assert.equal(current.deal_count,2);assert.equal(current.deal_id,second.id,'the existing latest-business detail projection is preserved; count guards navigation ambiguity');assert.equal(current.conversation_id,latestOwn);
 const pending=await deal(own.company,person,own.stages[0].id,'Unapproved business');run("UPDATE deals SET admission_status='pending' WHERE id=?",[pending.id]);current=await api(own.company,'GET',`/api/contacts/${person}`);assert.equal(current.deal_count,2);assert.equal(current.deal_id,second.id);assert.equal(current.conversation_id,latestOwn);
 await assert.rejects(()=>api(foreign.company,'GET',`/api/contacts/${person}`),error=>error.statusCode===404);
});

test('pending, archived and classification-excluded businesses are absent while their contact identities remain searchable',async()=>{
 const f=await fixture(),person=contact(f.company,{name:'Pessoa Classificada'}),business=await deal(f.company,person,f.stages[0].id,'ExcludedBusinessMarker');
 await api(f.company,'PATCH',`/api/contacts/${person}/commercial-type`,{commercial_type:'staff'});
 let result=await search(f,'ExcludedBusinessMarker');assert.equal(find(result,'deal',business.id),undefined);
 result=await search(f,'Pessoa Classificada');assert.ok(find(result,'contact',person));assert.equal(find(result,'contact',person).deal_count,0);assert.equal(find(result,'contact',person).deal_id,null);assert.equal(find(result,'deal',business.id),undefined);
 const pendingPerson=contact(f.company,{name:'Pessoa aguardando aprovação'}),pending=await deal(f.company,pendingPerson,f.stages[0].id,'PendingAdmissionMarker');run("UPDATE deals SET admission_status='pending' WHERE id=?",[pending.id]);
 assert.equal(find(await search(f,'PendingAdmissionMarker'),'deal',pending.id),undefined);
 const archivedPerson=contact(f.company,{name:'Pessoa com histórico'}),archived=await deal(f.company,archivedPerson,f.stages[0].id,'ArchivedBusinessMarker');await api(f.company,'DELETE',`/api/deals/${archived.id}`);
 assert.equal(find(await search(f,'ArchivedBusinessMarker'),'deal',archived.id),undefined);
});

test('literal SQL wildcard characters and injection-looking text never widen the search',async()=>{
 const f=await fixture(),literal=contact(f.company,{name:'Needle%_\\Literal'}),decoy=contact(f.company,{name:'NeedleXXLiteral'});
 const result=await search(f,'Needle%_\\');assert.ok(find(result,'contact',literal));assert.equal(find(result,'contact',decoy),undefined);
 assert.deepEqual((await search(f,"' OR 1=1 --")).results,[]);assert.deepEqual((await search(f,' ' .repeat(200))).results,[]);assert.deepEqual((await search(f,'é')).results,[]);
});

test('query trimming and the 160-character bound are enforced by the API rather than only the search input',async()=>{
 const f=await fixture(),prefix='Z'.repeat(160),person=contact(f.company,{name:prefix});
 assert.ok(find(await search(f,' '.repeat(200)+prefix+' '.repeat(200)),'contact',person));assert.ok(find(await search(f,prefix+' suffix that lies beyond the public query bound'),'contact',person));
 const named=contact(f.company,{name:'Trim TokenMatch'});assert.ok(find(await search(f,' \t  TRIM   TOKENMATCH \n '),'contact',named));
});

test('tenant scope and forged organization, pipeline and task relationships never expose foreign metadata',async()=>{
 const own=await fixture(),foreign=await fixture(),secret='ForeignBoundarySecret';
 const foreignOrganization=Number(run('INSERT INTO organizations(company_id,name) VALUES(?,?)',[foreign.company,secret+' Company']).lastInsertRowid),foreignPerson=contact(foreign.company,{name:secret+' Person',organization:foreignOrganization}),foreignBusiness=await deal(foreign.company,foreignPerson,foreign.stages[0].id,secret+' Deal');
 run('UPDATE pipelines SET name=? WHERE id=?',[secret+' Pipeline',foreign.pipeline.id]);
 const forged=contact(own.company,{name:'Forged Org PersonMarker',legacy:'Local visible legacy',organization:foreignOrganization}),forgedBusiness=await deal(own.company,forged,own.stages[0].id,'Local forged-org business');
 const ownTask=task(own.company,'OwnTaskMarker',{contact_id:foreignPerson,deal_id:foreignBusiness.id});
 const malformedStage=Number(run("INSERT INTO pipeline_stages(company_id,pipeline_id,name,display_name,color,position,local_position,is_closed) VALUES(?,?,?,?,'#286b50',(SELECT COALESCE(MAX(position),0)+1 FROM pipeline_stages),1,0)",[own.company,foreign.pipeline.id,`forged-${randomUUID()}`,secret+' Forged Stage']).lastInsertRowid);
 let result=await search(own,secret,{isMaster:true});assert.deepEqual(result.results,[],'global administrators still search only the active company');
 result=await search(own,'Forged Org PersonMarker');const person=find(result,'contact',forged),business=find(result,'deal',forgedBusiness.id);assert.ok(person);assert.equal(person.organization_id,null);assert.equal(person.company,'Local visible legacy');assert.equal(business.organization_id,null);assert.equal(business.company,'Local visible legacy');assert.ok(!JSON.stringify(result).includes(secret));
 const detail=await api(own.company,'GET',`/api/contacts/${forged}`),businessDetail=await api(own.company,'GET',`/api/deals/${forgedBusiness.id}`);
 assert.equal(detail.organization_id,null);assert.equal(detail.company,'Local visible legacy');assert.equal(detail.company_phone,null);assert.equal(detail.company_email,null);assert.equal(detail.deal_count,1);assert.equal(detail.deal_id,forgedBusiness.id);assert.equal(businessDetail.organization_id,null);assert.equal(businessDetail.company,'Local visible legacy');assert.ok(!JSON.stringify([detail,businessDetail]).includes(secret));
 const malformedPerson=contact(own.company,{name:'Invalid pipeline relationship'}),malformedBusiness=Number(run('INSERT INTO deals(contact_id,stage_id,title,commercial_excluded) VALUES(?,?,?,1)',[malformedPerson,malformedStage,secret+' Invalid Business']).lastInsertRowid);
 const invalidDetail=await api(own.company,'GET',`/api/contacts/${malformedPerson}`);assert.equal(invalidDetail.deal_count,0);assert.equal(invalidDetail.deal_id,null);assert.equal(invalidDetail.pipeline_id,null);assert.ok(!JSON.stringify(invalidDetail).includes(secret));await assert.rejects(()=>api(own.company,'GET',`/api/deals/${malformedBusiness}`),error=>error.statusCode===404);
 await assert.rejects(()=>api(own.company,'GET',`/api/contacts/${foreignPerson}`),error=>error.statusCode===404);await assert.rejects(()=>api(own.company,'GET',`/api/deals/${foreignBusiness.id}`),error=>error.statusCode===404);
 const malformed=find(await search(own,'OwnTaskMarker'),'task',ownTask);assert.ok(malformed);for(const key of ['contact_id','deal_id','pipeline_id'])assert.ok(malformed[key]==null,`foreign ${key} must not become a navigation target`);
 assert.equal(find(await search(own,secret+' Forged Stage'),'stage',malformedStage),undefined);
 const other=await search(foreign,secret);assert.ok(find(other,'contact',foreignPerson));assert.ok(find(other,'company',foreignOrganization));assert.ok(find(other,'deal',foreignBusiness.id));
});

function extraRecords(f,prefix){
 const formId=randomUUID();run('INSERT INTO crm_forms(id,company_id,name,config,status) VALUES(?,?,?,?,\'published\')',[formId,f.company,prefix+' Formulário',JSON.stringify({private:privateMarker})]);
 const knowledgeId=Number(run("INSERT INTO knowledge_documents(company_id,title,category,content,status) VALUES(?,?,?,?,'active')",[f.company,prefix+' Conhecimento','general',privateMarker]).lastInsertRowid);
 const templateId=Number(run("INSERT INTO message_templates(company_id,meta_name,display_name,category,body) VALUES(?,?,?,'marketing',?)",[f.company,'search_fixture_'+randomUUID().replaceAll('-',''),'Template fixture',privateMarker]).lastInsertRowid);
 const campaignId=Number(run('INSERT INTO campaigns(company_id,name,template_id,source_file) VALUES(?,?,?,?)',[f.company,prefix+' Campanha',templateId,privateMarker]).lastInsertRowid);
 const cadenceId=Number(run("INSERT INTO relationship_cadences(company_id,name,description,audience_filter,status) VALUES(?,?,?,?,'active')",[f.company,prefix+' Cadência',privateMarker,JSON.stringify({private:privateMarker})]).lastInsertRowid);
 return {form:formId,knowledge:knowledgeId,campaign:campaignId,cadence:cadenceId};
}

test('search returns skinny own-tenant task and workspace references without indexing private notes, messages or configurations',async()=>{
 const f=await fixture(),other=await fixture(),person=contact(f.company,{name:'WorkspaceSearchMarker Pessoa'}),business=await deal(f.company,person,f.stages[0].id,'WorkspaceSearchMarker Projeto'),conversation=Number(run('INSERT INTO conversations(contact_id,summary) VALUES(?,?)',[person,privateMarker]).lastInsertRowid);
 run("INSERT INTO messages(conversation_id,direction,sender_type,content) VALUES(?,'inbound','contact',?)",[conversation,privateMarker]);const activity=task(f.company,'WorkspaceSearchMarker Ligação',{contact_id:person,deal_id:business.id,conversation_id:conversation});
 const own=extraRecords(f,'WorkspaceSearchMarker'),foreign=extraRecords(other,'WorkspaceSearchMarker');
 const result=await search(f,'workspacesearchmarker');assert.ok(find(result,'task',activity));for(const [type,id]of Object.entries(own))assert.ok(find(result,type,id),type);for(const [type,id]of Object.entries(foreign))assert.equal(find(result,type,id),undefined,type+' foreign');
 const forbidden=new Set(['notes','custom_fields','messages','content','description','metadata','config','published_config','audience_filter','source_file','token','access_token','app_secret','summary']);
 for(const row of result.results){assert.equal(typeof row.title,'string');assert.ok(row.id!=null);assert.ok(Object.keys(row).length<=24);for(const key of Object.keys(row))assert.ok(!forbidden.has(key),`private field ${row.type}.${key}`);}
 assert.ok(!JSON.stringify(result).includes(privateMarker));assert.deepEqual((await search(f,privateMarker)).results,[]);
});

test('each search category is bounded independently and returned identities are unique',async()=>{
 const f=await fixture(),prefix='BoundedSearchMarker';
 for(let index=0;index<12;index++){
  run('INSERT INTO organizations(company_id,name) VALUES(?,?)',[f.company,`${prefix} Empresa ${index}`]);const person=contact(f.company,{name:`${prefix} Pessoa ${index}`});await deal(f.company,person,f.stages[0].id,`${prefix} Projeto ${index}`);task(f.company,`${prefix} Tarefa ${index}`);
  const pipeline=Number(run("INSERT INTO pipelines(company_id,name,kind,is_default) VALUES(?,?,'custom',0)",[f.company,`${prefix} Funil ${index}`]).lastInsertRowid);run("INSERT INTO pipeline_stages(company_id,pipeline_id,name,display_name,color,position,local_position,is_closed) VALUES(?,?,?,?,'#286b50',(SELECT COALESCE(MAX(position),0)+1 FROM pipeline_stages),1,0)",[f.company,pipeline,`search-stage-${randomUUID()}`,`${prefix} Etapa ${index}`]);extraRecords(f,`${prefix} ${index}`);
 }
 const result=await search(f,prefix),types=['contact','company','deal','task','pipeline','stage','form','knowledge','campaign','cadence'];
 for(const type of types)assert.equal(result.results.filter(row=>row.type===type).length,8,type+' category bound');assert.equal(result.results.length,types.length*8);assert.equal(new Set(result.results.map(row=>row.type+':'+row.id)).size,result.results.length);
});
