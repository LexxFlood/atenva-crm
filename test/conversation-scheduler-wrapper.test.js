import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8'),start=source.indexOf('async function openConversationScheduler('),end=source.indexOf('\nfunction openAiCorrection',start),wrapper=source.slice(start,end);
assert.ok(start>0&&end>start,'Actual application scheduler wrapper must exist');
function fixture({ load } = {}){
 const conversation={id:44,name:'Maria',schedules:[],tasks:[]},modal={hidden:true},list={innerHTML:'current activity'},writes=[];let options,finishRead,notifications=0,bindings=0;
 const context={state:{user:{id:1,companyId:7,allowed:true},selectedConversation:conversation},csrfToken:'session-a',navigationToken:1,conversationSchedulerTicket:0,companyRequestHeaders:()=>({'X-Atenva-Company':'company-7'}),scopedPreference:()=>`company-${context.state.user.companyId}:user-${context.state.user.id}`,canUse:user=>user.allowed,document:{querySelector:selector=>selector==='#detail-modal'?modal:selector==='#contact-activity-list'?list:{}},openConversationScheduleDialog:config=>{options=config;config.open();return config;},api:(path,request)=>{writes.push({path,request});return new Promise(resolve=>finishRead=resolve);},openModal:()=>modal.hidden=false,closeModals:()=>modal.hidden=true,toast(){},icon(){},refreshNotifications:()=>notifications++,contactActivityList:value=>JSON.stringify(value.schedules),bindContactActivityActions:()=>bindings++};
 context.loadConversationScheduler=load||(()=>Promise.resolve({openConversationScheduleDialog:context.openConversationScheduleDialog}));
 vm.createContext(context);vm.runInContext(wrapper,context);
 return {context,conversation,modal,list,writes,open:()=>context.openConversationScheduler({messageOnly:true}),options:()=>options,resolve:value=>finishRead(value),notifications:()=>notifications,bindings:()=>bindings};
}

test('scheduler wrapper captures company and CSRF and rejects a changed session, contact or permission',async()=>{
 for(const changed of ['session','contact','company','permission','modal']){
  const f=fixture();await f.open();const options=f.options();assert.equal(options.messageOnly,true);assert.equal(options.headers['X-Atenva-Company'],'company-7');assert.equal(options.headers['X-CSRF-Token'],'session-a');assert.equal(options.isCurrent(),true);
  if(changed==='session')f.context.csrfToken='session-b';
  if(changed==='contact')f.context.state.selectedConversation={id:55};
  if(changed==='company')f.context.state.user.companyId=8;
  if(changed==='permission')f.context.state.user.allowed=false;
  if(changed==='modal')f.modal.hidden=true;
  assert.equal(options.isCurrent(),false,changed);
 }
});

test('saved schedule refresh cannot paint another selected contact while its read is pending',async()=>{
 const f=fixture();await f.open();const options=f.options();options.close();const pending=options.onSaved();assert.equal(f.writes.length,1);f.context.state.selectedConversation={id:55,schedules:['another contact']};f.resolve({schedules:['Maria schedule'],tasks:[]});await pending;
 assert.equal(f.list.innerHTML,'current activity');assert.equal(f.bindings(),0);assert.deepEqual(f.conversation.schedules,[]);
});

test('saved schedule refresh updates the current canonical conversation object after modal close',async()=>{
 const f=fixture();await f.open();const options=f.options();options.close();const pending=options.onSaved();const canonical={id:44,schedules:[],tasks:[]};f.context.state.selectedConversation=canonical;f.resolve({schedules:['saved message'],tasks:['internal reminder']});await pending;
 assert.deepEqual(canonical.schedules,['saved message']);assert.deepEqual(canonical.tasks,['internal reminder']);assert.equal(f.list.innerHTML,'["saved message"]');assert.equal(f.bindings(),1);assert.equal(f.notifications(),1);
});

test('a refreshed session while the schedule read waits discards its activity result',async()=>{
 const f=fixture();await f.open();const pending=f.options().onSaved();f.context.csrfToken='session-b';f.resolve({schedules:['stale'],tasks:[]});await pending;assert.equal(f.list.innerHTML,'current activity');assert.deepEqual(f.conversation.schedules,[]);
});


test('a scheduler opened on demand is discarded if the user navigates before it loads', async () => {
 let resolveModule;
 const pending = new Promise(resolve => { resolveModule = resolve; });
 const f = fixture({ load: () => pending });
 const opening = f.open();
 f.context.navigationToken += 1;
 resolveModule({ openConversationScheduleDialog: () => assert.fail('Obsolete module must not open the modal') });
 await opening;
 assert.equal(f.modal.hidden, true);
});
