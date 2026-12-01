import {randomBytes} from 'node:crypto';
import {canonicalContactType,contactType,defaultContactTypes} from '../public/assets/contact-type-policy.js';
const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const protectedKeys=new Set(['lead','customer']);
const normalizeLabel=value=>typeof value==='string'?value.normalize('NFKC').trim().replace(/\s+/g,' '):'';
function companyKey(database,companyId){if(!Number.isSafeInteger(Number(companyId))||Number(companyId)<1)throw fail('Empresa inválida.');if(!database.prepare('SELECT 1 FROM company_profiles WHERE id=?').get(Number(companyId)))throw fail('Empresa não encontrada.',404);return `contact-types:${Number(companyId)}`;}
function catalog(database,companyId){
 const setting=companyKey(database,companyId);let stored=null;
 try{const parsed=JSON.parse(database.prepare('SELECT value FROM settings WHERE key=?').get(setting)?.value||'null');if(Array.isArray(parsed))stored=parsed;}catch{}
 const entries=[],seen=new Set();
 for(const item of stored||defaultContactTypes.map(([key,label])=>({key,label}))){
  const key=canonicalContactType(item?.key),label=normalizeLabel(item?.label);if(!key||!label||seen.has(key))continue;seen.add(key);
  entries.push({key,label,is_active:protectedKeys.has(key)||item.is_active!==false&&item.is_active!==0&&!item.retired});
 }
 // Preserve already customized permanent labels and their existing order.
 for(const key of protectedKeys)if(!seen.has(key)){entries.push({key,label:defaultContactTypes.find(([value])=>value===key)[1],is_active:true});seen.add(key);}
 const usage=new Map();for(const row of database.prepare('SELECT commercial_type,lifecycle,qualification,COUNT(*) AS total FROM contacts WHERE company_id=? GROUP BY commercial_type,lifecycle,qualification').all(Number(companyId))){const key=contactType(row);usage.set(key,(usage.get(key)||0)+Number(row.total));}
 // Imported keys remain usable until explicitly removed. A saved inactive
 // entry is a tombstone: existing usage must never reactivate that choice.
 for(const [key] of usage)if(!seen.has(key)){entries.push({key,label:key.slice(0,60),is_active:true});seen.add(key);}
 return {setting,entries,usage};
}
export function listContactTypes(database,companyId,{includeRetired=false}={}){
 const {entries,usage}=catalog(database,companyId);
 return entries.filter(item=>item.is_active||includeRetired).map(({key,label,is_active})=>({key,label,is_active,retired:!is_active,protected:protectedKeys.has(key),usage_count:usage.get(key)||0}));
}
// Retired keys cannot be newly assigned. An owned contact can retain its exact
// existing key while another field is edited, including legacy records.
export function validContactType(database,companyId,value,{currentType}={}){
 if(typeof value!=='string'||!canonicalContactType(value))return false;
 const key=canonicalContactType(value),active=listContactTypes(database,companyId);
 return active.some(item=>item.key===key)||(currentType!==undefined&&key===(typeof currentType==='object'?contactType(currentType):canonicalContactType(currentType)));
}
function saveCatalog(database,companyId,setting,entries){
 database.exec('SAVEPOINT contact_type_catalog');
 try{
  database.prepare('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at').run(setting,JSON.stringify(entries),new Date().toISOString());
  const result=listContactTypes(database,companyId,{includeRetired:true});database.exec('RELEASE SAVEPOINT contact_type_catalog');return result;
 }catch(error){database.exec('ROLLBACK TO SAVEPOINT contact_type_catalog; RELEASE SAVEPOINT contact_type_catalog');throw error;}
}
export function editContactTypes(database,companyId,method,typeKey,input={}){
 if(!['POST','PATCH','DELETE'].includes(method))throw fail('Ação inválida.');input=input&&typeof input==='object'&&!Array.isArray(input)?input:{};
 const {setting,entries}=catalog(database,companyId),key=canonicalContactType(typeKey),existing=entries.find(item=>item.key===key&&item.is_active);let next=entries;
 if(method!=='POST'&&!existing)throw fail('Tipo de contato não encontrado nesta empresa.',404);
 if(method!=='POST'&&protectedKeys.has(key))throw fail('Lead e Cliente são tipos permanentes e não podem ser editados ou excluídos.',409);
 if(method==='DELETE'){
  // Only retire the choice. Never reclassify contacts or touch their records,
  // commercial eligibility, conversations, businesses or history.
  next=entries.map(item=>item===existing?{...item,is_active:false}:item);
 }else{
  const label=normalizeLabel(input.label??input.name);if(!label||label.length>60||/[\u0000-\u001f\u007f]/.test(label))throw fail('Informe um nome de até 60 caracteres.');
  if(entries.some(item=>item.is_active&&item!==existing&&item.label.toLocaleLowerCase('pt-BR')===label.toLocaleLowerCase('pt-BR')))throw fail('Já existe um tipo de contato com esse nome.',409);
  if(method==='POST'){if(entries.filter(item=>item.is_active).length>=100)throw fail('Use até 100 tipos de contato.');next=[...entries,{key:`custom_${randomBytes(8).toString('hex')}`,label,is_active:true}];}
  else next=entries.map(item=>item===existing?{...item,label}:item);
 }
 return saveCatalog(database,companyId,setting,next);
}
export function reorderContactTypes(database,companyId,keys){
 const {setting,entries}=catalog(database,companyId),active=entries.filter(item=>item.is_active),byKey=new Map(active.map(item=>[item.key,item]));
 if(!Array.isArray(keys)||keys.some(key=>typeof key!=='string'||!key)||new Set(keys).size!==keys.length)throw fail('Informe uma ordem válida para os tipos de contato.');
 if(keys.length!==active.length||keys.some(key=>!byKey.has(key)))throw fail('Os tipos de contato mudaram. Atualize a lista antes de ordenar novamente.',409);
 return saveCatalog(database,companyId,setting,[...keys.map(key=>byKey.get(key)),...entries.filter(item=>!item.is_active)]);
}
