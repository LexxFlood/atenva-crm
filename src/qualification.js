import {contactType} from '../public/assets/contact-type-policy.js';
import { all, asJson, get, now, run, transaction } from './db.js';
import { contactProfile, profileLabels } from './lead-profile.js';
import {createHash} from 'node:crypto';
import {leadScore,qualificationScoreWeights,saveQualificationScoreWeights,refreshCompanyLeadScores,validScoreValue} from './lead-scoring.js';

const allowedFields = new Set(Object.keys(profileLabels));
let qualificationObserver=null;
// The runtime registers a durable queue; classification itself stays synchronous
// and never calls the workflow engine recursively while a transition is saving.
export function registerQualificationObserver(handler){qualificationObserver=typeof handler==='function'?handler:null;}
function evaluated(companyId,contacts,config){qualificationObserver?.({company_id:companyId,contacts,config});}

export function ensureCompanyQualificationConfig(companyId = 1) {
  const base = get('SELECT * FROM qualification_config WHERE id=1');
  const mqlStage = get(`SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id
    WHERE p.company_id=? AND p.archived_at IS NULL AND p.kind='sales' AND COALESCE(s.display_name,s.name)='Qualificado' ORDER BY p.is_default DESC,s.local_position LIMIT 1`, [companyId]);
  const sqlStage = get(`SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id
    WHERE p.company_id=? AND p.archived_at IS NULL AND p.kind='sales' AND COALESCE(s.display_name,s.name) IN ('Demonstração','Proposta') ORDER BY p.is_default DESC,s.local_position LIMIT 1`, [companyId]);
  run(`INSERT OR IGNORE INTO company_qualification_config
    (company_id,mql_stage_id,sql_stage_id,mql_min_score,sql_min_score,required_fields,auto_move)
    VALUES (?,?,?,?,?,?,?)`, [companyId, mqlStage?.id || null, sqlStage?.id || null, base?.mql_min_score ?? 55, base?.sql_min_score ?? 80, base?.required_fields || '["phone","company"]', base?.auto_move ?? 1]);
}

export function qualificationConfig(companyId = 1) {
  let config = get('SELECT * FROM company_qualification_config WHERE company_id=?', [companyId]);
  if(!config){ensureCompanyQualificationConfig(companyId);config=get('SELECT * FROM company_qualification_config WHERE company_id=?',[companyId]);}
  return { ...config, required_fields: asJson(config?.required_fields, ['phone', 'company']),
    sql_required_fields: asJson(config?.sql_required_fields, ['need', 'timeframe', 'decision_role']),score_weights:qualificationScoreWeights(companyId) };
}
export function qualificationConfigVersion(config){return createHash('sha256').update(JSON.stringify(config)).digest('base64url');}
export function qualificationTotals(companyId=1){
 const totals={lead:0,mql:0,sql:0,customer:0};
 for(const row of all("SELECT qualification,COUNT(*) AS total FROM contacts WHERE company_id=? AND COALESCE(commercial_type,CASE WHEN lifecycle='customer' OR qualification='customer' THEN 'customer' ELSE 'lead' END) IN('lead','prospect','customer') GROUP BY qualification",[companyId]))if(Object.hasOwn(totals,row.qualification))totals[row.qualification]=row.total;
 return totals;
}

export function saveQualificationConfig(input, companyId = 1) {
  const mqlScore = Number(input.mql_min_score);
  const sqlScore = Number(input.sql_min_score);
  if (!Number.isFinite(mqlScore) || !Number.isFinite(sqlScore) || mqlScore < 0 || sqlScore > 100 || sqlScore < mqlScore) {
    throw Object.assign(new Error('A pontuação SQL deve ser igual ou maior que a pontuação MQL'), { statusCode: 400 });
  }
  if (!Array.isArray(input.required_fields) || (input.sql_required_fields !== undefined && !Array.isArray(input.sql_required_fields))) {
    throw Object.assign(new Error('Informe os campos de qualificação como listas.'), { statusCode: 400 });
  }
  if([...input.required_fields,...(input.sql_required_fields||[])].some(field=>!allowedFields.has(field)))throw Object.assign(new Error('Há um campo de qualificação desconhecido.'),{statusCode:400});
  const requiredFields = [...new Set(input.required_fields.filter(field => allowedFields.has(field)))];
  for (const stageId of [input.mql_stage_id,input.sql_stage_id].filter(Boolean)) {
    const owned = get(`SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=p.company_id
      WHERE s.id=? AND p.company_id=? AND s.company_id=? AND p.archived_at IS NULL AND COALESCE(ps.is_visible,1)=1`, [Number(stageId),companyId,companyId]);
    if (!owned) throw Object.assign(new Error('A etapa de qualificação não está disponível nesta empresa.'), { statusCode: 400 });
  }
  return transaction(()=>{
    ensureCompanyQualificationConfig(companyId);
    const sqlRequiredFields = [...new Set((input.sql_required_fields || qualificationConfig(companyId).sql_required_fields).filter(field => allowedFields.has(field)))];
    run(`UPDATE company_qualification_config SET mql_stage_id=?,sql_stage_id=?,mql_min_score=?,sql_min_score=?,required_fields=?,sql_required_fields=?,auto_move=?,updated_at=? WHERE company_id=?`,
      [input.mql_stage_id || null, input.sql_stage_id || null, mqlScore, sqlScore, JSON.stringify(requiredFields), JSON.stringify(sqlRequiredFields), input.auto_move ? 1 : 0, now(), companyId]);
    // Legacy internal callers can still classify an explicitly provided score.
    // The account settings API supplies score_weights and refreshes real fit
    // values in the same transaction as the criteria and classification.
    if(Object.hasOwn(input,'score_weights')){const score_weights=saveQualificationScoreWeights(companyId,input.score_weights);refreshCompanyLeadScores(companyId,{score_weights});}
    recalculateQualifications(companyId);
    return qualificationConfig(companyId);
  });
}

const contactProjection=`SELECT ct.id,ct.company_id,ct.commercial_type,ct.lifecycle,ct.qualification,
    ct.phone,ct.email,COALESCE(o.name,ct.company) AS company,CASE WHEN o.id IS NOT NULL THEN o.segment ELSE ct.segment END AS segment,ct.location,ct.name,ct.custom_fields,
    d.score, d.status AS deal_status, s.pipeline_id,
    COALESCE(ps.local_position,s.local_position,s.position) AS local_position
    FROM contacts ct LEFT JOIN organizations o ON o.id=ct.organization_id AND o.company_id=ct.company_id LEFT JOIN deals d ON d.id=(SELECT id FROM approved_deals WHERE contact_id=ct.id ORDER BY id DESC LIMIT 1)
    LEFT JOIN pipeline_stages s ON s.id=d.stage_id
    LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=ct.company_id`;
function qualificationStages(companyId,config){
 const ids=[...new Set([config.mql_stage_id,config.sql_stage_id].filter(Boolean))];
 return new Map((ids.length?all(`SELECT s.id,s.pipeline_id,COALESCE(ps.local_position,s.local_position,s.position) AS position FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=p.company_id WHERE p.company_id=? AND p.archived_at IS NULL AND s.id IN(${ids.map(()=>'?').join(',')}) AND COALESCE(ps.is_visible,1)=1`,[companyId,...ids]):[]).map(stage=>[stage.id,stage]));
}
function qualificationFor(contact,config,stages){
  const type=contactType(contact);
  if(type==='customer'||contact.lifecycle==='customer'||contact.deal_status==='won')return 'customer';
  if(type!=='lead'&&type!=='prospect')return 'lead';

  const reachedStage=stageId=>{const stage=stages.get(stageId);return Boolean(stage&&contact.pipeline_id&&stage.pipeline_id===contact.pipeline_id&&contact.local_position>=stage.position);};
  const score=Number(contact.score||0);
  const eligibleMql=score>=config.mql_min_score||reachedStage(config.mql_stage_id);
  const eligibleSql=score>=config.sql_min_score||reachedStage(config.sql_stage_id);
  if(!eligibleMql&&!eligibleSql)return 'lead';

  const profile=contactProfile(contact);
  const validField=field=>validScoreValue(field,profile[field]);
  if(!config.required_fields.every(validField))return 'lead';
  if(eligibleSql&&config.sql_required_fields.every(validField))return 'sql';
  return eligibleMql?'mql':'lead';
}
function saveQualification(contact,qualification){
 if(contact.qualification!==qualification)run('UPDATE contacts SET qualification=?,updated_at=? WHERE id=? AND qualification IS NOT ?',[qualification,now(),contact.id,qualification]);
 return qualification;
}
export function recalculateContactQualification(contactId) {
 const contact=get(`${contactProjection} WHERE ct.id=?`,[contactId]);if(!contact)return null;
 const company=contact.company_id||1,config=qualificationConfig(company);
 const result=saveQualification(contact,qualificationFor(contact,config,qualificationStages(company,config)));evaluated(company,[contact],config);return result;
}
export function recalculateSelectedQualifications(companyId,contactIds){return transaction(()=>{
 const ids=[...new Set(contactIds.map(Number).filter(id=>Number.isSafeInteger(id)&&id>0))],totals={lead:0,mql:0,sql:0,customer:0};if(!ids.length)return totals;
 const config=qualificationConfig(companyId),stages=qualificationStages(companyId,config);
 for(let offset=0;offset<ids.length;offset+=256){const selected=ids.slice(offset,offset+256),contacts=all(`${contactProjection} WHERE ct.company_id=? AND ct.id IN(${selected.map(()=>'?').join(',')}) AND COALESCE(ct.commercial_type,CASE WHEN ct.lifecycle='customer' OR ct.qualification='customer' THEN 'customer' ELSE 'lead' END) IN ('lead','prospect','customer')`,[companyId,...selected]);for(const contact of contacts)totals[saveQualification(contact,qualificationFor(contact,config,stages))]+=1;evaluated(companyId,contacts,config);}
 return totals;
});}
export function recalculateQualifications(companyId = 1) {return transaction(()=>{
  const config=qualificationConfig(companyId),stages=qualificationStages(companyId,config),totals={lead:0,mql:0,sql:0,customer:0};let cursor=0;
  // Bound memory while sharing the same current configuration and stage lookup.
  for(;;){const contacts=all(`${contactProjection} WHERE ct.company_id=? AND ct.id>? AND COALESCE(ct.commercial_type,CASE WHEN ct.lifecycle='customer' OR ct.qualification='customer' THEN 'customer' ELSE 'lead' END) IN ('lead','prospect','customer') ORDER BY ct.id LIMIT 256`,[companyId,cursor]);if(!contacts.length)break;for(const contact of contacts)totals[saveQualification(contact,qualificationFor(contact,config,stages))]+=1;evaluated(companyId,contacts,config);cursor=contacts.at(-1).id;}
  return totals;
});
}

function advancementCandidate(contact,deal,config,stages){
 if(!config.auto_move||!['lead','prospect'].includes(contactType(contact))||contact.lifecycle==='customer'||deal.status!=='open')return null;
 const profile=contactProfile(contact),matched_fields=[...allowedFields].filter(field=>validScoreValue(field,profile[field])),has=field=>matched_fields.includes(field),score=leadScore(contact,config);
 if(!config.required_fields.every(has)||score<config.mql_min_score)return null;
 const targets=[['mql',config.mql_stage_id,config.required_fields]];
 if(score>=config.sql_min_score&&config.sql_required_fields.every(has))targets.push(['sql',config.sql_stage_id,[...new Set([...config.required_fields,...config.sql_required_fields])]]);
 targets.sort((left,right)=>(stages.get(Number(left[1]))?.position??Infinity)-(stages.get(Number(right[1]))?.position??Infinity));
 for(const [qualification,stageId,required_fields] of targets){const target=stages.get(Number(stageId));if(!target||target.pipeline_id!==deal.pipeline_id||target.position<=deal.local_position)continue;
  return {company_id:contact.company_id,contact_id:contact.id,deal_id:deal.id,deal_uuid:deal.workflow_uuid,expected_version:deal.workflow_version,from_stage_id:deal.stage_id,pipeline_id:deal.pipeline_id,target_stage_id:target.id,qualification,config_version:qualificationConfigVersion(config),profile_version:createHash('sha256').update(JSON.stringify([...allowedFields].map(field=>[field,profile[field]??null]))).digest('base64url'),score,required_fields:[...required_fields],matched_fields};
 }
 return null;
}
// Qualification by stage position is useful to classify a record, but is never
// proof for an automatic move. These candidates use current factual profile fit.
export function qualificationAdvancementCandidates(companyId,contacts,config=null){
 if(!contacts.length)return [];
 if(!get("SELECT id FROM company_profiles WHERE id=? AND deleted_at IS NULL AND(status='active' OR(status='trial' AND(trial_ends_at IS NULL OR julianday(trial_ends_at)>julianday('now'))))",[companyId]))return [];
 config??=qualificationConfig(companyId);if(!config.auto_move)return [];
 if(config.company_id!=null&&Number(config.company_id)!==Number(companyId))throw Object.assign(new Error('Os critérios pertencem a outra organização.'),{statusCode:400});
 const owned=contacts.filter(contact=>Number(contact.company_id)===Number(companyId)),byId=new Map(owned.map(contact=>[contact.id,contact])),stages=qualificationStages(companyId,config),result=[];
 if(!owned.length||!stages.size)return result;
 const ids=owned.map(contact=>contact.id);
 for(let offset=0;offset<ids.length;offset+=256){const batch=ids.slice(offset,offset+256);for(const deal of all(`SELECT d.id,d.contact_id,d.stage_id,d.status,d.workflow_uuid,d.workflow_version,s.pipeline_id,COALESCE(ps.local_position,s.local_position,s.position) AS local_position FROM approved_deals d JOIN pipeline_stages s ON s.id=d.stage_id JOIN pipelines p ON p.id=s.pipeline_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=p.company_id WHERE d.contact_id IN(${batch.map(()=>'?').join(',')}) AND p.company_id=? AND s.company_id=? AND p.archived_at IS NULL AND d.status='open' AND COALESCE(ps.is_visible,1)=1 ORDER BY d.id`,[...batch,companyId,companyId])){const candidate=advancementCandidate(byId.get(deal.contact_id),deal,config,stages);if(candidate)result.push(candidate);}}
 return result;
}
export function qualificationAdvancementCandidate(companyId,contactId,dealId=null){
 const contact=get(`${contactProjection} WHERE ct.id=? AND ct.company_id=?`,[contactId,companyId]);if(!contact)return null;
 const candidates=qualificationAdvancementCandidates(companyId,[contact]);return candidates.find(candidate=>dealId==null||candidate.deal_id===Number(dealId))||null;
}
