import {hasActiveCompany} from './account-access-policy.js';
import {canUse} from './role-permission-policy.js';

export const isAgentKnowledgeView=view=>view==='agent'||view==='knowledge';
export function canAccessAgentKnowledge(user,view='agent'){
 return hasActiveCompany(user)&&isAgentKnowledgeView(view)&&canUse(user,`${view}.access`);
}
