import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,webcrypto} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {transformSync} from 'esbuild';

const require=createRequire(import.meta.url),company='snapshot-test-012345abcdef',owner='01234567-89ab-4cde-8fab-0123456789ab',secretHash='a'.repeat(64),serviceRole='synthetic-private-worker-role';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function until(predicate){const end=Date.now()+3000;while(!predicate()){if(Date.now()>=end)assert.fail('Expected baseline worker operation did not start.');await new Promise(resolve=>setTimeout(resolve,1));}}
function assertWorkerLogs(logs,job,hashes,result){
 const keys=['state','phase','completed_blocks','total_blocks','elapsed_ms','http_status','reused_blocks','sql_blocks'].sort(),phases=new Set(['validation','checkpoint-read','baseline-reuse','maintenance-read','checkpoint-write','upload','install','gc','ready']);
 assert.ok(logs.length>=1&&logs.length<=2,'A worker emits at most its start and terminal summaries');
 const records=logs.map(entry=>{assert.equal(entry.length,2);assert.equal(entry[0],'[snapshot-baseline]');const record=JSON.parse(entry[1]);assert.deepEqual(Object.keys(record).sort(),keys,'Operational logs must contain only the fixed safe fields');assert.ok(['started','ready','failed'].includes(record.state));assert.ok(phases.has(record.phase),'Phase must be a fixed operational label');for(const key of ['completed_blocks','total_blocks','elapsed_ms','reused_blocks','sql_blocks'])assert.ok(Number.isSafeInteger(record[key])&&record[key]>=0,`Numeric operational field ${key}`);assert.ok(record.completed_blocks<=record.total_blocks);assert.ok(record.reused_blocks<=record.total_blocks);assert.ok(record.sql_blocks<=record.total_blocks);assert.ok(record.http_status===null||Number.isInteger(record.http_status)&&record.http_status>=100&&record.http_status<=599);return record;});
 if(records.length===2)assert.equal(records[0].state,'started');assert.equal(records.at(-1).state,result.state);
 const output=JSON.stringify(logs);for(const secret of [company,serviceRole,secretHash,owner,job.objectPath,job.checkpointPrefix,job.manifest.sha256,...hashes])assert.equal(output.includes(secret),false,'Logs must not expose credentials, tenants or storage/hash identifiers');
}
function fixture(options={}){
 const blockSize=524288,bytes=Buffer.alloc(blockSize*2+340);for(let index=0;index<bytes.length;index++)bytes[index]=(index*19)%251;bytes.set(Buffer.from('SQLite format 3\0'));
 const blocks=Array.from({length:Math.ceil(bytes.length/blockSize)},(_,index)=>bytes.subarray(index*blockSize,(index+1)*blockSize)),hashes=blocks.map(sha);
 const job={id:'7',company,owner,manifest:{size:bytes.length,sha256:sha(bytes),hashes,block_size:blockSize},headVersion:42,objectPath:'oracle/mais-tracao-production-7.sqlite',checkpointPrefix:`baseline-cache/${company}/7/`,expires:'2099-01-01T00:00:00.000Z'};
 const checkpoint=index=>job.checkpointPrefix+`${index}-${hashes[index]}.block`,objects=new Map(),events=[],calls=[],logs=[],timers=new Map();let now=1000,nextTimer=0,activeBlocks=0,maxActiveBlocks=0;
 const initialHead={version:42,sha256:job.manifest.sha256,size:job.manifest.size},head=structuredClone(initialHead);
 const clock={get now(){return now;},get pending(){return timers.size;},async advance(milliseconds){const target=now+milliseconds;for(;;){const due=[...timers].filter(([,timer])=>timer.at<=target).sort((a,b)=>a[1].at-b[1].at)[0];if(!due)break;now=due[1].at;timers.delete(due[0]);due[1].callback();await tick();}now=target;await tick();}};
 class FakeDate extends Date{static now(){return now;}}
 function byteStream(value,{block=false,partial=false,path=null}={}){
  let offset=0,done=false;const release=(complete=false)=>{if(!done){done=true;if(block)activeBlocks--;if(complete&&path)events.push({type:'download-eof',path,size:offset});}};if(block){activeBlocks++;maxActiveBlocks=Math.max(maxActiveBlocks,activeBlocks);}
  return new ReadableStream({pull(controller){if(partial&&offset>0){release();controller.error(Error('Synthetic partial storage stream'));return;}if(offset>=value.length){release(true);controller.close();return;}const end=Math.min(value.length,offset+65531);controller.enqueue(new Uint8Array(value.subarray(offset,end)));offset=end;},cancel(){release();events.push({type:'source-cancel'});}});
 }
 async function collect(body){
  if(body instanceof ReadableStream){const reader=body.getReader(),parts=[];let size=0;try{for(;;){const part=await reader.read();if(part.done)break;parts.push(Buffer.from(part.value));size+=part.value.byteLength;}return Buffer.concat(parts,size);}finally{reader.releaseLock();}}
  if(body instanceof Uint8Array)return Buffer.from(body);if(body instanceof ArrayBuffer)return Buffer.from(body);if(body?.arrayBuffer)return Buffer.from(await body.arrayBuffer());return Buffer.from(body||'');
 }
 const fetcher=async(url,request={})=>{
  const method=request.method||'GET',parsed=new URL(url),entry={url,method,request,at:now};calls.push(entry);
  assert.equal(parsed.origin,'https://project.invalid','Only the configured private project may be contacted');
  const headers=new Headers(request.headers);assert.equal(headers.get('authorization'),'Bearer '+serviceRole);
  if(parsed.pathname.includes('/rest/v1/rpc/')){
   const rpc=parsed.pathname.split('/').at(-1),args=JSON.parse(request.body);entry.rpc=rpc;entry.args=args;assert.equal(args.p_company,company);assert.equal(args.p_secret_hash,secretHash);
   if(rpc==='atenva_snapshot_baseline_block'){
    events.push({type:'block',hash:args.p_hash});if(options.stallBlock)return new Promise(()=>{});
    const index=hashes.indexOf(args.p_hash);assert.ok(index>=0,'Only manifest block hashes may be requested');const value=options.corruptBlock===index?Buffer.from(blocks[index]):blocks[index];if(options.corruptBlock===index)value[10]^=1;
    if(options.rejectBlockHeader===index){const body=new ReadableStream({cancel(){events.push({type:'rejected-body-cancel',hash:args.p_hash});}});return new Response(body,{headers:{'content-type':options.wrongMime?'application/json':'application/octet-stream',...(!options.wrongMime?{'content-length':String(value.length+1)}:{})}});}
    return new Response(byteStream(value,{block:true,partial:options.partialBlock===index}),{headers:{'content-type':'application/octet-stream'}});
   }
   if(rpc==='atenva_snapshot_baseline_cache'){
    events.push({type:'rpc',action:args.p_action,args});
    if(args.p_action==='finish'){
     assert.ok(objects.has(job.objectPath),'SQL finish must wait until the complete object exists');const uploaded=objects.get(job.objectPath);assert.equal(uploaded.length,job.manifest.size);assert.equal(sha(uploaded),job.manifest.sha256);assert.equal(events.some(event=>['upload-complete','download-eof'].includes(event.type)&&event.path===job.objectPath),true);assert.equal(args.p_owner,owner);assert.deepEqual(args.p_payload,{jobId:job.id,version:job.headVersion,sha256:job.manifest.sha256,size:job.manifest.size,objectPath:job.objectPath});
     if(options.ambiguousFinish)throw TypeError('Synthetic lost SQL finish acknowledgement');
     return Response.json({state:'ready',jobId:job.id,version:job.headVersion,path:job.objectPath,objectPath:job.objectPath,sha256:job.manifest.sha256,size:job.manifest.size});
    }
    if(args.p_action==='gc_claim')return Response.json({state:'gc',jobs:options.gcJobs||[]});
    if(args.p_action==='gc_done')return Response.json({state:'done'});
    return Response.json({state:'failed'});
   }
   if(rpc==='atenva_snapshot_delta_authorized'&&args.p_action==='baseline')return Response.json(options.oldBaseline||{status:404});
   throw Error('Unexpected baseline RPC: '+rpc);
  }
  if(parsed.pathname==='/storage/v1/object/list/atenva-crm-snapshots'){
   assert.equal(method,'POST');const input=JSON.parse(request.body);events.push({type:'gc-list',prefix:input.prefix});assert.ok(events.some(event=>event.type==='rpc'&&event.action==='finish'),'No GC before a ready cache is installed');assert.ok(events.some(event=>event.type==='rpc'&&event.action==='gc_claim'),'SQL must claim retirement before any storage collection');return Response.json([...objects.keys()].filter(path=>path.startsWith(input.prefix)).map(path=>({name:path.slice(input.prefix.length)})));
  }
  if(parsed.pathname==='/storage/v1/object/atenva-crm-snapshots'&&method==='DELETE'){
   assert.ok(options.gcJobs,'Deletion requires an explicit SQL retirement fixture');const input=JSON.parse(request.body);events.push({type:'gc-delete',prefixes:input.prefixes});for(const path of input.prefixes){const retired=options.gcJobs.find(candidate=>candidate.objectPath===path||path.startsWith(candidate.checkpointPrefix));assert.ok(retired);assert.notEqual(String(retired.id),String(job.id));assert.equal(retired.objectPath,`oracle/mais-tracao-production-${retired.id}.sqlite`);assert.equal(retired.checkpointPrefix,`baseline-cache/${company}/${retired.id}/`);objects.delete(path);}return Response.json({ok:true});
  }
  const match=parsed.pathname.match(/^\/storage\/v1\/object\/(?:authenticated\/)?atenva-crm-snapshots\/(.+)$/);assert.ok(match,'Only private snapshot storage paths are used');const path=decodeURIComponent(match[1]);entry.path=path;
  assert.equal(method==='DELETE',false,'Workers must never delete installed objects on ambiguous failures');
  if(method==='GET'){
   events.push({type:'download',path});
   if(options.storageErrorPath===path){
    if(options.oversizedStorageError){const value=new TextEncoder().encode(JSON.stringify({statusCode:'404',error:'not_found',message:'Object not found',padding:'x'.repeat(1200)})),body=new ReadableStream({start(controller){controller.enqueue(value);},cancel(){events.push({type:'storage-error-cancel',path});}});return new Response(body,{status:400,headers:{'content-type':'application/json'}});}
    return new Response(typeof options.storageErrorBody==='string'?options.storageErrorBody:JSON.stringify(options.storageErrorBody),{status:options.storageErrorStatus||400,headers:{'content-type':'application/json'}});
   }
   const missing=()=>options.storageMissing400?Response.json(typeof options.storageMissing400==='object'?options.storageMissing400:{statusCode:'404',error:'not_found',message:'Object not found'},{status:400}):new Response(null,{status:404});
   if(options.hideFirstCheckpointGet===path&&!events.some(event=>event.type==='upload-conflict'&&event.path===path))return missing();
   if(!objects.has(path))return missing();return new Response(byteStream(objects.get(path),{block:path.endsWith('.block'),partial:options.partialStoredPath===path,path}),{headers:{'content-type':'application/octet-stream','content-length':String(objects.get(path).length)}});
  }
  if(method==='POST'){
   assert.equal(headers.get('x-upsert'),'false','A checkpoint cannot overwrite another attempt');assert.equal(headers.get('content-type'),'application/octet-stream');events.push({type:'upload-start',path});
   if(objects.has(path)){events.push({type:'upload-conflict',path});return Response.json(options.duplicate400||{statusCode:'409',message:'Duplicate'},{status:options.duplicate400?400:409});}
   if(options.earlyUploadAck&&path===job.objectPath)return Response.json({Key:'atenva-crm-snapshots/'+path});
   const value=await collect(request.body);events.push({type:'upload-drained',path,size:value.length});if(options.uploadFailure&&path===job.objectPath)return Response.json({message:'Storage not committed'},{status:503});objects.set(path,value);events.push({type:'upload-complete',path,size:value.length});return Response.json({Key:'atenva-crm-snapshots/'+path});
  }
  throw Error('Unexpected private storage method: '+method);
 };
 const module={exports:{}},compiled=transformSync(readFileSync(new URL('../supabase/functions/database-snapshot-delta/baseline-worker.ts',import.meta.url),'utf8'),{loader:'ts',format:'cjs',target:'es2022'}).code;
 runInNewContext(compiled,{module,exports:module.exports,require,URL,Request,Response,Headers,TextEncoder,TextDecoder,ReadableStream,AbortController,AbortSignal,DOMException,Uint8Array,ArrayBuffer,Buffer,structuredClone,Date:FakeDate,performance:{now:()=>now},crypto:webcrypto,fetch:fetcher,setTimeout:(callback,milliseconds)=>{const id=++nextTimer;timers.set(id,{callback,at:now+milliseconds});return id;},clearTimeout:id=>timers.delete(id),console:{info:(...values)=>logs.push(values),log:(...values)=>logs.push(values),warn:(...values)=>logs.push(values),error:(...values)=>logs.push(values)}});
 assert.equal(typeof module.exports.runBaselineWorker,'function');
 const run=async extra=>{const result=await module.exports.runBaselineWorker({project:'https://project.invalid',serviceRole,company,secretHash,job:structuredClone(job),fetch:fetcher,now:()=>now,...extra});assertWorkerLogs(logs,job,hashes,result);return result;};
 return {run,job,bytes,blocks,hashes,objects,checkpoint,calls,events,logs,clock,head,initialHead,get maxActiveBlocks(){return maxActiveBlocks;}};
}

test('the real baseline worker streams and verifies every block before installing a private cache object',async()=>{
 const f=fixture(),result=await f.run();assert.equal(result.state,'ready');assert.deepEqual(f.objects.get(f.job.objectPath),f.bytes);assert.equal(sha(f.objects.get(f.job.objectPath)),f.job.manifest.sha256);assert.equal(f.maxActiveBlocks,1,'Source block streams are consumed sequentially');assert.equal(f.events.filter(event=>event.type==='rpc'&&event.action==='finish').length,1);assert.ok(f.events.findIndex(event=>event.type==='upload-complete'&&event.path===f.job.objectPath)<f.events.findIndex(event=>event.type==='rpc'&&event.action==='finish'));assert.deepEqual(f.head,f.initialHead);assert.equal(f.clock.pending,0);
});

test('checkpoint resume downloads only missing blocks and preserves already verified pieces',async()=>{
 const f=fixture();f.objects.set(f.checkpoint(0),Buffer.from(f.blocks[0]));f.objects.set(f.checkpoint(2),Buffer.from(f.blocks[2]));const result=await f.run();assert.equal(result.state,'ready');assert.deepEqual(f.events.filter(event=>event.type==='block').map(event=>event.hash),[f.hashes[1]]);assert.deepEqual(f.objects.get(f.job.objectPath),f.bytes);assert.deepEqual(f.objects.get(f.checkpoint(0)),f.blocks[0]);assert.equal(f.maxActiveBlocks,1);assert.deepEqual(f.head,f.initialHead);
});

test('a checkpoint upload conflict is reusable only after a complete digest and length verification',async()=>{
 const first=fixture(),path=first.checkpoint(0),f=fixture({hideFirstCheckpointGet:path});f.objects.set(path,Buffer.from(f.blocks[0]));const result=await f.run();assert.equal(result.state,'ready');const conflict=f.events.findIndex(event=>event.type==='upload-conflict'&&event.path===path);assert.ok(conflict>=0);assert.ok(f.events.slice(conflict+1).some(event=>event.type==='download'&&event.path===path),'The conflict must be followed by a private read, not trusted by its name');assert.deepEqual(f.objects.get(f.job.objectPath),f.bytes);
});

test('a mismatched conflicting checkpoint cannot install a cache or overwrite the conflicting object',async()=>{
 const sample=fixture(),path=sample.checkpoint(0),f=fixture({hideFirstCheckpointGet:path});const corrupt=Buffer.from('corrupt checkpoint');f.objects.set(path,corrupt);const result=await f.run();assert.notEqual(result.state,'ready');assert.equal(f.objects.has(f.job.objectPath),false);assert.equal(f.events.some(event=>event.type==='rpc'&&event.action==='finish'),false);assert.deepEqual(f.objects.get(path),corrupt);assert.deepEqual(f.head,f.initialHead);
});

for(const failure of [{partialBlock:1},{corruptBlock:1},{uploadFailure:true}])test('partial blocks, wrong hashes or unsuccessful final uploads never call SQL finish '+JSON.stringify(failure),async()=>{
 const f=fixture(failure),result=await f.run();assert.notEqual(result.state,'ready');assert.equal(f.events.some(event=>event.type==='rpc'&&event.action==='finish'),false);assert.equal(f.calls.some(call=>call.method==='DELETE'),false);assert.deepEqual(f.head,f.initialHead);assert.equal(f.clock.pending,0);const output=JSON.stringify(f.logs)+JSON.stringify(result);for(const secret of [serviceRole,secretHash,owner])assert.equal(output.includes(secret),false);
});

test('a mismatched whole-file SHA rejects otherwise individually verified blocks before SQL finish',async()=>{
 const f=fixture();f.job.manifest.sha256='f'.repeat(64);const result=await f.run();assert.notEqual(result.state,'ready');assert.equal(f.events.some(event=>event.type==='rpc'&&event.action==='finish'),false);assert.equal(f.objects.has(f.job.objectPath),false);assert.equal(f.calls.some(call=>call.method==='DELETE'),false);assert.deepEqual(f.head,f.initialHead);
});

test('a storage success header before upload consumption cannot install an unfinished object',async()=>{
 const f=fixture({earlyUploadAck:true}),pending=f.run({maxDurationMs:100});await until(()=>f.events.some(event=>event.type==='upload-start'&&event.path===f.job.objectPath));assert.equal(f.events.some(event=>event.type==='rpc'&&event.action==='finish'),false);await f.clock.advance(100);const result=await pending;assert.notEqual(result.state,'ready');assert.equal(f.events.some(event=>event.type==='rpc'&&event.action==='finish'),false);assert.equal(f.objects.has(f.job.objectPath),false);assert.equal(f.calls.some(call=>call.method==='DELETE'),false);assert.equal(f.clock.pending,0);
});

test('a stalled block obeys the bounded worker deadline without deleting checkpoints or installing a cache',async()=>{
 const f=fixture({stallBlock:true}),pending=f.run({maxDurationMs:100});await until(()=>f.events.some(event=>event.type==='block'));await f.clock.advance(100);const result=await pending;assert.notEqual(result.state,'ready');assert.equal(f.events.some(event=>event.type==='rpc'&&event.action==='finish'),false);assert.equal(f.calls.some(call=>call.method==='DELETE'),false);assert.equal(f.objects.has(f.job.objectPath),false);assert.equal(f.clock.pending,0);assert.deepEqual(f.head,f.initialHead);
});

test('an ambiguous SQL finish retains the fully verified object and never mutates or deletes the snapshot head',async()=>{
 const f=fixture({ambiguousFinish:true}),result=await f.run();assert.notEqual(result.state,'ready');assert.deepEqual(f.objects.get(f.job.objectPath),f.bytes);assert.equal(f.events.filter(event=>event.type==='rpc'&&event.action==='finish').length,1);assert.equal(f.calls.some(call=>call.method==='DELETE'),false);assert.deepEqual(f.head,f.initialHead);assert.equal(f.clock.pending,0);const output=JSON.stringify(result)+JSON.stringify(f.logs);for(const secret of [serviceRole,secretHash,owner])assert.equal(output.includes(secret),false);
});

test('an already uploaded final object is verified after409 and installed without another upload',async()=>{
 const f=fixture();f.objects.set(f.job.objectPath,Buffer.from(f.bytes));const result=await f.run();assert.equal(result.state,'ready');assert.deepEqual(f.objects.get(f.job.objectPath),f.bytes);const uploads=f.events.filter(event=>event.type==='upload-start'&&event.path===f.job.objectPath);assert.equal(uploads.length,1,'A409 candidate is read and verified, never uploaded a second time');const conflict=f.events.findIndex(event=>event.type==='upload-conflict'&&event.path===f.job.objectPath),verified=f.events.findIndex(event=>event.type==='download-eof'&&event.path===f.job.objectPath),finish=f.events.findIndex(event=>event.type==='rpc'&&event.action==='finish');assert.ok(conflict>=0&&verified>conflict&&finish>verified);assert.equal(f.calls.some(call=>call.method==='DELETE'),false);assert.equal(f.clock.pending,0);
});

test('a wrong final409 object cannot be installed or deleted',async()=>{
 const f=fixture(),corrupt=Buffer.from(f.bytes);corrupt[corrupt.length-1]^=1;f.objects.set(f.job.objectPath,corrupt);const result=await f.run();assert.notEqual(result.state,'ready');assert.equal(f.events.some(event=>event.type==='rpc'&&event.action==='finish'),false);assert.deepEqual(f.objects.get(f.job.objectPath),corrupt);assert.equal(f.calls.some(call=>call.method==='DELETE'),false);assert.deepEqual(f.head,f.initialHead);
});

test('a valid older private baseline supplies moved chunks without reading blocks from Postgres',async()=>{
 const options={},f=fixture(options),path='oracle/mais-tracao-production-6.sqlite',older=Buffer.concat([f.blocks[0],Buffer.alloc(524288,127),f.blocks[1],f.blocks[2]]);options.oldBaseline={source:'cache',path,size:older.length,sha256:sha(older),version:41};f.objects.set(path,older);const result=await f.run();assert.equal(result.state,'ready');assert.equal(f.events.filter(event=>event.type==='block').length,0,'Verified old baseline chunks must prevent all expensive block RPCs even at changed offsets');assert.equal(f.events.filter(event=>event.type==='download-eof'&&event.path===path).length,1);assert.deepEqual(f.objects.get(f.job.objectPath),f.bytes);assert.equal(f.calls.some(call=>call.method==='DELETE'),false);assert.deepEqual(f.head,f.initialHead);
});

test('a foreign job company is rejected before any network request even with a valid global object path',async()=>{
 const f=fixture();f.job.company='snapshot-test-ffffffffffff';assert.equal(f.job.objectPath,'oracle/mais-tracao-production-7.sqlite');const result=await f.run();assert.equal(result.state,'failed');assert.equal(f.calls.length,0);assert.equal(f.objects.size,0);assert.equal(f.clock.pending,0);assert.equal(JSON.stringify(f.logs).includes(f.job.company),false);assert.deepEqual(f.head,f.initialHead);
});

test('a canary never downloads the legacy production baseline and safely falls back to its own authorized blocks',async()=>{
 const options={},f=fixture(options),path='oracle/mais-tracao-production.sqlite';options.oldBaseline={source:'legacy',path,size:f.bytes.length,sha256:sha(f.bytes),version:41};f.objects.set(path,Buffer.from(f.bytes));const result=await f.run();assert.equal(result.state,'ready');assert.equal(f.events.some(event=>event.type==='download'&&event.path===path),false);assert.equal(f.events.filter(event=>event.type==='block').length,3);assert.deepEqual(f.objects.get(f.job.objectPath),f.bytes);assert.equal(f.objects.has(path),true);assert.equal(f.calls.some(call=>call.method==='DELETE'),false);assert.deepEqual(f.head,f.initialHead);
});

for(const wrongMime of [false,true])test('rejected upstream block headers abort and cancel an unread stalled body '+(wrongMime?'wrong MIME':'oversized content-length'),async()=>{
 const f=fixture({rejectBlockHeader:1,wrongMime}),result=await f.run();assert.notEqual(result.state,'ready');const call=f.calls.find(call=>call.rpc==='atenva_snapshot_baseline_block'&&call.args.p_hash===f.hashes[1]);assert.ok(call);assert.equal(call.request.signal.aborted,true);await until(()=>f.events.some(event=>event.type==='rejected-body-cancel'&&event.hash===f.hashes[1]));assert.equal(f.events.some(event=>event.type==='rpc'&&event.action==='finish'),false);assert.equal(f.calls.some(call=>call.method==='DELETE'),false);assert.equal(f.clock.pending,0);
});

test('a retirement claim with the same numeric job in string form never deletes the current cache',async()=>{
 const options={gcJobs:[]},f=fixture(options);f.job.id=7;options.gcJobs.push({id:'7',objectPath:f.job.objectPath,checkpointPrefix:f.job.checkpointPrefix});const result=await f.run();assert.equal(result.state,'ready');assert.equal(f.calls.some(call=>call.method==='DELETE'),false);assert.equal(f.events.some(event=>event.type==='gc-list'),false);assert.deepEqual(f.objects.get(f.job.objectPath),f.bytes);assert.deepEqual(f.events.filter(event=>event.type==='rpc').map(event=>event.action),['finish','gc_claim']);assert.deepEqual(f.head,f.initialHead);
});

test('GC deletes only exact objects claimed retired by SQL after the new cache is ready',async()=>{
 const retired={id:'6',objectPath:'oracle/mais-tracao-production-6.sqlite',checkpointPrefix:`baseline-cache/${company}/6/`},foreign={id:'9',objectPath:'oracle/another-company-9.sqlite',checkpointPrefix:'baseline-cache/another-company/9/'},legacy={id:'5',objectPath:'legacy/old-production.sqlite',checkpointPrefix:`baseline-cache/${company}/5/`},options={gcJobs:[retired,foreign,legacy]},f=fixture(options),blockName=`0-${f.hashes[0]}.block`,oldCheckpoint=retired.checkpointPrefix+blockName;
 f.objects.set(retired.objectPath,Buffer.from('retired verified bytes'));f.objects.set(oldCheckpoint,Buffer.from('retired checkpoint'));f.objects.set(foreign.objectPath,Buffer.from('foreign retained'));f.objects.set(legacy.objectPath,Buffer.from('legacy retained'));const result=await f.run();assert.equal(result.state,'ready');const deletes=f.events.filter(event=>event.type==='gc-delete');assert.equal(deletes.length,1);assert.deepEqual(deletes[0].prefixes,[oldCheckpoint,retired.objectPath]);assert.equal(f.objects.has(retired.objectPath),false);assert.equal(f.objects.has(oldCheckpoint),false);assert.equal(f.objects.has(foreign.objectPath),true);assert.equal(f.objects.has(legacy.objectPath),true);const actions=f.events.filter(event=>event.type==='rpc').map(event=>event.action);assert.deepEqual(actions,['finish','gc_claim','gc_done']);assert.deepEqual(f.events.find(event=>event.type==='rpc'&&event.action==='gc_done').args.p_payload,{jobIds:[retired.id]});assert.deepEqual(f.head,f.initialHead);
});

for(const missing of [{statusCode:'404',error:'not_found',message:'Object not found'},{statusCode:'404',errorCode:'NoSuchKey',message:'Object not found'}])test('Storage400 missing-object payload remains a checkpoint cache miss: '+(missing.error||missing.errorCode),async()=>{
 const f=fixture({storageMissing400:missing}),result=await f.run();assert.equal(result.state,'ready');assert.equal(f.events.filter(event=>event.type==='block').length,3);assert.deepEqual(f.objects.get(f.job.objectPath),f.bytes);assert.equal(f.events.filter(event=>event.type==='rpc'&&event.action==='finish').length,1);
});

for(const [label,body,status] of [
 ['forbidden',{statusCode:'403',error:'Forbidden',message:'Access denied'},400],
 ['missing bucket',{statusCode:'404',error:'BucketNotFound',message:'Bucket not found'},400],
 ['expired JWT',{statusCode:'401',error:'InvalidJWT',message:'JWT expired'},400],
 ['malformed JSON','{',400],
 ['HTTP401 with misleading missing body',{statusCode:'404',error:'not_found',message:'Object not found'},401],
 ['HTTP403 with misleading missing body',{statusCode:'404',error:'not_found',message:'Object not found'},403]
])test('Storage errors fail closed without reading Postgres blocks: '+label,async()=>{
 const options={storageErrorBody:body,storageErrorStatus:status},f=fixture(options);options.storageErrorPath=f.checkpoint(0);const result=await f.run();assert.equal(result.state,'failed');assert.equal(f.events.filter(event=>event.type==='block').length,0);assert.equal(f.calls.filter(call=>call.rpc).length,0);assert.equal(f.events.some(event=>event.type==='rpc'&&event.action==='finish'),false);assert.equal(f.objects.has(f.job.objectPath),false);assert.equal(f.calls.some(call=>call.method==='DELETE'),false);assert.equal(f.clock.pending,0);
});

for(const duplicate400 of [{statusCode:'409',error:'Duplicate',message:'The resource already exists'},{code:'KeyAlreadyExists',message:'The resource already exists'},{errorCode:'KeyAlreadyExists',message:'The resource already exists'}]){
 test('checkpoint Storage400 duplicate requires private SHA verification: '+(duplicate400.code||duplicate400.error||duplicate400.errorCode),async()=>{
  for(const corrupt of [false,true]){const options={duplicate400,storageMissing400:true},f=fixture(options),path=f.checkpoint(0),existing=Buffer.from(f.blocks[0]);if(corrupt)existing[7]^=1;options.hideFirstCheckpointGet=path;f.objects.set(path,existing);const result=await f.run();assert.equal(result.state,corrupt?'failed':'ready');const conflict=f.events.findIndex(event=>event.type==='upload-conflict'&&event.path===path);assert.ok(conflict>=0);assert.ok(f.events.slice(conflict+1).some(event=>event.type==='download'&&event.path===path));assert.deepEqual(f.objects.get(path),existing);assert.equal(f.events.filter(event=>event.type==='rpc'&&event.action==='finish').length,corrupt?0:1);assert.equal(f.calls.some(call=>call.method==='DELETE'),false);}
 });
 test('final Storage400 duplicate is verified rather than uploaded again: '+(duplicate400.code||duplicate400.error||duplicate400.errorCode),async()=>{
  for(const corrupt of [false,true]){const f=fixture({duplicate400}),existing=Buffer.from(f.bytes);if(corrupt)existing[existing.length-1]^=1;f.objects.set(f.job.objectPath,existing);const result=await f.run();assert.equal(result.state,corrupt?'failed':'ready');assert.equal(f.events.filter(event=>event.type==='upload-start'&&event.path===f.job.objectPath).length,1);const conflict=f.events.findIndex(event=>event.type==='upload-conflict'&&event.path===f.job.objectPath);assert.ok(conflict>=0);assert.ok(f.events.slice(conflict+1).some(event=>event.type==='download-eof'&&event.path===f.job.objectPath));assert.equal(f.events.filter(event=>event.type==='rpc'&&event.action==='finish').length,corrupt?0:1);assert.deepEqual(f.objects.get(f.job.objectPath),existing);assert.equal(f.calls.some(call=>call.method==='DELETE'),false);}
 });
}

test('an oversized Storage400 diagnostic is cancelled without trusting its embedded missing-object fields',async()=>{
 const options={oversizedStorageError:true},f=fixture(options);options.storageErrorPath=f.checkpoint(0);const result=await f.run();assert.equal(result.state,'failed');await until(()=>f.events.some(event=>event.type==='storage-error-cancel'&&event.path===options.storageErrorPath));assert.equal(f.calls.filter(call=>call.rpc).length,0);assert.equal(f.objects.has(f.job.objectPath),false);assert.equal(f.calls.some(call=>call.method==='DELETE'),false);assert.equal(f.clock.pending,0);
});
