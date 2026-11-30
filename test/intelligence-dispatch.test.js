import test from 'node:test';
import assert from 'node:assert/strict';
import {createIntelligenceDispatcher} from '../src/intelligence-dispatch.js';

test('coalesced arrivals drain in the same registered background lifetime',async()=>{
 const registered=[],gate=Promise.withResolvers();let queued=1,calls=0;
 const dispatcher=createIntelligenceDispatcher({delayMs:0,registerBackgroundTask:task=>registered.push(task),hasPending:async()=>queued>0,process:async({companyId,limit,deadline})=>{assert.equal(companyId,7);assert.ok(limit<=20);assert.ok(deadline>Date.now());calls++;queued--;if(calls===1)await gate.promise;return {processed:1};}});
 const first=dispatcher.schedule(7);await Promise.resolve();queued+=5;assert.equal(dispatcher.schedule(7),first);gate.resolve();
 const result=await first;assert.equal(calls,6);assert.equal(result.processed,6);assert.equal(registered.length,1);assert.equal(await registered[0](),result);assert.equal(dispatcher.isRunning(7),false);
});

test('an arrival during the asynchronous pending check cannot be lost',async()=>{
 let passes=0,checked=false,dispatcher;const registered=[];
 dispatcher=createIntelligenceDispatcher({delayMs:0,registerBackgroundTask:task=>registered.push(task),process:async()=>({processed:++passes===1?1:0}),hasPending:async()=>{if(!checked){checked=true;dispatcher.schedule(2);}return false;}});
 await dispatcher.schedule(2);assert.equal(passes,2);assert.equal(registered.length,1);
});

test('a sustained backlog stops after twenty jobs without creating another task or timer',async()=>{
 const registered=[];let calls=0;
 const dispatcher=createIntelligenceDispatcher({delayMs:0,registerBackgroundTask:task=>registered.push(task),hasPending:async()=>true,process:async({limit})=>{assert.equal(limit,20-calls);calls++;return {processed:1};}});
 assert.deepEqual(await dispatcher.schedule(1),{processed:20,passes:20});assert.equal(calls,20);assert.equal(registered.length,1);assert.equal(dispatcher.isRunning(1),false);
});

test('the deadline is shared across drain passes and a worker refusing work does not spin',async()=>{
 let time=0,calls=0;
 const dispatcher=createIntelligenceDispatcher({delayMs:0,budgetMs:50,now:()=>time,registerBackgroundTask:()=>{},hasPending:async()=>true,process:async({deadline})=>{assert.equal(deadline,50);calls++;time+=30;return {processed:1};}});
 assert.deepEqual(await dispatcher.schedule(1),{processed:2,passes:2});assert.equal(calls,2);
 const idle=createIntelligenceDispatcher({delayMs:0,registerBackgroundTask:()=>{},hasPending:async()=>true,process:async()=>({processed:0})});
 assert.deepEqual(await idle.schedule(1),{processed:0,passes:1});
});

test('tenant runs are independent and a failed drain can be scheduled again',async()=>{
 const gate=Promise.withResolvers(),errors=[],calls=new Map(),registered=[];
 const dispatcher=createIntelligenceDispatcher({delayMs:0,registerBackgroundTask:task=>registered.push(task),hasPending:async()=>false,onError:(error,companyId)=>errors.push({error,companyId}),process:async({companyId})=>{calls.set(companyId,(calls.get(companyId)||0)+1);if(companyId===1&&calls.get(companyId)===1){await gate.promise;throw Error('synthetic local worker failure');}return {processed:1};}});
 const blocked=dispatcher.schedule(1);assert.deepEqual(await dispatcher.schedule(2),{processed:1,passes:1});assert.equal(dispatcher.isRunning(1),true);gate.resolve();assert.equal((await blocked).failed,true);assert.equal(errors.length,1);assert.equal(errors[0].companyId,1);
 assert.deepEqual(await dispatcher.schedule(1),{processed:1,passes:1});assert.equal(calls.get(1),2);assert.equal(registered.length,3);assert.equal(dispatcher.schedule(0),null);assert.equal(dispatcher.schedule('1'),null);
});
