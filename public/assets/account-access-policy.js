import {canUse,canConfigureContactTypes} from './role-permission-policy.js';

export function isPlatformOperator(user){
  return Boolean(user && (typeof user.isPlatformAdmin==='boolean' ? user.isPlatformAdmin : user.isMaster));
}
export function isPlatformOwner(user){
  return Boolean(isPlatformOperator(user) && (typeof user.isPlatformOwner==='boolean' ? user.isPlatformOwner : user.isGeneralAdmin));
}
export function hasActiveCompany(user){
  return Number.isSafeInteger(Number(user?.companyId)) && Number(user.companyId)>0;
}
export function canOpenAccountSettings(user){
  return hasActiveCompany(user) && (canUse(user,'account.view')||canConfigureContactTypes(user));
}
