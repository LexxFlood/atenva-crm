import test from 'node:test';
import assert from 'node:assert/strict';
import {createConversationViewCache} from '../public/assets/conversation-view-cache.js';
const node=()=>({removed:false,remove(){this.removed=true;}});
test('only an identical conversation snapshot in the same identity and permission scope can reuse its nodes',()=>{
 const cache=createConversationViewCache(),first=node();cache.put('company1/user2/sessionA/permissionsX/chat3','messages-v1',first);assert.equal(first.removed,true);assert.equal(cache.take('company2/user2/sessionA/permissionsX/chat3','messages-v1'),null);assert.equal(cache.take('company1/user2/sessionA/permissionsY/chat3','messages-v1'),null);assert.equal(cache.take('company1/user2/sessionA/permissionsX/chat3','messages-v1'),first);assert.equal(cache.take('company1/user2/sessionA/permissionsX/chat3','messages-v1'),null);
 const changed=node();cache.put('scope','v1',changed);assert.equal(cache.take('scope','v2'),null);assert.equal(cache.take('scope','v1'),null);
});
test('detached chat nodes are bounded and oversized history is left in place for the normal renderer',()=>{
 const cache=createConversationViewCache({limit:2,maxMessages:100}),large=node();cache.put('large','v1',large,{messageCount:101});assert.equal(large.removed,false);for(const key of ['a','b','c'])cache.put(key,'v1',node());assert.equal(cache.take('a','v1'),null);assert.ok(cache.take('b','v1'));cache.clear();assert.equal(cache.take('c','v1'),null);
});
test('remote media and transcription controls always use a fresh renderer and fresh media handlers',()=>{
 const cache=createConversationViewCache(),media=node();media.querySelector=selector=>selector==='[data-chat-media],[data-transcribe]'?{}:null;cache.put('media','v1',media);assert.equal(media.removed,false);assert.equal(cache.take('media','v1'),null);
});
test('mutating a DTO without rendering its new data cannot certify the old nodes as a fresh view',()=>{
 const cache=createConversationViewCache(),old=node();cache.put('scope','rendered-v1',old,{currentSignature:'preferences-v2'});assert.equal(old.removed,false);assert.equal(cache.take('scope','preferences-v2'),null);
});
