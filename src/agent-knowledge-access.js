import {currentCompanyPermissionActor,currentCompanyPermissionAllowed} from './role-permissions.js';

export const isAgentKnowledgePath=path=>/^\/api\/(?:agent|knowledge)(?:\/|$)/.test(String(path||''));
const denied=()=>Object.assign(new Error('Seu nível de acesso não permite abrir ou configurar este menu. Consulte o administrador da empresa.'),{statusCode:403});
export function requireAgentKnowledgeAccess(context,pathOrView='agent'){
 const actor=currentCompanyPermissionActor(context),path=String(pathOrView||'agent');
 // The channel picker is shared metadata. It does not contain agent settings,
 // documents or command history, and either workspace can use its own number.
 const permissions=path==='/api/agent/channels'?['agent.access','knowledge.access']:[path==='knowledge'||path.startsWith('/api/knowledge')?'knowledge.access':'agent.access'];
 if(!permissions.some(name=>currentCompanyPermissionAllowed(actor,name)))throw denied();
 return actor;
}
export function canAccessAgentKnowledge(context,pathOrView='agent'){
 try{requireAgentKnowledgeAccess(context,pathOrView);return true;}catch(error){if(error?.statusCode===403)return false;throw error;}
}
