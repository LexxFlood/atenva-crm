import {get} from './db.js';
import {privateCompanyAllowed} from './private-company.js';

export const primaryAdminEmail=()=>String(process.env.PLATFORM_PRIMARY_ADMIN_EMAIL||process.env.ADMIN_EMAIL||'').trim().toLowerCase();
export const isPlatformAdminUser=user=>Boolean(Number(user?.is_master)===1&&(user.is_active===undefined||Number(user.is_active)===1));
export const isProtectedPlatformOwner=user=>Boolean(primaryAdminEmail()&&String(user?.email||'').trim().toLowerCase()===primaryAdminEmail());
export const isPlatformOwnerUser=user=>Boolean(isPlatformAdminUser(user)&&isProtectedPlatformOwner(user));
export const isGeneralAdminUser=isPlatformOwnerUser;
const actorFrom=value=>value?.user||value;
function platformActor(value){
  const actor=actorFrom(value);
  if(!actor||!Number.isSafeInteger(Number(actor.id))||Number(actor.id)<1||!actor.isPlatformAdmin&&!actor.isMaster)return null;
  const user=get('SELECT * FROM users WHERE id=? AND is_active=1',[actor.id]);
  return isPlatformAdminUser(user)?user:null;
}
export const isPlatformAdmin=value=>Boolean(platformActor(value));
export const isPlatformOwner=value=>isPlatformOwnerUser(platformActor(value));
export const isGeneralAdmin=isPlatformOwner;
export function requirePlatformAdmin(context){
  const user=platformActor(context);
  if(!user)throw Object.assign(new Error('Acesso restrito à administração da plataforma Atenva.'),{statusCode:403});
  return user;
}
export function requirePlatformOwner(context){
  const user=platformActor(context);
  if(!isPlatformOwnerUser(user))throw Object.assign(new Error('Somente o Administrador Geral pode gerenciar acessos globais.'),{statusCode:403});
  return user;
}
export const requireGeneralAdmin=requirePlatformOwner;
export function requireCompanyAdmin(context){
  const actor=actorFrom(context),companyId=Number(actor?.companyId);
  const user=actor&&get('SELECT * FROM users WHERE id=? AND is_active=1',[actor.id]);
  const company=Number.isSafeInteger(companyId)&&companyId>0?get('SELECT id FROM company_profiles WHERE id=? AND deleted_at IS NULL',[companyId]):null;
  const membership=company&&user&&get('SELECT role FROM user_company_memberships WHERE user_id=? AND company_id=? AND is_active=1',[user.id,companyId]);
  if(!company||!user||!privateCompanyAllowed(companyId,user)||!isPlatformAdmin(context)&&!['owner','admin'].includes(membership?.role))throw Object.assign(new Error('Somente o administrador desta empresa pode alterar esta configuração.'),{statusCode:403});
  return user;
}
export function assertCanManageAccess(context,target,{identity=false}={}){
  if(isProtectedPlatformOwner(target)){
    if(!identity||Number(actorFrom(context)?.id)!==Number(target.id)||!isPlatformOwner(context))throw Object.assign(new Error('O acesso do Administrador Geral é protegido.'),{statusCode:403});
  }else if(target?.is_master&&Number(actorFrom(context)?.id)!==Number(target.id))requirePlatformOwner(context);
  else if(target?.is_master&&!isPlatformAdmin(context))requirePlatformOwner(context);
}
