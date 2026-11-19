// Short, in-memory reuse only. Tenant/user headers remain part of every API key.
const references=new Set(['/api/loss-reasons','/api/users','/api/users?scope=team','/api/pipelines','/api/pipeline-stages','/api/dashboard/preferences','/api/company/profile','/api/organizations','/api/task-types','/api/qualification/config','/api/forms/palette','/api/invitation-email/status']);
const localReads=new Set(['/api/dashboard','/api/insights/dashboard','/api/pipeline','/api/contacts/page','/api/knowledge','/api/agent/workspace','/api/companies','/api/companies/deleted','/api/invitations','/api/platform/users','/api/forms','/api/integrations/status','/api/automations/overview','/api/cadences','/api/pipeline-automations']);
export function workspaceReadMaxAge(path){const pathname=path.split('?')[0];return references.has(path)?15000:localReads.has(pathname)?5000:pathname==='/api/tasks'&&new URLSearchParams(path.split('?')[1]||'').get('internal_only')==='1'?2000:0;}
export function mutationAffectedViews(path=''){
 if(/^\/api\/conversations\/\d+\/list-actions$/.test(path))return ['inbox','overview'];
 if(path==='/api/user/preferences/sidebar-order')return [];
 return null; // Unknown writes invalidate everything; never guess dependencies.
}
export const workspaceWarmReads={'content-approval':[],'padock-orders':[],'padock-quotes':[],'padock-clients':[],'padock-finance':[],'padock-fiscal':[],'padock-print':[],overview:[],inbox:[],email:[],pipeline:['/api/loss-reasons'],qualification:['/api/qualification/config'],contacts:['/api/organizations'],forms:['/api/forms?summary=1'],automations:['/api/automations/overview?offset=0&segment=all'],tasks:['/api/task-types','/api/users?scope=team'],agent:[],knowledge:['/api/qualification/config','/api/knowledge'], 'meta-ads':[],meta:['/api/integrations/status'],administration:['/api/company/profile','/api/companies','/api/invitations']};
export function createViewLoads(){const pending=new Map();let generation=0;return {run(key,loader){if(pending.has(key))return pending.get(key);const version=generation;const promise=Promise.resolve().then(loader).then(result=>{if(version!==generation)throw Object.assign(new Error('A visualização foi alterada.'),{staleRequest:true});return result;}).finally(()=>{if(pending.get(key)===promise)pending.delete(key);});pending.set(key,promise);return promise;},clear(){generation++;pending.clear();}};}

