import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {sortInboundActivity} from '../public/assets/inbound-order.js';
import {createReadCache} from '../public/assets/read-cache.js';
const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
function inboxLoader(){
 const state={user:{id:1,companyId:1},view:'inbox',inboxRequestId:0,conversations:[],conversationsLoadedAt:0,selectedConversation:null},paints=[],reads=[],toasts=[];let scope='company-a:user-a',resolve;
 const context={state,Date,URLSearchParams,sortInboundActivity,csrfToken:'current-session',navigationToken:1,inboxDetailPending:null,scheduleInboxLive:()=>{},inboxSelectionDismissed:false,window:{matchMedia:()=>({matches:false})},scopedPreference:()=>scope,structuredClone,refreshingConversationSnapshots:new WeakSet(),conversationSnapshot:()=>undefined,conversationReads:{get:()=>undefined},conversationReadKey:id=>String(id),document:{querySelector:()=>null},paintInbox:(...args)=>paints.push(args),api:(path,options)=>{reads.push({path,options});return new Promise(done=>{resolve=done;});},rememberConversation:()=>{},acknowledgeInboxRead:()=>{},contactDetailsAreOpen:()=>false,toast:(...args)=>toasts.push(args)};
 runInNewContext(app.slice(app.indexOf('function inboxBootstrapPath('),app.indexOf('async function previewInboxConversation('))+';this.load=renderInbox;',context);
 return {state,context,paints,reads,toasts,load:context.load,scope:value=>scope=value,finish:value=>resolve(value)};
}
test('a delayed inbox bootstrap cannot replace data after changing company, view or selected request',async()=>{
 for(const invalidate of [test=>test.scope('company-b:user-b'),test=>test.state.view='contacts',test=>test.state.inboxRequestId++,test=>test.context.csrfToken='next-session',test=>test.context.navigationToken++,test=>test.state.user.permissions={'conversations.edit':false}]){
  const subject=inboxLoader(),pending=subject.load();await new Promise(resolve=>setImmediate(resolve));invalidate(subject);subject.state.conversations=[{id:99,name:'Current environment'}];subject.finish({conversations:[{id:1,name:'Previous company'}],conversation:null,list_version:'old'});await pending;
  assert.deepEqual(subject.state.conversations,[{id:99,name:'Current environment'}]);assert.equal(subject.state.inboxListVersion,undefined);assert.equal(subject.paints.length,1);
 }
});
test('a late Inbox caller outside the view or session starts no read or paint',async()=>{
 for(const invalidate of [subject=>subject.state.view='contacts',subject=>subject.state.user=null]){const subject=inboxLoader();invalidate(subject);subject.context.api=()=>assert.fail('A stale caller must not read Inbox');await subject.load(7);assert.equal(subject.state.inboxRequestId,0);assert.equal(subject.paints.length,0);}
});
test('initial Inbox reads start together and wait for the current organization labels before painting',async()=>{
 for(const stale of [false,true]){
  const subject=inboxLoader(),catalog=Promise.withResolvers(),conversation={id:1,messages:[]};
  let catalogReads=0;
  subject.context.ensureContactTypes=()=>{catalogReads++;return catalog.promise;};
  const pending=subject.load(undefined,{loadContactTypes:true});
  assert.equal(catalogReads,1);
  assert.equal(subject.reads.length,1,'Bootstrap starts even while the catalog is pending');
  subject.finish({conversations:[{id:1}],conversation,list_version:'new'});
  await Promise.resolve();
  assert.deepEqual(subject.paints,[]);
  if(stale)subject.scope('another-company');
  catalog.resolve([]);
  await pending;
  assert.equal(subject.reads.length,1);
  assert.equal(subject.state.selectedConversation,stale?null:conversation);
  assert.equal(subject.paints.length,stale?0:2);
 }
});
test('the bootstrap selected conversation paints directly without another list-sized loading render or detail request',async()=>{
 const subject=inboxLoader(),conversation={id:1,messages:[{id:2,content:'Mensagem atual'}]},pending=subject.load();subject.finish({conversations:[{id:1,name:'Atual'}],conversation,list_version:'fresh'});await pending;
 assert.equal(subject.paints.length,2);assert.equal(subject.paints[0][1].listLoading,true);assert.equal(subject.paints[1][0],1);assert.equal(subject.paints[1][1],undefined,'Bootstrap detail goes directly to a ready paint, without a second loading frame');assert.equal(subject.state.selectedConversation,conversation);assert.equal(subject.state.inboxListVersion,'fresh');assert.equal(subject.reads.length,1,'The selected conversation reuses the bootstrap payload without a detail request');assert.match(subject.reads[0].path,/^\/api\/inbox\/bootstrap\?/);assert.deepEqual(subject.toasts,[],'A ready paint must not mask an exception and fall back to the empty chat');
});
test('unchanged polls refresh relative times and expired mute marks without replacing rows',()=>{
 const time={dataset:{inboxTime:'2026-11-22T10:00:00Z'},textContent:'há 1 minuto'},mute={dataset:{inboxMutedUntil:'2020-01-01T00:00:00Z'},textContent:'🔕'},list={querySelectorAll:selector=>selector==='[data-inbox-time]'?[time]:[mute]};
 const context={Date,relativeTime:()=> 'há 2 minutos'};runInNewContext(app.slice(app.indexOf('function refreshInboxListClock('),app.indexOf('function updateInboxList('))+';this.refresh=refreshInboxListClock;',context);context.refresh(list);assert.equal(time.textContent,'há 2 minutos');assert.equal(mute.textContent,'');assert.equal(list.querySelectorAll('[data-inbox-time]')[0],time);
});

test('a cached conversation paints synchronously before a delayed network refresh',async()=>{
 const subject=inboxLoader(),old={id:7,name:'Contato',messages:[{id:10,content:'Histórico disponível'}]};
 subject.state.conversations=[{id:7,last_message_id:11}];subject.state.conversationsLoadedAt=Date.now();
 subject.context.conversationSnapshot=()=>old;
 subject.context.inboxChatPage=id=>`/api/conversations/${id}?message_limit=24&with_summary=0`;
 subject.context.conversationReads.load=(_key,loader)=>loader();
 const acknowledged=[];subject.context.acknowledgeInboxRead=conversation=>acknowledged.push(conversation);
 const pending=subject.load(7);
 assert.equal(subject.paints.length,1,'paint happens before the network promise resolves');
 assert.equal(subject.paints[0][0],7);assert.equal(subject.state.selectedConversation.messages[0].content,'Histórico disponível');
 assert.equal(subject.context.refreshingConversationSnapshots.has(subject.state.selectedConversation),true);
 assert.equal(acknowledged.length,0,'stale history must not mark unseen incoming messages as read');
 const fresh={...old,messages:[...old.messages,{id:11,content:'Nova mensagem'}]};
 subject.finish(fresh);await pending;
 assert.equal(subject.state.selectedConversation,fresh);assert.equal(acknowledged[0],fresh);assert.equal(subject.paints.length,2);
});
test('fresh cached conversations need no detail request to open',async()=>{
 const subject=inboxLoader(),conversation={id:7,messages:[{id:10}]};
 subject.state.conversations=[{id:7}];subject.state.conversationsLoadedAt=Date.now();
 subject.context.conversationReads.get=()=>conversation;
 subject.context.scheduleInboxLive=()=>{};
 await subject.load(7);
 assert.equal(subject.paints.length,1);assert.equal(subject.reads.length,0);assert.equal(subject.state.selectedConversation.id,7);
});

test('an overlapping fresh window retains already loaded history and its older-page cursor',async()=>{
 const subject=inboxLoader(),old={id:7,messages:[1,2,3,4].map(id=>({id})),message_page:{oldest_id:1,has_older:false}};
 subject.state.conversations=[{id:7,last_message_id:5}];subject.state.conversationsLoadedAt=Date.now();subject.context.conversationSnapshot=()=>old;subject.context.inboxChatPage=id=>`/api/conversations/${id}`;subject.context.conversationReads.load=(_key,loader)=>loader();
 const pending=subject.load(7),fresh={id:7,messages:[3,4,5].map(id=>({id})),message_page:{oldest_id:3,has_older:true},message_preferences:{hidden:[2]}};subject.finish(fresh);await pending;
 assert.deepEqual(Array.from(subject.state.selectedConversation.messages,message=>message.id),[1,2,3,4,5]);assert.equal(subject.state.selectedConversation.message_page.oldest_id,1);assert.equal(subject.state.selectedConversation.message_page.has_older,false);assert.deepEqual(subject.state.selectedConversation.message_preferences,{hidden:[2]});assert.deepEqual(old.messages.map(message=>message.id),[1,2,3,4]);
});
test('disjoint history windows are never joined across an unseen gap',async()=>{
 const subject=inboxLoader(),old={id:7,messages:[1,2,3,4].map(id=>({id}))};subject.state.conversations=[{id:7,last_message_id:31}];subject.state.conversationsLoadedAt=Date.now();subject.context.conversationSnapshot=()=>old;subject.context.inboxChatPage=id=>`/api/conversations/${id}`;subject.context.conversationReads.load=(_key,loader)=>loader();const pending=subject.load(7);subject.finish({id:7,messages:[{id:30},{id:31}],message_page:{oldest_id:30,has_older:true}});await pending;assert.deepEqual(subject.state.selectedConversation.messages.map(message=>message.id),[30,31]);
});

function snapshotFixture(){
 const context={state:{user:{id:1,companyId:1,role:'agent',permissions:{}},view:'inbox',conversations:[{id:7,last_message_id:10}]},csrfToken:'session-a',structuredClone,refreshingConversationSnapshots:new WeakSet(),conversationSnapshotRevision:0,conversationPrefetches:new Map(),conversationReads:createReadCache(),conversationSnapshots:createReadCache(),navigator:{},document:{hidden:false},inboxChatPage:id=>`/api/conversations/${id}`,scopedPreference:()=>`${context.state.user.companyId}:${context.state.user.id}`};
 runInNewContext(app.slice(app.indexOf('function conversationReadPrefix('),app.indexOf('function preloadVisibleConversations('))+';this.remember=rememberConversation;this.snapshot=conversationSnapshot;this.prefetch=prefetchConversation;',context);return context;
}
test('instant histories never cross companies, users, permissions or renewed sessions',()=>{
 for(const change of [c=>c.state.user.companyId++,c=>c.state.user.id++,c=>c.state.user.role='admin',c=>c.state.user.permissions={'conversations.edit':false},c=>c.csrfToken='session-b',c=>c.state.user.isMaster=true]){
  const c=snapshotFixture();c.remember({id:7,messages:[{id:10}]});assert.equal(c.snapshot(7).id,7);change(c);assert.equal(c.snapshot(7),undefined);
 }
});
test('stale visible histories are not promoted into fresh cache when switching away',()=>{
 const c=snapshotFixture(),old={id:7,messages:[{id:9}]};
 c.refreshingConversationSnapshots.add(old);c.remember(old);assert.equal(c.snapshot(7),undefined);
});
test('a late prefetch cannot resurrect a conversation after history invalidation',async()=>{
 const c=snapshotFixture(),gate=Promise.withResolvers();c.api=()=>gate.promise;
 const pending=c.prefetch(7);await Promise.resolve();
 c.conversationReads.clear();c.conversationSnapshots.clear();c.conversationSnapshotRevision++;
 gate.resolve({id:7,messages:[{id:10}]});await pending;
 assert.equal(c.snapshot(7),undefined);
});

test('network errors keep the instant history, but revoked access removes it',async()=>{
 for(const status of [503,403,404]){
  const subject=inboxLoader(),old={id:7,messages:[{id:10}]},cleared=[];
  subject.state.conversations=[{id:7}];subject.state.conversationsLoadedAt=Date.now();
  Object.assign(subject.context,{conversationSnapshot:()=>old,conversationReadPrefix:id=>String(id),conversationSnapshots:{invalidatePrefix:key=>cleared.push(key)},conversationSnapshotRevision:0,inboxChatPage:id=>`/api/conversations/${id}`});
  subject.context.conversationReads.invalidatePrefix=()=>{};
  subject.context.conversationReads.load=()=>Promise.reject(Object.assign(Error('Read unavailable'),{status}));
  await subject.load(7);
  if(status===503){assert.equal(subject.state.selectedConversation.id,7);assert.equal(subject.paints.length,1);assert.equal(cleared.length,0);}
  else{assert.equal(subject.state.selectedConversation,null);assert.equal(subject.paints.at(-1)[0],null);assert.deepEqual(cleared,['7']);}
 }
});


test('refreshing a visible history joins the same in-flight conversation read', async () => {
 const cache=createReadCache(), received={id:7,messages:[{id:2,content:'Atualizada'}]};
 let finish;
 const inFlight=cache.load('7',()=>new Promise(resolve=>{finish=resolve;}));
 const subject=inboxLoader();
 subject.state.conversations=[{id:7}];
 subject.state.conversationsLoadedAt=Date.now();
 subject.context.conversationReads=cache;
 subject.context.conversationSnapshot=()=>({id:7,messages:[{id:1,content:'Anterior'}]});
 subject.context.api=()=>assert.fail('A matching read is already in flight');
 const opening=subject.load(7);
 assert.equal(subject.state.selectedConversation.messages[0].content,'Anterior');
 await Promise.resolve();
 finish(received);
 await Promise.all([opening,inFlight]);
 assert.equal(subject.state.selectedConversation,received);
 assert.equal(subject.paints.length,2);
 assert.deepEqual(subject.toasts,[]);
});
