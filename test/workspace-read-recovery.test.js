import test from 'node:test';import assert from 'node:assert/strict';
import {workspaceReadTimeouts,recoverWorkspaceRead} from '../public/assets/workspace-read-recovery.js';
import {createRequestPool} from '../public/request-pool.js';
import {workspaceReadMaxAge} from '../public/assets/workspace-performance.js';
const uncachedForeground=[
 '/api/inbox/bootstrap?list_delta=1','/api/conversations',
 '/api/conversations/22?message_limit=24&with_summary=0','/api/conversations/22?before_id=100&message_limit=50',
 '/api/conversations/22?contact_summary=1','/api/agent/channels?phone_number_id=941001',
 '/api/agent/command/sessions/7','/api/support/tickets?limit=21&offset=0','/api/support/tickets/4',
 '/api/platform/support/tickets?limit=100','/api/platform/support/tickets/4',
 '/api/company/intelligence','/api/company/role-permissions','/api/administration/whatsapp',
 '/api/workspace/bootstrap','/api/tasks?start=2026-12-01&end=2026-12-31','/api/tasks/8','/api/deals/2',
 '/api/revenue/analytics?start=2026-12-01&end=2026-12-31','/api/search?q=cliente'
];
test('foreground local CRM recovery is independent of caching, including Inbox detail and calendar windows',()=>{
 for(const path of uncachedForeground){assert.equal(workspaceReadMaxAge(path),0,path+' must stay uncached');assert.deepEqual(workspaceReadTimeouts(path),[20000,30000],path);}
 for(const path of ['/api/pipeline?include=workspace','/api/pipelines','/api/users?scope=team','/api/dashboard','/api/knowledge?include=channels&phone_number_id=941001','/api/padock/orders','/api/padock/catalog','/api/padock/fiscal/2'])assert.deepEqual(workspaceReadTimeouts(path),[20000,30000]);
});
test('explicit, live, auth, provider and unknown budgets stay unchanged; writes never acquire read recovery',()=>{
 for(const path of ['/api/inbox/updates','/api/auth/me','/api/health','/api/unknown','/api/cron/scheduled-messages','/api/integrations/google/view?start=2026-12-01','/api/integrations/google/editor','/api/notifications/agenda','/api/email/inbox','/api/conversations/22/messages/4/media?binary=1','/api/platform/support/tickets/4/attachments/2','/api/padock/fiscal/2/refresh'])assert.deepEqual(workspaceReadTimeouts(path),[12000],path);
 for(const timeoutMs of [5000,12000,35000,90000])assert.deepEqual(workspaceReadTimeouts('/api/conversations/22',{timeoutMs}),[timeoutMs]);
 for(const method of ['POST','PUT','PATCH','DELETE','HEAD'])assert.deepEqual(workspaceReadTimeouts('/api/tasks',{method}),[12000]);
 assert.deepEqual(workspaceReadTimeouts('/api/pipeline',{timeoutMs:5000}),[5000]);
 assert.deepEqual(workspaceReadTimeouts('/api/conversations/22',{method:'get'}),[20000,30000]);
});
test('a temporary timeout on uncached foreground reads recovers once rather than failing on the first twelve-second budget',async()=>{
 for(const path of uncachedForeground){const budgets=[],result=await recoverWorkspaceRead(timeout=>{budgets.push(timeout);if(budgets.length===1)throw Object.assign(Error('A conexão demorou demais. Tente novamente.'),{status:408});return {current:true};},{timeouts:workspaceReadTimeouts(path),wait:async()=>{}});assert.deepEqual(result,{current:true});assert.deepEqual(budgets,[20000,30000],path);}
});
test('temporary read errors retry once, honoring the retry interval and returning the next result',async()=>{
 for(const status of [408,425,429,500,502,503,504]){const calls=[],waits=[];const result=await recoverWorkspaceRead(timeout=>{calls.push(timeout);if(calls.length===1)throw Object.assign(Error('Temporary'),{status,retryAfterMs:500});return {ok:true};},{timeouts:[20000,30000],wait:async ms=>waits.push(ms)});assert.deepEqual(result,{ok:true});assert.deepEqual(calls,[20000,30000]);assert.deepEqual(waits,[500]);}
});
test('permissions, quota, non-retryable failures, invalid data, expired sessions and long rate limits do not retry',async()=>{
 for(const error of [Object.assign(Error('No'),{status:403}),Object.assign(Error('Bad'),{status:400}),Object.assign(Error('Session'),{status:408,sessionExpired:true}),Object.assign(Error('Stale'),{status:503,staleRequest:true}),Object.assign(Error('Wait'),{status:429,retryAfterMs:30000}),Object.assign(Error('Restricted'),{status:503,code:'DATA_SERVICE_RESTRICTED'}),Object.assign(Error('Do not repeat'),{status:503,retryable:false}),Object.assign(new TypeError('Do not repeat network operation'),{retryable:false})]){let calls=0;await assert.rejects(recoverWorkspaceRead(()=>{calls++;throw error;},{timeouts:[20000,30000],wait:()=>assert.fail('must not wait')}),e=>e===error);assert.equal(calls,1);}
 let calls=0;await assert.rejects(recoverWorkspaceRead(()=>{calls++;throw Object.assign(Error('Still unavailable'),{status:503});},{timeouts:[20000,30000],wait:async()=>{}}),/Still unavailable/);assert.equal(calls,2);
});
test('caller cancellation before work or during recovery prevents another request',async()=>{
 const before=new AbortController(),reason=Object.assign(Error('Cancelled by caller'),{name:'AbortError'});before.abort(reason);
 await assert.rejects(recoverWorkspaceRead(()=>assert.fail('cancelled read must not start'),{timeouts:[20000,30000],signal:before.signal}),error=>error===reason);
 const during=new AbortController();let calls=0;
 await assert.rejects(recoverWorkspaceRead(()=>{calls++;throw Object.assign(Error('Temporary'),{status:503});},{timeouts:[20000,30000],signal:during.signal,wait:async()=>{during.abort(reason);}}),error=>error===reason);assert.equal(calls,1);
});
test('offline reads do not repeat before or after the retry backoff',async()=>{
 const failure=new TypeError('Failed to fetch');let calls=0;
 await assert.rejects(recoverWorkspaceRead(()=>{calls++;throw failure;},{timeouts:[20000,30000],isOnline:()=>false,wait:()=>assert.fail('offline reads cannot wait for retry')}),error=>error===failure);assert.equal(calls,1);
 let online=true;calls=0;
 await assert.rejects(recoverWorkspaceRead(()=>{calls++;throw Object.assign(Error('Temporary'),{status:503});},{timeouts:[20000,30000],isOnline:()=>online,wait:async()=>{online=false;}}),/Temporary/);assert.equal(calls,1);
});
test('recovery is capped at one retry even when a caller supplies additional budgets',async()=>{
 const budgets=[],waits=[];await assert.rejects(recoverWorkspaceRead(timeout=>{budgets.push(timeout);throw Object.assign(Error('Still unavailable'),{status:503});},{timeouts:[20000,30000,45000],wait:async value=>waits.push(value)}),/Still unavailable/);
 assert.deepEqual(budgets,[20000,30000]);assert.deepEqual(waits,[250]);
 let calls=0;await assert.rejects(recoverWorkspaceRead(()=>{calls++;throw Object.assign(Error('Explicit short budget'),{status:408});},{timeouts:workspaceReadTimeouts('/api/tasks',{timeoutMs:5000}),wait:()=>assert.fail('explicit budget cannot retry')}),/Explicit short budget/);assert.equal(calls,1);
});
test('a company change during recovery prevents a second request and discards its completion',async()=>{
 const pool=createRequestPool();let waited,finish,calls=0;
 const pending=pool.read('company:a:pipeline',signal=>recoverWorkspaceRead(()=>{calls++;throw Object.assign(Error('Temporary'),{status:503});},{timeouts:[20000,30000],signal,wait:()=>{waited=true;return new Promise(resolve=>finish=resolve);}}));
 while(!waited)await Promise.resolve();pool.invalidate();finish();await assert.rejects(pending,e=>e.staleRequest);assert.equal(calls,1);
});
