import {randomUUID} from 'node:crypto';
import {all,get,run,now,transaction,asJson} from './db.js';
import {requirePermission} from './role-permissions.js';
import {contactNameSql,updateContactDetails} from './contact-details.js';
import {saveOrganizationRecord,organizationRecord} from './company-records.js';
import {workflowIdempotent,checkWorkflowVersion} from './pipeline-workflow.js';
import {privateCompanyAllowed} from './private-company.js';

const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const positive=value=>Number.isSafeInteger(Number(value))&&Number(value)>0;
const personal=new Set(['name','phone','email','social','address','job_title','notes','expected_updated_at']);
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
function ownedDeal(companyId,id){const deal=get('SELECT d.* FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE d.id=? AND ct.company_id=?',[id,companyId]);if(!deal)throw fail('Negócio não encontrado nesta conta.',404);return deal;}
function writer(context){const companyId=Number(context?.user?.companyId),user=context?.user?.id&&get('SELECT id,email,role,is_master FROM users WHERE id=? AND is_active=1',[context.user.id]),membership=user&&get('SELECT role FROM user_company_memberships WHERE company_id=? AND user_id=? AND is_active=1',[companyId,user.id]),company=get("SELECT id FROM company_profiles WHERE id=? AND deleted_at IS NULL AND(status='active' OR(status='trial' AND(trial_ends_at IS NULL OR julianday(trial_ends_at)>julianday('now'))))",[companyId]);if(!user||!company||!privateCompanyAllowed(companyId,user)||!membership&&!user.is_master)throw fail('Seu acesso a esta conta não está disponível.',403);requirePermission({user:{id:user.id,companyId,isMaster:Boolean(user.is_master),role:membership?.role==='owner'?'admin':membership?.role||user.role,companyRole:membership?.role}},'deals.edit');return {companyId,userId:user.id};}
function version(deal,body,context){if(body?.expected_deal_uuid!==undefined&&body.expected_deal_uuid!==deal.workflow_uuid)throw fail('O negócio mudou. Atualize antes de editar os cadastros.',409);if(context.workflowExpectedVersion)checkWorkflowVersion(deal,context.workflowExpectedVersion);}
function touch(companyId,id){run('UPDATE deals SET updated_at=?,workflow_version=workflow_version+1 WHERE id=? AND contact_id IN(SELECT id FROM contacts WHERE company_id=?)',[now(),id,companyId]);}
export function attachDealPeople(companyId,records){
 if(!records.length)return [];const ids=[...new Set(records.map(record=>Number(record.id)))],peopleByDeal=new Map(),organizationIds=new Set(records.map(record=>Number(record.organization_id)).filter(positive));
 for(let index=0;index<ids.length;index+=400){const batch=JSON.stringify(ids.slice(index,index+400));
  const people=all(`WITH requested AS(SELECT value AS id FROM json_each(?)),links AS(
   SELECT d.id AS deal_id,d.contact_id,1 AS is_primary FROM deals d JOIN requested r ON r.id=d.id JOIN contacts primary_person ON primary_person.id=d.contact_id AND primary_person.company_id=?
   UNION ALL SELECT p.deal_id,p.contact_id,0 FROM deal_people p JOIN requested r ON r.id=p.deal_id JOIN deals d ON d.id=p.deal_id JOIN contacts primary_person ON primary_person.id=d.contact_id AND primary_person.company_id=p.company_id WHERE p.company_id=? AND p.contact_id<>d.contact_id)
   SELECT links.deal_id,links.is_primary,ct.*,${contactNameSql('ct')} AS display_name FROM links JOIN contacts ct ON ct.id=links.contact_id AND ct.company_id=? ORDER BY links.deal_id,links.is_primary DESC,ct.id`,[batch,companyId,companyId,companyId]);
  for(const row of people){if(row.organization_id)organizationIds.add(row.organization_id);const {deal_id,...person}=row;person.is_primary=Boolean(person.is_primary);if(!peopleByDeal.has(deal_id))peopleByDeal.set(deal_id,[]);peopleByDeal.get(deal_id).push(person);}
 }
 const organizations=new Map(organizationIds.size?all('SELECT * FROM organizations WHERE company_id=? AND id IN(SELECT value FROM json_each(?))',[companyId,JSON.stringify([...organizationIds])]).map(record=>[record.id,record]):[]);
 return records.map(record=>{const people=(peopleByDeal.get(record.id)||[]).map(person=>({...person,company_record:organizations.get(person.organization_id)||null})),company=organizations.get(record.organization_id)||people.find(person=>person.is_primary)?.company_record||null;return {...record,people,person:people.find(person=>person.is_primary)||null,company_record:company};});
}
export function dealPeopleFields(companyId,id){const record=attachDealPeople(companyId,[ownedDeal(companyId,id)])[0];return {people:record.people,person:record.person,company_record:record.company_record};}
function contactBusinessLinks(companyId,contactIds){
 // Start with the requested IDs so both branches can use their contact indexes.
 // The secondary branch excludes primary links, so the union needs no deduplication.
 return all(`WITH ids AS (SELECT value AS id FROM json_each(?)),links AS (
   SELECT d.id AS deal_id,d.contact_id,1 AS is_primary
   FROM ids CROSS JOIN deals d ON d.contact_id=ids.id
   JOIN contacts ct ON ct.id=d.contact_id AND ct.company_id=?
   UNION ALL
   SELECT people.deal_id,people.contact_id,0 AS is_primary
   FROM ids CROSS JOIN deal_people people ON people.contact_id=ids.id AND people.company_id=?
   JOIN deals d ON d.id=people.deal_id AND people.contact_id<>d.contact_id
   JOIN contacts primary_person ON primary_person.id=d.contact_id AND primary_person.company_id=people.company_id
 )
 SELECT links.contact_id,d.id,d.title,p.name AS pipeline_name,COALESCE(ps.display_name,s.display_name,s.name) AS stage_name,links.is_primary
 FROM links JOIN deals d ON d.id=links.deal_id
 JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=?
 JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=?
 LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=?
 ORDER BY d.id DESC`,[JSON.stringify(contactIds),companyId,companyId,companyId,companyId,companyId]);
}
export function contactRelatedBusinesses(companyId,contactId){
 return contactBusinessLinks(companyId,[Number(contactId)]).map(({contact_id,...link})=>({...link,is_primary:Boolean(link.is_primary)}));
}
export function contactRelatedDealIds(companyId,contactId){return contactRelatedBusinesses(companyId,contactId).map(row=>row.id);}
export function contactBusinessIdSql(alias='ct'){
 if(!/^[a-z][a-z0-9_]*$/i.test(alias))throw new TypeError('Alias de pessoa inválido.');
 return `COALESCE((SELECT owned.id FROM approved_deals owned JOIN pipeline_stages own_stage ON own_stage.id=owned.stage_id AND own_stage.company_id=${alias}.company_id JOIN pipelines own_pipeline ON own_pipeline.id=own_stage.pipeline_id AND own_pipeline.company_id=${alias}.company_id WHERE owned.contact_id=${alias}.id ORDER BY owned.id DESC LIMIT 1),(SELECT related.id FROM deal_people linked JOIN approved_deals related ON related.id=linked.deal_id JOIN contacts related_primary ON related_primary.id=related.contact_id AND related_primary.company_id=linked.company_id JOIN pipeline_stages related_stage ON related_stage.id=related.stage_id AND related_stage.company_id=linked.company_id JOIN pipelines related_pipeline ON related_pipeline.id=related_stage.pipeline_id AND related_pipeline.company_id=linked.company_id WHERE linked.company_id=${alias}.company_id AND linked.contact_id=${alias}.id ORDER BY related.id DESC LIMIT 1))`;
}
export function attachContactBusinessLinks(companyId,records,{contactIdKey='id'}={}){
 const ids=[...new Set(records.map(record=>Number(record[contactIdKey])).filter(positive))];
 const byContact=new Map();
 for(const {contact_id,...link} of ids.length?contactBusinessLinks(companyId,ids):[]){
  if(!byContact.has(contact_id))byContact.set(contact_id,[]);
  byContact.get(contact_id).push({...link,is_primary:Boolean(link.is_primary)});
 }
 return records.map(record=>{
  const related=byContact.get(Number(record[contactIdKey]))||[];
  return {...record,related_deal_ids:related.map(row=>row.id),related_businesses:related};
 });
}
function personBody(body){if(!object(body)||Object.keys(body).some(name=>!personal.has(name)))throw fail('Informe somente os dados pessoais.');return body;}
function createOrFindPerson(companyId,input,organizationId){
 personBody(input);const name=String(input.name||'').trim().slice(0,120);if(!name)throw fail('Informe o nome da pessoa.');
 const phone=String(input.phone||'').trim(),digits=phone.replace(/\D/g,''),email=String(input.email||'').trim().toLowerCase();if(phone&&(digits.length<10||digits.length>15))throw fail('Informe um telefone válido.');if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw fail('Informe um e-mail válido.');
 const matches=all('SELECT * FROM contacts WHERE company_id=? AND((? IS NOT NULL AND phone=?) OR(? IS NOT NULL AND lower(email)=?)) ORDER BY id',[companyId,phone?`+${digits}`:null,phone?`+${digits}`:null,email||null,email||null]);
 if(matches.length>1)throw fail('Telefone e e-mail identificam pessoas diferentes. Selecione o contato existente.',409);
 if(matches[0]){if(phone&&matches[0].phone!==`+${digits}`)throw fail('O e-mail já está vinculado a outra pessoa. Selecione o cadastro existente.',409);return {id:matches[0].id,created:false};}
 const company=organizationId?organizationRecord(companyId,organizationId):null,custom=JSON.stringify({contact_name_manual:true});
 const id=Number(run("INSERT INTO contacts(company_id,name,phone,email,source,commercial_type,lifecycle,qualification,organization_id,company,custom_fields,updated_at) VALUES(?,?,?,?, 'manual','lead','lead','lead',?,?,?,?)",[companyId,name,phone?`+${digits}`:`manual:${companyId}:${randomUUID()}`,email||null,company?.id||null,company?.name||null,custom,now()]).lastInsertRowid);
 updateContactDetails(companyId,id,input,{sourceDealId:null});return {id,created:true};
}
export function mutateDealPerson(context,{method,dealId,personId=null,body={}}){
 const {companyId,userId}=writer(context),initial=ownedDeal(companyId,dealId);if(body?.expected_deal_uuid!==undefined&&body.expected_deal_uuid!==initial.workflow_uuid)throw fail('O negócio foi substituído. Atualize os dados.',409);
 const execute=()=>transaction(()=>{const deal=ownedDeal(companyId,dealId);version(deal,body,context);const payload={...body};delete payload.expected_deal_uuid;let changed=false,action,person;
  if(method==='POST'){
   if(!object(payload)||Object.keys(payload).some(key=>!['contact_id','person'].includes(key))||Boolean(payload.contact_id)===Boolean(payload.person))throw fail('Selecione uma pessoa existente ou informe os dados da nova pessoa.');
   if(payload.contact_id){if(!positive(payload.contact_id))throw fail('Pessoa inválida.');person=get('SELECT id FROM contacts WHERE id=? AND company_id=?',[Number(payload.contact_id),companyId]);if(!person)throw fail('Pessoa não encontrada nesta conta.',404);}
   else person=createOrFindPerson(companyId,payload.person,deal.organization_id||get('SELECT organization_id FROM contacts WHERE id=?',[deal.contact_id])?.organization_id);
   if(person.id!==deal.contact_id){if(get('SELECT count(*) AS n FROM deal_people WHERE deal_id=? AND company_id=?',[deal.id,companyId]).n>=100)throw fail('Este negócio já possui 100 pessoas adicionais.');changed=Boolean(run('INSERT OR IGNORE INTO deal_people(company_id,deal_id,contact_id,created_by) VALUES(?,?,?,?)',[companyId,deal.id,person.id,userId]).changes);action='deal_person_added';}
  }else{
   if(!positive(personId)||!get('SELECT id FROM contacts WHERE id=? AND company_id=?',[Number(personId),companyId])||Number(personId)!==deal.contact_id&&!get('SELECT 1 FROM deal_people WHERE company_id=? AND deal_id=? AND contact_id=?',[companyId,deal.id,Number(personId)]))throw fail('Pessoa não vinculada a este negócio.',404);
   person={id:Number(personId)};
   if(method==='PATCH'){personBody(payload);if(!Object.keys(payload).length)throw fail('Informe os dados pessoais a atualizar.');updateContactDetails(companyId,person.id,payload,{sourceDealId:deal.id});changed=true;action='deal_person_updated';}
   else if(method==='DELETE'){if(Object.keys(payload).length)throw fail('Informe somente o vínculo a remover.');if(person.id===deal.contact_id)throw fail('A pessoa principal preserva o histórico do negócio e não pode ser removida.',409);changed=Boolean(run('DELETE FROM deal_people WHERE company_id=? AND deal_id=? AND contact_id=?',[companyId,deal.id,person.id]).changes);action='deal_person_unlinked';}
   else throw fail('Operação não permitida.',405);
  }
  if(changed){touch(companyId,deal.id);run("INSERT INTO activities(contact_id,deal_id,actor_type,actor_id,action,description,metadata) VALUES(?,?,'human',?,?,?,?)",[deal.contact_id,deal.id,userId,action,action==='deal_person_added'?'Pessoa vinculada ao negócio.':action==='deal_person_updated'?'Dados pessoais atualizados.':'Vínculo adicional removido; cadastro e histórico da pessoa preservados.',JSON.stringify({company_id:companyId,person_id:person.id,deal_uuid:deal.workflow_uuid})]);}
  return {id:deal.id,workflow_uuid:deal.workflow_uuid};
 });
 return context.workflowIdempotencyKey?workflowIdempotent(companyId,`${method}:deal-people:${initial.workflow_uuid}:${personId||''}:actor:${userId}`,context.workflowIdempotencyKey,body,initial.contact_id,execute):execute();
}
export function mutateDealCompany(context,dealId,body={}){
 const {companyId,userId}=writer(context),initial=ownedDeal(companyId,dealId);if(!object(body)||Object.keys(body).some(key=>!['company','expected_deal_uuid'].includes(key))||!object(body.company))throw fail('Informe os dados da empresa do negócio.');if(body.expected_deal_uuid!==undefined&&body.expected_deal_uuid!==initial.workflow_uuid)throw fail('O negócio foi substituído. Atualize os dados.',409);
 const execute=()=>transaction(()=>{const deal=ownedDeal(companyId,dealId);version(deal,body,context);const company=saveOrganizationRecord(companyId,body.company,{currentId:deal.organization_id||get('SELECT organization_id FROM contacts WHERE id=?',[deal.contact_id])?.organization_id,skipDealId:deal.id});
  run('UPDATE deals SET organization_id=? WHERE id=?',[company.id,deal.id]);
  for(const person of all('SELECT id FROM contacts WHERE company_id=? AND(id=? OR id IN(SELECT contact_id FROM deal_people WHERE company_id=? AND deal_id=?))',[companyId,deal.contact_id,companyId,deal.id]))updateContactDetails(companyId,person.id,{organization_id:company.id},{allowOrganization:true,sourceDealId:deal.id});
  touch(companyId,deal.id);run("INSERT INTO activities(contact_id,deal_id,actor_type,actor_id,action,description,metadata) VALUES(?,?,'human',?,'deal_company_updated','Dados da empresa atualizados no cadastro compartilhado.',?)",[deal.contact_id,deal.id,userId,JSON.stringify({company_id:companyId,organization_id:company.id,deal_uuid:deal.workflow_uuid})]);return {id:deal.id,workflow_uuid:deal.workflow_uuid};
 });return context.workflowIdempotencyKey?workflowIdempotent(companyId,`PATCH:deal-company:${initial.workflow_uuid}:actor:${userId}`,context.workflowIdempotencyKey,body,initial.contact_id,execute):execute();
}
