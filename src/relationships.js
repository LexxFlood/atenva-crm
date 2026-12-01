import {compactRevenueMetadata} from './revenue-privacy.js';
import {ingestLegacyAttribution} from './revenue-ledger.js';
import { all, asJson, db, databasePath, get, now, run, transaction } from './db.js';
import { persistDatabaseSnapshot } from './remote-snapshot.js';
import { sendWhatsAppTemplate, sendWhatsAppText } from './whatsapp.js';
import {salesPipelineSql} from './contact-reporting-policy.js';
import {contactNameSql} from './contact-details.js';
import {createHash} from 'node:crypto';
import {requirePermission} from './role-permissions.js';
import {privateCompanyAllowed} from './private-company.js';

// Base activations are an explicit customer operation. Historical wins, tags
// and legacy lifecycle labels must not enroll a lead or a reclassified person.
const activationCustomerSql=(alias='ct')=>`${alias}.commercial_type='customer'`;
const customerDealSql=(deal='d',contact='ct')=>`(${deal}.admission_status='approved' AND EXISTS(SELECT 1 FROM pipeline_stages activation_stage JOIN pipelines activation_pipeline ON activation_pipeline.id=activation_stage.pipeline_id AND activation_pipeline.company_id=${contact}.company_id WHERE activation_stage.id=${deal}.stage_id AND activation_stage.company_id=${contact}.company_id AND activation_pipeline.kind='customers'))`;
const activationError=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const activationId=(value,label='Identificador')=>{if(!['number','string'].includes(typeof value)||!/^[1-9]\d*$/.test(String(value))||!Number.isSafeInteger(Number(value)))throw activationError(`${label} inválido.`);return Number(value);};
const activationIds=value=>{if(!Array.isArray(value)||!value.length||value.length>500)throw activationError('Selecione de 1 a 500 clientes.');return [...new Set(value.map(id=>activationId(id,'Cliente')))].sort((a,b)=>a-b);};
const selectionChanged=()=>activationError('A seleção contém clientes indisponíveis ou alterados. Atualize a seleção antes de continuar.',409);
const activationToken=(companyId,contact)=>createHash('sha256').update(JSON.stringify([companyId,contact.id,contact.created_at,contact.whatsapp_id||contact.phone||null])).digest('base64url');
const searchDatabases=new WeakSet(),activationFold=value=>String(value??'').normalize('NFKD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR').replace(/\s+/g,' ').trim();
function activationSearch(){if(searchDatabases.has(db))return;db.function('atenva_activation_fold',{deterministic:true},activationFold);db.function('atenva_activation_digits',{deterministic:true},value=>String(value??'').replace(/\D/g,''));searchDatabases.add(db);}

export function activationAccess(context,{manage=false}={}){
 if(!context?.user)throw activationError('Inicie sessão para continuar.',401);
 const companyId=activationId(context.user.companyId,'Empresa'),user=get('SELECT id,email,role,is_master FROM users WHERE id=? AND is_active=1',[context.user.id]);
 const company=get("SELECT id FROM company_profiles WHERE id=? AND deleted_at IS NULL AND(status='active' OR(status='trial' AND(trial_ends_at IS NULL OR julianday(trial_ends_at)>julianday('now'))))",[companyId]);
 if(!user||!company||!privateCompanyAllowed(companyId,user))throw activationError('Seu acesso a esta empresa não está ativo.',403);
 const membership=get('SELECT role FROM user_company_memberships WHERE company_id=? AND user_id=? AND is_active=1',[companyId,user.id]);if(!membership&&!user.is_master)throw activationError('Seu acesso a esta empresa não está ativo.',403);
 const fresh={user:{id:user.id,companyId,role:membership?.role==='owner'?'admin':membership?.role||user.role,companyRole:membership?.role||null,isMaster:Boolean(user.is_master)}};
 let canManage=true;try{requirePermission(fresh,'pipelines.edit');}catch(error){if(manage)throw error;canManage=false;}
 return {companyId,userId:user.id,canManage};
}

export function activationPipelines(companyId){return all(`SELECT p.id,p.name,p.kind,COUNT(DISTINCT ct.id) AS customer_count FROM pipelines p JOIN pipeline_stages s ON s.pipeline_id=p.id AND s.company_id=p.company_id JOIN deals d ON d.stage_id=s.id AND d.admission_status='approved' JOIN contacts ct ON ct.id=d.contact_id AND ct.company_id=p.company_id AND ${activationCustomerSql('ct')} WHERE p.company_id=? AND p.archived_at IS NULL AND p.kind='customers' GROUP BY p.id ORDER BY p.name,p.id`,[companyId]);}

export function activationSelection(companyId,ids){
 ids=activationIds(ids);
 const contacts=all(`SELECT ct.id,ct.name,ct.whatsapp_profile_name,${contactNameSql('ct')} AS display_name,ct.phone,ct.whatsapp_id,ct.created_at,ct.commercial_type,COALESCE(o.name,ct.company) AS company,d.id AS deal_id,d.workflow_uuid AS deal_uuid,p.id AS pipeline_id,p.name AS pipeline_name,COALESCE(s.display_name,s.name) AS stage_name,(SELECT id FROM conversations cv WHERE cv.contact_id=ct.id ORDER BY id DESC LIMIT 1) AS conversation_id FROM contacts ct LEFT JOIN organizations o ON o.id=ct.organization_id AND o.company_id=ct.company_id LEFT JOIN deals d ON d.id=(SELECT ad.id FROM deals ad WHERE ad.contact_id=ct.id AND ${customerDealSql('ad','ct')} ORDER BY ad.id DESC LIMIT 1) LEFT JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=ct.company_id LEFT JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=ct.company_id WHERE ct.company_id=? AND ${activationCustomerSql('ct')} AND ct.id IN(SELECT value FROM json_each(?)) ORDER BY ct.id`,[companyId,JSON.stringify(ids)]).map(contact=>({...contact,selection_token:activationToken(companyId,contact)}));
 const found=new Set(contacts.map(contact=>contact.id));return {contacts,unavailable_ids:ids.filter(id=>!found.has(id))};
}

const sourceLabels={manual:'Cadastro manual',whatsapp:'WhatsApp',instagram:'Instagram',facebook:'Facebook',meta_ads:'Meta Ads',google_ads:'Google Ads',indicacao:'Indicação',organico:'Orgânico',outro:'Outro'};

export function recordAttribution({companyId,contactId,dealId=null,eventType='touch',source=null,medium=null,campaign=null,content=null,referrer=null,destination=null,metadata={}}){
  if(!companyId||!contactId)return null;
  const result=run(`INSERT INTO contact_attribution_events(company_id,contact_id,deal_id,event_type,source,medium,campaign,content,referrer,destination,metadata,occurred_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,[companyId,contactId,dealId,eventType,source||null,medium||null,campaign||null,content||null,referrer||null,destination||null,JSON.stringify(compactRevenueMetadata(companyId,metadata||{})),now()]);
  const id=Number(result.lastInsertRowid);ingestLegacyAttribution({id,companyId,contactId,dealId,source,campaign,referrer,metadata,occurredAt:now()});return id;
}

export function ensureAttributionHistory(companyId,contactId=null){
  const missing=all(`SELECT ct.id,ct.source,ct.created_at,d.id AS deal_id,p.name AS pipeline_name,COALESCE(s.display_name,s.name) AS stage_name
    FROM contacts ct LEFT JOIN deals d ON d.id=(SELECT id FROM deals WHERE contact_id=ct.id ORDER BY id LIMIT 1)
    LEFT JOIN pipeline_stages s ON s.id=d.stage_id LEFT JOIN pipelines p ON p.id=s.pipeline_id
    WHERE ct.company_id=? ${contactId===null?'':'AND ct.id=?'} AND NOT EXISTS(SELECT 1 FROM contact_attribution_events e WHERE e.contact_id=ct.id AND e.company_id=ct.company_id)`,[companyId,...(contactId===null?[]:[contactId])]);
  for(const item of missing)run(`INSERT INTO contact_attribution_events(company_id,contact_id,deal_id,event_type,source,medium,destination,metadata,occurred_at)
    VALUES (?,?,?,'first_touch',?,'crm',?,?,?)`,[companyId,item.id,item.deal_id,item.source||'manual',item.pipeline_name&&item.stage_name?`${item.pipeline_name} · ${item.stage_name}`:item.pipeline_name||'Base de contatos',JSON.stringify({backfilled:true}),item.created_at||now()]);
  return missing.length;
}

function relationshipSegment(item, now){
  const days=item.last_interaction_at?Math.floor((now-Date.parse(item.last_interaction_at))/86400000):999;
  if(days<=60)return 'cliente_ativo';
  if(days<=120)return 'em_risco';
  if(item.lifecycle==='inactive'||days>120)return 'inativo';
  return 'novo';
}

const relationshipContactDetails=`ct.name,ct.whatsapp_profile_name,${contactNameSql('ct')} AS display_name,ct.phone,ct.whatsapp_id,ct.email,ct.company,ct.source,activation_source.name AS source_name,ct.consent_status,ct.created_at,ct.updated_at`;
const relationshipDealDetails=`d.value_cents,d.workflow_uuid AS deal_uuid,s.pipeline_id,COALESCE(s.display_name,s.name) AS stage_name,p.name AS pipeline_name,
  (SELECT e.campaign FROM contact_attribution_events e WHERE e.company_id=ct.company_id AND e.contact_id=ct.id AND e.campaign IS NOT NULL ORDER BY e.occurred_at LIMIT 1) AS first_campaign`;
const relationshipDealJoins='LEFT JOIN pipeline_stages s ON s.id=d.stage_id LEFT JOIN pipelines p ON p.id=s.pipeline_id LEFT JOIN company_lead_sources activation_source ON activation_source.company_id=ct.company_id AND activation_source.code=ct.source';

export function relationshipOverview(companyId,options={}){
  const paginated = options.limit !== undefined;
  const filterParams=[companyId],filters=[];const pipelineId=options.pipeline_id===null||options.pipeline_id===undefined||options.pipeline_id===''||options.pipeline_id==='all'?null:activationId(options.pipeline_id,'Funil');
  if(pipelineId){if(!get('SELECT id FROM pipelines WHERE id=? AND company_id=?',[pipelineId,companyId]))throw activationError('Funil não encontrado nesta empresa.',404);filters.push(`EXISTS(SELECT 1 FROM deals filter_deal JOIN pipeline_stages filter_stage ON filter_stage.id=filter_deal.stage_id AND filter_stage.company_id=ct.company_id WHERE filter_deal.contact_id=ct.id AND filter_stage.pipeline_id=? AND ${customerDealSql('filter_deal','ct')})`);filterParams.push(pipelineId);}
  const query=activationFold(String(options.q||'').slice(0,160));if(query){activationSearch();const tokens=/^[+\d().\s-]+$/.test(query)?[query.replace(/\D/g,'')]:query.split(' ').slice(0,8);for(const token of tokens.filter(Boolean)){filters.push(`instr(atenva_activation_fold(COALESCE(${contactNameSql('ct')},'')||' '||COALESCE(ct.name,'')||' '||COALESCE(ct.company,'')||' '||COALESCE(ct.email,'')||' '||COALESCE(ct.phone,'')||' '||atenva_activation_digits(ct.phone)),?)>0`);filterParams.push(token);}}
  const rows=all(`WITH scoped AS (SELECT id,company_id,commercial_type,lifecycle,updated_at,last_seen_at${paginated?'':',name,whatsapp_profile_name,custom_fields,phone,whatsapp_id,email,company,source,consent_status,created_at'} FROM contacts ct WHERE company_id=? AND ${activationCustomerSql('ct')}${filters.length?' AND '+filters.join(' AND '):''}),
    won AS (SELECT d.contact_id,COUNT(*) AS won_count,COALESCE(SUM(d.value_cents),0) AS ltv_cents FROM deals d JOIN scoped ct ON ct.id=d.contact_id WHERE d.status='won' AND ${salesPipelineSql('d','ct')} GROUP BY d.contact_id),
    latest AS (SELECT d.contact_id,MAX(d.id) AS id FROM deals d JOIN scoped ct ON ct.id=d.contact_id WHERE ${customerDealSql('d','ct')}${pipelineId?' AND EXISTS(SELECT 1 FROM pipeline_stages chosen_stage WHERE chosen_stage.id=d.stage_id AND chosen_stage.pipeline_id=?)':''} GROUP BY d.contact_id),
    interactions AS (SELECT c.contact_id,MAX((SELECT MAX(m.created_at) FROM messages m WHERE m.conversation_id=c.id)) AS last_interaction_at FROM conversations c JOIN scoped ct ON ct.id=c.contact_id GROUP BY c.contact_id),
    enrolled AS (SELECT contact_id,COUNT(*) AS count FROM relationship_cadence_enrollments WHERE company_id=? AND status='active' GROUP BY contact_id)
    SELECT ct.id,ct.commercial_type,ct.lifecycle,
    COALESCE(i.last_interaction_at,ct.last_seen_at,ct.updated_at) AS last_interaction_at,COALESCE(w.won_count,0) AS won_count,COALESCE(w.ltv_cents,0) AS ltv_cents,
    d.id AS deal_id,d.workflow_uuid AS deal_uuid,d.status AS deal_status,COALESCE(en.count,0) AS active_cadences
    ${paginated?'':`,${relationshipContactDetails},${relationshipDealDetails}`}
    FROM scoped ct LEFT JOIN won w ON w.contact_id=ct.id LEFT JOIN latest l ON l.contact_id=ct.id LEFT JOIN deals d ON d.id=l.id
    LEFT JOIN interactions i ON i.contact_id=ct.id LEFT JOIN enrolled en ON en.contact_id=ct.id
    ${paginated?'':relationshipDealJoins}
    ORDER BY last_interaction_at DESC,ct.id DESC`,[...filterParams,...(pipelineId?[pipelineId]:[]),companyId]);
  const now = Date.now();
  const segment = paginated && options.segment && options.segment !== 'all' ? options.segment : null;
  const limit = Math.max(1,Math.min(100,Number(options.limit)||100));
  const offset = Math.max(0,Math.floor(Number(options.offset)||0));
  const end = Math.floor(offset+limit); // Array.slice truncated a fractional end index.
  const summary = {total:rows.length,novo:0,em_negociacao:0,cliente_ativo:0,em_risco:0,inativo:0,customers:0,ltv_cents:0,active_cadences:0};
  const page = [];
  let total = 0;
  for (const item of rows) {
    const relationship_segment = relationshipSegment(item, now);
    summary[relationship_segment]++;
    summary.customers++;
    summary.ltv_cents += Number(item.ltv_cents||0);
    summary.active_cadences += Number(item.active_cadences||0);
    if (segment && segment!==relationship_segment) continue;
    const index = total++;
    if (paginated && (index<offset || index>=end)) continue;
    page.push({...item,relationship_segment});
  }
  // Totals and segment membership depend on every scoped contact. Contact
  // details and attribution are only needed for the rows being returned.
  const details = paginated && page.length ? new Map(all(`WITH page(contact_id,deal_id) AS (VALUES ${page.map(()=>'(?,?)').join(',')})
    SELECT ct.id,${relationshipContactDetails},${relationshipDealDetails}
    FROM page JOIN contacts ct ON ct.id=page.contact_id AND ct.company_id=?
    LEFT JOIN deals d ON d.id=page.deal_id AND d.contact_id=ct.id
    ${relationshipDealJoins}`,[...page.flatMap(item=>[item.id,item.deal_id]),companyId]).map(item=>[item.id,item])) : null;
  const contacts = page.map(row=>{
    const item = details ? {...row,...details.get(row.id)} : row;
    const destination = item.pipeline_name
      ? (item.stage_name ? `${item.pipeline_name} · ${item.stage_name}` : item.pipeline_name)
      : 'Base de clientes';
    return {...item,selection_token:activationToken(companyId,item),source_label:item.source_name||sourceLabels[item.source]||item.source||'Não informado',destination};
  });
  return paginated ? {contacts,summary,total,offset,limit} : {contacts,summary};
}

export function contactJourney(companyId,contactId){
  const contact=get('SELECT * FROM contacts WHERE id=? AND company_id=?',[contactId,companyId]);
  if(!contact)throw Object.assign(new Error('Contato não encontrado.'),{statusCode:404});
  // Opening one journey must not migrate every other contact in the company.
  ensureAttributionHistory(companyId,contactId);
  const attribution=all('SELECT * FROM contact_attribution_events WHERE company_id=? AND contact_id=? ORDER BY occurred_at,id',[companyId,contactId]).map(item=>({...item,metadata:asJson(item.metadata,{})}));
  const activities=all(`SELECT a.*,d.title AS deal_title FROM activities a LEFT JOIN deals d ON d.id=a.deal_id WHERE a.contact_id=? ORDER BY a.created_at,a.id`,[contactId]).map(item=>({...item,metadata:asJson(item.metadata,{})}));
  const cadenceRuns=all(`SELECT r.*,c.name AS cadence_name,s.position,s.action_type FROM relationship_cadence_runs r
    JOIN relationship_cadence_enrollments e ON e.id=r.enrollment_id JOIN relationship_cadences c ON c.id=e.cadence_id
    LEFT JOIN relationship_cadence_steps s ON s.id=r.step_id WHERE e.company_id=? AND e.contact_id=? ORDER BY r.executed_at,r.id`,[companyId,contactId]).map(item=>({...item,metadata:asJson(item.metadata,{})}));
  return {contact,attribution,activities,cadence_runs:cadenceRuns};
}

function hydrateCadence(item){
  return {...item,audience_filter:asJson(item.audience_filter,{}),steps:all('SELECT * FROM relationship_cadence_steps WHERE cadence_id=? ORDER BY position',[item.id])};
}

export function listCadences(companyId){
 const cadences=all(`SELECT c.*,COALESCE(e.active_count,0) AS active_count,COALESCE(e.completed_count,0) AS completed_count
 FROM relationship_cadences c LEFT JOIN (SELECT enrollment.cadence_id,SUM(enrollment.status='active') AS active_count,SUM(enrollment.status='completed') AS completed_count FROM relationship_cadence_enrollments enrollment JOIN contacts ct ON ct.id=enrollment.contact_id AND ct.company_id=enrollment.company_id WHERE enrollment.company_id=? AND ${activationCustomerSql('ct')} GROUP BY enrollment.cadence_id) e ON e.cadence_id=c.id
 WHERE c.company_id=? AND c.status<>'archived' ORDER BY c.updated_at DESC,c.id DESC`,[companyId,companyId]);
 const steps=all(`SELECT s.* FROM relationship_cadence_steps s JOIN relationship_cadences c ON c.id=s.cadence_id WHERE c.company_id=? AND c.status<>'archived' ORDER BY s.cadence_id,s.position`,[companyId]),byCadence=new Map();
 for(const step of steps){if(!byCadence.has(step.cadence_id))byCadence.set(step.cadence_id,[]);byCadence.get(step.cadence_id).push(step);}
 return cadences.map(c=>({...c,audience_filter:asJson(c.audience_filter,{}),steps:byCadence.get(c.id)||[]}));
}

function cleanSteps(steps){
  const prepared=(Array.isArray(steps)?steps:[]).slice(0,20).map((step,index)=>({position:index+1,delay_hours:Math.max(0,Math.min(8760,Math.round(Number(step.delay_hours)||0))),action_type:step.action_type==='task'?'task':'whatsapp',template_id:step.template_id?Number(step.template_id):null,message:String(step.message||'').trim().slice(0,4000)||null,task_title:String(step.task_title||'').trim().slice(0,160)||null,task_description:String(step.task_description||'').trim().slice(0,1000)||null}));
  if(!prepared.length)throw Object.assign(new Error('Adicione ao menos uma etapa à cadência.'),{statusCode:400});
  for(const step of prepared){if(step.action_type==='whatsapp'&&!step.message&&!step.template_id)throw Object.assign(new Error(`A etapa ${step.position} precisa de uma mensagem ou modelo aprovado.`),{statusCode:400});if(step.action_type==='task'&&!step.task_title)throw Object.assign(new Error(`A etapa ${step.position} precisa de um título para a tarefa.`),{statusCode:400});}
  return prepared;
}

function normalizedActivation(body){
 if(!body||typeof body!=='object'||Array.isArray(body))throw activationError('Informe os dados da cadência.');
 const allowed=['name','description','audience_filter','stop_on_reply','stop_on_outcome','status','steps','contact_ids','contact_tokens'];if(Object.keys(body).some(key=>!allowed.includes(key)))throw activationError('Informe somente os dados da cadência e os clientes selecionados.');
 const name=String(body.name||'').trim().slice(0,120);if(!name)throw activationError('Informe o nome da cadência.');
 if(body.status!==undefined&&body.status!=='active')throw activationError('Ative a cadência para adicionar os clientes selecionados.');
 for(const key of ['stop_on_reply','stop_on_outcome'])if(body[key]!==undefined&&typeof body[key]!=='boolean')throw activationError('Informe as regras de parada com valores válidos.');
 if(!Array.isArray(body.steps)||!body.steps.length||body.steps.length>20||body.steps.some(step=>!step||!['task','whatsapp'].includes(step.action_type)||!Number.isFinite(Number(step.delay_hours??0))||Number(step.delay_hours??0)<0||Number(step.delay_hours??0)>8760))throw activationError('Informe de 1 a 20 etapas válidas, com espera entre 0 e 8.760 horas.');
 const audience=body.audience_filter??{};if(!audience||typeof audience!=='object'||Array.isArray(audience)||JSON.stringify(audience).length>4000)throw activationError('Informe uma finalidade válida para a cadência.');
 return {name,description:String(body.description||'').trim().slice(0,500),audience_filter:audience,stop_on_reply:body.stop_on_reply!==false,stop_on_outcome:body.stop_on_outcome!==false,status:'active',steps:cleanSteps(body.steps)};
}
function validatedTokens(ids,tokens){
 if(!tokens||typeof tokens!=='object'||Array.isArray(tokens)||Object.keys(tokens).length!==ids.length||Object.keys(tokens).some(key=>!ids.includes(Number(key))||String(Number(key))!==key)||ids.some(id=>typeof tokens[id]!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(tokens[id])))throw activationError('Atualize a seleção de clientes antes de criar a cadência.');
 return Object.fromEntries(ids.map(id=>[id,tokens[id]]));
}
function validateSelectedCustomers(companyId,ids,tokens){const selected=activationSelection(companyId,ids);if(selected.unavailable_ids.length||selected.contacts.some(contact=>contact.selection_token!==tokens[contact.id]))throw selectionChanged();return selected.contacts;}
function validateCadenceTemplates(companyId,steps){for(const step of steps)if(step.template_id!==null&&step.template_id!==undefined){if(!Number.isSafeInteger(step.template_id)||step.template_id<1||!get("SELECT 1 FROM message_templates WHERE id=? AND company_id=? AND source='meta' AND status='approved'",[step.template_id,companyId]))throw activationError('Escolha um modelo aprovado do WhatsApp desta empresa.');}}
function canonicalActivation(value,depth=0){if(depth>10)throw activationError('Os dados da cadência são muito complexos.');if(Array.isArray(value))return value.map(item=>canonicalActivation(item,depth+1));if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonicalActivation(value[key],depth+1)]));return value;}
function activationReceipt(companyId,userId,kind,key,input,{required=false}={}){
 if(!key&&!required)return null;if(!/^[A-Za-z0-9._:-]{16,100}$/.test(String(key||'')))throw activationError('Reabra a cadência para gerar uma chave de ativação válida.');
 const receiptKey=`cadence-activation-receipt:${companyId}:${userId}:${kind}:${key}`,hash=createHash('sha256').update(JSON.stringify(canonicalActivation(input))).digest('hex'),saved=asJson(get('SELECT value FROM settings WHERE key=?',[receiptKey])?.value,null);
 if(saved&&saved.hash!==hash)throw activationError('Esta chave já foi usada com outra seleção ou configuração. Revise a cadência antes de tentar novamente.',409);
 return {key:receiptKey,hash,saved};
}
function replayActivation(companyId,receipt){if(!receipt?.saved)return null;const previous=receipt.saved.result,cadence=get('SELECT * FROM relationship_cadences WHERE id=? AND company_id=?',[previous.cadence_id,companyId]);if(!cadence)throw activationError('Esta ativação já foi registrada. Atualize a lista de cadências.',409);return {...previous,cadence:hydrateCadence(cadence),replayed:true};}
function saveActivationReceipt(receipt,result){if(receipt)run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?)',[receipt.key,JSON.stringify({hash:receipt.hash,result}),now()]);}
function enrollSelectedCustomers(companyId,userId,cadence,contacts){
 const first=get('SELECT * FROM relationship_cadence_steps WHERE cadence_id=? ORDER BY position LIMIT 1',[cadence.id]);if(!first)throw activationError('Cadência sem etapas.');
 let enrolled=0,skipped=0;const enrollmentIds=[];
 for(const contact of contacts){const existing=get("SELECT id FROM relationship_cadence_enrollments WHERE cadence_id=? AND contact_id=? AND status='active'",[cadence.id,contact.id]);if(existing){skipped++;enrollmentIds.push(existing.id);continue;}
  const created=run("INSERT INTO relationship_cadence_enrollments(company_id,cadence_id,contact_id,deal_id,conversation_id,status,current_step,next_run_at,enrolled_by,updated_at) VALUES(?,?,?,?,?,'active',1,?,?,?)",[companyId,cadence.id,contact.id,contact.deal_id||null,contact.conversation_id||null,new Date(Date.now()+Number(first.delay_hours||0)*3600000).toISOString(),userId,now()]);enrolled++;enrollmentIds.push(Number(created.lastInsertRowid));
 }
 if(enrolled&&cadence.status==='draft')run("UPDATE relationship_cadences SET status='active',updated_at=? WHERE id=? AND company_id=?",[now(),cadence.id,companyId]);
 return {enrolled,skipped,enrollment_ids:enrollmentIds};
}

export function createCadenceForSelection(context,body,idempotencyKey){return transaction(()=>{
 const {companyId,userId}=activationAccess(context,{manage:true}),definition=normalizedActivation(body),ids=activationIds(body.contact_ids),tokens=validatedTokens(ids,body.contact_tokens),receipt=activationReceipt(companyId,userId,'create',idempotencyKey,{definition,contact_ids:ids,contact_tokens:tokens},{required:true}),replay=replayActivation(companyId,receipt);if(replay)return replay;
 const contacts=validateSelectedCustomers(companyId,ids,tokens);validateCadenceTemplates(companyId,definition.steps);
 const cadence=saveCadence(companyId,userId,{...definition,audience_filter:{...definition.audience_filter,selection_mode:'manual',selected_contact_ids:ids,selected_count:ids.length,pipeline_ids:[...new Set(contacts.map(contact=>contact.pipeline_id).filter(Boolean))]}}),enrollment=enrollSelectedCustomers(companyId,userId,cadence,contacts);
 const result={cadence_id:cadence.id,enrolled:enrollment.enrolled,skipped:enrollment.skipped,contact_ids:ids,enrollment_ids:enrollment.enrollment_ids};saveActivationReceipt(receipt,result);return {...result,cadence,replayed:false};
});}

export function enrollCadenceSelection(context,cadenceId,body,idempotencyKey){return transaction(()=>{
 const {companyId,userId}=activationAccess(context,{manage:true}),ids=activationIds(body?.contact_ids),strict=Object.hasOwn(body||{},'contact_tokens');
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['contact_ids','contact_tokens'].includes(key)))throw activationError('Informe somente os clientes selecionados.');
 const tokens=strict?validatedTokens(ids,body.contact_tokens):null,receipt=activationReceipt(companyId,userId,`enroll:${cadenceId}`,idempotencyKey,{contact_ids:ids,contact_tokens:tokens},{required:strict}),replay=replayActivation(companyId,receipt);if(replay)return replay;
 const cadence=get("SELECT * FROM relationship_cadences WHERE id=? AND company_id=? AND status IN('active','draft')",[cadenceId,companyId]);if(!cadence)throw activationError('Cadência não encontrada ou indisponível.',404);
 if(!strict&&!receipt)return enrollContacts(companyId,userId,cadenceId,ids);
 const contacts=strict?validateSelectedCustomers(companyId,ids,tokens):activationSelection(companyId,ids).contacts;validateCadenceTemplates(companyId,all('SELECT * FROM relationship_cadence_steps WHERE cadence_id=? ORDER BY position',[cadenceId]));
 const enrollment=enrollSelectedCustomers(companyId,userId,cadence,contacts),result={cadence_id:cadenceId,enrolled:enrollment.enrolled,skipped:enrollment.skipped+ids.length-contacts.length,contact_ids:ids,enrollment_ids:enrollment.enrollment_ids};saveActivationReceipt(receipt,result);return {...result,replayed:false};
});}

export function saveCadence(companyId,userId,body,id=null){
  const name=String(body?.name||'').trim().slice(0,120);if(!name)throw Object.assign(new Error('Informe o nome da cadência.'),{statusCode:400});
  const steps=cleanSteps(body?.steps);const status=['draft','active','paused'].includes(body?.status)?body.status:'draft';
  let cadenceId=id;
  transaction(()=>{
    if(id){const owned=get('SELECT id FROM relationship_cadences WHERE id=? AND company_id=?',[id,companyId]);if(!owned)throw Object.assign(new Error('Cadência não encontrada.'),{statusCode:404});run(`UPDATE relationship_cadences SET name=?,description=?,audience_filter=?,stop_on_reply=?,stop_on_outcome=?,status=?,updated_at=? WHERE id=?`,[name,String(body.description||'').trim().slice(0,500)||null,JSON.stringify(body.audience_filter||{}),body.stop_on_reply===false?0:1,body.stop_on_outcome===false?0:1,status,now(),id]);run('DELETE FROM relationship_cadence_steps WHERE cadence_id=?',[id]);}
    else{const created=run(`INSERT INTO relationship_cadences(company_id,name,description,audience_filter,stop_on_reply,stop_on_outcome,status,created_by,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`,[companyId,name,String(body.description||'').trim().slice(0,500)||null,JSON.stringify(body.audience_filter||{}),body.stop_on_reply===false?0:1,body.stop_on_outcome===false?0:1,status,userId,now()]);cadenceId=Number(created.lastInsertRowid);}
    for(const step of steps)run(`INSERT INTO relationship_cadence_steps(cadence_id,position,delay_hours,action_type,template_id,message,task_title,task_description) VALUES (?,?,?,?,?,?,?,?)`,[cadenceId,step.position,step.delay_hours,step.action_type,step.template_id,step.message,step.task_title,step.task_description]);
  });
  return hydrateCadence(get('SELECT * FROM relationship_cadences WHERE id=?',[cadenceId]));
}

export function archiveCadence(companyId,id){
  const result=run("UPDATE relationship_cadences SET status='archived',updated_at=? WHERE id=? AND company_id=?",[now(),id,companyId]);
  if(!result.changes)throw Object.assign(new Error('Cadência não encontrada.'),{statusCode:404});
  run("UPDATE relationship_cadence_enrollments SET status='stopped',stop_reason='cadence_archived',updated_at=? WHERE cadence_id=? AND status='active'",[now(),id]);
  return {archived:true};
}

export function enrollContacts(companyId,userId,cadenceId,contactIds){
  const cadence=get("SELECT * FROM relationship_cadences WHERE id=? AND company_id=? AND status IN ('active','draft')",[cadenceId,companyId]);if(!cadence)throw Object.assign(new Error('Cadência não encontrada ou indisponível.'),{statusCode:404});
  const first=get('SELECT * FROM relationship_cadence_steps WHERE cadence_id=? ORDER BY position LIMIT 1',[cadenceId]);if(!first)throw Object.assign(new Error('Cadência sem etapas.'),{statusCode:400});
  const ids=[...new Set((contactIds||[]).map(Number).filter(Number.isInteger))].slice(0,500);if(!ids.length)throw Object.assign(new Error('Selecione ao menos um contato.'),{statusCode:400});
  let enrolled=0,skipped=0;for(const contactId of ids){const contact=get(`SELECT * FROM contacts ct WHERE id=? AND company_id=? AND ${activationCustomerSql('ct')}`,[contactId,companyId]);if(!contact){skipped++;continue;}const conversation=get('SELECT id FROM conversations WHERE contact_id=? ORDER BY id DESC LIMIT 1',[contactId]);const deal=get(`SELECT d.id FROM deals d JOIN contacts ct ON ct.id=d.contact_id AND ct.company_id=? WHERE d.contact_id=? AND ${customerDealSql('d','ct')} ORDER BY d.id DESC LIMIT 1`,[companyId,contactId]);const nextRun=new Date(Date.now()+Number(first.delay_hours||0)*3600000).toISOString();try{run(`INSERT INTO relationship_cadence_enrollments(company_id,cadence_id,contact_id,deal_id,conversation_id,status,current_step,next_run_at,enrolled_by,updated_at) VALUES (?,?,?,?,?,'active',1,?,?,?)`,[companyId,cadenceId,contactId,deal?.id||null,conversation?.id||null,nextRun,userId,now()]);enrolled++;}catch{skipped++;}}
  if(enrolled&&cadence.status==='draft')run("UPDATE relationship_cadences SET status='active',updated_at=? WHERE id=?",[now(),cadenceId]);
  return {enrolled,skipped};
}

export function stopCadencesForContact(companyId,contactId,reason='reply_received',onlyReply=true,dealId=null){
  const filter=onlyReply?'AND c.stop_on_reply=1':'AND c.stop_on_outcome=1';
  return run(`UPDATE relationship_cadence_enrollments SET status='stopped',stop_reason=?,updated_at=? WHERE id IN
    (SELECT e.id FROM relationship_cadence_enrollments e JOIN relationship_cadences c ON c.id=e.cadence_id WHERE e.company_id=? AND e.contact_id=? AND e.status='active' ${filter} AND(? IS NULL OR e.deal_id=? OR(e.deal_id IS NULL AND NOT EXISTS(SELECT 1 FROM deals other WHERE other.contact_id=e.contact_id AND other.status='open' AND other.id!=?))))`,[reason,now(),companyId,contactId,dealId,dealId,dealId]).changes;
}

function fillMessage(text,contact){return String(text||'').replace(/{{\s*nome\s*}}/gi,contact.name||'').replace(/{{\s*empresa\s*}}/gi,contact.company||'').replace(/{{\s*telefone\s*}}/gi,contact.phone||'');}

export async function processCadences(companyId=null,deadline=Date.now()+90_000,withDatabase=null){
  const phase=withDatabase || (async callback=>{
    const result=await callback();
    await persistDatabaseSnapshot(databasePath,db);
    return result;
  });
  const due=await phase(()=>{
  run("UPDATE relationship_cadence_enrollments SET status='failed',stop_reason='Execução interrompida; conferir o envio.',updated_at=? WHERE status='active' AND claimed_at IS NOT NULL AND datetime(claimed_at)<datetime('now','-10 minutes') AND (? IS NULL OR company_id=?)",[now(),companyId,companyId]);
  run(`UPDATE relationship_cadence_enrollments SET status='stopped',stop_reason='contact_not_customer',updated_at=? WHERE status='active' AND claimed_at IS NULL AND(? IS NULL OR company_id=?) AND NOT EXISTS(SELECT 1 FROM contacts ct WHERE ct.id=relationship_cadence_enrollments.contact_id AND ct.company_id=relationship_cadence_enrollments.company_id AND ${activationCustomerSql('ct')})`,[now(),companyId,companyId]);
  const params=[];let filter='';if(companyId){filter='AND e.company_id=?';params.push(companyId);}
  return all(`SELECT e.*,c.stop_on_reply,c.stop_on_outcome,s.id AS step_id,s.position,s.delay_hours,s.action_type,s.template_id,s.message,s.task_title,s.task_description,
    ct.name,ct.phone,ct.company,ct.consent_status,d.owner_id FROM relationship_cadence_enrollments e JOIN relationship_cadences c ON c.id=e.cadence_id AND c.company_id=e.company_id
    JOIN relationship_cadence_steps s ON s.cadence_id=e.cadence_id AND s.position=e.current_step JOIN contacts ct ON ct.id=e.contact_id AND ct.company_id=e.company_id AND ${activationCustomerSql('ct')} LEFT JOIN deals d ON d.id=e.deal_id AND d.contact_id=ct.id AND ${customerDealSql('d','ct')}
    WHERE e.status='active' AND e.claimed_at IS NULL AND c.status='active' AND datetime(e.next_run_at)<=datetime('now') ${filter} ORDER BY e.next_run_at,e.id LIMIT 50`,params);
  });
  const results=[];
  for(const item of due){let status='created',externalId=null,error=null;
    if(Date.now()+25_000>deadline)break;
    const prepared=await phase(()=>{
      const contact=get(`SELECT ct.* FROM contacts ct JOIN relationship_cadence_enrollments e ON e.contact_id=ct.id AND e.company_id=ct.company_id WHERE e.id=? AND e.company_id=? AND ${activationCustomerSql('ct')}`,[item.id,item.company_id]);
      if(!contact){run("UPDATE relationship_cadence_enrollments SET status='stopped',stop_reason='contact_not_customer',updated_at=? WHERE id=? AND status='active' AND claimed_at IS NULL",[now(),item.id]);return null;}
      const claim=run("UPDATE relationship_cadence_enrollments SET claimed_at=? WHERE id=? AND status='active' AND current_step=? AND claimed_at IS NULL",[now(),item.id,item.current_step]);
      if(!claim.changes)return null;
      const template=item.template_id?get("SELECT * FROM message_templates WHERE id=? AND company_id=? AND source='meta' AND status='approved'",[item.template_id,item.company_id]):null;
      return {template,contact};
    });
    if(!prepared)continue;
    for(const field of ['name','phone','company','consent_status'])item[field]=prepared.contact[field];
    try{
      let sent=null;
      if(item.action_type!=='task'){
        if(item.consent_status==='revoked')throw new Error('Contato sem consentimento para receber mensagens.');
        if(!item.conversation_id)throw new Error('O contato ainda não possui uma conversa de WhatsApp.');
        if(String(item.phone||'').startsWith('instagram:'))throw new Error('Este contato usa Instagram; automações de WhatsApp não se aplicam.');
        const phone=String(item.phone||'').replace(/\D/g,'');if(!phone)throw new Error('Contato sem telefone válido.');
        if(item.template_id){const template=prepared.template;if(!template)throw new Error('Modelo aprovado não encontrado.');sent=await sendWhatsAppTemplate(phone,{name:template.provider_name||template.meta_name,language:template.language,variables:[]},item.company_id);}else sent=await sendWhatsAppText(phone,fillMessage(item.message,item),item.company_id,{conversationId:item.conversation_id});
        externalId=sent.id;status=sent.simulated?'skipped':'sent';
      }
      await phase(()=>{
      if(sent)run(`INSERT INTO messages(conversation_id,whatsapp_message_id,direction,sender_type,content,status,metadata) VALUES (?,?,'outbound','system',?,?,?)`,[item.conversation_id,sent.id,fillMessage(item.message,item)||'[modelo aprovado]',sent.status,JSON.stringify({cadence_id:item.cadence_id,enrollment_id:item.id,step:item.position,simulated:sent.simulated})]);
      if(!get(`SELECT 1 FROM contacts ct WHERE ct.id=? AND ct.company_id=? AND ${activationCustomerSql('ct')}`,[item.contact_id,item.company_id])){run("UPDATE relationship_cadence_enrollments SET status='stopped',stop_reason='contact_not_customer',updated_at=? WHERE id=? AND status='active'",[now(),item.id]);if(!sent)status='skipped';return;}
      if(item.action_type==='task')run(`INSERT INTO tasks(company_id,contact_id,deal_id,conversation_id,assigned_to,title,description,due_at,type,priority,status,created_by) VALUES (?,?,?,?,?,?,?,?,'followup','normal','pending','system')`,[item.company_id,item.contact_id,item.deal_id,item.conversation_id,item.owner_id,fillMessage(item.task_title,item),fillMessage(item.task_description,item)||null,now()]);
      const next=get('SELECT * FROM relationship_cadence_steps WHERE cadence_id=? AND position>? ORDER BY position LIMIT 1',[item.cadence_id,item.position]);
      if(next)run('UPDATE relationship_cadence_enrollments SET current_step=?,next_run_at=?,updated_at=? WHERE id=? AND status=\'active\'',[next.position,new Date(Date.now()+Number(next.delay_hours||0)*3600000).toISOString(),now(),item.id]);
      else run("UPDATE relationship_cadence_enrollments SET status='completed',next_run_at=NULL,updated_at=? WHERE id=? AND status='active'",[now(),item.id]);
      });
    }catch(caught){status='failed';error=String(caught.message||caught).slice(0,500);}
    await phase(()=>{
      if(status==='failed')run("UPDATE relationship_cadence_enrollments SET status='failed',stop_reason=?,updated_at=? WHERE id=?",[error,now(),item.id]);
      run('UPDATE relationship_cadence_enrollments SET claimed_at=NULL WHERE id=?',[item.id]);
      run(`INSERT INTO relationship_cadence_runs(enrollment_id,step_id,status,scheduled_at,executed_at,external_id,error,metadata) VALUES (?,?,?,?,?,?,?,?)`,[item.id,item.step_id,status,item.next_run_at,now(),externalId,error,JSON.stringify({action_type:item.action_type})]);
    });
    results.push({id:item.id,status,error});
  }
  return {processed:results.length,sent:results.filter(item=>item.status==='sent').length,created:results.filter(item=>item.status==='created').length,failed:results.filter(item=>item.status==='failed').length,results};
}
