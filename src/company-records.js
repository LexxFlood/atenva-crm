import {all,get,run,transaction,now} from './db.js';
import {refreshSelectedContactLeadScores} from './lead-scoring.js';
import {recalculateSelectedQualifications} from './qualification.js';

const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const clean=(value,max)=>String(value??'').trim().slice(0,max);
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const positive=value=>Number.isSafeInteger(Number(value))&&Number(value)>0;
export function organizationRecord(companyId,id){const record=positive(id)&&get('SELECT * FROM organizations WHERE id=? AND company_id=?',[Number(id),companyId]);if(!record)throw fail('Empresa não encontrada nesta conta.',404);return record;}
export function contactCompanyRecord(companyId,contactId){const contact=get('SELECT organization_id FROM contacts WHERE id=? AND company_id=?',[contactId,companyId]);if(!contact)throw fail('Pessoa não encontrada nesta conta.',404);return contact.organization_id?get('SELECT * FROM organizations WHERE id=? AND company_id=?',[contact.organization_id,companyId])||null:null;}
export function attachContactCompanies(companyId,records){const ids=[...new Set(records.map(record=>Number(record.organization_id)).filter(positive))],companies=new Map(ids.length?all('SELECT * FROM organizations WHERE company_id=? AND id IN(SELECT value FROM json_each(?))',[companyId,JSON.stringify(ids)]).map(record=>[record.id,record]):[]);return records.map(record=>({...record,company_record:companies.get(Number(record.organization_id))||null}));}
export function saveOrganizationRecord(companyId,input,{currentId=null,skipDealId=null}={}){return transaction(()=>{
 if(!object(input)||Object.keys(input).some(name=>!['id','name','legal_name','cnpj','domain','phone','email','socials','website','address','segment','expected_updated_at'].includes(name)))throw fail('Informe somente os dados da empresa.');
 const explicit=Object.hasOwn(input,'id');if(explicit&&!positive(input.id))throw fail('Empresa não encontrada nesta conta.',404);
 let current=explicit?organizationRecord(companyId,input.id):currentId?organizationRecord(companyId,currentId):null;
 const name=clean(input.name??current?.name,120);if(!name)throw fail('Informe o nome da empresa.');
 const matches=all('SELECT * FROM organizations WHERE company_id=? AND lower(trim(name))=lower(?) ORDER BY id',[companyId,name]);
 if(matches.length>1)throw fail('Há empresas com nomes iguais. Selecione o cadastro correto.',409);
 if(current&&matches[0]&&matches[0].id!==current.id)throw fail('Já existe uma empresa com esse nome. Selecione o cadastro existente.',409);
 if(!current&&matches[0])current=matches[0];
 if(input.expected_updated_at!==undefined&&input.expected_updated_at!==current?.updated_at)throw fail('O cadastro da empresa mudou. Atualize antes de salvar.',409);
 const values={name};
 for(const [key,max] of [['legal_name',160],['address',1000],['segment',100],['socials',1000]])if(input[key]!==undefined)values[key]=clean(input[key],max)||null;
 if(input.email!==undefined){const email=clean(input.email,254).toLowerCase();if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw fail('Informe um e-mail válido para a empresa.');values.email=email||null;}
 if(input.phone!==undefined){const phone=clean(input.phone,40),digits=phone.replace(/\D/g,'');if(phone&&(digits.length<8||digits.length>20))throw fail('Informe um telefone válido para a empresa.');values.phone=phone||null;}
 if(input.cnpj!==undefined){const raw=clean(input.cnpj,40),cnpj=raw.replace(/\D/g,'');if(raw&&cnpj.length!==14)throw fail('Informe um CNPJ com 14 dígitos.');if(cnpj&&get('SELECT id FROM organizations WHERE company_id=? AND cnpj=? AND id<>?',[companyId,cnpj,current?.id||0]))throw fail('Já existe uma empresa com esse CNPJ nesta conta.',409);values.cnpj=cnpj||null;}
 if(input.website!==undefined){const raw=clean(input.website,1000);if(raw){let url;try{url=new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw)?raw:'https://'+raw);}catch{throw fail('Informe um site válido para a empresa.');}if(!['http:','https:'].includes(url.protocol)||!url.hostname||url.username||url.password)throw fail('Informe um site HTTP ou HTTPS válido.');values.website=url.href;}else values.website=null;}
 if(input.domain!==undefined){const raw=clean(input.domain,253);if(raw){let url;try{url=new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw)?raw:'https://'+raw);}catch{throw fail('Informe um domínio válido.');}if(!['http:','https:'].includes(url.protocol)||!url.hostname||url.username||url.password)throw fail('Informe um domínio válido.');values.domain=url.hostname;}else values.domain=null;}
 const changed=!current||Object.entries(values).some(([key,value])=>(current[key]??null)!==(value??null));if(!changed)return current;
 const stamp=now();let id=current?.id;
 if(current){const entries=Object.entries(values);run(`UPDATE organizations SET ${entries.map(([key])=>key+'=?').join(',')},updated_at=? WHERE id=? AND company_id=?`,[...entries.map(([,value])=>value),stamp,id,companyId]);}
 else{id=Number(run('INSERT INTO organizations(company_id,name,updated_at) VALUES(?,?,?)',[companyId,name,stamp]).lastInsertRowid);const entries=Object.entries(values).filter(([key])=>key!=='name');if(entries.length)run(`UPDATE organizations SET ${entries.map(([key])=>key+'=?').join(',')} WHERE id=? AND company_id=?`,[...entries.map(([,value])=>value),id,companyId]);}
 // Legacy company-name caches follow the canonical company record. Touch the
 // corresponding business versions so live cards reject older projections.
 run('UPDATE contacts SET company=?,updated_at=? WHERE company_id=? AND organization_id=?',[name,stamp,companyId,id]);
 run('UPDATE deals SET updated_at=?,workflow_version=workflow_version+1 WHERE id<>? AND contact_id IN(SELECT id FROM contacts WHERE company_id=?) AND(organization_id=? OR contact_id IN(SELECT id FROM contacts WHERE company_id=? AND organization_id=?))',[stamp,skipDealId||0,companyId,id,companyId,id]);
 if(!current||Object.entries(values).some(([field,value])=>['name','segment'].includes(field)&&(current[field]??null)!==(value??null))){const affected=all('SELECT id FROM contacts WHERE company_id=? AND organization_id=?',[companyId,id]).map(contact=>contact.id);refreshSelectedContactLeadScores(companyId,affected);recalculateSelectedQualifications(companyId,affected);}
 return organizationRecord(companyId,id);
});}
