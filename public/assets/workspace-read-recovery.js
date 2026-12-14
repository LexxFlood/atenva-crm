// These reads use local CRM records, including screens that must never cache
// their response. Persistence's cold-start budget can exceed twelve seconds.
// Provider fetch/sync, live polling and unknown endpoints keep their own budget.
const foregroundReads=new Set([
 '/api/workspace/bootstrap','/api/companies','/api/companies/deleted',
 '/api/administration/workspace','/api/administration/whatsapp',
 '/api/platform/context','/api/platform/workspace','/api/platform/users','/api/platform/invitations','/api/platform/support/tickets',
 '/api/company/profile','/api/company/intelligence','/api/company/role-permissions',
 '/api/users','/api/organizations','/api/contacts','/api/contacts/page','/api/contact-types','/api/search',
 '/api/pipelines','/api/pipeline','/api/pipeline-stages','/api/pipeline-automations',
 '/api/automations/overview','/api/cadences','/api/chatbots','/api/campaigns','/api/message-templates','/api/sales-automation','/api/relationships',
 '/api/tasks','/api/task-types','/api/loss-reasons','/api/lead-sources','/api/qualification/config',
 '/api/dashboard','/api/dashboard/preferences','/api/dashboard/response-trend','/api/insights/dashboard',
 '/api/revenue/config','/api/revenue/analytics','/api/revenue/exports','/api/revenue/integration-keys',
 '/api/inbox/bootstrap','/api/conversations','/api/preferences/message-signature',
 '/api/agent/channels','/api/agent/workspace','/api/agent/config','/api/agent/learning','/api/agent/command/sessions',
 '/api/knowledge','/api/forms','/api/forms/palette','/api/support/tickets',
 '/api/invitations','/api/invitation-email/status','/api/integrations/status',
 '/api/padock/summary','/api/padock/orders','/api/padock/quotes','/api/padock/clients',
 '/api/padock/catalog','/api/padock/finance','/api/padock/fiscal','/api/padock/fiscal/config'
]);
function foregroundRead(path){
 const pathname=String(path).split(/[?#]/,1)[0];
 return foregroundReads.has(pathname)||
  /^\/api\/companies\/\d+\/activate$/.test(pathname)||
  /^\/api\/(?:conversations|contacts|deals|organizations|tasks|forms|campaigns|chatbots)\/\d+$/.test(pathname)||
  /^\/api\/(?:platform\/)?support\/tickets\/\d+$/.test(pathname)||
  /^\/api\/agent\/command\/sessions\/\d+$/.test(pathname)||
  /^\/api\/pipelines\/\d+\/workflow$/.test(pathname)||
  /^\/api\/padock\/(?:orders|fiscal)\/\d+$/.test(pathname)||
  /^\/api\/padock\/orders\/\d+\/print$/.test(pathname);
}
export function workspaceReadTimeouts(path,options={}){
 const method=(options.method||'GET').toUpperCase();
 const eligible=method==='GET'&&options.timeoutMs===undefined&&foregroundRead(path);
 return eligible?[20000,30000]:[Number(options.timeoutMs)||12000];
}
function pause(ms,signal){return new Promise((resolve,reject)=>{
 if(signal?.aborted){reject(signal.reason);return;}
 const aborted=()=>{clearTimeout(timer);reject(signal.reason);};
 const timer=setTimeout(()=>{signal?.removeEventListener('abort',aborted);resolve();},ms);signal?.addEventListener('abort',aborted,{once:true});
});}
export async function recoverWorkspaceRead(execute,{timeouts,signal,wait=pause,isOnline=()=>globalThis.navigator?.onLine!==false}){
 const attempts=Math.min(2,timeouts.length);
 for(let attempt=0;attempt<attempts;attempt++){
  signal?.throwIfAborted();
  try{return await execute(timeouts[attempt]);}catch(error){
   const transient=[408,425,429,500,502,503,504].includes(error.status)||error instanceof TypeError;
   const delay=Math.max(250,Number(error.retryAfterMs)||0);
   if(attempt===attempts-1||signal?.aborted||!isOnline()||error.staleRequest||error.sessionExpired||error.retryable===false||error.code==='DATA_SERVICE_RESTRICTED'||!transient||delay>3000)throw error;
   await wait(delay,signal);
   signal?.throwIfAborted();
   if(!isOnline())throw error;
  }
 }
}
