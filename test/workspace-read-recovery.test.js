import test from 'node:test';import assert from 'node:assert/strict';
import {workspaceReadTimeouts,recoverWorkspaceRead} from '../public/assets/workspace-read-recovery.js';
import {createRequestPool} from '../public/request-pool.js';
test('foreground workspace reads allow persistence to finish; explicit, live, auth and write budgets stay unchanged',()=>{
 for(const path of ['/api/pipeline?include=workspace','/api/pipelines','/api/users?scope=team','/api/dashboard','/api/padock/orders'])assert.deepEqual(workspaceReadTimeouts(path),[20000,30000]);
 for(const path of ['/api/inbox/updates','/api/auth/me','/api/unknown','/api/cron/scheduled-messages'])assert.deepEqual(workspaceReadTimeouts(path),[12000]);
 assert.deepEqual(workspaceReadTimeouts('/api/pipeline',{timeoutMs:5000}),[5000]);assert.deepEqual(workspaceReadTimeouts('/api/pipeline',{method:'POST'}),[12000]);
});
test('temporary read errors retry once, honoring the retry interval and returning the next result',async()=>{
 for(const status of [408,425,429,500,502,503,504]){const calls=[],waits=[];const result=await recoverWorkspaceRead(timeout=>{calls.push(timeout);if(calls.length===1)throw Object.assign(Error('Temporary'),{status,retryAfterMs:500});return {ok:true};},{timeouts:[20000,30000],wait:async ms=>waits.push(ms)});assert.deepEqual(result,{ok:true});assert.deepEqual(calls,[20000,30000]);assert.deepEqual(waits,[500]);}
});
test('permissions, invalid data, expired sessions and long rate limits do not retry',async()=>{
 for(const error of [Object.assign(Error('No'),{status:403}),Object.assign(Error('Bad'),{status:400}),Object.assign(Error('Session'),{status:408,sessionExpired:true}),Object.assign(Error('Stale'),{status:503,staleRequest:true}),Object.assign(Error('Wait'),{status:429,retryAfterMs:30000})]){let calls=0;await assert.rejects(recoverWorkspaceRead(()=>{calls++;throw error;},{timeouts:[20000,30000],wait:()=>assert.fail('must not wait')}),e=>e===error);assert.equal(calls,1);}
 let calls=0;await assert.rejects(recoverWorkspaceRead(()=>{calls++;throw Object.assign(Error('Still unavailable'),{status:503});},{timeouts:[20000,30000],wait:async()=>{}}),/Still unavailable/);assert.equal(calls,2);
});
test('a company change during recovery prevents a second request and discards its completion',async()=>{
 const pool=createRequestPool();let waited,finish,calls=0;
 const pending=pool.read('company:a:pipeline',signal=>recoverWorkspaceRead(()=>{calls++;throw Object.assign(Error('Temporary'),{status:503});},{timeouts:[20000,30000],signal,wait:()=>{waited=true;return new Promise(resolve=>finish=resolve);}}));
 while(!waited)await Promise.resolve();pool.invalidate();finish();await assert.rejects(pending,e=>e.staleRequest);assert.equal(calls,1);
});
