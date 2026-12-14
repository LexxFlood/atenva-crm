import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createConversationSendQueue} from '../src/conversation-send-queue.js';
import {registerBackgroundTask} from '../src/background-task.js';

const source=readFileSync(new URL('../server.js',import.meta.url),'utf8');
const runtimeSource=source.slice(source.indexOf('const chatbotRuns=new Map();'),source.indexOf('async function handleConversationLearningRequest('));
const manualSource=source.slice(source.indexOf('const queueConversationSend=createConversationSendQueue('),source.indexOf('\nfunction keepConversationSendAlive('));
const inboundStart=source.indexOf('const backgroundTask=async()=>{',source.indexOf('const inboundWebhook='));
const inboundBackgroundSource=source.slice(inboundStart,source.indexOf('\n      // Em produção',inboundStart));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const empty=extra=>({processed:0,sent:0,failed:0,next_due_at:null,handoffs:[],...extra});
function runtimeFixture({process:processJobs=()=>empty(),queue=()=>true,initialPending=false,model=async()=>{},persist=async()=>{},env={NODE_ENV:'production',VERCEL:'1'},background=()=>false}={}){
 let at=Date.parse('2030-01-01T00:00:00Z'),phase=null,persists=0,pendingJob=initialPending;const calls=[],events=[],timers=new Map(),errors=[];
 class ClockDate extends Date{constructor(...args){super(...(args.length?args:[at]));}static now(){return at;}}
 const context={Date:ClockDate,Map,Promise,Number,process:{env},console:{error:(...args)=>errors.push(args)},databasePath:'synthetic.sqlite',db:{},reloadDatabaseFromSnapshot:async()=>{},setTimeout:(callback,delay)=>{const timer={callback,due:at+delay};timers.set(timer,timer);return timer;},clearTimeout:timer=>timers.delete(timer),registerBackgroundTask:background,
  withSynchronizedDatabase:async(options,callback)=>{assert.equal(phase,null);phase=options.write?'write':'read';events.push(phase+'-start');try{return await callback();}finally{events.push(phase+'-end');phase=null;}},persistDatabaseSnapshot:async()=>{assert.equal(phase,'write');const number=++persists;events.push('persist-start:'+number);await persist(number);events.push('persist-end:'+number);},
  processChatbotJobs:async options=>{assert.equal(phase,null);calls.push({company:options.companyId,conversation:options.conversationId,deadline:options.deadline,maxSteps:options.maxSteps});return processJobs(options,{calls,events,phase:()=>phase,now:()=>at});},queueInboundMessage:(conversation,message)=>{assert.equal(phase,'write');events.push('queue-ai');const value=queue(conversation,message);if(value)pendingJob=true;return value;},get:(sql,params)=>{assert.equal(phase,'write');assert.match(sql,/inbound_agent_jobs.*status='pending'/);assert.deepEqual(Array.from(params),[14,7]);return pendingJob?{found:1}:null;},processPendingInboundMessagesWithDatabase:async(company,message,deadline,write)=>{assert.equal(phase,null,'AI network work is outside the SQLite phase');events.push('model');return model(company,message,deadline,write);}};
 const api=vm.runInNewContext(runtimeSource+'\n({run:runChatbotConversation,start:startChatbotConversation,schedule:scheduleChatbotConversation,size:()=>chatbotRuns.size})',context);
 return{...api,calls,events,timers,errors,context,now:()=>at,advance:async milliseconds=>{at+=milliseconds;for(const timer of [...timers.values()])if(timer.due<=at){timers.delete(timer);timer.callback();}await tick();}};
}

test('the actual server coalesces conversation workers, wakes a durable timer on new inbound and does not share scopes',async()=>{
 const gate=Promise.withResolvers();const f=runtimeFixture({process:async(options,{calls,now})=>{if(calls.length===1){await gate.promise;return empty({processed:1,next_due_at:new Date(now()+1000).toISOString()});}return empty();}});
 const first=f.start(1,14),second=f.start(1,14);assert.equal(first,second);assert.equal(f.size(),1);gate.resolve();await tick();assert.equal(f.timers.size,1);const wake=f.start(1,14);assert.equal(wake,first);await first;assert.equal(f.timers.size,0);assert.equal(f.calls.length,2);assert.equal(f.size(),0);
 const a=f.start(1,14),b=f.start(2,14),c=f.start(1,15);assert.notEqual(a,b);assert.notEqual(a,c);await Promise.all([a,b,c]);assert.equal(f.size(),0);assert.deepEqual(f.calls.slice(-3).map(call=>[call.company,call.conversation]),[[1,14],[2,14],[1,15]]);
});

test('server worker deadlines bound zero-delay progress, avoid idle busy loops and leave long timers for cron',async()=>{
 const idle=runtimeFixture({process:(_options,{now})=>empty({next_due_at:new Date(now()).toISOString()})});await idle.start(1,14);assert.equal(idle.calls.length,1);assert.equal(idle.timers.size,0);
 const progressing=runtimeFixture({process:(_options,{now})=>empty({processed:1,next_due_at:new Date(now()).toISOString()})});assert.equal((await progressing.start(1,14)).processed,12);assert.equal(progressing.calls.length,12,'Immediate progress cannot create an infinite loop');
 const later=runtimeFixture({process:(_options,{now})=>empty({next_due_at:new Date(now()+31000).toISOString()})});await later.start(1,14);assert.equal(later.calls.length,1);assert.equal(later.timers.size,0,'A long delay stays durable in the core, not an HTTP sleep');
 const expired=runtimeFixture({process:async()=>{await expired.advance(76000);return empty({processed:1});}});await expired.start(1,14);assert.equal(expired.calls.length,1);assert.equal(expired.calls[0].deadline,Date.parse('2030-01-01T00:01:15Z'));
});

test('Vercel waitUntil retains the coalesced chatbot worker until a short timer finishes; test mode never starts automatically',async t=>{
 const symbol=Symbol.for('@vercel/request-context'),previous=globalThis[symbol],retained=[];globalThis[symbol]={get:()=>({waitUntil:promise=>retained.push(promise)})};t.after(()=>{if(previous===undefined)delete globalThis[symbol];else globalThis[symbol]=previous;});
 let count=0;const f=runtimeFixture({background:registerBackgroundTask,process:(_options,{now})=>++count===1?empty({processed:1,next_due_at:new Date(now()+1000).toISOString()}):empty()});f.schedule(1,14);await tick();assert.equal(retained.length,1);let settled=false;retained[0].then(()=>settled=true);await tick();assert.equal(settled,false);assert.equal(f.timers.size,1);await f.advance(1000);await retained[0];assert.equal(settled,true);assert.equal(f.size(),0);
 const tests=runtimeFixture({env:{NODE_ENV:'test',VERCEL:'1'},background:()=>assert.fail('Test-mode API writes must not schedule real messages')});tests.schedule(1,14);await tick();assert.equal(tests.calls.length,0);
});

test('AI handoff waits for the chatbot transition and queue commits; a completed old trigger is not forcibly replayed',async()=>{
 const coreCommit=Promise.withResolvers(),queueCommit=Promise.withResolvers();let queued=0,models=0;
 const f=runtimeFixture({process:async options=>{if(f.calls.length>1)return empty();await options.write(()=>{f.events.push('handoff-state');});return empty({processed:1,handoffs:[{company_id:1,conversation_id:14,message_id:7}]});},persist:number=>number===1?coreCommit.promise:queueCommit.promise,queue:(conversation,message)=>{assert.equal(conversation,14);assert.equal(message,7);queued++;return true;},model:async(company,message)=>{assert.equal(company,1);assert.equal(message,7);models++;}});
 const operation=f.start(1,14);await tick();assert.equal(queued,0);assert.equal(models,0);coreCommit.resolve();await tick();assert.equal(queued,1);assert.equal(models,0);queueCommit.resolve();await operation;assert.equal(models,1);assert.ok(f.events.indexOf('persist-end:1')<f.events.indexOf('queue-ai'));assert.ok(f.events.indexOf('persist-end:2')<f.events.indexOf('model'));
 const completed=runtimeFixture({process:()=>empty({handoffs:[{company_id:1,conversation_id:14,message_id:7}]}),queue:()=>false,model:async()=>assert.fail('An already completed AI trigger must not be replayed')});await completed.start(1,14);assert.equal(completed.events.includes('model'),false);
 const alreadyQueued=runtimeFixture({process:()=>empty({handoffs:[{company_id:1,conversation_id:14,message_id:7}]}),initialPending:true,queue:()=>false});await alreadyQueued.start(1,14);assert.equal(alreadyQueued.events.filter(event=>event==='model').length,1,'A pending handoff persisted by the core runs immediately even when INSERT reports no change');
});

test('a handoff near the deadline is queued durably for cron without starting an over-budget model call',async()=>{
 const f=runtimeFixture({process:async()=>{await f.advance(40000);return empty({handoffs:[{company_id:1,conversation_id:14,message_id:7}]});},model:async()=>assert.fail('Only 35 seconds remain; model work requires 45')});await f.start(1,14);assert.equal(f.events.filter(event=>event==='queue-ai').length,1);assert.ok(f.events.includes('persist-end:1'));assert.equal(f.events.includes('model'),false);
});

test('the real webhook background starts bots immediately while normal AI debounce runs independently',async()=>{
 const bot=Promise.withResolvers(),events=[],timers=[],jobs=[{chatbot:true,companyId:1,conversationId:14,messageId:7},{companyId:1,conversationId:15,messageId:8}];let delayedJobs;
 const background=vm.runInNewContext(inboundBackgroundSource+'\nbackgroundTask',{
  jobs,Promise,Date,console,setTimeout:callback=>timers.push(callback),startChatbotConversation:async(company,conversation)=>{events.push(['bot',company,conversation]);await bot.promise;},inboundBackgroundDelay:values=>{delayedJobs=Array.from(values);return 7000;},processPendingInboundMessagesWithDatabase:async(company,message)=>events.push(['agent',company,message]),withSynchronizedDatabase:async(_options,callback)=>callback(),reloadDatabaseFromSnapshot:async()=>{},persistDatabaseSnapshot:async()=>{},databasePath:'synthetic.sqlite',db:{}
 });
 let done=false;const running=background().then(()=>done=true);assert.deepEqual(events,[['bot',1,14]]);assert.equal(timers.length,1);assert.equal(delayedJobs.length,1);assert.equal(delayedJobs[0].chatbot,undefined);assert.equal(delayedJobs[0].conversationId,15);timers[0]();await tick();assert.deepEqual(events,[['bot',1,14],['agent',1,8]]);assert.equal(done,false,'The bot can retain its durable timer without blocking unrelated AI');bot.resolve();await running;assert.equal(done,true);
});

function manualFixture({active=false,persist=async()=>{},beforeWrite=async()=>{}}={}){
 let phase=null,writes=0,reads=0,valid=true,bot=active,consent=true,preparations=0,payload='human text';const events=[],auth={user:{id:7,companyId:1},csrfToken:'synthetic-session'};
 const context={createConversationSendQueue,reloadDatabaseFromSnapshot:async()=>{},databasePath:'synthetic.sqlite',db:{},authenticateConversationSend:()=>{if(!valid)throw Object.assign(Error('Sessão revogada'),{statusCode:403});return auth;},withChatDatabaseRead:async callback=>{reads++;assert.equal(phase,null);phase='read';try{return callback();}finally{phase=null;}},withSynchronizedDatabase:async(options,callback)=>{assert.equal(phase,null);assert.equal(options.write,true);writes++;await beforeWrite();phase='write';const previous=bot;try{return await callback();}catch(error){bot=previous;throw error;}finally{phase=null;}},conversationHasChatbot:(company,conversation)=>{assert.equal(company,1);assert.equal(conversation,14);return bot;},cancelConversationChatbot:(company,conversation,reason)=>{assert.equal(phase,'write');assert.equal(reason,'human_message');events.push('cancel');bot=false;},persistDatabaseSnapshot:async()=>{assert.equal(phase,'write');events.push('persist-start');await persist();events.push('persist-end');}};
 const send=vm.runInNewContext(manualSource+'\nwithConversationSend',context);
 return{events,send:()=>send({},14,()=>{preparations++;if(!consent)throw Error('Consentimento revogado');return {payload};},async input=>{assert.equal(phase,null,'Provider is outside SQLite');assert.equal(input.payload,payload,'The provider uses the freshly prepared delivery');events.push('provider');return 'sent';}),revoke:()=>{valid=false;},revokeConsent:()=>{consent=false;},changePayload:value=>{payload=value;},prepared:()=>preparations,stats:()=>({reads,writes})};
}

test('manual sends keep the zero-extra-write fast path, while active chatbots are cancelled durably before the provider',async()=>{
 const idle=manualFixture();assert.equal(await idle.send(),'sent');assert.deepEqual(idle.stats(),{reads:1,writes:0});assert.equal(idle.prepared(),1);assert.deepEqual(idle.events,['provider']);
 const committed=Promise.withResolvers(),active=manualFixture({active:true,persist:()=>committed.promise}),sending=active.send();await tick();assert.deepEqual(active.events,['cancel','persist-start']);assert.equal(active.events.includes('provider'),false);committed.resolve();assert.equal(await sending,'sent');assert.deepEqual(active.stats(),{reads:1,writes:1});assert.equal(active.prepared(),2);assert.deepEqual(active.events,['cancel','persist-start','persist-end','provider']);
});

test('a failed manual cancellation commit stops the provider and releases the conversation queue',async()=>{
 let refused=true;const f=manualFixture({active:true,persist:()=>{if(refused){refused=false;throw Error('Snapshot indisponível');}}});await assert.rejects(f.send(),/Snapshot indisponível/);assert.equal(f.events.includes('provider'),false);assert.equal(await f.send(),'sent');assert.equal(f.events.filter(event=>event==='provider').length,1);
});

test('manual cancellation revalidates both the session and delivery after waiting for its lease, before cancelling or calling a provider',async()=>{
 for(const revoke of [fixture=>fixture.revoke(),fixture=>fixture.revokeConsent()]){
  const gate=Promise.withResolvers(),f=manualFixture({active:true,beforeWrite:()=>gate.promise}),sending=f.send();await tick();assert.equal(f.prepared(),1);revoke(f);gate.resolve();await assert.rejects(sending,/revogad/);assert.deepEqual(f.events,[],'A stale session or revoked consent cannot cancel or send');
 }
 const gate=Promise.withResolvers(),f=manualFixture({active:true,beforeWrite:()=>gate.promise}),sending=f.send();await tick();f.changePayload('Updated validated recipient and window');gate.resolve();assert.equal(await sending,'sent');assert.equal(f.prepared(),2);assert.deepEqual(f.stats(),{reads:1,writes:1},'Fresh validation reuses the cancellation lease');
});
