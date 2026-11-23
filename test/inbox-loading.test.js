import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {sortInboundActivity} from '../public/assets/inbound-order.js';
const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
function inboxLoader(){
 const state={view:'inbox',inboxRequestId:0,conversations:[],conversationsLoadedAt:0,selectedConversation:null},paints=[];let scope='company-a:user-a',resolve;
 const context={state,Date,URLSearchParams,sortInboundActivity,inboxSelectionDismissed:false,window:{matchMedia:()=>({matches:false})},scopedPreference:()=>scope,conversationReads:{get:()=>undefined},conversationReadKey:id=>String(id),document:{querySelector:()=>null},paintInbox:(...args)=>paints.push(args),api:()=>new Promise(done=>{resolve=done;}),rememberConversation:()=>{},acknowledgeInboxRead:()=>{},toast:()=>{}};
 runInNewContext(app.slice(app.indexOf('async function renderInbox('),app.indexOf('async function previewInboxConversation('))+';this.load=renderInbox;',context);
 return {state,paints,load:context.load,scope:value=>scope=value,finish:value=>resolve(value)};
}
test('a delayed inbox bootstrap cannot replace data after changing company, view or selected request',async()=>{
 for(const invalidate of [test=>test.scope('company-b:user-b'),test=>test.state.view='contacts',test=>test.state.inboxRequestId++]){
  const subject=inboxLoader(),pending=subject.load();invalidate(subject);subject.state.conversations=[{id:99,name:'Current environment'}];subject.finish({conversations:[{id:1,name:'Previous company'}],conversation:null,list_version:'old'});await pending;
  assert.deepEqual(subject.state.conversations,[{id:99,name:'Current environment'}]);assert.equal(subject.state.inboxListVersion,undefined);assert.equal(subject.paints.length,1);
 }
});
test('the bootstrap selected conversation paints directly without another list-sized loading render or detail request',async()=>{
 const subject=inboxLoader(),conversation={id:1,messages:[{id:2,content:'Mensagem atual'}]},pending=subject.load();subject.finish({conversations:[{id:1,name:'Atual'}],conversation,list_version:'fresh'});await pending;
 assert.equal(subject.paints.length,2);assert.equal(subject.paints[0][1].listLoading,true);assert.equal(subject.paints[1][0],1);assert.equal(subject.state.selectedConversation,conversation);assert.equal(subject.state.inboxListVersion,'fresh');
});
test('unchanged polls refresh relative times and expired mute marks without replacing rows',()=>{
 const time={dataset:{inboxTime:'2026-11-22T10:00:00Z'},textContent:'há 1 minuto'},mute={dataset:{inboxMutedUntil:'2020-01-01T00:00:00Z'},textContent:'🔕'},list={querySelectorAll:selector=>selector==='[data-inbox-time]'?[time]:[mute]};
 const context={Date,relativeTime:()=> 'há 2 minutos'};runInNewContext(app.slice(app.indexOf('function refreshInboxListClock('),app.indexOf('function updateInboxList('))+';this.refresh=refreshInboxListClock;',context);context.refresh(list);assert.equal(time.textContent,'há 2 minutos');assert.equal(mute.textContent,'');assert.equal(list.querySelectorAll('[data-inbox-time]')[0],time);
});
