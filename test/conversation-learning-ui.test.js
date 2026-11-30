import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const code=readFileSync(new URL('../public/assets/conversation-learning.js',import.meta.url),'utf8').replace('export function openConversationLearning','function openConversationLearning')+'\nthis.open=openConversationLearning;';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
function node(){return{hidden:true,disabled:false,textContent:'',innerHTML:'',listeners:{},addEventListener(type,handler){(this.listeners[type]??=[]).push(handler);},click(){for(const h of this.listeners.click||[])h();this.onclick?.();}};}
function fixture(api,options={}){const button=node(),progress=node(),error=node(),closes=[node(),node()],dialog=node(),requests=[],completed=[],timers=new Map();let current=true,serial=0;
 Object.assign(dialog,{isConnected:false,querySelector:s=>({'[data-learning-run]':button,'[data-learning-progress]':progress,'[data-learning-error]':error}[s]),querySelectorAll:()=>closes,setAttribute(){},showModal(){this.open=true;},close(){this.open=false;for(const h of this.listeners.close||[])h();},remove(){this.isConnected=false;}});
 const document={createElement:()=>dialog,body:{append(el){el.isConnected=true;}}},context={setInterval:fn=>{timers.set(++serial,fn);return serial;},clearInterval:id=>timers.delete(id),globalThis:{document}};
 runInNewContext(code,context);const controller=context.open({document,api:(path,options)=>{requests.push({path,options});return api(path,options);},isCurrent:()=>current,onComplete:job=>completed.push(job),...options});
 return{button,progress,error,dialog,requests,completed,timers,controller,setCurrent:value=>current=value};
}
const status=(job=null,available=true)=>({model:{available},job});
const job=(extra={})=>({id:17,status:'queued',messages_total:80,conversations_total:60,processed_messages:0,can_resume:true,...extra});

test('explicit start processes all batches sequentially, shows real progress, and never posts without user action',async()=>{
 let process=0;const f=fixture(async(path,options)=>{if(!options)return status();if(path.endsWith('/17/process'))return{job:job({status:++process===3?'completed':'queued',processed_messages:Math.min(80,process*30),document_id:5})};return{job:job()};});await tick();assert.equal(f.requests.length,1);assert.equal(f.button.disabled,false);f.button.click();await tick();await tick();assert.equal(f.requests.filter(r=>r.options?.method==='POST').length,4);assert.equal(process,3);assert.equal(f.completed.length,1);assert.match(f.progress.innerHTML,/80 de 80/);assert.match(f.progress.innerHTML,/referência agregada/);f.controller.close();assert.equal(f.timers.size,0);
});
test('existing durable job resumes its ID rather than silently starting a new history snapshot',async()=>{
 const f=fixture(async(path,options)=>!options?status(job({status:'failed',processed_messages:36})):({job:job({status:'completed',processed_messages:80})}));await tick();assert.match(f.button.textContent,/Retomar/);f.button.click();await tick();assert.deepEqual(f.requests.filter(r=>r.options?.method==='POST').map(r=>r.path),['/api/knowledge/conversation-learning/17/process']);assert.equal(f.completed.length,1);f.controller.close();
});
test('closing or losing tenant/view/session scope discards pending status/model callbacks and stops extra batch reads',async()=>{
 for(const close of [false,true]){const pending=deferred(),f=fixture(()=>pending.promise);if(close)f.controller.close();else f.setCurrent(false);pending.resolve(status(job()));await tick();assert.equal(f.progress.innerHTML,'');assert.equal(f.requests.length,1);if(!close)for(const fn of [...f.timers.values()])fn();assert.equal(f.dialog.isConnected,false);assert.equal(f.timers.size,0);}
 const pending=deferred();let reads=0;const f=fixture(async(path,options)=>{if(!options)return status();if(++reads===1)return{job:job()};return pending.promise;});await tick();f.button.click();await tick();f.controller.close();pending.resolve({job:job({status:'queued',processed_messages:24})});await tick();assert.equal(f.requests.filter(r=>r.path.endsWith('/process')).length,1);assert.equal(f.completed.length,0);
});
test('unavailable model and failed status have honest feedback and retry never runs training implicitly',async()=>{
 const f=fixture(async()=>status(null,false));await tick();assert.equal(f.button.disabled,true);assert.match(f.progress.textContent,/indisponível/);f.button.click();await tick();assert.equal(f.requests.filter(r=>r.options?.method==='POST').length,0);f.controller.close();
 let attempt=0;const retry=fixture(async()=>{if(!attempt++)throw Error('Não foi possível consultar');return status();});await tick();assert.equal(retry.error.hidden,false);assert.match(retry.button.textContent,/Tentar/);retry.button.click();await tick();assert.equal(retry.error.hidden,true);assert.equal(retry.button.disabled,false);assert.equal(retry.requests.filter(r=>r.options?.method==='POST').length,0);retry.controller.close();
});
test('busy background job is observed without duplicate POST and completed empty history does not claim learned knowledge',async()=>{
 let finished=false;const f=fixture(async()=>status(job(finished?{status:'completed',processed_messages:80,document_id:null}:{status:'processing',can_resume:false})));await tick();assert.equal(f.button.disabled,true);assert.equal(f.requests.filter(r=>r.options).length,0);finished=true;for(const fn of f.timers.values())fn();await tick();assert.match(f.progress.innerHTML,/sem padrões humanos suficientes/);assert.equal(f.button.disabled,false);f.controller.close();
});


test('the explicit Learn entry can start immediately and publishes the completed document without a second confirmation',async()=>{
 const f=fixture(async(path,options)=>!options?status():path.endsWith('/process')?{job:job({status:'completed',processed_messages:80,document_id:55,document_available:true})}:{job:job()},{autoStart:true});await tick();await tick();assert.equal(f.requests.filter(request=>request.options?.method==='POST').length,2);assert.equal(f.completed.length,1);assert.equal(f.completed[0].document_id,55);assert.equal(f.dialog.isConnected,false);assert.equal(f.timers.size,0);
});

test('background completion refreshes the source list once, while closing partial learning reveals its generated document',async()=>{
 let ready=false;const f=fixture(async()=>status(job(ready?{status:'completed',document_id:55,document_available:true}:{status:'processing',can_resume:false})));await tick();ready=true;for(const callback of [...f.timers.values()])callback();await tick();assert.equal(f.completed.length,1);assert.equal(f.dialog.isConnected,false);assert.equal(f.timers.size,0);
 const documents=[],partial=fixture(async()=>status(job({status:'queued',processed_messages:50,document_id:56,document_available:true})),{onDocument:job=>documents.push(job)});await tick();partial.controller.close();await tick();assert.equal(documents.length,1);assert.equal(documents[0].document_id,56);assert.equal(partial.completed.length,0);
});


test('losing the organization or session while a partial document exists never refreshes another source list',async()=>{
 const documents=[],f=fixture(async()=>status(job({status:'processing',can_resume:false,document_id:57,document_available:true})),{onDocument:job=>documents.push(job)});await tick();f.setCurrent(false);for(const callback of [...f.timers.values()])callback();await tick();assert.equal(f.dialog.isConnected,false);assert.equal(documents.length,0);assert.equal(f.completed.length,0);
});
