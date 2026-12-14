import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {recoverSession,singleFlight,transientSessionError} from '../public/session-recovery.js';
import {isPlatformOperator,hasActiveCompany} from '../public/assets/account-access-policy.js';

const session={user:{id:1,companySlug:'tenant-one'},csrfToken:'server-csrf'};
const failure=status=>Object.assign(new Error('Temporary'),{status});
test('slow or unavailable startup retries with increasing request budgets and returns only verified identity',async()=>{
  const budgets=[],delays=[];let attempts=0;
  const result=await recoverSession(async timeout=>{budgets.push(timeout);if(++attempts===1)throw failure(408);if(attempts===2)throw failure(503);return session;},{sleep:async ms=>delays.push(ms)});
  assert.equal(result,session);assert.deepEqual(budgets,[12000,25000,45000]);assert.deepEqual(delays,[600,1200]);
});
test('confirmed expired or forbidden sessions do not retry; network failures and incomplete responses do',async()=>{
  for(const status of [400,401,403,404]){let attempts=0;await assert.rejects(recoverSession(async()=>{attempts++;throw failure(status);},{sleep:async()=>assert.fail('must not retry')}));assert.equal(attempts,1);}
  let attempts=0;assert.equal(await recoverSession(async()=>++attempts===1?{}:session,{sleep:async()=>{}}),session);
  assert.equal(transientSessionError(new TypeError('offline')),true);
  const delays=[];let count=0;await recoverSession(async()=>{if(!count++)throw Object.assign(failure(429),{retryAfterMs:30000});return session;},{sleep:async ms=>delays.push(ms)});assert.deepEqual(delays,[30000]);
});
test('manual and online retries share one operation but a later recovery always revalidates the session',async()=>{
  let release,calls=0;const run=singleFlight(async()=>{calls++;return new Promise(resolve=>{release=resolve;});});
  const first=run(),second=run();await Promise.resolve();assert.equal(first,second);assert.equal(calls,1);release(session);await first;
  const third=run();await Promise.resolve();assert.equal(calls,2);release({user:{id:2},csrfToken:'new'});assert.equal((await third).user.id,2);
});

function apiFixture(fetch,refreshSession){
  const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');let logouts=0;
  const scope={fetch,refreshSession,csrfToken:'verified',state:{user:null},crypto,companyRequestHeaders:()=>({}),AbortController,AbortSignal,setTimeout,clearTimeout,invalidateViewData:()=>{},showLogin:()=>{logouts++;}};
  runInNewContext(source.slice(source.indexOf('async function apiRequest('),source.indexOf('\nfunction showLogin('))+'\nthis.request=apiRequest;',scope);
  return {request:scope.request,logouts:()=>logouts};
}
test('temporary failure while checking a 401 preserves the login and never repeats a write',async()=>{
  let requests=0;const fixture=apiFixture(async()=>{requests++;return new Response('{"error":"Unauthorized"}',{status:401});},async()=>{throw failure(503);});
  await assert.rejects(fixture.request('/api/tasks',{method:'POST',body:{title:'Do not repeat'}}),error=>error.status===503);
  assert.equal(fixture.logouts(),0);assert.equal(requests,1);
});
test('an actual expired session asks for login; HTML service errors preserve HTTP status and Retry-After',async()=>{
  const fixture=apiFixture(async()=>new Response('{}',{status:401}),async()=>{throw failure(401);});
  await assert.rejects(fixture.request('/api/tasks'),error=>error.sessionExpired===true);assert.equal(fixture.logouts(),1);
  const unavailable=apiFixture(async()=>new Response('<html>Unavailable</html>',{status:503,headers:{'Retry-After':'10'}}));
  await assert.rejects(unavailable.request('/api/auth/me'),error=>error.status===503&&error.retryAfterMs===10000);
});

test('business deletion retains its replay key across session recovery for single and bulk requests',async()=>{
  for(const [path,options] of [['/api/deals/42',{method:'DELETE'}],['/api/deals/bulk',{method:'POST',body:{action:'delete',ids:[42,43]}}]]){
    const requests=[];let recoveries=0;
    const fixture=apiFixture(async(url,request)=>{requests.push(request);return new Response(JSON.stringify(requests.length===1?{error:'Unauthorized'}:{ok:true}),{status:requests.length===1?401:200});},async()=>{recoveries++;return session;});
    assert.equal((await fixture.request(path,options)).ok,true);assert.equal(recoveries,1);assert.equal(requests.length,2);
    const key=requests[0].headers['Idempotency-Key'];assert.match(key,/^[\da-f-]{36}$/);assert.equal(requests[1].headers['Idempotency-Key'],key);assert.equal(fixture.logouts(),0);
  }
});
test('opening the already authenticated tenant does not depend on company listing',async()=>{
  const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');const scope={state:{user:{...session.user,companyId:3}},isPlatformOperator,hasActiveCompany,entryProfile:()=>({slug:'tenant-one'}),api:async()=>assert.fail('unnecessary startup dependency')};
  runInNewContext(source.slice(source.indexOf('async function applyEntryProfile()'),source.indexOf('\nconst moneyFormats'))+'\nthis.apply=applyEntryProfile;',scope);await scope.apply();
});

test('an outage remains recoverable and reconnects automatically without resetting authentication or needing a click',async()=>{
  const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const elements={'#app-boot':{hidden:false},'#retry-bootstrap':{hidden:true},'#app-boot-message':{textContent:''}};
  const timers=new Map(),listeners={};let serial=0,available=false,logins=0,opens=0,reads=0,restored=null;
  const scope={singleFlight,recoverSession:(request,opts)=>recoverSession(request,{...opts,sleep:async()=>{}}),transientSessionError,
    document:{querySelector:s=>elements[s],visibilityState:'visible',addEventListener:(name,fn)=>{listeners[name]=fn;}},navigator:{onLine:true},location:{search:''},URLSearchParams,
    setTimeout:(callback,delay)=>{timers.set(++serial,{callback,delay});return serial;},clearTimeout:id=>timers.delete(id),addEventListener:(name,fn)=>{listeners[name]=fn;},
    state:{user:null},csrfToken:'',api:async path=>{if(path==='/api/auth/me'){reads++;if(!available)throw failure(503);return session;}return {};},
    showLogin:()=>{logins++;},applyEntryProfile:async()=>{},showApp:()=>{opens++;elements['#app-boot'].hidden=true;},loadHealth:async()=>{},rememberedWorkspaceView:()=>'contacts',navigate:async view=>{restored=view;}};
  runInNewContext(source.slice(source.indexOf('let startupRetryTimer='),source.indexOf("document.querySelector('#retry-bootstrap').addEventListener"))+'\nthis.start=bootstrap;',scope);
  await scope.start();assert.equal(logins,0);assert.equal(opens,0);assert.equal(reads,3);assert.equal(timers.size,1);assert.equal(elements['#retry-bootstrap'].hidden,false);
  available=true;listeners.online();await scope.start();assert.equal(opens,1);assert.equal(logins,0);assert.equal(timers.size,0);assert.equal(elements['#app-boot'].hidden,true);assert.equal(restored,'contacts');
});


test('provider quota blocks automatic retries and preserves the verified session for an explicit retry',async()=>{
  const error=Object.assign(failure(503),{code:'DATA_SERVICE_RESTRICTED',retryable:false});
  let calls=0;
  await assert.rejects(recoverSession(async()=>{calls++;throw error;},{sleep:async()=>assert.fail('restriction cannot be fixed by retries')}),e=>e===error);
  assert.equal(calls,1);
  const unavailable=apiFixture(async()=>new Response(JSON.stringify({error:'Serviço restrito',code:error.code,retryable:false}),{status:503}));
  await assert.rejects(unavailable.request('/api/auth/me'),e=>e.code===error.code&&e.retryable===false);
  assert.equal(unavailable.logouts(),0);
});

test('startup explains a quota restriction without looping; manual retry revalidates identity after release',async()=>{
  const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const elements={'#app-boot':{hidden:false},'#retry-bootstrap':{hidden:true},'#app-boot-message':{textContent:''}};
  const timers=new Map(),listeners={};let serial=0,available=false,logins=0,opens=0,reads=0,restored=null;
  const scope={singleFlight,recoverSession:(request,opts)=>recoverSession(request,{...opts,sleep:async()=>{}}),transientSessionError,
    document:{querySelector:s=>elements[s],visibilityState:'visible',addEventListener:(name,fn)=>{listeners[name]=fn;}},navigator:{onLine:true},location:{search:''},URLSearchParams,
    setTimeout:(callback,delay)=>{timers.set(++serial,{callback,delay});return serial;},clearTimeout:id=>timers.delete(id),addEventListener:(name,fn)=>{listeners[name]=fn;},
    state:{user:null},csrfToken:'',api:async path=>{if(path==='/api/auth/me'){reads++;if(!available)throw Object.assign(failure(503),{code:'DATA_SERVICE_RESTRICTED',retryable:false});return session;}return {};},
    showLogin:()=>{logins++;},applyEntryProfile:async()=>{},showApp:()=>{opens++;elements['#app-boot'].hidden=true;},loadHealth:async()=>{},rememberedWorkspaceView:()=>'contacts',navigate:async view=>{restored=view;}};
  runInNewContext(source.slice(source.indexOf('let startupRetryTimer='),source.indexOf("document.querySelector('#retry-bootstrap').addEventListener"))+'\nthis.start=bootstrap;',scope);
  await scope.start();assert.equal(logins,0);assert.equal(reads,1);assert.equal(timers.size,0);
  assert.match(elements['#app-boot-message'].textContent,/limite no serviço de dados/);
  listeners.online();listeners.visibilitychange();await Promise.resolve();assert.equal(reads,1);
  available=true;await scope.start();assert.equal(opens,1);assert.equal(logins,0);assert.equal(reads,2);
});
