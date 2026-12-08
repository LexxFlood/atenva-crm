import {all,get,now,run,transaction} from './db.js';
import {companyCreationAttempt} from './company-creation.js';
import {isProtectedPlatformOwner,requirePlatformAdmin} from './access-levels.js';
import {isPrivateCompany,isPrivateOwner,privateCompanyAllowed} from './private-company.js';

const fail=(message,statusCode=403)=>Object.assign(new Error(message),{statusCode});
const validId=value=>['number','string'].includes(typeof value)&&/^[1-9]\d*$/.test(String(value))&&Number.isSafeInteger(Number(value));
const roles=new Set(['admin','manager','agent']);
const activeCompany=id=>get(`SELECT * FROM company_profiles WHERE id=? AND deleted_at IS NULL
 AND(status='active' OR(status='trial' AND(trial_ends_at IS NULL OR julianday(trial_ends_at)>julianday('now'))))`,[id]);

function requireLinkActor(context,{companyId,platform=false}={}){
 platform=platform===true;
 const actor=context?.user;
 if(!validId(actor?.id))throw fail('Inicie sessão para continuar.');
 const user=platform?requirePlatformAdmin(context):get('SELECT * FROM users WHERE id=? AND is_active=1',[Number(actor.id)]);
 const destinationId=platform?companyId:actor.companyId;
 if(!validId(destinationId))throw fail('Selecione uma organização ativa para adicionar o acesso.');
 const company=activeCompany(Number(destinationId));
 // The private workspace accepts only its established owner, including when
 // the caller has global platform privileges.
 if(!user||!company||isPrivateCompany(company.slug)||!privateCompanyAllowed(company.id,user))throw fail('Esta organização não permite adicionar este acesso.');
 if(!platform){
  const membership=get('SELECT role FROM user_company_memberships WHERE company_id=? AND user_id=? AND is_active=1',[company.id,user.id]);
  if(!['owner','admin'].includes(membership?.role))throw fail('Somente administradores da organização podem adicionar um acesso existente.');
 }
 return {user,company,platform};
}

export function canLinkExistingCompanyMember(context){
 try{requireLinkActor(context);return true;}catch(error){if(error.statusCode===403)return false;throw error;}
}

function linkInput(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['email','role','confirm_existing','creation_request_id'].includes(key))){
  throw fail('Informe apenas o e-mail, nível de acesso e a confirmação do vínculo existente.',400);
 }
 const email=typeof body.email==='string'?body.email.trim().toLowerCase():'';
 if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw fail('Informe um e-mail válido.',400);
 if(!roles.has(body.role))throw fail('Selecione Administrador, Gestor ou Atendente.',400);
 if(body.confirm_existing!==true)throw fail('Confirme que deseja adicionar o acesso existente sem alterar seu login ou senha.',400);
 return {email,role:body.role,confirm_existing:true,...(body.creation_request_id===undefined?{}:{creation_request_id:body.creation_request_id})};
}

function availableTarget(email){
 const matches=all('SELECT * FROM users WHERE lower(trim(email))=? ORDER BY id LIMIT 2',[email]);
 const target=matches.length===1?matches[0]:null;
 const staff=target&&get("SELECT 1 FROM settings WHERE key IN(?,?) AND value='1'",[`platform-staff-disabled:${target.id}`,`platform-staff-removed:${target.id}`]);
 // Use the same response for missing, disabled and protected identities; this
 // endpoint never reveals where an existing login is already a member.
 if(!target||!target.is_active||target.is_master||target.role==='master'||staff||isPrivateOwner(target)||isProtectedPlatformOwner(target)){
  throw fail('Este e-mail não está disponível para vincular um acesso existente. Use a opção de convite para um novo acesso.',404);
 }
 return target;
}

function membershipResult(company,target,role,{alreadyMember=false}={}){
 return {linked:true,already_member:alreadyMember,membership:{company_id:company.id,user_id:target.id,role,is_active:1}};
}

function assertCapacity(company,email){
 const active=Number(get(`SELECT COUNT(*) AS total FROM user_company_memberships m JOIN users u ON u.id=m.user_id
  WHERE m.company_id=? AND m.is_active=1 AND u.is_active=1 AND u.is_master=0`,[company.id]).total);
 const pending=Number(get(`SELECT COUNT(*) AS total FROM user_invitations WHERE company_id=? AND role<>'master'
  AND accepted_at IS NULL AND revoked_at IS NULL AND julianday(expires_at)>julianday('now') AND lower(trim(email))<>?`,[company.id,email]).total);
 const limit=Number(company.max_users||10);
 if(active+pending+1>limit)throw fail(`O plano desta empresa permite até ${limit} usuários.`,409);
}

export function linkExistingCompanyMember(context,body,options={}){
 return transaction(()=>{
  const {user,company,platform}=requireLinkActor(context,options);
  const input=linkInput(body),target=availableTarget(input.email);
  const attempt=companyCreationAttempt({user},`${platform?'/api/platform/companies':'/api/company'}/${company.id}/memberships`,input);
  const existing=get('SELECT role,is_active FROM user_company_memberships WHERE company_id=? AND user_id=?',[company.id,target.id]);
  if(attempt.replay){
   if(Number(attempt.replay.target_user_id)!==target.id||!existing?.is_active||existing.role!==input.role){
    throw fail('O acesso mudou desde a confirmação. Confira os acessos da organização antes de continuar.',409);
   }
   return membershipResult(company,target,input.role,{alreadyMember:true});
  }
  // Adding an existing login must never double as an implicit role edit,
  // reactivation or demotion of the destination organization's owner.
  if(existing){
   if(!existing.is_active||existing.role!==input.role)throw fail('Este e-mail já possui um vínculo nesta organização. Use Editar acesso para alterar ou reativar o acesso.',409);
   attempt.save({target_user_id:target.id});
   return membershipResult(company,target,input.role,{alreadyMember:true});
  }
  assertCapacity(company,input.email);
  run(`INSERT INTO user_company_memberships(company_id,user_id,role,is_active,invited_by) VALUES(?,?,?,1,?)`,[company.id,target.id,input.role,user.id]);
  run(`UPDATE user_invitations SET revoked_at=? WHERE company_id=? AND lower(trim(email))=? AND accepted_at IS NULL AND revoked_at IS NULL`,[now(),company.id,input.email]);
  run(`INSERT INTO security_events(user_id,event_type,details) VALUES(?,'company_existing_user_linked',?)`,[user.id,JSON.stringify({company_id:company.id,target_user_id:target.id,role:input.role,platform})]);
  attempt.save({target_user_id:target.id});
  return membershipResult(company,target,input.role);
 });
}
