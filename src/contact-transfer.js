import {db,all,get,run,transaction,now,asJson} from './db.js';
import {requireRole} from './auth.js';
import {requirePermission} from './role-permissions.js';
import {leadSources} from './lead-sources.js';
import {contactType,contactTypes} from '../public/assets/contact-type-policy.js';
import {listContactTypes} from './contact-types.js';
import {importError,importText,importKey,importHash,importPhone,readImportSheet,mapImportSheet,mappedImportRow,publicImportFields} from './import-sheet.js';

export const contactImportFields=[
 {key:'name',label:'Nome do contato',required:true,aliases:['nome','contato','pessoa','contact_name','nome_do_contato']},
 {key:'phone',label:'Telefone / WhatsApp',aliases:['telefone','celular','whatsapp','numero','telefone_whatsapp']},
 {key:'email',label:'E-mail',aliases:['e_mail','mail']},
 {key:'company',label:'Empresa',aliases:['empresa','organizacao']},
 {key:'segment',label:'Segmento',aliases:['segmento']},
 {key:'notes',label:'Observações',aliases:['observacoes','notas']},
 {key:'commercial_type',label:'Tipo de contato',aliases:['tipo','tipo_de_contato','classificacao']},
 {key:'source',label:'Origem',aliases:['origem','canal_de_origem','lead_source','lead_source_id']}
];
export const contactExportFields=[['name','Nome'],['phone','Telefone'],['email','E-mail'],['company','Empresa'],['commercial_type','Tipo de contato'],['source','Origem'],['pipeline_name','Funil'],['stage_name','Etapa'],['value_cents','Valor em centavos'],['deal_status','Status do negócio'],['owner_name','Responsável'],['lead_temperature','Intenção'],['notes','Observações'],['created_at','Criado em'],['updated_at','Atualizado em']].map(([key,label])=>({key,label}));
const typeAliases={lead:'lead',prospect:'prospect',cliente:'customer',customer:'customer',colaborador:'staff',funcionario:'staff',atendente:'staff',staff:'staff',employee:'staff',collaborator:'staff',parceiro:'partner',partner:'partner',outros:'other',outro:'other',other:'other',fornecedor:'other',supplier:'other'};
export function importContactIndex(companyId){
 const byPhone=new Map(),byEmail=new Map();for(const row of all('SELECT * FROM contacts WHERE company_id=?',[companyId])){const phone=importPhone(row.phone)||importPhone(asJson(row.custom_fields,{}).manual_phone)||importPhone(row.whatsapp_id);if(phone){if(!byPhone.has(phone))byPhone.set(phone,[]);byPhone.get(phone).push(row);}const email=importText(row.email).toLowerCase();if(email){if(!byEmail.has(email))byEmail.set(email,[]);byEmail.get(email).push(row);}}
 return {byPhone,byEmail};
}
export function resolveImportSource(raw,sources){
 if(!raw)return {source:null};const key=importKey(raw),matches=sources.filter(item=>String(item.id)===raw||importKey(item.name)===key||importKey(item.code)===key);
 return matches.length===1?{source:matches[0]}:{source:null,error:'Origem não encontrada. Crie a origem nas Preferências da empresa ou use o nome exato de uma origem ativa.'};
}
export function prepareImportContact(data,index,sources,{requiredName=true,defaultType='lead',typeCatalog=contactTypes.map(([key,label])=>({key,label}))}={}){
 const errors=[],name=importText(data.name).slice(0,120),rawPhone=importText(data.phone),phone=importPhone(rawPhone),email=importText(data.email).toLowerCase();
 if(requiredName&&!name)errors.push('Informe o nome do contato.');if(rawPhone&&!phone)errors.push('Telefone inválido. Informe DDD e número; para outros países, inclua o código do país.');if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))errors.push('E-mail inválido.');if(!phone&&!email)errors.push('Informe pelo menos telefone ou e-mail para identificar o contato.');
 if(email.length>254)errors.push('O e-mail deve ter até 254 caracteres.');
 const phoneMatches=phone?index.byPhone.get(phone)||[]:[],emailMatches=email?index.byEmail.get(email)||[]:[];
 if(phoneMatches.length>1||emailMatches.length>1)errors.push('Identificação ambígua: há mais de um contato com este telefone ou e-mail. Corrija os cadastros antes de importar.');
 const phoneMatch=phoneMatches[0],emailMatch=emailMatches[0];if(phoneMatch&&emailMatch&&phoneMatch.id!==emailMatch.id)errors.push('Telefone e e-mail pertencem a contatos diferentes. Corrija esta linha.');
 const contact=phoneMatch||emailMatch||null,sourceResult=resolveImportSource(importText(data.source),sources);if(sourceResult.error)errors.push(sourceResult.error);
 const suppliedType=importText(data.commercial_type),typeKey=importKey(suppliedType),active=typeCatalog.filter(item=>item.is_active!==false&&item.is_active!==0&&!item.retired),available=[...active,...typeCatalog.filter(item=>!active.includes(item))],matchedType=suppliedType&&(available.find(item=>item.key===suppliedType)||available.find(item=>importKey(item.key)===typeKey)||available.find(item=>importKey(item.label)===typeKey)||available.find(item=>item.key===typeAliases[typeKey])),type=suppliedType?matchedType?.key:defaultType;
 if(!type||!active.some(item=>item.key===type)&&(!contact||contactType(contact)!==type))errors.push('Tipo inválido. Use um tipo ativo cadastrado nas Preferências desta empresa.');
 return {name:name||contact?.name||'',phone,email:email||null,company:importText(data.company).slice(0,120)||null,segment:importText(data.segment).slice(0,100)||null,notes:importText(data.notes).slice(0,4000)||null,commercial_type:type||'lead',type_supplied:Boolean(suppliedType),source:sourceResult.source,contact,errors};
}
export function createImportedContact(companyId,userId,row,{reconcile=true}={}){
 if(row.contact)return row.contact;
 const phone=row.phone||`import:${companyId}:${importHash(row.email).slice(0,32)}`,type=row.commercial_type,lifecycle=type==='customer'?'customer':'lead',qualification=type==='customer'?'customer':'lead';
 const id=Number(run(`INSERT INTO contacts(company_id,phone,name,email,company,segment,notes,source,commercial_type,lifecycle,qualification,consent_status,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,'unknown',?)`,[companyId,phone,row.name,row.email,row.company,row.segment,row.notes,row.source?.code||'manual',type,lifecycle,qualification,now()]).lastInsertRowid);
 run("INSERT INTO activities(contact_id,actor_type,actor_id,action,description) VALUES(?,'human',?,'contact_imported','Contato criado por importação de planilha.')",[id,userId]);
 return get('SELECT * FROM contacts WHERE id=? AND company_id=?',[id,companyId]);
}
function summary(rows){return {total:rows.length,...Object.fromEntries(['create','existing','skip','error'].map(status=>[status,rows.filter(row=>row.status===status).length]))};}
export function importReceipt(companyId,userId,kind,key,hash){
 if(!/^[a-zA-Z0-9._:-]{16,100}$/.test(String(key||'')))throw importError('Reabra a prévia para gerar uma chave de importação válida.');
 const receiptKey=`import-receipt:${companyId}:${userId}:${kind}:${key}`,saved=asJson(get('SELECT value FROM settings WHERE key=?',[receiptKey])?.value,null);
 if(saved&&saved.hash!==hash)throw importError('Esta chave já foi usada com outro arquivo ou mapeamento. Gere uma nova prévia.',409);
 return {key:receiptKey,result:saved?{...saved.result,replayed:true}:null};
}
export function saveImportReceipt(key,hash,result){run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?)',[key,JSON.stringify({hash,result}),now()]);}
export async function contactImportPreview(companyId,input){
 const typeCatalog=listContactTypes(db,companyId,{includeRetired:true}),active=typeCatalog.filter(type=>type.is_active),defaultType=input?.options?.default_type||(active.some(type=>type.key==='prospect')?'prospect':'lead');if(!active.some(type=>type.key===defaultType))throw importError('Selecione um tipo padrão de contato válido.');
 const sheet=await readImportSheet(input),mapping=mapImportSheet(sheet,contactImportFields,input.mapping),sources=leadSources(companyId),index=importContactIndex(companyId),seenPhone=new Set(),seenEmail=new Set();
 const internal=sheet.rows.map(row=>{const data=mappedImportRow(row,mapping),prepared=prepareImportContact(data,index,sources,{defaultType,typeCatalog});let status=prepared.errors.length?'error':prepared.contact?'existing':'create';if(!prepared.errors.length&&((prepared.phone&&seenPhone.has(prepared.phone))||(prepared.email&&seenEmail.has(prepared.email))))status='skip';if(prepared.phone)seenPhone.add(prepared.phone);if(prepared.email)seenEmail.add(prepared.email);return {...prepared,row_number:row.row_number,status};});
 const rows=internal.map(row=>({row_number:row.row_number,status:row.status,name:row.name,phone:row.phone,email:row.email,errors:row.errors,reason:row.status==='existing'?'Contato já cadastrado; os dados existentes serão preservados.':row.status==='skip'?'Contato repetido no arquivo.':null}));
 return {...sheet,rows,fields:publicImportFields(contactImportFields),mapping,options:{default_type:defaultType},summary:summary(rows),preview_hash:importHash({kind:'contacts',headers:sheet.headers,rows:sheet.rows,mapping,default_type:defaultType}),_internal:internal};
}
export async function commitContactImport(companyId,userId,input){
 const preview=await contactImportPreview(companyId,input),receipt=importReceipt(companyId,userId,'contacts',input.idempotency_key,preview.preview_hash);if(receipt.result)return receipt.result;
 if(input.preview_hash!==preview.preview_hash)throw importError('O arquivo ou o mapeamento mudou. Gere a prévia novamente.',409);
 if(preview.summary.error)throw importError('Corrija todas as linhas com erro antes de importar.',422);
 return transaction(()=>{const rows=preview._internal.map(row=>({...row,contact:row.contact&&get('SELECT * FROM contacts WHERE id=? AND company_id=?',[row.contact.id,companyId])}));let created=0;const results=[];for(const row of rows){if(row.status==='create'){const contact=createImportedContact(companyId,userId,row);created++;results.push({row_number:row.row_number,status:'created',contact_id:contact.id});}else results.push({row_number:row.row_number,status:row.status,contact_id:row.contact?.id||null});}const result={total:rows.length,created,existing:preview.summary.existing,skipped:preview.summary.skip,rows:results};saveImportReceipt(receipt.key,preview.preview_hash,result);return result;});
}
export function exportContacts(companyId,input={}){
 const scope=input.scope||'filtered';if(!['selected','filtered','all'].includes(scope))throw importError('Selecione os contatos que deseja exportar.');
 const chosen=input.fields;if(!Array.isArray(chosen)||!chosen.length||chosen.some(key=>!contactExportFields.some(field=>field.key===key))||new Set(chosen).size!==chosen.length)throw importError('Selecione campos válidos para exportar.');
 const params=[companyId],where=[];
 if(scope==='selected'){const ids=input.ids;if(!Array.isArray(ids)||!ids.length||ids.length>10000||ids.some(id=>!Number.isSafeInteger(Number(id))||Number(id)<1))throw importError('Selecione de 1 a 10.000 contatos.');const unique=[...new Set(ids.map(Number))];const count=get(`SELECT COUNT(*) AS n FROM contacts WHERE company_id=? AND id IN(${unique.map(()=>'?').join(',')})`,[companyId,...unique]).n;if(count!==unique.length)throw importError('Há contatos indisponíveis nesta empresa. Atualize a seleção.',409);where.push(`id IN(${unique.map(()=>'?').join(',')})`);params.push(...unique);}
 if(scope==='filtered'){
  const filters=input.filters||{};for(const [key,column] of [['company','organization_id'],['pipeline','pipeline_id'],['stage','stage_name'],['qualification','qualification'],['lifecycle','lifecycle'],['commercial_type','commercial_type'],['type','commercial_type']])if(filters[key]){where.push(`${column}=?`);params.push(String(filters[key]).slice(0,160));}
  if(filters.acquisition){where.push('acquisition_channel=?');params.push(String(filters.acquisition).slice(0,160));}
  const text=String(filters.q||'').trim().slice(0,160).toLowerCase();if(text){where.push(`instr(lower(${filters.scope==='name'?"COALESCE(name,'')":filters.scope==='company'?"COALESCE(company,'')":"COALESCE(name,'')||' '||COALESCE(company,'')"}),?)>0`);params.push(text);}
 }
 const projection=`SELECT ct.id,ct.name,ct.phone,ct.email,ct.commercial_type,ct.qualification,ct.lifecycle,ct.notes,ct.created_at,ct.updated_at,ct.custom_fields,COALESCE(o.name,ct.company) AS company,o.id AS organization_id,COALESCE(ls.name,CASE ct.source WHEN 'whatsapp' THEN 'WhatsApp' WHEN 'instagram' THEN 'Instagram' WHEN 'meta_ads' THEN 'Meta Ads' WHEN 'google_ads' THEN 'Google Ads' WHEN 'manual' THEN 'Cadastro manual' ELSE ct.source END) AS source,ct.source AS source_code,CASE ct.source WHEN 'whatsapp' THEN 'WhatsApp' WHEN 'instagram' THEN 'Instagram' WHEN 'facebook' THEN 'Facebook' WHEN 'meta_ads' THEN 'Meta Ads' WHEN 'google_ads' THEN 'Google Ads' WHEN 'indicacao' THEN 'Indicação' WHEN 'organico' THEN 'Orgânico' WHEN 'outro' THEN 'Outro' ELSE 'Cadastro manual' END AS acquisition_channel,p.id AS pipeline_id,p.name AS pipeline_name,COALESCE(ps.display_name,s.display_name,s.name) AS stage_name,d.value_cents,d.status AS deal_status,u.name AS owner_name,d.lead_temperature FROM contacts ct LEFT JOIN organizations o ON o.id=ct.organization_id LEFT JOIN approved_deals d ON d.id=(SELECT ad.id FROM approved_deals ad WHERE ad.contact_id=ct.id ORDER BY ad.id DESC LIMIT 1) LEFT JOIN pipeline_stages s ON s.id=d.stage_id LEFT JOIN pipelines p ON p.id=s.pipeline_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=ct.company_id LEFT JOIN users u ON u.id=d.owner_id LEFT JOIN company_lead_sources ls ON ls.id=d.lead_source_id AND ls.company_id=ct.company_id WHERE ct.company_id=?`;
 const records=all(`WITH records AS(${projection}) SELECT * FROM records${where.length?' WHERE '+where.join(' AND '):''} ORDER BY id LIMIT 10001`,params);if(records.length>10000)throw importError('A exportação aceita até 10.000 contatos. Aplique filtros para reduzir a seleção.',413);
 const typeLabels=Object.fromEntries(listContactTypes(db,companyId,{includeRetired:true}).map(({key,label})=>[key,label])),rows=records.map(row=>Object.fromEntries(chosen.map(key=>[key,key==='commercial_type'?typeLabels[contactType(row)]||contactType(row):key==='lead_temperature'?({hot:'Alta',warm:'Média',cold:'Baixa'}[row[key]]||''):key==='deal_status'?({open:'Em aberto',won:'Ganho',lost:'Perdido'}[row[key]]||''):key==='phone'&&/^(manual|import|instagram):/.test(row.phone)?importPhone(asJson(row.custom_fields,{}).manual_phone)||'':row[key]??''])));
 return {fields:chosen.map(key=>contactExportFields.find(field=>field.key===key)),rows,total:rows.length};
}
export async function contactTransferApi(method,path,body,context){
 if(method!=='POST')throw importError('Método não permitido.',405);if(!context?.user?.companyId)throw importError('Entre na sua conta para continuar.',401);
 if(path==='/api/contacts/export')return exportContacts(context.user.companyId,body);
 requireRole(context,['admin','manager']);requirePermission(context,'deals.create');
 if(path==='/api/contacts/import/preview'){const {_internal,...preview}=await contactImportPreview(context.user.companyId,body);return preview;}
 if(path==='/api/contacts/import/commit')return commitContactImport(context.user.companyId,context.user.id,body);
 throw importError('Opção de importação não encontrada.',404);
}
