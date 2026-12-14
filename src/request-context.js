import { AsyncLocalStorage } from 'node:async_hooks';

const requestContext = new AsyncLocalStorage();
const routeWords=new Set('api auth login logout session dashboard insights revenue agent integrations google meta google-ads instagram contacts conversations email inbox tasks pipeline pipelines task-types loss-reasons lead-sources users companies clients invitations user platform public forms webhooks cron scheduled-messages content content-approval content-media padock automations message-templates campaigns qualification notifications settings status config events accounts bootstrap updates calendar calendars colors messages permissions roles preferences sidebar-order summary business-fields business-context knowledge tracking report reports workspace health search sync marketing businesses pages lead-forms'.split(' '));
export function safeRequestRouteLabel(request){
 const method=String(request?.method||'').toUpperCase();if(!['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS'].includes(method))return null;
 let path;try{path=new URL(String(request?.url||''),'http://local').pathname;}catch{return null;}
 const parts=path.split('/').filter(Boolean);if(parts[0]!=='api')return `${method} /:route`;
 return `${method} /${parts.slice(0,3).map(word=>routeWords.has(word)?word:':param').join('/')}`;
}
export function redactRequestRouteLabel(label){const split=String(label||'').indexOf(' ');return split<0?null:safeRequestRouteLabel({method:String(label).slice(0,split),url:String(label).slice(split+1)});}

export function runWithRequestContext(request, callback) {
  const header = request?.headers?.['x-vercel-oidc-token'];
  const vercelOidcToken = Array.isArray(header) ? header[0] : header;
  return requestContext.run({ vercelOidcToken: String(vercelOidcToken || ''),routeLabel:safeRequestRouteLabel(request) }, callback);
}

export function currentRequestRouteLabel(){return requestContext.getStore()?.routeLabel||null;}

export function currentVercelOidcToken() {
  return requestContext.getStore()?.vercelOidcToken || '';
}
