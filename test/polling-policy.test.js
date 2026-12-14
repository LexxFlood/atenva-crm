import test from 'node:test';
import assert from 'node:assert/strict';
import {createPollingPolicy} from '../public/polling-policy.js';
test('visible inbox keeps receiving promptly even without user interaction',()=>{
 let clock=0;const poll=createPollingPolicy(()=>clock);poll.success(false);assert.equal(poll.delay(),2500);clock=61000;poll.success(false);assert.equal(poll.delay(),2500);poll.activity();assert.equal(poll.delay(),2500);clock+=61000;poll.success(true);assert.equal(poll.delay(),2500);
});
test('outages back off and honor provider retry windows; recovery resets failed polling',()=>{
 const poll=createPollingPolicy(()=>0);poll.failure();assert.equal(poll.delay(),10000);poll.failure();assert.equal(poll.delay(),20000);poll.failure(300000);assert.equal(poll.delay(),300000);poll.success(false);assert.equal(poll.delay(),2500);
});

