import test from 'node:test';
import assert from 'node:assert/strict';
import {readContactViews} from '../public/assets/contact-views.js';
test('saved contact views tolerate malformed preferences and remain scoped to the requested key',()=>{
 const values=new Map([['company1:user1',JSON.stringify([{id:'a',name:' Clientes ',q:'Ana',filters:{qualification:'customer'}}])]]);
 const storage={getItem:key=>values.get(key)};
 assert.equal(readContactViews(storage,'company1:user1')[0].name,'Clientes');
 assert.equal(readContactViews(storage,'company1:user1')[0].filters.qualification,'customer');
 assert.deepEqual(readContactViews(storage,'company2:user1'),[]);
 values.set('bad','{broken');assert.deepEqual(readContactViews(storage,'bad'),[]);
 values.set('bad','{}');assert.deepEqual(readContactViews(storage,'bad'),[]);
 values.set('bad',JSON.stringify(Array.from({length:20},(_,i)=>({id:String(i),name:'A'.repeat(90),scope:'invalid',filters:{__proto__:{a:1}}}))));
 const limited=readContactViews(storage,'bad');assert.equal(limited.length,12);assert.equal(limited[0].name.length,60);assert.equal(limited[0].scope,'all');assert.equal(Object.hasOwn(limited[0].filters,'a'),false);
});
