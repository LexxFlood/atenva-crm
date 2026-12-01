import test from 'node:test';
import assert from 'node:assert/strict';
import {createReportSync,createReportChangeChannel} from '../public/assets/report-sync.js';

function timers(){
 let nextId=0;const pending=new Map(),cancelled=[];
 return {pending,cancelled,setTimer(callback,delay){const id=++nextId;pending.set(id,{callback,delay});return id;},clearTimer(id){cancelled.push(id);pending.delete(id);},
  get delay(){return pending.values().next().value?.delay;},run(){const first=pending.entries().next().value;assert.ok(first,'a scheduled report read must exist');pending.delete(first[0]);return Promise.resolve(first[1].callback());}};
}

test('confirmed changes advance the revision and coalesce into one fresh report read',async()=>{
 const clock=timers(),reads=[];
 const sync=createReportSync({...clock,isVisible:()=>true,refresh:()=>{const revision=sync.revision();reads.push(revision);sync.commit(revision);}});
 assert.equal(sync.revision(),0);assert.equal(sync.isFresh(),false);assert.equal(sync.commit(0),true);assert.equal(sync.isFresh(),true);
 assert.equal(sync.changed(),1);assert.equal(sync.changed(),2);assert.equal(sync.revision(),2);assert.equal(sync.isCurrent(0),false);assert.equal(sync.isFresh(),false);
 assert.equal(clock.pending.size,1);assert.equal(clock.delay,100);assert.equal(clock.cancelled.length,1);
 await clock.run();assert.deepEqual(reads,[2]);assert.equal(sync.isFresh(),true);assert.equal(clock.pending.size,0);
 assert.equal(sync.commit(1),false);assert.equal(sync.isFresh(),true,'an obsolete response cannot replace the confirmed revision');
});

test('an open editor defers the same revision without starting requests or losing a change',async()=>{
 const clock=timers(),reads=[];let editable=false;
 const sync=createReportSync({...clock,isVisible:()=>true,canRefresh:()=>editable,refresh:()=>{reads.push(sync.revision());sync.commit(sync.revision());}});
 sync.changed();await clock.run();assert.deepEqual(reads,[]);assert.equal(sync.revision(),1);assert.equal(clock.delay,500);assert.equal(sync.isFresh(),false);
 await clock.run();assert.deepEqual(reads,[]);assert.equal(clock.pending.size,1);assert.equal(clock.delay,500);
 editable=true;await clock.run();assert.deepEqual(reads,[1]);assert.equal(sync.isFresh(),true);assert.equal(clock.pending.size,0);
});

test('opt-in polling rearms after unchanged commits and respects editors, hidden views and stop',async()=>{
 const clock=timers(),reads=[];let visible=true,editorOpen=false;
 const sync=createReportSync({...clock,pollInterval:30000,isVisible:()=>visible,canRefresh:()=>!editorOpen,refresh:()=>{
  const revision=sync.revision();reads.push(revision);assert.equal(sync.commit(revision),true);
 }});
 assert.equal(clock.pending.size,0,'polling starts only after a valid report commit');
 assert.equal(sync.commit(0),true);assert.equal(clock.pending.size,1);assert.equal(clock.delay,30000);
 await clock.run();assert.deepEqual(reads,[0]);assert.equal(sync.revision(),0);assert.equal(sync.isFresh(),true);assert.equal(clock.pending.size,1);assert.equal(clock.delay,30000,'an unchanged response schedules the next poll');
 editorOpen=true;await clock.run();assert.deepEqual(reads,[0]);assert.equal(clock.pending.size,1);assert.equal(clock.delay,500);
 await clock.run();assert.deepEqual(reads,[0],'an existing editor never triggers a background read');assert.equal(clock.delay,500);
 editorOpen=false;await clock.run();assert.deepEqual(reads,[0,0]);assert.equal(clock.delay,30000);
 visible=false;await clock.run();assert.deepEqual(reads,[0,0]);assert.equal(clock.pending.size,0,'a hidden view neither reads nor rearms its poll');
 sync.commit(0);assert.equal(clock.pending.size,0,'commits while hidden cannot arm background polling');
 visible=true;sync.commit(0);assert.equal(clock.delay,30000);sync.stop();assert.equal(clock.pending.size,0);assert.deepEqual(reads,[0,0]);
});

test('hidden, offline or foreign-company report views do not schedule or execute background reads',async()=>{
 const clock=timers(),reads=[];let visible=false,online=true,companyId=7;
 const sync=createReportSync({...clock,isVisible:()=>visible&&online&&companyId===7,refresh:()=>reads.push(sync.revision())});
 sync.changed();assert.equal(sync.revision(),1);assert.equal(clock.pending.size,0);
 visible=true;sync.schedule(0);assert.equal(clock.delay,0);online=false;await clock.run();assert.deepEqual(reads,[]);assert.equal(clock.pending.size,0);
 online=true;sync.schedule();companyId=8;await clock.run();assert.deepEqual(reads,[]);assert.equal(clock.pending.size,0);
 companyId=7;sync.schedule();await clock.run();assert.deepEqual(reads,[1]);
});

test('stop cancels scheduled work and reset additionally invalidates old revisions and freshness',async()=>{
 const clock=timers();let reads=0;
 const sync=createReportSync({...clock,isVisible:()=>true,refresh:()=>reads++});
 sync.commit(0);sync.schedule();assert.equal(clock.pending.size,1);sync.stop();assert.equal(clock.pending.size,0);assert.equal(sync.revision(),0);assert.equal(sync.isFresh(),true);
 sync.changed();const old=sync.revision();assert.equal(clock.pending.size,1);sync.reset();assert.equal(clock.pending.size,0);assert.equal(sync.revision(),old+1);assert.equal(sync.isCurrent(old),false);assert.equal(sync.commit(old),false);assert.equal(sync.isFresh(),false);assert.equal(reads,0);
});

test('a change during an in-flight read rejects its old commit and defers the replacement until refresh is allowed',async()=>{
 const clock=timers(),gate=Promise.withResolvers(),reads=[],commits=[];let busy=false;
 const sync=createReportSync({...clock,isVisible:()=>true,canRefresh:()=>!busy,refresh:async()=>{
  const revision=sync.revision();reads.push(revision);busy=true;
  try{if(reads.length===1)await gate.promise;commits.push(sync.commit(revision));}finally{busy=false;}
 }});
 sync.changed();const oldRead=clock.run();assert.deepEqual(reads,[1]);
 sync.changed();await clock.run();assert.deepEqual(reads,[1]);assert.equal(clock.delay,500);
 gate.resolve();await oldRead;assert.deepEqual(commits,[false]);assert.equal(sync.isFresh(),false);
 await clock.run();assert.deepEqual(reads,[1,2]);assert.deepEqual(commits,[false,true]);assert.equal(sync.isFresh(),true);assert.equal(clock.pending.size,0);
});

test('focus and confirmed changes during a poll never overlap reads and retain the newest revision',async()=>{
 const clock=timers(),gate=Promise.withResolvers(),reads=[];
 const sync=createReportSync({...clock,isVisible:()=>true,pollInterval:5000,refresh:async()=>{const revision=sync.revision();reads.push(revision);if(reads.length===1)await gate.promise;sync.commit(revision);}});
 sync.commit(0);const pending=clock.run();assert.deepEqual(reads,[0]);sync.schedule(0);await clock.run();
 assert.deepEqual(reads,[0],'focus must reuse the ongoing poll');sync.changed();await clock.run();assert.deepEqual(reads,[0]);
 gate.resolve();await pending;await clock.run();assert.deepEqual(reads,[0,1]);assert.equal(sync.isFresh(),true);assert.equal(clock.delay,5000);
});

test('a failed visible poll retries at a bounded cadence and a company reset cannot revive the old failure',async()=>{
 const clock=timers(),errors=[];let fail=true;
 const sync=createReportSync({...clock,isVisible:()=>true,pollInterval:5000,refresh:async()=>{if(fail)throw Error('Temporary failure');sync.commit(sync.revision());},onError:error=>errors.push(error)});
 sync.commit(0);await clock.run();assert.equal(errors.length,1);assert.equal(clock.delay,30000,'outages must not produce five-second retry traffic');fail=false;await clock.run();assert.equal(sync.isFresh(),true);assert.equal(clock.delay,5000);
 const gate=Promise.withResolvers(),lateClock=timers(),late=createReportSync({...lateClock,isVisible:()=>true,pollInterval:5000,refresh:()=>gate.promise,onError:error=>errors.push(error)});
 late.commit(0);const pending=lateClock.run();late.reset();gate.reject(Error('Old company failure'));await pending;assert.equal(lateClock.pending.size,0);assert.equal(errors.length,1);
});

test('a company reset invalidates an already-started read while the visibility guard blocks new work',async()=>{
 const clock=timers(),gate=Promise.withResolvers(),commits=[];let companyId=7;
 const sync=createReportSync({...clock,isVisible:()=>companyId===7,refresh:async()=>{const revision=sync.revision();await gate.promise;commits.push(sync.commit(revision));}});
 sync.schedule();const pending=clock.run();companyId=8;sync.reset();sync.changed();assert.equal(clock.pending.size,0);
 gate.resolve();await pending;assert.deepEqual(commits,[false]);assert.equal(sync.isFresh(),false);assert.equal(clock.pending.size,0);
});

test('refresh errors are reported once without creating an automatic request loop or showing errors in an obsolete view',async()=>{
 const clock=timers(),errors=[],failure=Error('Fixture report unavailable');let visible=true,reads=0;
 const sync=createReportSync({...clock,isVisible:()=>visible,refresh:async()=>{reads++;throw failure;},onError:error=>errors.push(error)});
 sync.changed();await clock.run();assert.equal(reads,1);assert.deepEqual(errors,[failure]);assert.equal(clock.pending.size,0);assert.equal(sync.isFresh(),false);
 sync.schedule();visible=false;await clock.run();assert.equal(reads,1);assert.equal(errors.length,1);assert.equal(clock.pending.size,0);
 const gate=Promise.withResolvers(),lateClock=timers(),lateErrors=[];visible=true;
 const late=createReportSync({...lateClock,isVisible:()=>visible,refresh:()=>gate.promise,onError:error=>lateErrors.push(error)});
 late.schedule();const pending=lateClock.run();visible=false;gate.reject(failure);await pending;assert.deepEqual(lateErrors,[]);assert.equal(lateClock.pending.size,0);
});

function channelTarget({broadcast=true}={}){
 const listeners=new Map(),channels=[],writes=[];
 const target={addEventListener:(name,callback)=>listeners.set(name,callback),removeEventListener:(name,callback)=>{if(listeners.get(name)===callback)listeners.delete(name);},localStorage:{setItem:(key,value)=>writes.push({key,value})}};
 if(broadcast)target.BroadcastChannel=class{constructor(name){this.name=name;this.messages=[];this.closed=false;channels.push(this);}postMessage(value){this.messages.push(value);}close(){this.closed=true;}};
 return {target,listeners,channels,writes};
}

test('cross-tab broadcast carries only the active company identifier and never accepts another company',()=>{
 const f=channelTarget();let companyId=7,changes=0;
 const sync=createReportChangeChannel({target:f.target,getCompanyId:()=>companyId,onChange:()=>changes++});
 const channel=f.channels[0];assert.equal(channel.name,'atenva-report-changes');sync.publish();assert.deepEqual(channel.messages,[{type:'crm-changed',companyId:7}]);assert.equal(f.writes.length,0);
 channel.onmessage({data:{type:'crm-changed',companyId:8}});channel.onmessage({data:{type:'another-event',companyId:7}});assert.equal(changes,0);
 channel.onmessage({data:{type:'crm-changed',companyId:7}});assert.equal(changes,1);
 companyId=8;channel.onmessage({data:{type:'crm-changed',companyId:7}});assert.equal(changes,1);channel.onmessage({data:{type:'crm-changed',companyId:8}});assert.equal(changes,2);
 sync.publish();assert.deepEqual(channel.messages[1],{type:'crm-changed',companyId:8});sync.close();assert.equal(channel.closed,true);assert.equal(f.listeners.has('storage'),false);
});

test('storage fallback is company-scoped, ignores invalid events and contains no CRM payload',()=>{
 const f=channelTarget({broadcast:false});let companyId=7,changes=0;
 const sync=createReportChangeChannel({target:f.target,getCompanyId:()=>companyId,onChange:()=>changes++});
 sync.publish();assert.equal(f.writes.length,1);assert.equal(f.writes[0].key,'atenva:report-change:7');const sent=JSON.parse(f.writes[0].value);
 assert.deepEqual(Object.keys(sent).sort(),['companyId','nonce','type']);assert.equal(sent.companyId,7);assert.equal(sent.type,'crm-changed');assert.equal(typeof sent.nonce,'string');
 const receive=f.listeners.get('storage');receive({key:'atenva:report-change:8',newValue:JSON.stringify(sent)});receive({key:'atenva:report-change:7',newValue:'{invalid'});receive({key:'atenva:report-change:7',newValue:JSON.stringify({...sent,companyId:8})});assert.equal(changes,0);
 receive({key:'atenva:report-change:7',newValue:JSON.stringify(sent)});assert.equal(changes,1);
 companyId=8;receive({key:'atenva:report-change:7',newValue:JSON.stringify(sent)});assert.equal(changes,1);sync.publish();assert.equal(f.writes[1].key,'atenva:report-change:8');
 companyId=null;sync.publish();assert.equal(f.writes.length,2);sync.close();assert.equal(f.listeners.has('storage'),false);
});
