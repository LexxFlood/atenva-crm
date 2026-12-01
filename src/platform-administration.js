import {isPrivateCompany,isPrivateOwner} from './private-company.js';
import {all,get,run,transaction,now} from './db.js';
import {assertCanManageAccess,isGeneralAdmin,isProtectedPlatformOwner,primaryAdminEmail,requirePlatformAdmin,requirePlatformOwner} from './access-levels.js';
import {hashPassword} from './auth.js';
import {operationalOwnerScope} from './company-owners.js';
import {privateOwnerUserId,preserveConfiguredPlatformIdentity,ensurePlatformIdentityPins} from './platform-identity.js';
const fail=(message,statusCode)=>Object.assign(new Error(message),{statusCode});
const requireMaster=requirePlatformAdmin;
const disabledStaffKey=id=>`platform-staff-disabled:${id}`;
const removedStaffKey=id=>`platform-staff-removed:${id}`;
function privateOwnerMembership(user){return isPrivateOwner(user)?get("SELECT m.company_id FROM user_company_memberships m JOIN company_profiles c ON c.id=m.company_id WHERE m.user_id=? AND c.slug='padock-camiseteria' AND c.deleted_at IS NULL",[user.id]):null;}
function disabledPlatformStaff(user){return Boolean(isPrivateOwner(user)&&get('SELECT 1 FROM settings WHERE key=? AND value=\'1\'',[disabledStaffKey(user.id)]));}
function removedPlatformStaff(user){return Boolean(!user.is_master&&!user.is_active&&get("SELECT 1 FROM settings WHERE key=? AND value='1'",[removedStaffKey(user.id)]));}
function removePrivatePlatformAccess(context,user,{disabled=false}={}){
 const membership=privateOwnerMembership(user);if(!membership)return false;
 run("UPDATE users SET is_master=0,role='admin',active_company_id=? WHERE id=?",[membership.company_id,user.id]);
 if(disabled)run("INSERT INTO settings(key,value,updated_at) VALUES(?,'1',?) ON CONFLICT(key) DO UPDATE SET value='1',updated_at=excluded.updated_at",[disabledStaffKey(user.id),now()]);
 else run('DELETE FROM settings WHERE key=?',[disabledStaffKey(user.id)]);
 run('DELETE FROM sessions WHERE user_id=?',[user.id]);run('DELETE FROM settings WHERE key=?',[`platform-admin-team:${user.id}`]);
 run("INSERT INTO security_events(user_id,event_type,details) VALUES(?,'platform_staff_access_removed',?)",[context.user.id,JSON.stringify({target_user_id:user.id,disabled,preserved_company_access:true})]);return true;
}
// Team visibility is independent of active_company_id (the company being visited).
export function companyTeam(companyId,includeInactive=false){
 if(isPrivateCompany(get('SELECT slug FROM company_profiles WHERE id=?',[companyId])?.slug))return all(`SELECT u.id,u.name,u.email,'owner' AS role,u.avatar,u.status,u.is_active,0 AS is_master,c.id AS company_id,c.name AS company_name,'owner' AS company_role,0 AS identity_editable FROM users u JOIN user_company_memberships m ON m.user_id=u.id JOIN company_profiles c ON c.id=m.company_id WHERE c.id=? AND u.id=? AND m.is_active=1 AND u.is_active=1`,[companyId,privateOwnerUserId()]);
 const scope=operationalOwnerScope();
 return all(`SELECT u.id,u.name,u.email,m.role AS role,u.avatar,u.status,
 CASE WHEN ${scope.exceptionSql} THEN 1 ELSE 0 END AS operational_assignment_exception,
 CASE WHEN u.is_active=1 AND m.is_active=1 THEN 1 ELSE 0 END AS owner_assignment_allowed,
 CASE WHEN u.is_active=1 AND m.is_active=1 THEN 1 ELSE 0 END AS is_active,u.is_master,c.name AS company_name,c.id AS company_id,m.role AS company_role,
 (u.is_master=0 AND (SELECT count(*) FROM user_company_memberships shared WHERE shared.user_id=u.id)=1) AS identity_editable
 FROM users u JOIN user_company_memberships m ON m.user_id=u.id AND m.company_id=?
 JOIN company_profiles c ON c.id=m.company_id
 WHERE (?=1 OR m.is_active=1) AND ${scope.sql}
 ORDER BY u.name`,[...scope.exceptionParams,companyId,includeInactive?1:0,...scope.params]);
}
export function platformUsers(context){
 requireMaster(context);
 const generalAdmin=isGeneralAdmin(context);
 const memberships=new Map();
 for(const {user_id,slug,...membership} of all(`SELECT m.user_id,c.id,c.name,c.slug,c.status,m.role,m.is_active FROM user_company_memberships m JOIN company_profiles c ON c.id=m.company_id WHERE c.deleted_at IS NULL ORDER BY c.name`)){if(isPrivateCompany(slug)&&!isPrivateOwner(context.user))continue;if(!memberships.has(user_id))memberships.set(user_id,[]);memberships.get(user_id).push(membership);}
 return all(`SELECT u.id,u.name,u.email,u.role,u.avatar,u.status,u.is_active,u.is_master,u.active_company_id AS company_id,
 CASE WHEN u.is_master=1 THEN home.name ELSE current.name END AS company_name,
 CASE WHEN u.is_master=1 THEN CAST(visibility.value AS INTEGER) ELSE u.active_company_id END AS team_company_id,
 m.role AS company_role,current.slug AS _active_company_slug,home.slug AS _team_company_slug,CASE WHEN disabled.value='1' THEN 1 ELSE 0 END AS _platform_staff_disabled,
 CASE WHEN substr(u.password_hash,1,7)='scrypt$' AND length(u.password_hash)=168 THEN 1 ELSE 0 END AS _has_password,
 EXISTS(SELECT 1 FROM user_company_memberships access JOIN company_profiles company ON company.id=access.company_id WHERE access.user_id=u.id AND access.is_active=1 AND company.deleted_at IS NULL AND (company.status='active' OR(company.status='trial' AND(company.trial_ends_at IS NULL OR julianday(company.trial_ends_at)>julianday('now')))) AND (company.slug<>'padock-camiseteria' OR u.id=?)) AS _can_login_company FROM users u
 LEFT JOIN settings visibility ON visibility.key='platform-admin-team:'||u.id
 LEFT JOIN company_profiles home ON home.id=CAST(visibility.value AS INTEGER)
 LEFT JOIN company_profiles current ON current.id=u.active_company_id
 LEFT JOIN settings disabled ON disabled.key='platform-staff-disabled:'||u.id
 LEFT JOIN user_company_memberships m ON m.user_id=u.id AND m.company_id=CASE WHEN u.is_master=1 THEN home.id ELSE current.id END
 ORDER BY u.is_master DESC,CASE WHEN lower(u.email)=? THEN 0 ELSE 1 END,u.name`,[privateOwnerUserId(),primaryAdminEmail()]).filter(user=>!isPrivateOwner(user)||isPrivateOwner(context.user)||user.is_master||user._platform_staff_disabled||generalAdmin).map(({_active_company_slug,_team_company_slug,_platform_staff_disabled,_has_password,_can_login_company,...user})=>{
  const principal=isProtectedPlatformOwner(user),own=Number(user.id)===Number(context.user.id),disabled=Boolean(isPrivateOwner(user)&&_platform_staff_disabled&&!user.is_master),staff=Boolean(user.is_master||disabled);
  const protectedPrivate=isPrivateOwner(user)&&!isPrivateOwner(context.user);
  const identityAllowed=staff?Boolean(generalAdmin&&(!principal||own)):!protectedPrivate;
  const accessAllowed=!own&&!principal&&(staff?generalAdmin:!protectedPrivate);
  const privatePointer=(isPrivateCompany(_active_company_slug)||isPrivateCompany(_team_company_slug))&&!isPrivateOwner(context.user);
  return {...user,...(privatePointer?{company_id:null,company_name:null,company_role:null,team_company_id:null}:{}),memberships:memberships.get(user.id)||[],is_general_admin:principal,platform_role:staff?(principal?'general_admin':'onboarding_manager'):null,is_platform_staff:staff,platform_access_disabled:disabled,
   can_promote_to_platform:Boolean(generalAdmin&&!staff&&user.is_active&&!principal),
   can_resend_access:Boolean(identityAllowed&&user.is_active&&!disabled&&_has_password&&(user.is_master||_can_login_company)),
   can_edit_identity:identityAllowed,can_set_password:identityAllowed,can_edit_email:Boolean(identityAllowed&&(staff||!isPrivateOwner(user))),
   can_manage_access:accessAllowed,can_delete:accessAllowed,can_edit_role:Boolean(accessAllowed&&!isPrivateOwner(user)),
   can_edit_team:Boolean(!protectedPrivate&&user.is_master&&generalAdmin&&!principal)};
 });
}

function validateStaffScope(input){
 for(const key of ['company_id','team_company_id'])if(input[key]!==undefined&&input[key]!==null&&input[key]!=='')throw fail('O acesso à Equipe Atenva não é vinculado a uma empresa.',400);
 if(Object.hasOwn(input,'role')&&input.role!=='master')throw fail('Este formulário cria somente acessos à Equipe Atenva.',400);
}
function validateStaffPassword(password){
 if(password.length<10||password.length>256||!/[a-z]/.test(password)||!/[A-Z]/.test(password)||!/\d/.test(password))throw fail('A senha precisa ter de 10 a 256 caracteres, letra maiúscula, minúscula e número.',400);
}
function assertCanPromote(context,user){
 assertCanManageAccess(context,user);
 if(!user.is_active)throw fail('Ative este acesso antes de adicioná-lo à Equipe Atenva.',409);
 // The private owner remains the sole tenant owner under its explicit policy.
 // Other organizations still require an ordinary active administrator.
 const adminMemberships=all("SELECT m.company_id,c.slug FROM user_company_memberships m JOIN company_profiles c ON c.id=m.company_id WHERE m.user_id=? AND m.is_active=1 AND m.role IN('owner','admin') AND c.deleted_at IS NULL",[user.id]);
 for(const membership of adminMemberships){
  if(isPrivateCompany(membership.slug)&&isPrivateOwner(user))continue;
  if(!get("SELECT 1 FROM user_company_memberships m JOIN users u ON u.id=m.user_id WHERE m.company_id=? AND m.user_id<>? AND m.is_active=1 AND u.is_active=1 AND u.is_master=0 AND m.role IN('owner','admin')",[membership.company_id,user.id]))throw fail('Mantenha ao menos um administrador ativo na empresa antes de conceder o acesso global.',409);
 }
}
export function createPlatformStaff(context,input={}){
 requirePlatformOwner(context);validateStaffScope(input);
 const name=String(input.name||'').trim(),email=String(input.email||'').trim().toLowerCase();
 if(name.length<2||name.length>120)throw fail('Informe o nome da pessoa, com até 120 caracteres.',400);
 if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw fail('Informe um e-mail válido.',400);
 if(get('SELECT id FROM users WHERE lower(email)=?',[email]))throw Object.assign(fail('Este e-mail já possui um acesso. Use a promoção explícita para adicioná-lo à Equipe Atenva mantendo a senha e os vínculos existentes.',409),{code:'PLATFORM_STAFF_EXISTS'});
 const password=String(input.password||'');validateStaffPassword(password);
 const id=transaction(()=>{
  const created=run("INSERT INTO users(name,email,password_hash,role,avatar,status,is_active,is_master,active_company_id) VALUES(?,?,?,'admin',?,'online',1,1,NULL)",[name,email,hashPassword(password),name.split(/\s+/).slice(0,2).map(part=>part[0]).join('').toUpperCase()]);
  const userId=Number(created.lastInsertRowid);
  ensurePlatformIdentityPins();
  run("INSERT INTO security_events(user_id,event_type,details) VALUES(?,'platform_staff_created',?)",[context.user.id,JSON.stringify({target_user_id:userId})]);
  return userId;
 });
 return platformUsers(context).find(user=>user.id===id);
}
export function promotePlatformStaff(context,id,input={}){
 requirePlatformOwner(context);validateStaffScope(input);
 if(Object.hasOwn(input,'password'))throw fail('A promoção preserva a senha atual. Não informe uma nova senha neste fluxo.',400);
 const email=String(input.email||'').trim().toLowerCase();
 const user=get('SELECT * FROM users WHERE id=?',[id]);if(!user)throw fail('Acesso não encontrado.',404);
 if(!email||email!==user.email.toLowerCase())throw fail('O acesso mudou. Reabra a Equipe Atenva antes de confirmar a promoção.',409);
 if(user.is_master)return {...platformUsers(context).find(item=>item.id===user.id),already_staff:true};
 assertCanPromote(context,user);
 if(!user.password_hash)throw fail('Este acesso ainda não possui senha. Conclua a ativação do acesso existente antes de promovê-lo.',409);
 transaction(()=>{
  preserveConfiguredPlatformIdentity(user);
  run("UPDATE users SET is_master=1,role='admin',active_company_id=NULL WHERE id=?",[id]);
  run('DELETE FROM settings WHERE key=?',[disabledStaffKey(id)]);
  run('DELETE FROM settings WHERE key=?',[removedStaffKey(id)]);
  run('DELETE FROM sessions WHERE user_id=?',[id]);
  run("INSERT INTO security_events(user_id,event_type,details) VALUES(?,'platform_staff_promoted',?)",[context.user.id,JSON.stringify({target_user_id:id,password_changed:false})]);
 });
 return platformUsers(context).find(item=>item.id===user.id);
}
function validatedIdentity(user,input){
 const name=String(input.name??user.name).trim().slice(0,120),email=String(input.email??user.email).trim().toLowerCase();
 if(name.length<2)throw fail('Informe o nome do usuário.',400);
 if(email!==user.email.toLowerCase()&&isPrivateOwner(user)&&!user.is_master&&!disabledPlatformStaff(user))throw fail('O e-mail deste acesso preserva a propriedade do ambiente privado.',403);
 if(email!==user.email.toLowerCase()&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw fail('Informe um e-mail válido.',400);
 if(email.length>254||get('SELECT id FROM users WHERE lower(trim(email))=? AND id<>?',[email,user.id]))throw fail('Este e-mail já está em uso ou é inválido.',409);
 return {name,email};
}
function saveIdentity(context,user,{name,email},eventType){
 preserveConfiguredPlatformIdentity(user);
 run('UPDATE users SET name=?,email=? WHERE id=?',[name,email,user.id]);
 if(email!==user.email.toLowerCase()){
  run('DELETE FROM sessions WHERE user_id=?',[user.id]);
  run('UPDATE user_invitations SET revoked_at=? WHERE lower(email)=? AND accepted_at IS NULL AND revoked_at IS NULL',[now(),user.email.toLowerCase()]);
 }
 run(`INSERT INTO security_events(user_id,event_type,details) VALUES (?,?,?)`,[context.user.id,eventType,JSON.stringify({target_user_id:user.id,company_id:context.user.companyId,email_changed:email!==user.email.toLowerCase()})]);
}
export function updateCompanyUserIdentity(context,id,input){
 const user=get(`SELECT u.* FROM users u JOIN user_company_memberships m ON m.user_id=u.id WHERE u.id=? AND m.company_id=?`,[id,context.user.companyId]);
 if(!user)throw fail('Usuário não encontrado nesta empresa.',404);
 if(user.is_master)throw fail('Este acesso global é gerenciado pelo Administrador Geral.',403);
 if(get('SELECT count(*) AS total FROM user_company_memberships WHERE user_id=?',[id]).total>1)throw fail('Este login é compartilhado entre organizações. Solicite a alteração à administração da Atenva.',403);
 const identity=validatedIdentity(user,input);
 saveIdentity(context,user,identity,'company_user_identity_updated');
}
export function updatePlatformUser(context,id,input={}){
 requireMaster(context);
 const user=get('SELECT * FROM users WHERE id=?',[id]);if(!user)throw fail('Acesso não encontrado.',404);
 assertCanManageAccess(context,user,{identity:true});
 const disabledStaff=disabledPlatformStaff(user),staff=Boolean(user.is_master||disabledStaff),privateMembership=privateOwnerMembership(user);
 if(staff||removedPlatformStaff(user))requirePlatformOwner(context);
 const hasPassword=Object.hasOwn(input,'password')&&input.password!==''&&input.password!==null&&input.password!==undefined;
 const changesAccess=Object.hasOwn(input,'role')||Object.hasOwn(input,'is_active')||hasPassword;
 const changesStatus=Object.hasOwn(input,'role')||Object.hasOwn(input,'is_active');
 if(changesStatus){assertCanManageAccess(context,user);if(staff||input.role==='master')requirePlatformOwner(context);}
 if(isProtectedPlatformOwner(user)&&Object.hasOwn(input,'team_company_id'))throw fail('A identidade do Proprietário da plataforma é protegida.',403);
 if(staff&&privateMembership&&(Object.hasOwn(input,'team_company_id')||input.role&&input.role!=='master'))throw fail('O vínculo com o ambiente privado deve ser preservado.',403);
 let role=null,active=null,passwordHash=null,accessCompany=null;
 if(Object.hasOwn(input,'role')){
  if(!['master','admin','manager','agent'].includes(input.role))throw fail('Nível de acesso inválido.',400);
  role=input.role;
 }
 if(Object.hasOwn(input,'is_active')){
  if(![true,false,0,1].includes(input.is_active))throw fail('Status de acesso inválido.',400);
  active=input.is_active?1:0;
 }
 if(hasPassword){
  const password=String(input.password||'');
  if(password.length<10||password.length>256||!/[a-z]/.test(password)||!/[A-Z]/.test(password)||!/\d/.test(password))throw fail('A senha precisa ter de 10 a 256 caracteres, letra maiúscula, minúscula e número.',400);
  passwordHash=hashPassword(password);
 }
 if(role&&role!=='master'){
  const companyId=Number(input.company_id??(user.is_master?null:user.active_company_id));
  accessCompany=get("SELECT id,max_users FROM company_profiles WHERE id=? AND deleted_at IS NULL AND (status='active' OR (status='trial' AND (trial_ends_at IS NULL OR trial_ends_at>?)))",[companyId,now()]);
  if(!accessCompany)throw fail('Selecione uma empresa ativa para este acesso.',400);
  if(isPrivateCompany(get('SELECT slug FROM company_profiles WHERE id=?',[companyId])?.slug)&&(!isPrivateOwner(context.user)||!isPrivateOwner(user)))throw fail('Este ambiente é exclusivo do seu proprietário.',403);
  const members=get('SELECT count(*) AS total FROM user_company_memberships m JOIN users u ON u.id=m.user_id WHERE m.company_id=? AND m.is_active=1 AND u.is_active=1 AND u.is_master=0 AND u.id<>?',[companyId,user.id]).total;
  if((active??user.is_active)&&members>=accessCompany.max_users)throw fail('O plano desta empresa atingiu o limite de usuários.',409);
 }
 if(!staff&&user.is_active&&(active===0||role&&role!=='admin')){
  const adminMemberships=all("SELECT company_id FROM user_company_memberships WHERE user_id=? AND is_active=1 AND role IN('owner','admin')",[id]);
  for(const membership of adminMemberships){
   if(active!==0&&role!=='master'&&membership.company_id!==accessCompany?.id)continue;
   if(!get("SELECT 1 FROM user_company_memberships m JOIN users u ON u.id=m.user_id WHERE m.company_id=? AND m.user_id<>? AND m.is_active=1 AND u.is_active=1 AND u.is_master=0 AND m.role IN('owner','admin')",[membership.company_id,id]))throw fail('Mantenha ao menos um administrador ativo na empresa.',409);
  }
 }
 const identity=validatedIdentity(user,input);
 const hasVisibility=Object.hasOwn(input,'team_company_id');let companyId=null;
 if(hasVisibility){
  if(!user.is_master)throw fail('A visibilidade global se aplica somente a administradores globais.',400);
  if(input.team_company_id!==null&&input.team_company_id!==''){
   companyId=Number(input.team_company_id);
   if(!Number.isSafeInteger(companyId)||companyId<1||!get('SELECT id FROM company_profiles WHERE id=? AND deleted_at IS NULL',[companyId]))throw fail('Equipe inválida.',400);
  }
 }
 transaction(()=>{
  saveIdentity(context,user,identity,'platform_user_updated');
  if(role==='master'){run("UPDATE users SET is_master=1,role='admin',active_company_id=NULL WHERE id=?",[id]);run('DELETE FROM settings WHERE key IN(?,?)',[disabledStaffKey(id),removedStaffKey(id)]);}
  else if(role){
   run('UPDATE users SET is_master=0,role=?,active_company_id=? WHERE id=?',[role,accessCompany.id,id]);
   run(`INSERT INTO user_company_memberships(company_id,user_id,role,is_active,invited_by) VALUES(?,?,?,1,?) ON CONFLICT(company_id,user_id) DO UPDATE SET role=excluded.role,is_active=1`,[accessCompany.id,id,role,context.user.id]);
   run('DELETE FROM settings WHERE key=?',[`platform-admin-team:${id}`]);
   run('DELETE FROM settings WHERE key=?',[removedStaffKey(id)]);
  }
  if(active!==null){
   if(staff&&privateMembership&&active===0)removePrivatePlatformAccess(context,user,{disabled:true});
   else if(disabledStaff&&active===1){run("UPDATE users SET is_master=1,role='admin',active_company_id=NULL WHERE id=?",[id]);run('DELETE FROM settings WHERE key=?',[disabledStaffKey(id)]);}
   else run('UPDATE users SET is_active=? WHERE id=?',[active,id]);
  }
  if(passwordHash)run('UPDATE users SET password_hash=?,failed_login_count=0,locked_until=NULL WHERE id=?',[passwordHash,id]);
  if(changesAccess){run('DELETE FROM sessions WHERE user_id=?',[id]);run("INSERT INTO security_events(user_id,event_type,details) VALUES(?,'platform_user_access_updated',?)",[context.user.id,JSON.stringify({target_user_id:id,company_id:accessCompany?.id||null,role,is_active:active,password_reset:Boolean(passwordHash)})]);}
  if(hasVisibility){
   run(`INSERT INTO settings(key,value,updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`,[`platform-admin-team:${id}`,String(companyId||0),now()]);
   if(companyId)run(`INSERT INTO user_company_memberships(company_id,user_id,role,is_active,invited_by) VALUES (?,?,'owner',1,?) ON CONFLICT(company_id,user_id) DO UPDATE SET is_active=1,role='owner'`,[companyId,id,context.user.id]);
  }
  if(hasVisibility)run(`INSERT INTO security_events(user_id,event_type,details) VALUES (?,'platform_user_team_updated',?)`,[context.user.id,JSON.stringify({target_user_id:id,team_company_id:companyId})]);
 });
 const result=platformUsers(context).find(item=>item.id===Number(id));
 return {...result,...(Number(context.user.id)===Number(user.id)&&(identity.email!==user.email.toLowerCase()||passwordHash)?{reauthenticate_required:true}:{})};
}

export function deletePlatformUser(context,id){
 requireMaster(context);
 const user=get('SELECT * FROM users WHERE id=?',[id]);if(!user)throw fail('Acesso não encontrado.',404);
 assertCanManageAccess(context,user);
 if(Number(id)===Number(context.user.id))throw fail('Você não pode excluir o próprio acesso.',400);
 if(removedPlatformStaff(user)){requirePlatformOwner(context);return {deleted:true,preserved_history:true};}
 const staff=Boolean(user.is_master||disabledPlatformStaff(user));if(staff)requirePlatformOwner(context);
 if(staff&&privateOwnerMembership(user))return transaction(()=>{removePrivatePlatformAccess(context,user);return {deleted:true,platform_access_removed:true,preserved_company_access:true};});
 const memberships=all('SELECT company_id,role,is_active FROM user_company_memberships WHERE user_id=?',[id]);
 for(const membership of memberships){
  if(!user.is_master&&user.is_active&&membership.is_active&&['owner','admin'].includes(membership.role)&&!get("SELECT 1 FROM user_company_memberships m JOIN users u ON u.id=m.user_id WHERE m.company_id=? AND m.user_id<>? AND m.is_active=1 AND u.is_active=1 AND u.is_master=0 AND m.role IN('owner','admin')",[membership.company_id,id]))throw fail('Mantenha ao menos um administrador ativo na empresa.',409);
 }
 try{
  return transaction(()=>{
   run('DELETE FROM sessions WHERE user_id=?',[id]);run('DELETE FROM users WHERE id=?',[id]);
   run("INSERT INTO security_events(user_id,event_type,details) VALUES(?,'platform_user_deleted',?)",[context.user.id,JSON.stringify({target_user_id:id})]);
   return {deleted:true};
  });
 }catch(error){
  if(error?.errcode===787||error?.code==='SQLITE_CONSTRAINT_FOREIGNKEY'||/FOREIGN KEY constraint failed/i.test(String(error?.message||''))){
   if(staff)return transaction(()=>{
    run('UPDATE users SET is_master=0,is_active=0 WHERE id=?',[id]);
    run('DELETE FROM sessions WHERE user_id=?',[id]);run('DELETE FROM settings WHERE key IN(?,?)',[`platform-admin-team:${id}`,disabledStaffKey(id)]);
    run("INSERT INTO settings(key,value,updated_at) VALUES(?,'1',?) ON CONFLICT(key) DO UPDATE SET value='1',updated_at=excluded.updated_at",[removedStaffKey(id),now()]);
    run("INSERT INTO security_events(user_id,event_type,details) VALUES(?,'platform_staff_access_deleted',?)",[context.user.id,JSON.stringify({target_user_id:id,preserved_history:true})]);
    return {deleted:true,preserved_history:true};
   });
   throw fail('Este acesso possui histórico vinculado. Desative o acesso para preservar os registros.',409);
  }
  throw error;
 }
}

