import test from 'node:test';
import assert from 'node:assert/strict';
import {createChatMediaQueue} from '../public/assets/chat-media-queue.js';
import {createChatImageCache} from '../public/assets/chat-image-cache.js';
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('one slow offscreen image leaves capacity for three visible images and stickers',async()=>{
 const started=[],pending=new Map();
 const queue=createChatMediaQueue({isCurrent:()=>true,priority:job=>job.priority,load:job=>{started.push(job.id);const gate=Promise.withResolvers();pending.set(job.id,gate);return gate.promise;}});
 for(let id=1;id<=8;id++)queue.enqueue({id,priority:200});
 await tick();assert.deepEqual(started,[1]);
 for(let id=9;id<=11;id++)queue.enqueue({id,priority:0});
 await tick();assert.deepEqual(started,[1,9,10,11]);
 pending.get(9).resolve();await tick();assert.deepEqual(started,[1,9,10,11],'more speculation must not displace visible work');
 pending.get(1).resolve();await tick();assert.equal(started.at(-1),2);
 queue.stop();for(const gate of pending.values())gate.resolve();await tick();
});
test('scrolling promotes a queued image and changing chat stops all queued work',async()=>{
 const started=[],gates=[],jobs=[{id:1,priority:100},{id:2,priority:200},{id:3,priority:300}];
 let current=true;
 const queue=createChatMediaQueue({isCurrent:()=>current,priority:job=>job.priority,load:job=>{started.push(job.id);const gate=Promise.withResolvers();gates.push(gate);return gate.promise;}});
 jobs.forEach(queue.enqueue);await tick();
 jobs[2].priority=0;queue.drain();await tick();assert.deepEqual(started,[1,3]);
 current=false;queue.stop();gates.forEach(gate=>gate.resolve());await tick();assert.deepEqual(started,[1,3]);
});
test('rejected media does not stall visible media queued behind it',async()=>{
 const started=[];const queue=createChatMediaQueue({maxConcurrent:1,isCurrent:()=>true,priority:()=>0,load:async job=>{started.push(job);if(job===1)throw Error('offline');}});
 queue.enqueue(1);queue.enqueue(2);await tick();assert.deepEqual(started,[1,2]);queue.stop();
});
const picture=(width=512,height=512)=>({naturalWidth:width,naturalHeight:height,complete:true});
test('decoded image reuse is bounded by pixels, count and expiry',()=>{
 let time=0;const cache=createChatImageCache({maxPixels:100,maxEntries:3,ttl:100,clock:()=>time}),a=picture(5,10),b=picture(5,10),c=picture(5,10);
 cache.put('a',a);cache.put('b',b);assert.equal(cache.get('a'),a);
 cache.put('c',c);assert.equal(cache.get('b'),undefined);assert.equal(cache.get('a'),a);assert.equal(cache.get('c'),c);
 cache.put('oversized',picture(100,100));cache.put('incomplete',{...picture(1,1),complete:false});assert.equal(cache.get('a'),a);assert.equal(cache.get('oversized'),undefined);assert.equal(cache.get('incomplete'),undefined);
 time=101;assert.equal(cache.get('a'),undefined);assert.equal(cache.get('c'),undefined);
 const small=createChatImageCache({maxEntries:1});small.put('a',a);small.put('b',b);assert.equal(small.get('a'),undefined);small.clear();assert.equal(small.get('b'),undefined);
});
test('cached media remains scoped to the user, company and message',()=>{
 const cache=createChatImageCache(),image=picture(),key=JSON.stringify(['company-a:user-a:session-a','/messages/10/media','']);
 cache.put(key,image);assert.equal(cache.get(key),image);
 for(const scope of ['company-b:user-a:session-a','company-a:user-b:session-a','company-a:user-a:session-b'])assert.equal(cache.get(JSON.stringify([scope,'/messages/10/media',''])),undefined);
 cache.clear();assert.equal(cache.get(key),undefined);
});
