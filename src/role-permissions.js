import {get,run,asJson,now,transaction} from './db.js';
import {privateCompanyAllowed} from './private-company.js';
import {isPlatformAdmin} from './access-levels.js';
import {permissionKeys,configurableRoles,defaultRolePermissions,accountWritePermissions,canUse,isDelegatedWorkspacePermission} from '../public/assets/role-permission-policy.js';
const key=company=>`company-role-permissions:${company}`,fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
export function companyRolePermissions(companyId){
 const record=asJson(get('SELECT value FROM settings WHERE key=?',[key(companyId)])?.value,{});
 return {revision:Number(record.revision)||0,roles:Object.fromEntries(configurableRoles.map(role=>{
  // Reuse defaults only within this lookup. Persisted grants are read afresh so
  // revocations remain immediate and fully configured roles need no defaults.
  let defaults;
  return [role,Object.fromEntries(permissionKeys.map(name=>[name,
   role==='agent'&&accountWritePermissions.includes(name)?false:typeof record.roles?.[role]?.[name]==='boolean'?record.roles[role][name]:(defaults??=defaultRolePermissions(role))[name]
  ]))];
 }))};
}
export function effectivePermissions(user){
 const role=user?.companyRole??user?.role,privileged=Boolean(user?.isMaster||user?.role==='admin'||['owner','admin'].includes(user?.companyRole));
 let matrix;const roleValues=()=>matrix??=companyRolePermissions(user?.companyId).roles[role]||{};
 return Object.fromEntries(permissionKeys.map(name=>[name,isDelegatedWorkspacePermission(name)?['owner','admin'].includes(role)||Boolean(user?.companyRole==null&&user?.isMaster)||roleValues()[name]===true:privileged||roleValues()[name]===true]));
}
// Authorize configurable tenant workspaces against the current database role
// and matrix, including revocation during long-running operations.
export function currentCompanyPermissionActor(context){
 const userId=Number(context?.user?.id),companyId=Number(context?.user?.companyId);
 if(!Number.isSafeInteger(userId)||userId<1||!Number.isSafeInteger(companyId)||companyId<1)throw fail('Selecione uma empresa para continuar.',403);
 const user=get('SELECT * FROM users WHERE id=? AND is_active=1',[userId]);
 const company=get("SELECT id FROM company_profiles WHERE id=? AND deleted_at IS NULL AND (status='active' OR(status='trial' AND(trial_ends_at IS NULL OR datetime(trial_ends_at)>datetime('now'))))",[companyId]);
 const membership=user&&company&&get('SELECT role,is_active FROM user_company_memberships WHERE user_id=? AND company_id=?',[userId,companyId]);
 const role=membership?(Number(membership.is_active)===1?membership.role:null):isPlatformAdmin(context)?'admin':null;
 if(!user||!company||!['owner','admin','manager','agent'].includes(role)||!privateCompanyAllowed(companyId,user))throw fail('Seu acesso não permite esta configuração da empresa.',403);
 return {companyId,userId,role};
}
export function currentCompanyPermissionAllowed(actor,name){
 return permissionKeys.includes(name)&&(['owner','admin'].includes(actor.role)||companyRolePermissions(actor.companyId).roles[actor.role]?.[name]===true);
}
export function requireCurrentCompanyPermission(context,name){
 const actor=currentCompanyPermissionActor(context);
 if(!currentCompanyPermissionAllowed(actor,name))throw fail('Seu nível de acesso não permite esta ação. Consulte o administrador da empresa.',403);
 return actor;
}
export function requirePermission(context,name){const user=context?.user;if(!canUse(user&&{...user,permissions:effectivePermissions(user)},name))throw fail('Seu nível de acesso não permite esta ação. Consulte o Administrador Geral.',403);}
export function saveCompanyRolePermissions(companyId,actorId,body){return transaction(()=>{
 const current=companyRolePermissions(companyId);
 if(!Number.isSafeInteger(body?.revision)||body.revision!==current.revision)throw fail('As permissões foram alteradas. Reabra a configuração para atualizar.',409);
 if(!body?.roles||typeof body.roles!=='object'||Array.isArray(body.roles)||Object.keys(body.roles).some(role=>!configurableRoles.includes(role)))throw fail('Informe apenas os níveis Gestor e Atendente.');
 for(const role of configurableRoles){const values=body.roles[role];if(!values||typeof values!=='object'||Array.isArray(values)||Object.keys(values).length!==permissionKeys.length||Object.keys(values).some(name=>!permissionKeys.includes(name))||permissionKeys.some(name=>typeof values[name]!=='boolean'))throw fail('Informe todas as atribuições com valores válidos.');}
 if(accountWritePermissions.some(name=>body.roles.agent[name]))throw fail('Atendentes podem receber apenas acesso de leitura às configurações da conta.');
 const value={revision:current.revision+1,roles:Object.fromEntries(configurableRoles.map(role=>[role,Object.fromEntries(permissionKeys.map(name=>[name,body.roles[role][name]]))]))};
 run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[key(companyId),JSON.stringify(value),now()]);
 run("INSERT INTO security_events(user_id,event_type,details) VALUES(?,'company_role_permissions_updated',?)",[actorId,JSON.stringify({company_id:companyId,revision:value.revision,changes:configurableRoles.flatMap(role=>permissionKeys.filter(name=>current.roles[role][name]!==value.roles[role][name]).map(name=>({role,permission:name,allowed:value.roles[role][name]})) )})]);return value;
});}
export function enforceActionPermissions(method,path,body,context){
 if(!context?.user||!['POST','PUT','PATCH','DELETE'].includes(method))return;
 let needed=[];
 const contactTypeAction=path==='/api/contact-types'&&method==='POST'?'create':path==='/api/contact-types/order'&&method==='PUT'?'reorder':/^\/api\/contact-types\/[^/]+$/.test(path)&&['PATCH','DELETE'].includes(method)?method==='DELETE'?'delete':'edit':null;
 if(contactTypeAction)requireCurrentCompanyPermission(context,`contact_types.${contactTypeAction}`);
 if(path==='/api/user/preferences/sidebar-order'&&method==='PUT')needed=['menu.organize'];
 if(path==='/api/deals'&&method==='POST')needed=['deals.create'];
 if(/^\/api\/deals\/\d+$/.test(path))needed=[method==='DELETE'?'deals.delete':'deals.edit'];
 if(path==='/api/deals/bulk'&&method==='POST')needed=[body?.action==='delete'?'deals.delete':'deals.edit'];
 if(path==='/api/pipelines'&&method==='POST')needed=['pipelines.create'];
 if(/^\/api\/pipelines\/\d+\/stages$/.test(path)||['/api/pipeline-conversation-rules','/api/pipeline-outcome-rules'].includes(path))needed=['pipelines.edit'];
 if(path==='/api/integrations/google/events'&&['POST','PATCH'].includes(method))needed=[method==='POST'?'tasks.create':'tasks.edit'];
 if(/^\/api\/contacts\/\d+\/commercial-type$/.test(path)&&method==='PATCH')needed=['deals.edit'];
 if(path==='/api/tasks'&&method==='POST')needed=['tasks.create'];
 if(/^\/api\/tasks\/(\d+|bulk)$/.test(path))needed=[method==='DELETE'?'tasks.delete':'tasks.edit'];
 if(path==='/api/conversations'&&method==='POST')needed=['conversations.create'];
 if(/^\/api\/conversations\/\d+$/.test(path)&&method==='PATCH')needed=['conversations.edit'];
 if(/^\/api\/conversations\/\d+\/list-actions$/.test(path)&&method==='POST'){
  if(['delete','clear','restore'].includes(body?.action))needed=['conversations.delete'];
  else if(['assign','block'].includes(body?.action))needed=['conversations.edit'];
 }
 if(path==='/api/loss-reasons'&&method==='POST')needed=['loss_reasons.create'];
 if(path==='/api/loss-reasons/order'&&method==='PUT')needed=['loss_reasons.reorder'];
 if(/^\/api\/loss-reasons\/\d+$/.test(path))needed=[method==='DELETE'?'loss_reasons.delete':'loss_reasons.edit'];
 if(path==='/api/lead-sources'&&method==='POST')needed=['lead_sources.create'];
 if(path==='/api/lead-sources/order'&&method==='PUT')needed=['lead_sources.reorder'];
 if(/^\/api\/lead-sources\/\d+$/.test(path))needed=[method==='DELETE'?'lead_sources.delete':'lead_sources.edit'];
 if(path.startsWith('/api/lead-tracking'))needed=['tracking.manage'];
 if(path==='/api/task-types')needed=[`task_types.${({POST:'create',PATCH:'edit',DELETE:'delete',PUT:'reorder'})[method]}`];
 for(const name of needed)requirePermission(context,name);
 // Contact deletion cascades to these records; it cannot bypass their permissions.
 if(path==='/api/contacts/bulk'&&method==='DELETE'){
  const ids=Array.isArray(body?.ids)?body.ids.filter(id=>Number.isSafeInteger(Number(id))).map(Number).slice(0,500):[];
  if(ids.length){const marks=ids.map(()=>'?').join(',');for(const [table,permission] of [['deals','deals.delete'],['tasks','tasks.delete'],['conversations','conversations.delete']])if(get(`SELECT 1 FROM ${table} WHERE contact_id IN(SELECT id FROM contacts WHERE company_id=? AND id IN(${marks})) LIMIT 1`,[context.user.companyId,...ids]))requirePermission(context,permission);}
 }
}
