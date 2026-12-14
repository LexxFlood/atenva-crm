import test from 'node:test';
import assert from 'node:assert/strict';
import {mapLimited} from '../src/limited-map.js';
test('metadata loading bounds concurrency and preserves message order',async()=>{
 let active=0,peak=0;
 const result=await mapLimited(Array.from({length:30},(_,i)=>i),3,async i=>{peak=Math.max(peak,++active);await new Promise(r=>setTimeout(r,2));active--;return i*2;});
 assert.equal(peak,3);assert.deepEqual(result,Array.from({length:30},(_,i)=>i*2));assert.equal(active,0);
});
test('failed metadata stops scheduling and drains in-flight calls',async()=>{
 let active=0;
 await assert.rejects(mapLimited([0,1,2,3,4],2,async i=>{active++;await new Promise(r=>setTimeout(r,2));active--;if(i===0)throw Error('quota');return i;}),/quota/);
 assert.equal(active,0);
});
