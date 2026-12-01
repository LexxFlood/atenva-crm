import {get} from './db.js';
import {isPlatformAdmin} from './access-levels.js';
import {privateCompanyAllowed} from './private-company.js';

export const isAgentKnowledgePath=path=>/^\/api\/(?:agent|knowledge)(?:\/|$)/.test(String(path||''));
const denied=()=>Object.assign(new Error('Agente Atenva e Conhecimento estão disponíveis somente para administradores e gestores desta conta.'),{statusCode:403});

// Interactive workspaces use the current tenant membership, independently of
// configurable action grants and of any role cached in a request or session.
// Internal WhatsApp generation and intelligence workers do not use this gate.
export function requireAgentKnowledgeAccess(context){
 const userId=Number(context?.user?.id),companyId=Number(context?.user?.companyId);
 if(!Number.isSafeInteger(userId)||userId<1||!Number.isSafeInteger(companyId)||companyId<1)throw denied();
 const user=get('SELECT * FROM users WHERE id=? AND is_active=1',[userId]);
 const company=get("SELECT id FROM company_profiles WHERE id=? AND deleted_at IS NULL AND (status='active' OR(status='trial' AND(trial_ends_at IS NULL OR datetime(trial_ends_at)>datetime('now'))))",[companyId]);
 const membership=user&&company&&get('SELECT role,is_active FROM user_company_memberships WHERE user_id=? AND company_id=?',[userId,companyId]);
 const role=membership?(Number(membership.is_active)===1?membership.role:null):isPlatformAdmin(context)?'admin':null;
 if(!user||!company||!['owner','admin','manager'].includes(role)||!privateCompanyAllowed(companyId,user))throw denied();
 return {companyId,userId,role};
}

export function canAccessAgentKnowledge(context){
 try{requireAgentKnowledgeAccess(context);return true;}catch(error){if(error?.statusCode===403)return false;throw error;}
}
