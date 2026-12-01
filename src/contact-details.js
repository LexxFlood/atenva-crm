import {randomBytes,createHash} from 'node:crypto';
import {all,get,run,transaction,asJson,now} from './db.js';
import {contactName} from '../public/assets/contact-name.js';
import {contactCompanyRecord,saveOrganizationRecord} from './company-records.js';
import {refreshContactLeadScores} from './lead-scoring.js';
import {recalculateContactQualification} from './qualification.js';

const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const text=(value,max)=>String(value??'').trim().slice(0,max);
const fieldsOf=value=>{const parsed=asJson(value,{});return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:{};};
// This projection uses the same manual-name rule as the shared browser helper.
// It never rewrites whatsapp_profile_name or requires a per-row database read.
export function contactNameSql(alias='ct'){
 if(!/^[a-z][a-z0-9_]*$/i.test(alias))throw new TypeError('Alias de contato inválido.');
 return `CASE WHEN json_extract(CASE WHEN json_valid(${alias}.custom_fields) AND json_type(${alias}.custom_fields)='object' THEN ${alias}.custom_fields ELSE '{}' END,'$.contact_name_manual')=1 THEN ${alias}.name ELSE COALESCE(NULLIF(trim(${alias}.whatsapp_profile_name),''),NULLIF(trim(${alias}.name),''),${alias}.phone) END`;
}
export function withContactName(record,{deal=false}={}){return record?{...record,[deal?'contact_display_name':'display_name']:contactName(record)}:record;}
// A small change marker lets the live Kanban hydrate changed card metadata
// without downloading every business or changing received-message ordering.
export function dealRecordVersionSql(deal='d',contact='ct'){
 if(![deal,contact].every(alias=>/^[a-z][a-z0-9_]*$/i.test(alias)))throw new TypeError('Alias de negócio inválido.');
 return `json_array(${deal}.workflow_version,${deal}.updated_at,${deal}.owner_id,${deal}.title,${deal}.value_cents,${deal}.lead_source_id,${deal}.lead_temperature,${deal}.organization_id,${contact}.updated_at,${contact}.name,${contact}.whatsapp_profile_name,${contact}.phone,${contact}.email,${contact}.social,${contact}.address,${contact}.job_title,${contact}.company,${contact}.organization_id,${contact}.segment,${contact}.location,${contact}.notes,${contact}.source,${contact}.profile_picture_url,${contact}.custom_fields)`;
}
export function withDealRecordVersion(record){return record?.record_version?{...record,record_version:createHash('sha256').update(record.record_version).digest('base64url')}:record;}

export function updateContactDetails(companyId,contactId,input,{allowCustomFields=false,allowSource=false,allowPicture=false,allowConsent=false,allowOrganization=false,emptyName='error',sourceDealId=null}={}){return transaction(()=>{
 const current=get('SELECT * FROM contacts WHERE id=? AND company_id=?',[contactId,companyId]);
 if(!current)throw fail('Contato não encontrado.',404);
 if(!input||typeof input!=='object'||Array.isArray(input))throw fail('Dados de contato inválidos.');
 if(input.expected_updated_at!==undefined&&input.expected_updated_at!==current.updated_at)throw fail('O cadastro da pessoa mudou. Atualize os dados antes de salvar.',409);
 const businesses=all(`SELECT id,workflow_version FROM deals WHERE contact_id=? UNION
 SELECT d.id,d.workflow_version FROM deal_people person JOIN deals d ON d.id=person.deal_id
 JOIN contacts primary_person ON primary_person.id=d.contact_id AND primary_person.company_id=person.company_id
 WHERE person.company_id=? AND person.contact_id=?`,[contactId,companyId,contactId]);
 const values={},custom=fieldsOf(current.custom_fields);let customChanged=false;
 if(input.name!==undefined){const name=text(input.name,120)|| (emptyName==='fallback'?'Contato sem nome':'');if(!name)throw fail('Informe o nome do contato.');values.name=name;if(name!==current.name){custom.contact_name_manual=true;customChanged=true;}}
 if(input.email!==undefined){const email=text(input.email,160).toLowerCase();if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw fail('Informe um e-mail válido.');values.email=email||null;}
 if(input.phone!==undefined){const raw=text(input.phone,120),digits=raw.replace(/\D/g,'');if(raw&&(digits.length<10||digits.length>15))throw fail('Telefone inválido');const phone=raw?`+${digits}`:current.phone.startsWith('manual:')?current.phone:`manual:${companyId}:${Date.now()}:${randomBytes(4).toString('hex')}`;if(get('SELECT id FROM contacts WHERE company_id=? AND phone=? AND id<>?',[companyId,phone,contactId]))throw fail('Este telefone já pertence a outro contato.',409);values.phone=phone;}
 for(const [name,max] of [['segment',100],['location',160],['notes',1000]])if(input[name]!==undefined)values[name]=text(input[name],max)||null;
 for(const [name,max] of [['social',1000],['address',1000],['job_title',160]])if(input[name]!==undefined){values[name]=text(input[name],max)||null;custom[name]=values[name]||'';customChanged=true;}
 if(allowSource&&input.source!==undefined){const source=text(input.source,120),known=['manual','whatsapp','instagram','facebook','meta_ads','google_ads','indicacao','organico','outro'].includes(source)||source===current.source||get('SELECT 1 FROM company_lead_sources WHERE company_id=? AND code=? AND is_active=1',[companyId,source]);values.source=known?source:'manual';if(values.source!==current.source){custom.channel_source_manual=true;customChanged=true;}}
 if(allowPicture&&input.profile_picture_url!==undefined){const picture=text(input.profile_picture_url,1000);if(picture&&!/^https:\/\//i.test(picture))throw fail('A foto precisa usar uma URL HTTPS válida.');values.profile_picture_url=picture||null;}
 if(allowConsent&&input.consent_status!==undefined){if(!['unknown','granted','revoked'].includes(input.consent_status))throw fail('Selecione uma autorização de contato válida.');values.consent_status=input.consent_status;}
 if(allowCustomFields&&input.custom_fields!==undefined){if(!input.custom_fields||typeof input.custom_fields!=='object'||Array.isArray(input.custom_fields))throw fail('Dados complementares inválidos.');for(const name of ['first_name','last_name','social','address','job_title','client_type','budget','payment_method','objective'])if(Object.hasOwn(input.custom_fields,name)){custom[name]=text(input.custom_fields[name],['objective','social','address'].includes(name)?1000:240);if(['social','address','job_title'].includes(name)&&input[name]===undefined)values[name]=custom[name]||null;customChanged=true;}}
 let organization;
 if(allowOrganization&&input.organization_id!==undefined){if(input.organization_id===null||input.organization_id==='')organization=null;else{const id=Number(input.organization_id);if(!Number.isSafeInteger(id)||id<1)throw fail('Empresa não encontrada.',404);organization=get('SELECT id,name FROM organizations WHERE id=? AND company_id=?',[id,companyId]);if(!organization)throw fail('Empresa não encontrada.',404);}values.organization_id=organization?.id||null;values.company=organization?.name||null;}
 if(input.company!==undefined){const name=text(input.company,120);if(name){run('INSERT OR IGNORE INTO organizations(company_id,name) VALUES(?,?)',[companyId,name]);organization=get('SELECT id,name FROM organizations WHERE company_id=? AND lower(name)=lower(?)',[companyId,name]);}else organization=null;values.company=organization?.name||null;values.organization_id=organization?.id||null;}
 if(Object.hasOwn(input,'company_record')){if(input.company_record===null){values.company=null;values.organization_id=null;}else{organization=saveOrganizationRecord(companyId,input.company_record,{currentId:current.organization_id,skipDealId:sourceDealId});values.company=organization.name;values.organization_id=organization.id;}}
 if(customChanged)values.custom_fields=JSON.stringify(custom);
 const entries=Object.entries(values);if(!entries.length)return withContactName(current);
 const latest=get('SELECT updated_at FROM contacts WHERE id=? AND company_id=?',[contactId,companyId]),previous=String(latest.updated_at||'').replace(' ','T'),previousTime=Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/i.test(previous)?previous:previous+'Z')||0,stamp=new Date(Math.max(Date.now(),previousTime+1)).toISOString();
 run(`UPDATE contacts SET ${entries.map(([name])=>`${name}=?`).join(',')},updated_at=? WHERE id=? AND company_id=?`,[...entries.map(([,value])=>value),stamp,contactId,companyId]);
 if(Object.hasOwn(values,'organization_id')&&(values.organization_id??null)!==(current.organization_id??null)){
  // An explicit company selected for a different business remains independent;
  // current open businesses following this person's old company follow the edit.
  run("UPDATE deals SET organization_id=?,updated_at=? WHERE contact_id=? AND status='open' AND id<>? AND(organization_id IS NULL OR organization_id IS ?)",[values.organization_id,stamp,contactId,sourceDealId||0,current.organization_id]);
  if(sourceDealId)run("UPDATE deals SET organization_id=?,updated_at=? WHERE id=? AND contact_id=? AND status='open' AND(organization_id IS NULL OR organization_id IS ?)",[values.organization_id,now(),sourceDealId,contactId,current.organization_id]);
 }
 // Every business projects the same person. Touch each affected version once,
 // including primary links, so live cards refresh and older forms reject stale
 // identities. Company edits may already have touched a version in this save.
 // The calling business owns its own version increment when sourceDealId is set.
 for(const business of businesses)if(business.id!==Number(sourceDealId))run('UPDATE deals SET updated_at=?,workflow_version=workflow_version+1 WHERE id=? AND workflow_version=? AND contact_id IN(SELECT id FROM contacts WHERE company_id=?)',[stamp,business.id,business.workflow_version,companyId]);
 if(entries.some(([field,value])=>['name','phone','email','company','segment','location','organization_id','custom_fields'].includes(field)&&(current[field]??null)!==(value??null))){refreshContactLeadScores(contactId,{companyId});recalculateContactQualification(contactId);}
 // Qualification also touches this person; retain the edit's monotonic token
 // when its timestamp is ahead of a fast follow-up calculation's wall clock.
 run('UPDATE contacts SET updated_at=? WHERE id=? AND company_id=? AND julianday(updated_at)<julianday(?)',[stamp,contactId,companyId,stamp]);
 const saved=withContactName(get('SELECT * FROM contacts WHERE id=? AND company_id=?',[contactId,companyId]));return {...saved,company_record:contactCompanyRecord(companyId,contactId)};
});}
