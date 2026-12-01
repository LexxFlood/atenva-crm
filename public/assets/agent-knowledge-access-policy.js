import {hasActiveCompany} from './account-access-policy.js';

export const isAgentKnowledgeView=view=>view==='agent'||view==='knowledge';
export function canAccessAgentKnowledge(user){
 return hasActiveCompany(user)&&['owner','admin','manager'].includes(user?.companyRole??user?.role);
}
