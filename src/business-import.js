import {all,get,run,transaction,now} from './db.js';
import {requireRole} from './auth.js';
import {requirePermission} from './role-permissions.js';
import {leadSources,sourceByCode} from './lead-sources.js';
import {contactType,contactTypes,contactAllowsPipeline} from '../public/assets/contact-type-policy.js';
import {assertContactPipeline,reconcileContactLifecycle} from './contact-classification.js';
import {contactImportFields,importContactIndex,prepareImportContact,createImportedContact,importReceipt,saveImportReceipt} from './contact-transfer.js';
import {importError,importText,importKey,importHash,readImportSheet,mapImportSheet,mappedImportRow,publicImportFields} from './import-sheet.js';

export const businessImportFields=[{key:'title',label:'Nome do negócio',required:true,aliases:['negocio','nome_do_negocio','titulo','assunto']},...contactImportFields.map(field=>({...field,required:false})),{key:'value',label:'Valor em reais',aliases:['valor','valor_em_reais','value_brl']},{key:'intention',label:'Intenção',aliases:['intencao','temperatura','temperature','lead_temperature']}];
function valueCents(raw){
 let value=importText(raw).replace(/^R\$\s*/i,'').replace(/\s/g,'');if(!value)return 0;
 if(value.includes(',')){if(!/^(?:\d{1,3}(?:\.\d{3})*|\d+),\d{1,2}$/.test(value))return null;value=value.replaceAll('.','').replace(',','.');}
 if(!/^\d+(?:\.\d{1,2})?$/.test(value))return null;const cents=Math.round(Number(value)*100);return Number.isSafeInteger(cents)&&cents<=9_000_000_000_000?cents:null;
}
function selectedStage(companyId,options={}){
 const pipelineId=Number(options.pipeline_id),stageId=Number(options.stage_id);if(!Number.isSafeInteger(pipelineId)||pipelineId<1||!Number.isSafeInteger(stageId)||stageId<1)throw importError('Selecione o funil e a etapa de entrada.');
 const stage=get(`SELECT s.id,s.pipeline_id,p.kind,COALESCE(ps.display_name,s.display_name,s.name) AS name FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=? WHERE s.id=? AND p.id=? AND p.company_id=? AND s.company_id=? AND p.archived_at IS NULL AND COALESCE(ps.is_visible,1)=1 AND COALESCE(s.is_closed,0)=0`,[companyId,stageId,pipelineId,companyId,companyId]);
 if(!stage)throw importError('Funil ou etapa indisponível nesta empresa. Selecione uma etapa aberta e visível.',404);return stage;
}
export async function businessImportPreview(companyId,input){
 const defaultType=input?.options?.default_type||'lead';if(!contactTypes.some(([type])=>type===defaultType))throw importError('Selecione um tipo padrão de contato válido.');
 const stage=selectedStage(companyId,input.options),sheet=await readImportSheet(input),mapping=mapImportSheet(sheet,businessImportFields,input.mapping),index=importContactIndex(companyId),sources=leadSources(companyId),seenPhone=new Set(),seenEmail=new Set();
 const existing=all(`SELECT d.id,d.contact_id,d.title FROM approved_deals d JOIN contacts c ON c.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id JOIN pipelines p ON p.id=s.pipeline_id WHERE c.company_id=? AND (s.pipeline_id=? AND d.status='open' OR p.kind='customers' AND c.commercial_type='customer')`,[companyId,stage.pipeline_id]),existingByContact=new Map(existing.map(row=>[row.contact_id,row]));
 const internal=sheet.rows.map(row=>{
  const data=mappedImportRow(row,mapping),title=importText(data.title),prepared=prepareImportContact({...data,name:data.name||title},index,sources,{requiredName:false,defaultType}),errors=[...prepared.errors];
  if(!title||title.length>160)errors.push('Informe um nome de negócio com até 160 caracteres.');const cents=valueCents(data.value);if(cents===null)errors.push('Valor inválido. Use um número positivo, por exemplo 1250,00.');
  const intentionRaw=importKey(data.intention),intention=intentionRaw?({alto:'hot',alta:'hot',quente:'hot',hot:'hot',medio:'warm',media:'warm',morno:'warm',warm:'warm',baixo:'cold',baixa:'cold',frio:'cold',cold:'cold'}[intentionRaw]):null;if(intentionRaw&&!intention)errors.push('Intenção inválida. Use Alta, Média ou Baixa.');
  const classified=prepared.contact||{commercial_type:prepared.commercial_type};if(prepared.contact&&prepared.type_supplied&&contactType(prepared.contact)!==prepared.commercial_type)errors.push('O contato já existe com outro tipo. Altere a classificação no cadastro antes de importar o negócio.');
  if(!contactAllowsPipeline(classified,stage.kind))errors.push(contactType(classified)==='customer'?'Clientes só podem entrar em um funil de clientes.':['staff','partner','other'].includes(contactType(classified))?'Colaboradores, parceiros e outros contatos não podem entrar em funis comerciais.':'Lead e Prospect só podem entrar em funis de vendas ou personalizados.');
  let status=errors.length?'error':prepared.contact&&existingByContact.has(prepared.contact.id)?'existing':'create';if(!errors.length&&((prepared.phone&&seenPhone.has(prepared.phone))||(prepared.email&&seenEmail.has(prepared.email))))status='skip';if(prepared.phone)seenPhone.add(prepared.phone);if(prepared.email)seenEmail.add(prepared.email);
  return {...prepared,errors,row_number:row.row_number,title,value_cents:cents,lead_temperature:intention,status,existing_deal_id:prepared.contact&&existingByContact.get(prepared.contact.id)?.id||null};
 });
 const rows=internal.map(row=>({row_number:row.row_number,status:row.status,name:row.name,phone:row.phone,email:row.email,title:row.title,errors:row.errors,reason:row.status==='existing'?'O contato já tem um negócio aberto neste funil; será preservado.':row.status==='skip'?'Contato repetido no arquivo; o negócio não será duplicado.':null}));
 return {...sheet,fields:publicImportFields(businessImportFields),mapping,options:{pipeline_id:stage.pipeline_id,stage_id:stage.id,default_type:defaultType},rows,summary:{total:rows.length,...Object.fromEntries(['create','existing','skip','error'].map(status=>[status,rows.filter(row=>row.status===status).length]))},preview_hash:importHash({kind:'businesses',headers:sheet.headers,rows:sheet.rows,mapping,pipeline_id:stage.pipeline_id,stage_id:stage.id,default_type:defaultType}),_internal:internal,_stage:stage};
}
export async function commitBusinessImport(companyId,userId,input){
 const preview=await businessImportPreview(companyId,input),receipt=importReceipt(companyId,userId,'businesses',input.idempotency_key,preview.preview_hash);if(receipt.result)return receipt.result;
 if(input.preview_hash!==preview.preview_hash)throw importError('O arquivo, o funil ou o mapeamento mudou. Gere a prévia novamente.',409);if(preview.summary.error)throw importError('Corrija todas as linhas com erro antes de importar.',422);
 return transaction(()=>{
  const stage=selectedStage(companyId,input.options);let created=0;const rows=[];
  for(const row of preview._internal){
   if(row.status!=='create'){rows.push({row_number:row.row_number,status:row.status,contact_id:row.contact?.id||null,deal_id:row.existing_deal_id});continue;}
   const contact=createImportedContact(companyId,userId,row,{reconcile:false});assertContactPipeline(companyId,contact.id,stage.id,{creating:false});
   let dealId;if(contactType(contact)==='customer'){
    const reconciled=reconcileContactLifecycle(companyId,contact.id,{actorId:userId,createCustomer:true});dealId=reconciled.customer_deal_id;
    if(!dealId)throw importError(`Linha ${row.row_number}: não foi possível criar a carteira do cliente.`,409);assertContactPipeline(companyId,contact.id,stage.id,{existingDealId:dealId});
    run('UPDATE deals SET stage_id=?,title=?,value_cents=?,lead_source_id=?,lead_source_manual=?,lead_temperature=?,is_manual=1,updated_at=? WHERE id=? AND contact_id=?',[stage.id,row.title,row.value_cents,row.source?.id||sourceByCode(companyId,contact.source||'manual')?.id||null,row.source?1:0,row.lead_temperature,now(),dealId,contact.id]);
   }else dealId=Number(run(`INSERT INTO deals(contact_id,stage_id,owner_id,title,value_cents,currency,status,is_manual,lead_source_id,lead_source_manual,lead_temperature) VALUES(?,?,NULL,?,?,'BRL','open',1,?,?,?)`,[contact.id,stage.id,row.title,row.value_cents,row.source?.id||sourceByCode(companyId,contact.source||'manual')?.id||null,row.source?1:0,row.lead_temperature]).lastInsertRowid);
   run("INSERT INTO activities(contact_id,deal_id,actor_type,actor_id,action,description,metadata) VALUES(?,?,'human',?,'business_imported',?,?)",[contact.id,dealId,userId,`Negócio importado: ${row.title}.`,JSON.stringify({source_row:row.row_number,pipeline_id:stage.pipeline_id,stage_id:stage.id})]);created++;rows.push({row_number:row.row_number,status:'created',contact_id:contact.id,deal_id:dealId});
  }
  const result={total:rows.length,created,existing:preview.summary.existing,skipped:preview.summary.skip,rows};saveImportReceipt(receipt.key,preview.preview_hash,result);return result;
 });
}
export async function businessImportApi(method,path,body,context){
 if(method!=='POST')throw importError('Método não permitido.',405);if(!context?.user?.companyId)throw importError('Entre na sua conta para continuar.',401);requireRole(context,['admin','manager']);requirePermission(context,'deals.create');
 if(path.endsWith('/preview')){const {_internal,_stage,...preview}=await businessImportPreview(context.user.companyId,body);return preview;}
 if(path.endsWith('/commit'))return commitBusinessImport(context.user.companyId,context.user.id,body);
 throw importError('Opção de importação não encontrada.',404);
}
