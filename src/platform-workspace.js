import {all,get,now} from './db.js';
import {effectivePermissions} from './role-permissions.js';
import {isPlatformAdmin,isPlatformOwner} from './access-levels.js';
import {isPrivateCompany,isPrivateOwner} from './private-company.js';
import {platformUsers} from './platform-administration.js';
import {canLinkExistingCompanyMember} from './company-membership-link.js';

const fail=(message,statusCode=403)=>Object.assign(new Error(message),{statusCode});
export function accountCapabilities(context){
 const user=context?.user,role=user?.companyRole||user?.role;
 const scoped=Number.isSafeInteger(Number(user?.companyId))&&Number(user.companyId)>0;
 const admin=scoped&&(isPlatformAdmin(context)||['owner','admin'].includes(role));
 const manager=scoped&&role==='manager',permissions=scoped?effectivePermissions(user):{};
 const contactTypes=Object.fromEntries(['create','edit','delete','reorder'].map(action=>[action,Boolean(scoped&&permissions[`contact_types.${action}`])]));
 const accountView=admin||Boolean(scoped&&permissions['account.view']),view=accountView||Object.values(contactTypes).some(Boolean);
 return {view_settings:view,view_account_settings:accountView,edit_profile:admin,view_team:accountView,contact_types:contactTypes,
  manage_team:admin||Boolean(manager&&permissions['account.users.manage']),link_existing_access:canLinkExistingCompanyMember(context),
  invite:admin||Boolean(manager&&permissions['account.invite']),
  view_permissions:accountView,manage_permissions:admin,manage_whatsapp:admin,
  manage_intelligence:admin||Boolean(manager&&permissions['account.intelligence.manage']),
  platform_admin:isPlatformAdmin(context),invite_roles:admin?['admin','manager','agent']:manager?['manager','agent']:[]};
}
export function requireAccountCapability(context,name){
 if(!accountCapabilities(context)[name])throw fail('Seu acesso não permite esta configuração da empresa.');
}
export function companyWorkspace(context,{accessUrl,email}={}){
 const capabilities=accountCapabilities(context);
 if(!capabilities.view_settings)throw fail('Seu acesso não permite esta configuração da empresa.');
 const row=get(`SELECT ${companySummaryColumns},c.logo_url,c.primary_color,c.accent_color,c.theme_mode
  FROM company_profiles c WHERE c.id=? AND c.deleted_at IS NULL`,[now(),context.user.companyId]);
 if(!row||!visibleCompany(row,context.user))throw fail('Ative uma empresa para configurar este ambiente.');
 const {logo_url,primary_color,accent_color,theme_mode,...summary}=row;
 const company={...summary,access_url:accessUrl?.(summary)};
 const profile={id:company.id,name:company.name,slug:company.slug,logo_url,primary_color,accent_color,theme_mode};
 return {company_id:company.id,company,companies:[company],profile,email,capabilities};
}
const visibleCompany=(company,user)=>!isPrivateCompany(company.slug)||isPrivateOwner(user);
const companySummaryColumns=`c.id,c.name,c.slug,c.status,c.plan,c.max_users,c.trial_ends_at,c.created_at,c.updated_at,
  (SELECT count(*) FROM user_company_memberships m JOIN users u ON u.id=m.user_id WHERE m.company_id=c.id AND m.is_active=1 AND u.is_active=1 AND u.is_master=0) AS member_count,
  (SELECT count(*) FROM user_invitations i WHERE i.company_id=c.id AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at>?) AS pending_invite_count`;
export function platformWorkspace(context,{accessUrl}={}){
 if(!isPlatformAdmin(context))throw fail('Acesso exclusivo à administração da Atenva.');
 const companies=all(`SELECT ${companySummaryColumns} FROM company_profiles c WHERE c.deleted_at IS NULL ORDER BY c.name`,[now()])
  .filter(company=>visibleCompany(company,context.user))
  .map(company=>({...company,access_url:accessUrl?.(company),can_support:true,can_edit:true,can_delete:Number(company.id)!==Number(context.user.companyId),
   can_link_existing:!isPrivateCompany(company.slug)&&(company.status==='active'||company.status==='trial'&&(!company.trial_ends_at||Date.parse(company.trial_ends_at)>Date.now()))}));
 const users=platformUsers(context),isStaff=user=>user.is_platform_staff===true||Number(user.is_master)===1,staffUsers=users.filter(isStaff),clientUsers=users.filter(user=>!isStaff(user));
 const deleted_companies=all('SELECT id,name,slug,deleted_at FROM company_profiles WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC').filter(company=>visibleCompany(company,context.user));
 const count=status=>companies.filter(company=>company.status===status).length;
 const revision=String(process.env.VERCEL_GIT_COMMIT_SHA||'');
 return {platform:{title:'Administração Atenva',is_owner:isPlatformOwner(context),email:context.user.email||get('SELECT email FROM users WHERE id=?',[context.user.id])?.email,
   source_url:'https://github.com/atenvacrm/atenva-crm',deployment_url:'https://vercel.com/atenva1/atenva-crm',
   ...(/^[a-f0-9]{40}$/i.test(revision)?{version:revision.slice(0,12)}:{})},
  metrics:{companies:companies.length,active_companies:count('active'),trial_companies:count('trial'),suspended_companies:count('suspended'),cancelled_companies:count('cancelled'),users:clientUsers.length,active_users:clientUsers.filter(user=>user.is_active).length,staff:staffUsers.length},
  companies,deleted_companies,users,capabilities:{manage_companies:true,create_company:true,direct_access:true,manage_staff:isPlatformOwner(context)}};
}

export function assertCompanyUserChange(context,target,membership,{role,active,remove=false}={}){
 requireAccountCapability(context,'manage_team');
 if(!membership)throw fail('Usuário não encontrado nesta empresa.',404);
 if(target.is_master)throw fail('Este acesso é gerenciado na administração da Atenva.');
 if(Number(target.id)===Number(context.user.id))throw fail('Você não pode alterar o próprio acesso por esta tela.',400);
 const actorRole=context.user.companyRole||context.user.role;
 if(actorRole==='manager'&&(membership.role!=='agent'||role&& !['manager','agent'].includes(role)))throw fail('Gestores podem gerenciar somente atendentes e não podem conceder acesso de administrador.');
 if((remove||active===0||role&& !['owner','admin'].includes(role))&&['owner','admin'].includes(membership.role)&&membership.is_active&&target.is_active){
  const remaining=get(`SELECT count(*) AS total FROM user_company_memberships m JOIN users u ON u.id=m.user_id WHERE m.company_id=? AND m.user_id<>? AND m.is_active=1 AND u.is_active=1 AND u.is_master=0 AND m.role IN('owner','admin')`,[context.user.companyId,target.id]).total;
  if(!remaining)throw fail('Mantenha ao menos um administrador ativo nesta empresa.',409);
 }
}
export function companyTeamFlags(context,target,capabilities=null){
 const caps=capabilities||accountCapabilities(context),own=Number(context.user.id)===Number(target.id),actorRole=context.user.companyRole||context.user.role;
 const manageable=caps.manage_team&&!own&&!target.is_master&&(actorRole!=='manager'||target.company_role==='agent');
 return {...target,can_manage_access:manageable,can_edit_role:manageable,can_edit_identity:manageable&&Boolean(target.identity_editable)};
}
