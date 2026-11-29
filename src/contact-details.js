import {randomBytes,createHash} from 'node:crypto';
import {get,run,transaction,asJson,now} from './db.js';
import {contactName} from '../public/assets/contact-name.js';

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
 return `json_array(${deal}.workflow_version,${deal}.updated_at,${deal}.owner_id,${deal}.title,${deal}.value_cents,${deal}.lead_source_id,${deal}.lead_temperature,${contact}.updated_at,${contact}.name,${contact}.whatsapp_profile_name,${contact}.phone,${contact}.email,${contact}.company,${contact}.organization_id,${contact}.segment,${contact}.location,${contact}.notes,${contact}.source,${contact}.profile_picture_url,${contact}.custom_fields)`;
}
export function withDealRecordVersion(record){return record?.record_version?{...record,record_version:createHash('sha256').update(record.record_version).digest('base64url')}:record;}

export function updateContactDetails(companyId,contactId,input,{allowCustomFields=false,allowSource=false,allowPicture=false,allowConsent=false,allowOrganization=false,emptyName='error'}={}){return transaction(()=>{
 const current=get('SELECT * FROM contacts WHERE id=? AND company_id=?',[contactId,companyId]);
 if(!current)throw fail('Contato não encontrado.',404);
 if(!input||typeof input!=='object'||Array.isArray(input))throw fail('Dados de contato inválidos.');
 const values={},custom=fieldsOf(current.custom_fields);let customChanged=false;
 if(input.name!==undefined){const name=text(input.name,120)|| (emptyName==='fallback'?'Contato sem nome':'');if(!name)throw fail('Informe o nome do contato.');values.name=name;if(name!==current.name){custom.contact_name_manual=true;customChanged=true;}}
 if(input.email!==undefined){const email=text(input.email,160).toLowerCase();if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw fail('Informe um e-mail válido.');values.email=email||null;}
 if(input.phone!==undefined){const raw=text(input.phone,120),digits=raw.replace(/\D/g,'');if(raw&&(digits.length<10||digits.length>15))throw fail('Telefone inválido');const phone=raw?`+${digits}`:current.phone.startsWith('manual:')?current.phone:`manual:${companyId}:${Date.now()}:${randomBytes(4).toString('hex')}`;if(get('SELECT id FROM contacts WHERE company_id=? AND phone=? AND id<>?',[companyId,phone,contactId]))throw fail('Este telefone já pertence a outro contato.',409);values.phone=phone;}
 for(const [name,max] of [['segment',100],['location',160],['notes',1000]])if(input[name]!==undefined)values[name]=text(input[name],max)||null;
 if(allowSource&&input.source!==undefined){const source=text(input.source,120),known=['manual','whatsapp','instagram','facebook','meta_ads','google_ads','indicacao','organico','outro'].includes(source)||source===current.source||get('SELECT 1 FROM company_lead_sources WHERE company_id=? AND code=? AND is_active=1',[companyId,source]);values.source=known?source:'manual';if(values.source!==current.source){custom.channel_source_manual=true;customChanged=true;}}
 if(allowPicture&&input.profile_picture_url!==undefined){const picture=text(input.profile_picture_url,1000);if(picture&&!/^https:\/\//i.test(picture))throw fail('A foto precisa usar uma URL HTTPS válida.');values.profile_picture_url=picture||null;}
 if(allowConsent&&input.consent_status!==undefined){if(!['unknown','granted','revoked'].includes(input.consent_status))throw fail('Selecione uma autorização de contato válida.');values.consent_status=input.consent_status;}
 if(allowCustomFields&&input.custom_fields!==undefined){if(!input.custom_fields||typeof input.custom_fields!=='object'||Array.isArray(input.custom_fields))throw fail('Dados complementares inválidos.');for(const name of ['first_name','last_name','social','client_type','budget','payment_method','objective'])if(Object.hasOwn(input.custom_fields,name)){custom[name]=text(input.custom_fields[name],name==='objective'?1000:240);customChanged=true;}}
 let organization;
 if(allowOrganization&&input.organization_id!==undefined){if(input.organization_id===null||input.organization_id==='')organization=null;else{const id=Number(input.organization_id);if(!Number.isSafeInteger(id)||id<1)throw fail('Empresa não encontrada.',404);organization=get('SELECT id,name FROM organizations WHERE id=? AND company_id=?',[id,companyId]);if(!organization)throw fail('Empresa não encontrada.',404);}values.organization_id=organization?.id||null;values.company=organization?.name||null;}
 if(input.company!==undefined){const name=text(input.company,120);if(name){run('INSERT OR IGNORE INTO organizations(company_id,name) VALUES(?,?)',[companyId,name]);organization=get('SELECT id,name FROM organizations WHERE company_id=? AND lower(name)=lower(?)',[companyId,name]);}else organization=null;values.company=organization?.name||null;values.organization_id=organization?.id||null;}
 if(customChanged)values.custom_fields=JSON.stringify(custom);
 const entries=Object.entries(values);if(!entries.length)return withContactName(current);
 run(`UPDATE contacts SET ${entries.map(([name])=>`${name}=?`).join(',')},updated_at=? WHERE id=? AND company_id=?`,[...entries.map(([,value])=>value),now(),contactId,companyId]);
 return withContactName(get('SELECT * FROM contacts WHERE id=? AND company_id=?',[contactId,companyId]));
});}
