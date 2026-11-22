import test from 'node:test';import assert from 'node:assert/strict';
import {readIntegrationSummary} from '../public/assets/provider-status.js';
test('fast integration summaries use one request and preserve known connection states',async()=>{
 const calls=[],summary={meta:{connected:true},google:{connected:false},google_ads:{connected:true},errors:[]};const result=await readIntegrationSummary(async path=>{calls.push(path);return summary;});assert.equal(result,summary);assert.deepEqual(calls,['/api/integrations/status']);
});
test('a stalled summary yields independent local statuses without waiting for the stalled response',async()=>{
 const calls=[];let finish;const pending=new Promise(resolve=>finish=resolve);const result=await readIntegrationSummary(async path=>{calls.push(path);if(path==='/api/integrations/status')return pending;if(path==='/api/meta/status')return {connected:true};if(path.endsWith('google/status'))throw new Error('Google indisponível');return {connected:false};},{fallbackAfterMs:0});
 assert.equal(calls.length,4);assert.equal(result.meta.connected,true);assert.equal(result.google,null);assert.equal(result.google_ads.connected,false);assert.deepEqual(result.errors,['Google Agenda: Google indisponível']);finish({google:{connected:true}});await Promise.resolve();assert.equal(result.google,null,'A late summary cannot mutate the painted result');
});
test('an error in the combined read still checks the remaining providers and exposes all failures',async()=>{
 const result=await readIntegrationSummary(async()=>{throw new Error('Sem conexão');});assert.equal(result.meta,null);assert.equal(result.google,null);assert.equal(result.google_ads,null);assert.equal(result.errors.length,3);assert.ok(result.errors.every(error=>error.includes('Sem conexão')));
});
test('leaving the page before a stalled status read cannot start fallback requests for the old tenant',async()=>{
 const calls=[];let finish;const result=await readIntegrationSummary(path=>{calls.push(path);return new Promise(resolve=>finish=resolve);},{fallbackAfterMs:0,isCurrent:()=>false});assert.equal(result,null);assert.deepEqual(calls,['/api/integrations/status']);finish({meta:{connected:true}});
});
