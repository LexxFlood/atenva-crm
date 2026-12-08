import {db,ensureCompanyPipelines,get,run,transaction} from './db.js';
import {companyCreationAttempt} from './company-creation.js';
import {ensureLeadSources} from './lead-source-schema.js';
import {ensureCompanyLossReasons} from './loss-reason-schema.js';
import {isPrivateCompany,privateCompanyAllowed} from './private-company.js';

const route='/api/company/organizations';
const fail=(message,statusCode=403)=>Object.assign(new Error(message),{statusCode});
const validId=value=>['number','string'].includes(typeof value)&&/^[1-9]\d*$/.test(String(value))&&Number.isSafeInteger(Number(value));
const activeCompany=id=>get(`SELECT * FROM company_profiles WHERE id=? AND deleted_at IS NULL
  AND (status='active' OR (status='trial' AND (trial_ends_at IS NULL OR julianday(trial_ends_at)>julianday('now'))))`,[id]);

function requireCreator(context){
  const actor=context?.user;
  if(!validId(actor?.id)||!validId(actor?.companyId))throw fail('Selecione uma organização que você administra para criar outra.');
  const user=get('SELECT * FROM users WHERE id=? AND is_active=1',[Number(actor.id)]);
  const source=activeCompany(Number(actor.companyId));
  const membership=user&&source&&get('SELECT role FROM user_company_memberships WHERE company_id=? AND user_id=? AND is_active=1',[source.id,user.id]);
  // The DTO's global role, platform flags and configurable permissions cannot
  // replace a fresh administrator membership in the authenticated organization.
  if(!user||!source||!['owner','admin'].includes(membership?.role)||!privateCompanyAllowed(source.id,user)){
    throw fail('Somente administradores da organização podem adicionar outra organização.');
  }
  return {user,source};
}

export function canCreateCompanyOrganization(context){
  try{requireCreator(context);return true;}catch(error){if(error.statusCode===403)return false;throw error;}
}

function creationInput(body){
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['name','creation_request_id'].includes(key))){
    throw fail('Informe apenas o nome da nova organização e o identificador de cadastro.',400);
  }
  const name=typeof body.name==='string'?body.name.trim():'';
  if(name.length<2||name.length>120||/[\u0000-\u001f\u007f]/.test(name))throw fail('Informe um nome de organização entre 2 e 120 caracteres.',400);
  return {name,...(body.creation_request_id===undefined?{}:{creation_request_id:body.creation_request_id})};
}

function initializeOrganization(companyId,name){
  // Selecting the new empty tenant itself as template invokes the shared clean
  // defaults, without cloning company 1's live funnels, labels or settings.
  ensureCompanyPipelines(companyId,companyId);
  run('INSERT INTO company_agent_config(company_id,company_name,enabled) VALUES (?,?,0)',[companyId,name]);
  const mql=get(`SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id
    WHERE p.company_id=? AND s.company_id=? AND p.kind='sales' AND s.display_name='Qualificado' ORDER BY s.local_position LIMIT 1`,[companyId,companyId]);
  const sql=get(`SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id
    WHERE p.company_id=? AND s.company_id=? AND p.kind='sales' AND s.display_name='Proposta' ORDER BY s.local_position LIMIT 1`,[companyId,companyId]);
  run('INSERT INTO company_qualification_config(company_id,mql_stage_id,sql_stage_id) VALUES (?,?,?)',[companyId,mql?.id||null,sql?.id||null]);
  ensureLeadSources(db,companyId);
  ensureCompanyLossReasons(db,companyId);
}

function organizationResult(company,user,accessUrl){
  const membership=company&&get('SELECT role FROM user_company_memberships WHERE company_id=? AND user_id=? AND is_active=1',[company.id,user.id]);
  if(!company||!['owner','admin'].includes(membership?.role)||!privateCompanyAllowed(company.id,user)){
    throw fail('A organização cadastrada não está mais disponível para este acesso.',409);
  }
  // Return only account metadata; no user authentication or source-account
  // data is included. URLs are rebuilt for this request, not cached by host.
  const fields=['id','name','slug','status','plan','max_users','trial_ends_at','logo_url','primary_color','accent_color','theme_mode','created_at','updated_at'];
  const result=Object.fromEntries(fields.map(field=>[field,company[field]]));
  return {created:true,company:{...result,membership_role:membership.role,...(accessUrl?{access_url:accessUrl(company)}:{})}};
}

export function createCompanyOrganization(context,body,{uniqueSlug,accessUrl}={}){
  return transaction(()=>{
    const {user,source}=requireCreator(context);
    const input=creationInput(body);
    // Scope attempts to the authenticated source organization as well as the
    // creator; a request ID from another account cannot replay its response.
    const attempt=companyCreationAttempt({user},`${route}:${source.id}`,input);
    if(attempt.replay)return organizationResult(activeCompany(attempt.replay.company_id),user,accessUrl);
    if(typeof uniqueSlug!=='function')throw new Error('A geração de endereço da organização não está configurada.');
    let slug=uniqueSlug(input.name);
    // A tenant must never accidentally claim the special private workspace's
    // identity, even on a fresh installation where that workspace is absent.
    if(isPrivateCompany(slug))slug=uniqueSlug(`${input.name} cliente`);
    if(typeof slug!=='string'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)||isPrivateCompany(slug))throw new Error('Endereço de organização inválido.');
    const trialEndsAt=new Date(Date.now()+14*86_400_000).toISOString();
    // Use the established public-registration defaults, independently of the
    // source account's billing and privileges. Only the existing user is linked.
    const created=run(`INSERT INTO company_profiles(name,slug,status,plan,max_users,trial_ends_at,created_by)
      VALUES (?,?,'trial','business',10,?,?)`,[input.name,slug,trialEndsAt,user.id]);
    const companyId=Number(created.lastInsertRowid);
    run(`INSERT INTO user_company_memberships(company_id,user_id,role,is_active,invited_by)
      VALUES (?,?,'owner',1,?)`,[companyId,user.id,user.id]);
    initializeOrganization(companyId,input.name);
    run(`INSERT INTO security_events(user_id,event_type,details) VALUES (?,'company_organization_created',?)`,[user.id,JSON.stringify({company_id:companyId,source_company_id:source.id})]);
    attempt.save({company_id:companyId});
    return organizationResult(activeCompany(companyId),user,accessUrl);
  });
}
