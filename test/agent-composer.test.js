import test from 'node:test';
import assert from 'node:assert/strict';
import {bindAgentComposer,MAX_AGENT_AUDIO_BYTES,MAX_AGENT_RECORDING_MS} from '../public/assets/agent-composer.js';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
class Control extends EventTarget {
 constructor(value=''){super();this.value=value;this.disabled=false;this.hidden=false;this.style={};this.scrollHeight=58;this.attributes={};}
 setAttribute(name,value){this.attributes[name]=value;}focus(){this.focused=true;}
}
const key=(textarea,options={})=>{const event=new Event('keydown',{cancelable:true});for(const[name,value]of Object.entries({key:'Enter',shiftKey:false,altKey:false,ctrlKey:false,metaKey:false,isComposing:false,keyCode:13,repeat:false,...options}))Object.defineProperty(event,name,{value});textarea.dispatchEvent(event);return event;};
function fixture({text='Rascunho',response,permission,phone='111',session=7}={}){
 const content=new Control(text),send=new Control(),mic=new Control(),file=new Control(),cancel=new Control(),status=new Control(),requests=[],drafts=[],errors=[],timers=new Map(),recorders=[],streams=[];let current=true,now=0,timerId=0,submits=0,observed;
 const form={elements:{content},isConnected:true,ownerDocument:{body:{}},attributes:{},querySelector:selector=>({'[data-agent-voice]':mic,'[data-agent-audio-file]':file,'[data-agent-voice-cancel]':cancel,'[data-agent-composer-status]':status,'[type="submit"]':send})[selector],setAttribute(name,value){this.attributes[name]=value;},requestSubmit(){submits++;}};
 const stream=()=>{const track={stopped:0,stop(){this.stopped++;}},value={track,getTracks:()=>[track]};streams.push(value);return value;};
 class Recorder {static isTypeSupported(type){return type==='audio/webm;codecs=opus';}constructor(value,options){this.stream=value;this.mimeType=options.mimeType;this.state='inactive';recorders.push(this);}start(){this.state='recording';}stop(){this.state='inactive';this.ondataavailable?.({data:new Blob([new Uint8Array([1,2,3])],{type:this.mimeType})});this.onstop?.();}}
 class Observer {constructor(callback){observed=callback;}observe(){}disconnect(){this.disconnected=true;}}
 const environment={navigator:{mediaDevices:{getUserMedia:async()=>permission?permission.promise:stream()}},MediaRecorder:Recorder,Blob,AbortController,btoa,MutationObserver:Observer,Date:{now:()=>now},setInterval(fn){const id=++timerId;timers.set(id,fn);return id;},clearInterval(id){timers.delete(id);}};
 const api=async(path,options)=>{requests.push({path,options});return typeof response==='function'?response(path,options):response?.promise||{text:'Mensagem transcrita.',phone_number_id:phone};};
 const binding=bindAgentComposer({form,api,isCurrent:()=>current,onDraft:value=>drafts.push(value),onError:error=>errors.push(error),phoneNumberId:phone,sessionId:session,environment});
 return{form,content,send,mic,file,cancel,status,requests,drafts,errors,timers,recorders,streams,environment,binding,get submits(){return submits;},stream,advance(ms){now+=ms;for(const fn of [...timers.values()])fn();},stale(){current=false;},notifyMutation(){observed();},select(blob){file.files=[blob];file.value='private-file-name';file.dispatchEvent(new Event('change'));},dispose(){binding.dispose();}};
}
const audio=(name='instrução.webm')=>{const blob=new Blob([new Uint8Array([3,4,5])],{type:'audio/webm'});blob.name=name;return blob;};

test('Enter submits only a ready nonempty draft; Shift+Enter, IME, modifiers, repeats and busy state never send',()=>{
 const f=fixture();try{
  assert.equal(key(f.content).defaultPrevented,true);assert.equal(f.submits,1);
  for(const options of [{shiftKey:true},{altKey:true},{ctrlKey:true},{metaKey:true},{isComposing:true},{keyCode:229},{repeat:true},{key:'a'}])key(f.content,options);
  assert.equal(f.submits,1);f.content.dispatchEvent(new Event('compositionstart'));key(f.content);assert.equal(f.submits,1);f.content.dispatchEvent(new Event('compositionend'));
  f.binding.setBusy(true);key(f.content);assert.equal(f.submits,1);assert.equal(f.send.disabled,true);f.binding.setBusy(false);
  f.content.value='   ';f.content.dispatchEvent(new Event('input'));key(f.content);assert.equal(f.submits,1);assert.equal(f.send.disabled,true);assert.equal(f.drafts.at(-1),'   ');
  f.content.value='Pronto';f.content.dispatchEvent(new Event('input'));assert.equal(f.send.disabled,false);key(f.content);assert.equal(f.submits,2);
 }finally{f.dispose();}
});

test('file transcription posts the captured channel, preserves the latest editable draft and never auto-submits',async()=>{
 const response=deferred(),f=fixture({response});try{
  f.select(audio('../instrução.webm'));await tick();assert.equal(f.requests.length,1);assert.equal(f.send.disabled,true);assert.equal(f.file.value,'');
  const {path,options}=f.requests[0];assert.equal(path,'/api/agent/transcriptions');assert.deepEqual(options.body,{audio_base64:'AwQF',mime_type:'audio/webm',filename:'instrução.webm',phone_number_id:'111',session_id:7});assert.equal(options.timeoutMs,60000);
  f.content.value='Texto editado durante a transcrição';response.resolve({text:'  Use um tom natural. ',phone_number_id:'111'});await tick();
  assert.equal(f.content.value,'Texto editado durante a transcrição\nUse um tom natural.');assert.equal(f.drafts.at(-1),f.content.value);assert.equal(f.submits,0);assert.equal(f.content.focused,true);assert.equal(f.send.disabled,false);assert.match(f.status.textContent,/Revise o texto/);
  key(f.content);assert.equal(f.submits,1);
 }finally{f.dispose();}
});

test('switching channel during transcription aborts the request and cannot append, submit or report into another channel',async()=>{
 const response=deferred(),f=fixture({response});f.select(audio());await tick();f.stale();f.advance(250);assert.equal(f.requests[0].options.signal.aborted,true);assert.equal(f.timers.size,0);response.resolve({text:'Instrução antiga',phone_number_id:'111'});await tick();
 assert.equal(f.content.value,'Rascunho');assert.deepEqual(f.drafts,[]);assert.deepEqual(f.errors,[]);assert.equal(f.submits,0);
});

test('a cancelled pending microphone permission releases only the late acquired stream and never starts a recorder',async()=>{
 const permission=deferred(),f=fixture({permission});f.mic.dispatchEvent(new Event('click'));assert.match(f.status.textContent,/microfone/);f.cancel.dispatchEvent(new Event('click'));const acquired=f.stream();permission.resolve(acquired);await tick();
 assert.equal(acquired.track.stopped,1);assert.equal(f.recorders.length,0);assert.equal(f.requests.length,0);assert.equal(f.timers.size,0);f.dispose();
});

test('microphone stop transcribes bounded audio, releases capture tracks and keeps Enter disabled until review',async()=>{
 const f=fixture();try{
  f.mic.dispatchEvent(new Event('click'));await tick();assert.equal(f.binding.isRecording(),true);assert.equal(f.mic.attributes['aria-pressed'],'true');assert.equal(f.send.disabled,true);key(f.content);assert.equal(f.submits,0);
  f.advance(MAX_AGENT_RECORDING_MS);await tick();assert.equal(f.binding.isRecording(),false);assert.equal(f.streams[0].track.stopped,1);assert.equal(f.requests.length,1);assert.equal(f.requests[0].options.body.mime_type,'audio/webm;codecs=opus');assert.equal(f.content.value,'Rascunho\nMensagem transcrita.');assert.equal(f.submits,0);assert.equal(f.timers.size,0);
 }finally{f.dispose();}
});

test('explicit cancellation, parent busy and detached navigation stop capture without creating an instruction',async()=>{
 for(const action of ['cancel','busy','detach']){
  const f=fixture();f.mic.dispatchEvent(new Event('click'));await tick();
  if(action==='cancel')f.cancel.dispatchEvent(new Event('click'));else if(action==='busy')f.binding.setBusy(true);else{f.form.isConnected=false;f.notifyMutation();}
  await tick();assert.equal(f.streams[0].track.stopped,1,action);assert.equal(f.requests.length,0,action);assert.equal(f.content.value,'Rascunho',action);assert.equal(f.timers.size,0,action);f.dispose();
 }
});

test('empty, oversize and unsupported files are rejected before upload without losing typed text',async()=>{
 for(const file of [{size:0,type:'audio/webm'},{size:MAX_AGENT_AUDIO_BYTES+1,type:'audio/webm'},{size:1,type:'video/mp4'}]){
  const f=fixture();try{f.select(file);await tick();assert.equal(f.requests.length,0);assert.equal(f.content.value,'Rascunho');assert.equal(f.errors.length,1);assert.equal(f.send.disabled,false);}finally{f.dispose();}
 }
});

test('provider unavailable, empty speech and mismatched response channels preserve the draft and expose a real failure',async()=>{
 const cases=[async()=>{throw Object.assign(new Error('Transcrição indisponível.'),{status:503});},async()=>({text:' ',phone_number_id:'111'}),async()=>({text:'Outro canal.',phone_number_id:'222'})];
 for(const response of cases){const f=fixture({response});try{f.select(audio());await tick();assert.equal(f.requests.length,1);assert.equal(f.content.value,'Rascunho');assert.equal(f.submits,0);assert.equal(f.errors.length,1);assert.equal(f.send.disabled,false);assert.equal(f.cancel.hidden,true);}finally{f.dispose();}}
});

test('cancelling an in-flight transcription ignores both late success and failure and keeps the microphone usable',async()=>{
 for(const fail of [false,true]){const response=deferred(),f=fixture({response});try{f.select(audio());await tick();f.cancel.dispatchEvent(new Event('click'));assert.equal(f.requests[0].options.signal.aborted,true);if(fail)response.reject(Error('Resposta antiga'));else response.resolve({text:'Instrução descartada',phone_number_id:'111'});await tick();assert.equal(f.content.value,'Rascunho');assert.deepEqual(f.errors,[]);assert.equal(f.mic.disabled,false);assert.equal(f.send.disabled,false);}finally{f.dispose();}}
});

test('stale late microphone permission and stale blob decoding cannot start a request',async()=>{
 const permission=deferred(),f=fixture({permission});f.mic.dispatchEvent(new Event('click'));f.stale();const acquired=f.stream();permission.resolve(acquired);await tick();assert.equal(acquired.track.stopped,1);assert.equal(f.recorders.length,0);assert.equal(f.requests.length,0);f.dispose();
 const bytes=deferred(),g=fixture();g.select({size:3,type:'audio/webm',name:'buffer.webm',arrayBuffer:()=>bytes.promise});g.stale();bytes.resolve(new Uint8Array([1,2,3]).buffer);await tick();assert.equal(g.requests.length,0);assert.equal(g.content.value,'Rascunho');g.dispose();
});
