// Short, in-memory reuse only. Tenant/user headers remain part of every API key.
const references=new Set(['/api/loss-reasons','/api/users','/api/users?scope=team','/api/pipelines','/api/pipeline-stages','/api/dashboard/preferences','/api/company/profile','/api/organizations','/api/task-types','/api/task-types?include_inactive=1','/api/qualification/config','/api/forms/palette','/api/invitation-email/status']);
const localReads=new Set(['/api/dashboard','/api/insights/dashboard','/api/pipeline','/api/contacts/page','/api/knowledge','/api/agent/workspace','/api/companies','/api/administration/workspace','/api/platform/workspace','/api/companies/deleted','/api/invitations','/api/platform/users','/api/forms','/api/integrations/status','/api/automations/overview','/api/cadences','/api/pipeline-automations',
 '/api/padock/summary','/api/padock/orders','/api/padock/quotes','/api/padock/clients','/api/padock/finance','/api/padock/fiscal','/api/padock/fiscal/config']);
export function workspaceReadMaxAge(path){const pathname=path.split('?')[0];return references.has(path)?15000:localReads.has(pathname)?5000:pathname==='/api/tasks'&&new URLSearchParams(path.split('?')[1]||'').get('internal_only')==='1'?2000:0;}
// Intent reuse applies once to a fresh navigation read, never live inbox data
// or reference catalogs whose ordinary cache already has its own lifetime.
export function workspaceIntentMaxAge(path){if(path.split('?')[0]==='/api/agent/channels')return 5000;const age=workspaceReadMaxAge(path);return age>=15000?0:Math.min(5000,age);}
// Equivalent GETs share data even when callers build their query or header
// objects in a different order. Transport/auth policies, all header values and
// tenant/user/role scope still distinguish requests.
export function workspaceReadKey(path,{headers={},scope='',timeouts=[],suppressSessionExpiry=false,version=null}={}){
 const separator=path.indexOf('?'),pathname=separator<0?path:path.slice(0,separator),query=new URLSearchParams(separator<0?'':path.slice(separator+1));query.sort();
 const canonical=pathname+(query.size?'?'+query:'');
 const normalizedHeaders=[...new Headers(headers)].sort(([a],[b])=>a.localeCompare(b));
 return JSON.stringify([canonical,normalizedHeaders,timeouts,Boolean(suppressSessionExpiry),version,scope]);
}
export function mutationAffectedViews(path=''){
 if(/^\/api\/conversations\/\d+\/list-actions$/.test(path))return ['inbox','overview','qualification'];
 if(path==='/api/user/preferences/sidebar-order'||path==='/api/platform/context'||/^\/api\/companies\/\d+\/activate$/.test(path))return [];
 return null; // Unknown writes invalidate everything; never guess dependencies.
}
export const workspaceWarmReads={'content-approval':[],'padock-orders':[],'padock-quotes':[],'padock-clients':[],'padock-finance':[],'padock-fiscal':[],'padock-print':[],overview:[],inbox:[],email:[],pipeline:['/api/loss-reasons'],qualification:[],contacts:[],forms:['/api/forms?summary=1'],automations:['/api/automations/overview?offset=0&segment=all'],tasks:['/api/task-types?include_inactive=1','/api/users?scope=team'],agent:[],knowledge:[], 'meta-ads':[],meta:['/api/integrations/status'],administration:['/api/administration/workspace'],'platform-administration':['/api/platform/workspace'],support:[]};
export function workspaceWarmReadOptions(path){return path==='/api/integrations/status'?{timeoutMs:5000,suppressSessionExpiry:true}:{};}
const padockOrdersRead=['/api/padock/orders'];
export const padockWarmReads={
 overview:['/api/padock/summary',...padockOrdersRead],
 'padock-orders':padockOrdersRead,
 'padock-print':padockOrdersRead,
 'padock-quotes':['/api/padock/quotes'],
 'padock-finance':['/api/padock/finance'],
 'padock-fiscal':['/api/padock/fiscal/config','/api/padock/fiscal']
};
const workspaceCodeWarmers={
 support:()=>import('./support-workspace.js'),
 administration:()=>import('./administration-workspace.js'),
 'platform-administration':()=>import('./platform-administration-workspace.js'),
 agent:()=>import('./agent-workspace.js'),
 email:()=>import('../email.js?v=20261110.2'),
 forms:()=>import('./forms.js'),
 qualification:()=>Promise.all([import('./insights-dashboard.js?v=20261111.2'),import('./insights-layout.js?v=20261111.4')]),
 automations:()=>import('../relationships.js?v=20261107.2'),
 meta:()=>import('./integrations-workspace.js'),
 'meta-ads':()=>Promise.all([import('./integrations-workspace.js'),import('./meta-report-view.js')])
};
export function warmWorkspaceCode(view,{padock=false}={}){
 if(padock&&(view==='overview'||view.startsWith('padock-')))return import('./padock-workspace.js');
 if(view==='content-approval')return import('./content-approval.js');
 if(view==='deal')return import('./deal-workspace.js');
 return workspaceCodeWarmers[view]?.()||Promise.resolve();
}
// Public code only: idle work never fetches CRM records or calls a provider.
// Navigation cancels work that has not started; at most two sections are warmed.
export function createIdleCodeWarmup({load=warmWorkspaceCode,schedule=callback=>globalThis.requestIdleCallback?requestIdleCallback(callback):setTimeout(callback,0),cancel=handle=>globalThis.cancelIdleCallback?cancelIdleCallback(handle):clearTimeout(handle)}={}){
 let pending=null,generation=0,completedScope='';
 const stop=()=>{generation++;if(pending!==null)cancel(pending);pending=null;};
 return {cancel:stop,start({scope,currentView,isCurrent,views=['email','forms']}){
  stop();if(completedScope===scope)return;const version=generation,queue=[...new Set(views)].filter(view=>view!==currentView&&Object.hasOwn(workspaceCodeWarmers,view)).slice(0,2);
  const next=()=>{pending=schedule(async()=>{pending=null;if(version!==generation||!isCurrent())return;const view=queue.shift();if(!view){completedScope=scope;return;}try{await load(view);}catch{}if(version!==generation||!isCurrent())return;if(queue.length)next();else completedScope=scope;});};next();
 }};
}
export function createViewLoads(){const pending=new Map();let generation=0,navigation=null;return {get:key=>pending.get(key),navigation:()=>navigation,beginNavigation(token){navigation=token;return ()=>{if(navigation===token)navigation=null;};},run(key,loader){if(pending.has(key))return pending.get(key);const version=generation;const promise=Promise.resolve().then(loader).then(result=>{if(version!==generation)throw Object.assign(new Error('A visualização foi alterada.'),{staleRequest:true});return result;}).finally(()=>{if(pending.get(key)===promise)pending.delete(key);});pending.set(key,promise);return promise;},clear(){generation++;navigation=null;pending.clear();}};}

