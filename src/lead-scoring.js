import {all,asJson,get,now,run,transaction} from './db.js';
import {contactProfile,profileLabels,validProfileValue} from './lead-profile.js';
import {defaultScoreWeights,normalizeScoreWeights} from '../public/assets/lead-score-policy.js';
export {defaultScoreWeights,normalizeScoreWeights} from '../public/assets/lead-score-policy.js';

const fields=Object.keys(profileLabels);
const fail=message=>Object.assign(new Error(message),{statusCode:400});
const ownedCompany=value=>{const id=Number(value);if(!Number.isSafeInteger(id)||id<1)throw fail('Organização inválida para a pontuação.');return id;};
const key=companyId=>`qualification-score-weights:${ownedCompany(companyId)}`;

export function qualificationScoreWeights(companyId){
 const stored=get('SELECT value FROM settings WHERE key=?',[key(companyId)]);
 if(stored){try{return normalizeScoreWeights(asJson(stored.value,null));}catch{}}
 return {...defaultScoreWeights};
}
export function saveQualificationScoreWeights(companyId,value){
 const weights=normalizeScoreWeights(value);
 run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[key(companyId),JSON.stringify(weights),now()]);
 return weights;
}
export function validScoreValue(field,value){
 const placeholderName=field==='name'&&typeof value==='string'&&(/^(?:novo contato|contato sem nome)$/i.test(value.trim())||/^\+?[\d\s()-]+$/.test(value.trim()));
 return !placeholderName&&validProfileValue(field,value);
}

export function leadScoreDetails(contact,config=null){
 if(!contact)return {score:0,earned:0,total:0,fields:[]};
 if(config?.company_id!=null&&Number(config.company_id)!==Number(contact.company_id))throw fail('Os critérios de pontuação pertencem a outra organização.');
 const weights=config?.score_weights?normalizeScoreWeights(config.score_weights):contact.company_id?qualificationScoreWeights(contact.company_id):{...defaultScoreWeights};
 const custom=asJson(contact.custom_fields,{}),safeCustom=custom&&typeof custom==='object'&&!Array.isArray(custom)?custom:{};
 const organization=contact.organization_id&&contact.company_id?get('SELECT name,segment FROM organizations WHERE id=? AND company_id=?',[contact.organization_id,contact.company_id]):null;
 const profile=contactProfile({...contact,...(organization?{company:organization.name,segment:organization.segment}:{}),custom_fields:JSON.stringify(safeCustom)});
 const results=fields.filter(field=>weights[field]>0).map(field=>{
  return {field,weight:weights[field],matched:validScoreValue(field,profile[field])};
 });
 const total=results.reduce((sum,item)=>sum+item.weight,0),earned=results.reduce((sum,item)=>sum+(item.matched?item.weight:0),0);
 return {score:total?Math.round(earned/total*100):0,earned,total,fields:results};
}
export function leadScore(contact,config=null){return leadScoreDetails(contact,config).score;}

const projection='ct.id,ct.company_id,ct.name,ct.phone,ct.email,COALESCE(o.name,ct.company) AS company,CASE WHEN o.id IS NOT NULL THEN o.segment ELSE ct.segment END AS segment,ct.location,ct.custom_fields';
const contactsFrom='contacts ct LEFT JOIN organizations o ON o.id=ct.organization_id AND o.company_id=ct.company_id';
export function decorateDealScores(companyId,rows,{contactIdKey='contact_id',scoreKey='score'}={}){
 const company=ownedCompany(companyId);if(!Array.isArray(rows))return rows;
 const config={score_weights:qualificationScoreWeights(company)},ids=[...new Set(rows.map(row=>Number(row?.[contactIdKey])).filter(id=>Number.isSafeInteger(id)&&id>0))],scores=new Map();
 for(let offset=0;offset<ids.length;offset+=256){const batch=ids.slice(offset,offset+256);for(const contact of all(`SELECT ${projection} FROM ${contactsFrom} WHERE ct.company_id=? AND ct.id IN(${batch.map(()=>'?').join(',')})`,[company,...batch]))scores.set(contact.id,leadScore(contact,config));}
 return rows.map(row=>scores.has(Number(row?.[contactIdKey]))?{...row,[scoreKey]:scores.get(Number(row[contactIdKey]))}:row);
}

export function refreshContactLeadScores(contactId,{companyId=null,config=null}={}){
 const company=companyId==null?null:ownedCompany(companyId),contact=get(`SELECT ${projection} FROM ${contactsFrom} WHERE ct.id=?${company==null?'':' AND ct.company_id=?'}`,company==null?[contactId]:[contactId,company]);
 if(!contact)return null;
 const score=leadScore(contact,config),deals=all('SELECT id,score FROM approved_deals WHERE contact_id=?',[contact.id]);
 if(deals.some(deal=>Number(deal.score)!==score))run('UPDATE deals SET score=?,updated_at=? WHERE contact_id=? AND id IN(SELECT id FROM approved_deals WHERE contact_id=?) AND score IS NOT ?',[score,now(),contact.id,contact.id,score]);
 return {contact_id:contact.id,company_id:contact.company_id,score,updated_deals:deals.filter(deal=>Number(deal.score)!==score).length};
}
export function refreshCompanyLeadScores(companyId,config=null){return transaction(()=>{
 const company=ownedCompany(companyId),criteria=config||{score_weights:qualificationScoreWeights(company)};let cursor=0,contacts=0,updated=0;
 if(criteria.company_id!=null&&Number(criteria.company_id)!==company)throw fail('Os critérios de pontuação pertencem a outra organização.');
 for(;;){
  const batch=all(`SELECT ${projection} FROM ${contactsFrom} WHERE ct.company_id=? AND ct.id>? AND EXISTS(SELECT 1 FROM approved_deals d WHERE d.contact_id=ct.id) ORDER BY ct.id LIMIT 256`,[company,cursor]);if(!batch.length)break;
  updated+=refreshBatch(batch,criteria);
  contacts+=batch.length;cursor=batch.at(-1).id;
 }
 return {company_id:company,contacts,updated_deals:updated};
});}

function refreshBatch(batch,criteria){
 const ids=batch.map(contact=>contact.id),changed=new Set(),scores=new Map(batch.map(contact=>[contact.id,leadScore(contact,criteria)]));let updated=0;
 for(const deal of all(`SELECT id,contact_id,score FROM approved_deals WHERE contact_id IN(${ids.map(()=>'?').join(',')})`,ids)){if(Number(deal.score)!==scores.get(deal.contact_id)){changed.add(deal.contact_id);updated++;}}
 for(const contactId of changed){const score=scores.get(contactId);run('UPDATE deals SET score=?,updated_at=? WHERE contact_id=? AND id IN(SELECT id FROM approved_deals WHERE contact_id=?) AND score IS NOT ?',[score,now(),contactId,contactId,score]);}
 return updated;
}
export function refreshSelectedContactLeadScores(companyId,contactIds,config=null){return transaction(()=>{
 const company=ownedCompany(companyId),ids=[...new Set(contactIds.map(Number).filter(id=>Number.isSafeInteger(id)&&id>0))];
 if(!ids.length)return {company_id:company,contacts:0,updated_deals:0};
 const criteria=config||{score_weights:qualificationScoreWeights(company)};if(criteria.company_id!=null&&Number(criteria.company_id)!==company)throw fail('Os critérios de pontuação pertencem a outra organização.');let contacts=0,updated=0;
 for(let offset=0;offset<ids.length;offset+=256){const selected=ids.slice(offset,offset+256),batch=all(`SELECT ${projection} FROM ${contactsFrom} WHERE ct.company_id=? AND ct.id IN(${selected.map(()=>'?').join(',')})`,[company,...selected]);if(!batch.length)continue;contacts+=batch.length;updated+=refreshBatch(batch,criteria);}
 return {company_id:company,contacts,updated_deals:updated};
});}
