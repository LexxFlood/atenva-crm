import test from 'node:test';import assert from 'node:assert/strict';import {createTagAssignmentQueue} from '../public/assets/tag-assignment-queue.js';
const deferred=()=>{let resolve;return {promise:new Promise(done=>{resolve=done;}),resolve:()=>resolve()};};
test('rapid selections are immediate and share one delta write without losing a teammate tag',async()=>{
 const calls=[],queue=createTagAssignmentQueue({tags:['Inicial'],delay:10000,save:async changes=>{calls.push(changes);return {tags:['Inicial','A','B','Da equipe']};}});
 queue.toggle('A',true);queue.toggle('B',true);assert.deepEqual(new Set(queue.state().tags),new Set(['Inicial','A','B']));assert.equal(calls.length,0);assert.equal(queue.state().pending,true);await queue.flush();assert.equal(calls.length,1);assert.equal(calls[0].length,2);assert.ok(queue.state().tags.includes('Da equipe'));assert.equal(queue.state().pending,false);
});
test('new choices stay interactive during a slow write and the latest choice wins',async()=>{
 const gate=deferred(),calls=[],stored=new Set();const queue=createTagAssignmentQueue({delay:10000,save:async changes=>{calls.push(changes);if(calls.length===1)await gate.promise;for(const c of changes)c.enabled?stored.add(c.tag):stored.delete(c.tag);return {tags:[...stored]};}});
 queue.toggle('A',true);const first=queue.flush();await Promise.resolve();queue.toggle('A',false);queue.toggle('B',true);assert.deepEqual(queue.state().tags,['B']);assert.equal(calls.length,1);gate.resolve();await first;await queue.flush();assert.deepEqual(queue.state().tags,['B']);assert.equal(calls.length,2);
});
test('failed saves roll back their choices and another selection can still be saved',async()=>{
 let fail=true;const queue=createTagAssignmentQueue({tags:['Original'],delay:10000,save:async()=>{if(fail)throw Error('Rede indisponível');return {tags:['Original','Outra']};}});queue.toggle('Nova',true);await queue.flush();assert.deepEqual(queue.state().tags,['Original']);assert.equal(queue.state().error,'Rede indisponível');fail=false;queue.toggle('Outra',true);await queue.flush();assert.equal(queue.state().error,null);assert.ok(queue.state().tags.includes('Outra'));
});
test('cancelled selections do not write, and the 30-tag limit leaves existing choices usable',async()=>{
 let writes=0;const queue=createTagAssignmentQueue({delay:10000,save:async()=>{writes++;return {tags:[]};}});queue.toggle('A',true);queue.toggle('A',false);await queue.flush();assert.equal(writes,0);
 const limited=createTagAssignmentQueue({tags:Array.from({length:30},(_,i)=>'Tag '+i),delay:10000,save:async()=>({tags:[]})});assert.equal(limited.toggle('Extra',true),false);assert.equal(limited.state().tags.length,30);limited.toggle('Tag 0',false);assert.equal(limited.toggle('Extra',true),true);await limited.flush();
});
