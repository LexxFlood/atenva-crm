import {randomBytes} from 'node:crypto';
import {canonicalContactType,contactType,defaultContactTypes} from '../public/assets/contact-type-policy.js';
const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const protectedKeys=new Set(['lead','customer']);
const normalizeLabel=value=>typeof value==='string'?value.normalize('NFKC').trim().replace(/\s+/g,' '):'';
function companyKey(database,companyId){if(!Number.isSafeInteger(Number(companyId))||Number(companyId)<1)throw fail('Empresa inválida.');if(!database.prepare('SELECT 1 FROM company_profiles WHERE id=?').get(Number(companyId)))throw fail('Empresa não encontrada.',404);return `contact-types:${Number(companyId)}`;}
function catalog(database,companyId){
 const setting=companyKey(database,companyId);let stored=null;
 try{const parsed=JSON.parse(database.prepare('SELECT value FROM settings WHERE key=?').get(setting)?.value||'null');if(Array.isArray(parsed))stored=parsed;}catch{}
 const entries=(stored||defaultContactTypes.map(([key,label])=>({key,label}))).filter(item=>item&&typeof item.key==='string'&&item.key&&normalizeLabel(item.label)).map(item=>({key:item.key,label:normalizeLabel(item.label),is_active:item.is_active!==false}));
 for(const key of protectedKeys)if(!entries.some(item=>item.key===key&&item.is_active))entries.push({key,label:defaultContactTypes.find(([value])=>value===key)[1],is_active:true});
 const usage=new Map();for(const row of database.prepare('SELECT commercial_type,lifecycle,qualification,COUNT(*) AS total FROM contacts WHERE company_id=? GROUP BY commercial_type,lifecycle,qualification').all(Number(companyId))){const key=contactType(row);usage.set(key,(usage.get(key)||0)+Number(row.total));}
 // Preserve imported/legacy classifications instead of silently treating them
 // as leads. A later removal explicitly reassigns their existing contacts.
 for(const [key] of usage)if(!entries.some(item=>item.key===key&&item.is_active))entries.push({key,label:key.slice(0,60),is_active:true});
 return {setting,entries,usage};
}
export function listContactTypes(database,companyId){const {entries,usage}=catalog(database,companyId);return entries.filter(item=>item.is_active).map(({key,label})=>({key,label,protected:protectedKeys.has(key),usage_count:usage.get(key)||0}));}
export function validContactType(database,companyId,value){return typeof value==='string'&&listContactTypes(database,companyId).some(item=>item.key===canonicalContactType(value));}
export function editContactTypes(database,companyId,method,typeKey,input={}, {actorId=null,reconcileContact}={}){
 if(!['POST','PATCH','DELETE'].includes(method))throw fail('Ação inválida.');input=input&&typeof input==='object'&&!Array.isArray(input)?input:{};
 const {setting,entries}=catalog(database,companyId),key=canonicalContactType(typeKey),existing=entries.find(item=>item.key===key&&item.is_active);let next=entries;
 if(method!=='POST'&&!existing)throw fail('Tipo de contato não encontrado nesta empresa.',404);
 let replacement=null;
 if(method==='DELETE'){
  if(protectedKeys.has(key))throw fail('Lead e Cliente são tipos protegidos e não podem ser excluídos.',409);
  replacement=entries.find(item=>item.is_active&&item.key===input.replacement_key&&item.key!==key);if(!replacement)throw fail('Escolha outro tipo desta empresa para os contatos existentes.');
  next=entries.map(item=>item===existing?{...item,is_active:false}:item);
 }else{
  const label=normalizeLabel(input.label??input.name);if(!label||label.length>60||/[\u0000-\u001f\u007f]/.test(label))throw fail('Informe um nome de até 60 caracteres.');
  if(entries.some(item=>item.is_active&&item!==existing&&item.label.toLocaleLowerCase('pt-BR')===label.toLocaleLowerCase('pt-BR')))throw fail('Já existe um tipo de contato com esse nome.',409);
  if(method==='POST'){if(entries.filter(item=>item.is_active).length>=100)throw fail('Use até 100 tipos de contato.');next=[...entries,{key:`custom_${randomBytes(8).toString('hex')}`,label,is_active:true}];}
  else next=entries.map(item=>item===existing?{...item,label}:item);
 }
 database.exec('SAVEPOINT contact_type_catalog');
 try{
  const instant=new Date().toISOString();
  database.prepare('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at').run(setting,JSON.stringify(next),instant);
  if(replacement){
   const affected=database.prepare('SELECT id,commercial_type,lifecycle,qualification FROM contacts WHERE company_id=?').all(Number(companyId)).filter(contact=>contactType(contact)===key);
   for(const contact of affected){
    database.prepare('UPDATE contacts SET commercial_type=?,lifecycle=?,qualification=?,updated_at=? WHERE id=? AND company_id=?').run(replacement.key,replacement.key==='customer'?'customer':'lead',replacement.key==='customer'?'customer':'lead',instant,contact.id,Number(companyId));
    database.prepare("INSERT INTO activities(contact_id,actor_type,actor_id,action,description,metadata) VALUES(?,'human',?,'contact_classified',?,?)").run(contact.id,actorId,`Tipo ${existing.label} excluído; contato reclassificado como ${replacement.label}.`,JSON.stringify({previous_type:contact.commercial_type||key,commercial_type:replacement.key,catalog_type_removed:key}));
    if(reconcileContact)reconcileContact(Number(companyId),contact.id,{actorId,createCustomer:false});
   }
  }
  const result=listContactTypes(database,companyId);database.exec('RELEASE SAVEPOINT contact_type_catalog');return result;
 }catch(error){database.exec('ROLLBACK TO SAVEPOINT contact_type_catalog; RELEASE SAVEPOINT contact_type_catalog');throw error;}
}
