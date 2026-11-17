import {get} from './db.js';

export const primaryAdminEmail=()=>String(process.env.PLATFORM_PRIMARY_ADMIN_EMAIL||process.env.ADMIN_EMAIL||'').trim().toLowerCase();
export const isGeneralAdminUser=user=>Boolean(user?.is_master&&primaryAdminEmail()&&String(user.email).toLowerCase()===primaryAdminEmail());
export function isGeneralAdmin(context){
  return Boolean(context?.user?.isMaster&&isGeneralAdminUser(get('SELECT email,is_master FROM users WHERE id=? AND is_active=1',[context.user.id])));
}
export function requireGeneralAdmin(context){
  if(!isGeneralAdmin(context))throw Object.assign(new Error('Somente o Administrador Geral pode gerenciar acessos globais.'),{statusCode:403});
}
export function assertCanManageAccess(context,target,{identity=false}={}){
  if(isGeneralAdminUser(target)){
    if(!identity||Number(context?.user?.id)!==Number(target.id)||!isGeneralAdmin(context))throw Object.assign(new Error('O acesso do Administrador Geral é protegido.'),{statusCode:403});
  }else if(target?.is_master&&Number(context?.user?.id)!==Number(target.id))requireGeneralAdmin(context);
  else if(target?.is_master&&!context?.user?.isMaster)requireGeneralAdmin(context);
}
