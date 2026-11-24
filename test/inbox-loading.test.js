import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {sortInboundActivity} from '../public/assets/inbound-order.js';
const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
function inboxLoader(){
 const state={user:{id:1,companyId:1},view:'inbox',inboxRequestId:0,conversations:[],conversationsLoadedAt:0,selectedConversation:null},paints=[],reads=[],toasts=[];let scope='company-a:user-a',resolve;
 const context={state,Date,URLSearchParams,sortInboundActivity,csrfToken:'current-session',navigationToken:1,inboxSelectionDismissed:false,window:{matchMedia:()=>({matches:false})},scopedPreference:()=>scope,conversationReads:{get:()=>undefined},conversationReadKey:id=>String(id),document:{querySelector:()=>null},paintInbox:(...args)=>paints.push(args),api:(path,options)=>{reads.push({path,options});return new Promise(done=>{resolve=done;});},rememberConversation:()=>{},acknowledgeInboxRead:()=>{},contactDetailsAreOpen:()=>false,toast:(...args)=>toasts.push(args)};
 runInNewContext(app.slice(app.indexOf('async function renderInbox('),app.indexOf('async function previewInboxConversation('))+';this.load=renderInbox;',context);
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
test('the bootstrap selected conversation paints directly without another list-sized loading render or detail request',async()=>{
 const subject=inboxLoader(),conversation={id:1,messages:[{id:2,content:'Mensagem atual'}]},pending=subject.load();subject.finish({conversations:[{id:1,name:'Atual'}],conversation,list_version:'fresh'});await pending;
 assert.equal(subject.paints.length,2);assert.equal(subject.paints[0][1].listLoading,true);assert.equal(subject.paints[1][0],1);assert.equal(subject.paints[1][1],undefined,'Bootstrap detail goes directly to a ready paint, without a second loading frame');assert.equal(subject.state.selectedConversation,conversation);assert.equal(subject.state.inboxListVersion,'fresh');assert.equal(subject.reads.length,1,'The selected conversation reuses the bootstrap payload without a detail request');assert.match(subject.reads[0].path,/^\/api\/inbox\/bootstrap\?/);assert.deepEqual(subject.toasts,[],'A ready paint must not mask an exception and fall back to the empty chat');
});
test('unchanged polls refresh relative times and expired mute marks without replacing rows',()=>{
 const time={dataset:{inboxTime:'2026-11-22T10:00:00Z'},textContent:'há 1 minuto'},mute={dataset:{inboxMutedUntil:'2020-01-01T00:00:00Z'},textContent:'🔕'},list={querySelectorAll:selector=>selector==='[data-inbox-time]'?[time]:[mute]};
 const context={Date,relativeTime:()=> 'há 2 minutos'};runInNewContext(app.slice(app.indexOf('function refreshInboxListClock('),app.indexOf('function updateInboxList('))+';this.refresh=refreshInboxListClock;',context);context.refresh(list);assert.equal(time.textContent,'há 2 minutos');assert.equal(mute.textContent,'');assert.equal(list.querySelectorAll('[data-inbox-time]')[0],time);
});
