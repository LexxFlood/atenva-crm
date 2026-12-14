import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {takeInitialAuthResponse,discardInitialAuth,initialAuthRevision} from '../public/assets/auth-handoff.js';
import {recoverSession,singleFlight,transientSessionError} from '../public/session-recovery.js';

const prelude=readFileSync(new URL('../public/assets/bootstrap.js',import.meta.url),'utf8');
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const apiSource=source.slice(source.indexOf('async function apiRequest('),source.indexOf('\nfunction showLogin('));
const key=Symbol.for('atenva.initial-auth.v1');
const session={user:{id:7,companyId:3,companySlug:'example'},csrfToken:'server-verified'};
const rawResponse=(value=session,status=200,headers={})=>new Response(JSON.stringify(value),{status,headers});
const aborted=()=>new DOMException('Request aborted','AbortError');

function fixture({href='https://atenva.test/example',fetchImpl=async()=>rawResponse()}={}){
 const listeners=new Map(),timers=new Map(),events=[],calls=[];
 let clock=Date.now(),timerId=0,logins=0;
 const target={location:new URL(href),addEventListener(name,callback){const list=listeners.get(name)||[];list.push(callback);listeners.set(name,list);},removeEventListener(name,callback){listeners.set(name,(listeners.get(name)||[]).filter(item=>item!==callback));}};
 target.location.replace=()=>{};
 const fetch=async(path,options={})=>{calls.push({path,options});events.push('fetch');return fetchImpl(path,options,calls.length);};
 const state={user:null};
 class Clock extends Date{static now(){return clock;}}
 const context={window:target,location:target.location,document:{documentElement:{dataset:{}}},localStorage:{getItem:()=>null},URLSearchParams,URL,Symbol,crypto,AbortController,AbortSignal,Headers,Date:Clock,
  setTimeout(callback,delay){const id=++timerId;timers.set(id,{callback,at:clock+delay});return id;},clearTimeout:id=>timers.delete(id),fetch,
  state,csrfToken:'',takeInitialAuthResponse,discardInitialAuth,initialAuthRevision,companyRequestHeaders:()=>({'X-Atenva-Company':'example'}),invalidateViewData(){},showLogin(){logins++;}};
 runInNewContext(prelude,context);events.push('application-bundle');
 runInNewContext(`${apiSource}\nthis.request=apiRequest;`,context);
 return {target,context,state,calls,events,timers,listeners,request:context.request,get logins(){return logins;},advance(ms){clock+=ms;for(const [id,timer]of [...timers])if(timer.at<=clock){timers.delete(id);timer.callback();}},dispatch(name){for(const callback of [...listeners.get(name)||[]])callback();},close(){discardInitialAuth(target);}};
}
const first=f=>f.request('/api/auth/me',{headers:{'X-Atenva-Company':''}});

test('the actual parser-blocking prelude starts auth before the bundle and the main API consumes the same raw response once',async()=>{
 const f=fixture();
 try{
  assert.deepEqual(f.events,['fetch','application-bundle']);assert.equal(f.calls.length,1);
  assert.equal(f.calls[0].path,'/api/auth/me');assert.equal(f.calls[0].options.credentials,'same-origin');assert.equal(f.calls[0].options.cache,'no-store');assert.equal(f.calls[0].options.headers['X-Atenva-Company'],'');
  assert.equal(f.state.user,null,'the prelude never accepts an identity');
  assert.deepEqual(await first(f),session);assert.equal(f.calls.length,1);assert.equal(f.target[key],undefined);assert.equal(f.timers.size,0);
  assert.deepEqual(await first(f),session);assert.equal(f.calls.length,2,'later auth reads are fresh');
 }finally{f.close();}
});

test('public forms, public approvals, invitations and non-HTTP pages never start early auth',()=>{
 for(const href of ['https://atenva.test/f/12345678-1234-1234-1234-123456789abc/','https://atenva.test/aprovar/'+'a'.repeat(43),'https://atenva.test/?invite=token','https://atenva.test/?invite=','file:///tmp/index.html']){
  const f=fixture({href});try{assert.equal(f.calls.length,0,href);assert.equal(f.target[key],undefined);}finally{f.close();}
 }
});

test('the handoff is restricted to the global initial GET and a matching origin and route',async()=>{
 const f=fixture();
 try{
  const options={target:f.target,path:'/api/auth/me',method:'GET',headers:{'X-Atenva-Company':''},user:null,isCurrent:()=>true};
  for(const change of [{path:'/api/companies'},{method:'POST'},{headers:{}},{headers:{'X-Atenva-Company':'foreign'}},{user:{id:7}}])assert.equal(takeInitialAuthResponse({...options,...change}),null);
  const claim=takeInitialAuthResponse(options);assert.ok(claim);assert.equal(takeInitialAuthResponse(options),null);await claim.response;claim.release();
 }finally{f.close();}
 for(const href of ['https://atenva.test/another','https://another.test/example']){
  const changed=fixture();try{changed.target.location=new URL(href);assert.equal(takeInitialAuthResponse({target:changed.target,path:'/api/auth/me',headers:{'X-Atenva-Company':''},isCurrent:()=>true}),null);assert.equal(changed.target[key],undefined);}finally{changed.close();}
 }
});

test('401 and temporary server responses keep the existing main status and session recovery policy',async()=>{
 const expired=fixture({fetchImpl:async()=>rawResponse({error:'Expired'},401)});
 try{let retries=0;await assert.rejects(recoverSession(()=>first(expired),{sleep:async()=>{retries++;}}),error=>error.status===401);assert.equal(retries,0);assert.equal(expired.calls.length,1);assert.equal(expired.logins,0);}finally{expired.close();}
 const recovering=fixture({fetchImpl:async(path,options,count)=>count===1?rawResponse({error:'Temporary'},503,{'Retry-After':'2'}):rawResponse()});
 try{const waits=[];const result=await recoverSession(()=>first(recovering),{sleep:async ms=>waits.push(ms)});assert.deepEqual(result,session);assert.deepEqual(waits,[2000]);assert.equal(recovering.calls.length,2);assert.equal(recovering.logins,0);}finally{recovering.close();}
});

test('an early transport rejection is captured immediately and recovers with one later ordinary GET',async()=>{
 const f=fixture({fetchImpl:async(path,options,count)=>{if(count===1)throw new TypeError('Fixture offline');return rawResponse();}});
 try{await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(await recoverSession(()=>first(f),{sleep:async()=>{}}),session);assert.equal(f.calls.length,2);}finally{f.close();}
});

test('login, logout and authenticated refresh cancel an in-flight initial response rather than applying old identity',async()=>{
 for(const change of ['login','logout','refresh']){
  const f=fixture({fetchImpl:(path,options,count)=>count===1?new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>reject(aborted()),{once:true})):Promise.resolve(rawResponse())});
  try{
   const old=first(f),rejected=assert.rejects(old,error=>error.staleRequest===true);await Promise.resolve();
   if(change==='refresh'){f.state.user={id:8};await f.request('/api/auth/me',{headers:{'X-Atenva-Company':''}});}
   else await f.request('/api/auth/'+change,{method:'POST',body:{}});
   await rejected;assert.equal(f.calls.length,2);assert.equal(f.target[key],undefined);
  }finally{f.close();}
 }
});

test('pagehide and path changes discard a late response without turning it into a retryable auth failure',async()=>{
 for(const change of ['pagehide','path','session']){
  const gate=Promise.withResolvers();const f=fixture({fetchImpl:(path,options)=>new Promise((resolve,reject)=>{gate.promise.then(resolve,reject);options.signal.addEventListener('abort',()=>reject(aborted()),{once:true});})});
  try{
   const pending=first(f),rejected=assert.rejects(pending,error=>error.staleRequest===true&&error.retryable===false);await Promise.resolve();
   if(change==='pagehide')f.dispatch('pagehide');else if(change==='path')f.target.location=new URL('https://atenva.test/other');else f.context.csrfToken='another-session';
   gate.resolve(rawResponse());await rejected;assert.equal(f.calls.length,1);
  }finally{f.close();}
 }
});

test('the original early deadline also covers a slow response body instead of restarting at bundle load',async()=>{
 let body;
 const f=fixture({fetchImpl:async(path,options)=>new Response(new ReadableStream({start(controller){body=controller;options.signal.addEventListener('abort',()=>controller.error(aborted()),{once:true});}}),{headers:{'Content-Type':'application/json'}})});
 try{
  f.advance(11000);const pending=first(f),rejected=assert.rejects(pending,error=>error.status===408);await Promise.resolve();await Promise.resolve();
  assert.ok(body);f.advance(1000);await rejected;assert.equal(f.calls.length,1);assert.equal(f.timers.size,0);
 }finally{f.close();}
});

test('an unused expired prefetch is aborted and a later startup performs a fresh read',async()=>{
 const f=fixture({fetchImpl:(path,options,count)=>count===1?new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>reject(aborted()),{once:true})):Promise.resolve(rawResponse())});
 try{f.advance(12000);await Promise.resolve();assert.equal(f.target[key],undefined);assert.deepEqual(await first(f),session);assert.equal(f.calls.length,2);}finally{f.close();}
});

test('the real startup resumes once after pagehide even when visibility arrived before the stale singleFlight settled',async()=>{
 for(const loginBeforeResume of [false,true]){
  const f=fixture({href:'https://atenva.test/',fetchImpl:(path,options,count)=>count===1?new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>reject(aborted()),{once:true})):Promise.resolve(rawResponse())});
  const boot={hidden:false},retry={hidden:true},message={textContent:''};let opened=0;
  Object.assign(f.context,{singleFlight,transientSessionError,recoverSession:(load,options)=>recoverSession(load,{...options,sleep:async()=>{}}),api:f.request,
   navigator:{onLine:true},addEventListener:f.target.addEventListener.bind(f.target),document:{visibilityState:'visible',querySelector:selector=>selector==='#app-boot'?boot:selector==='#retry-bootstrap'?retry:selector==='#app-boot-message'?message:null,addEventListener:f.target.addEventListener.bind(f.target)},
   applyEntryProfile:async()=>{},showApp:()=>{opened++;boot.hidden=true;},rememberedWorkspaceView:()=>'overview',navigate:async()=>{}});
  const startup=source.slice(source.indexOf('let startupRetryTimer='),source.indexOf("document.querySelector('#retry-bootstrap').addEventListener"));
  runInNewContext(`${startup}\nthis.start=bootstrap;this.resume=resumeStartup;`,f.context);
  try{
   const old=f.context.start();await Promise.resolve();await Promise.resolve();f.dispatch('pagehide');f.context.resume();await old;
   assert.equal(opened,0);assert.equal(f.calls.length,1);
   if(loginBeforeResume)await f.request('/api/auth/login',{method:'POST',body:{}});
   f.advance(0);await Promise.resolve();await Promise.resolve();
   if(loginBeforeResume){assert.equal(opened,0);assert.equal(f.calls.length,2,'login must not trigger another bootstrap');}
   else{await f.context.start();assert.equal(opened,1);assert.equal(f.calls.length,2);assert.equal(f.state.user.id,session.user.id);}
  }finally{f.close();}
 }
});
