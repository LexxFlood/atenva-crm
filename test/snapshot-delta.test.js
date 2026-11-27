import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { transformSync } from 'esbuild';
import { deltaBlockBytes, deltaMaxBytes, snapshotBlocks, snapshotDigest, validateDeltaHead, readDeltaBytes, writeDeltaBytes } from '../src/snapshot-delta.js';

function transport() {
  const objects = new Map();
  let current;
  const traffic = { sent: 0, received: 0, stages: 0 };
  async function request(action, data) {
    if (action === 'blocks') {
      const blocks = Object.fromEntries(data.map(hash => [hash, objects.get(hash)]));
      traffic.received += Object.values(blocks).reduce((bytes, value) => bytes + Buffer.from(value, 'base64').length, 0);
      return Response.json({ blocks });
    }
    for (const [hash, encoded] of Object.entries(data.blocks)) {
      traffic.sent += Buffer.from(encoded, 'base64').length;
      objects.set(hash, encoded);
    }
    if (action === 'stage') {
      traffic.stages++;
      return Response.json({ staged: true });
    }
    if ((current?.version || 0) !== data.base) return Response.json({}, { status: 409 });
    current = { ...data.manifest, version: data.base + 1 };
    return Response.json({ version: current.version });
  }
  return { request, traffic };
}

test('integral restore, reordered blocks and low transfer on small updates', async () => {
  const { request, traffic } = transport();
  const original = randomBytes(42_573_824);
  const first = await writeDeltaBytes({ bytes: original, request });
  assert.ok(traffic.stages > 0);
  const cold = await readDeltaBytes({ head: first.head, request });
  assert.ok(cold.equals(original));
  const changed = Buffer.from(original);
  changed.set([1,2,3,4], deltaBlockBytes + 12);
  traffic.sent = traffic.received = 0;
  const second = await writeDeltaBytes({ bytes: changed, previous: first.head, request });
  const cached = { head: first.head, bytes: cold };
  const warm = await readDeltaBytes({ head: second.head, cached, request });
  assert.ok(warm.equals(changed));
  assert.equal(traffic.sent, deltaBlockBytes);
  assert.equal(traffic.received, deltaBlockBytes);
  const moved = Buffer.concat([warm.subarray(deltaBlockBytes, 2*deltaBlockBytes), warm.subarray(0,deltaBlockBytes), warm.subarray(2*deltaBlockBytes)]);
  traffic.sent = traffic.received = 0;
  const third = await writeDeltaBytes({ bytes: moved, previous: second.head, request });
  assert.ok((await readDeltaBytes({ head: third.head, cached:{ head:second.head, bytes:warm }, request })).equals(moved));
  assert.deepEqual([traffic.sent,traffic.received],[0,0]);
  await assert.rejects(writeDeltaBytes({ bytes: changed, previous: first.head, request }), /409/);
});

test('rejects corrupted remote chunks, invalid manifests and missing data', async () => {
  const { request } = transport();
  const { head } = await writeDeltaBytes({ bytes: randomBytes(1100), request });
  await assert.rejects(readDeltaBytes({ head:{...head,size:42}, request }), /Manifesto/);
  await assert.rejects(readDeltaBytes({ head, request: async () => Response.json({ blocks:{} }) }), /ausente/);
  await assert.rejects(readDeltaBytes({ head, request: async () => Response.json({ blocks:{[head.hashes[0]]:'AQI='} }) }), /Checksum/);
});

test('an authenticated baseline skips cold block requests or loads only newer blocks', async () => {
  const {request,traffic} = transport();
  const bytes = randomBytes(deltaBlockBytes * 4);
  const first = await writeDeltaBytes({bytes,request});
  const baseline = { size: bytes.length, sha256: first.head.sha256 };
  const loadBaseline = async () => new Response(bytes);
  const result = await readDeltaBytes({head:{...first.head,baseline},request,loadBaseline});
  assert.ok(result.equals(bytes));
  assert.equal(traffic.received,0);
  const changed = Buffer.from(bytes);
  changed[12345] ^= 1;
  const second=await writeDeltaBytes({bytes:changed,previous:first.head,request});
  assert.ok((await readDeltaBytes({head:{...second.head,baseline},request,loadBaseline})).equals(changed));
  assert.equal(traffic.received,deltaBlockBytes);
  traffic.received=0;
  assert.ok((await readDeltaBytes({head:{...second.head,baseline},request,loadBaseline:async()=>new Response(Buffer.alloc(bytes.length))})).equals(changed));
  assert.equal(traffic.received,bytes.length);
});

test('binary blocks preserve request order, repeated hashes and the short final block without base64',async()=>{
 const first=randomBytes(deltaBlockBytes),second=randomBytes(deltaBlockBytes),tail=randomBytes(73);
 const bytes=Buffer.concat([first,second,first,tail]),{manifest,blocks}=snapshotBlocks(bytes);
 const calls=[];
 const request=async(action,hashes)=>{
  assert.equal(action,'blocks');calls.push(hashes);
  const wire=Buffer.concat(hashes.map(hash=>blocks.get(hash)));
  // Fragment boundaries deliberately do not align with SQLite block sizes.
  return new Response(new ReadableStream({start(controller){for(let offset=0;offset<wire.length;offset+=65521)controller.enqueue(wire.subarray(offset,offset+65521));controller.close();}}),{headers:{'content-type':'application/octet-stream'}});
 };
 const restored=await readDeltaBytes({head:{...manifest,version:1},request});
 assert.ok(restored.equals(bytes));assert.equal(calls.length,3);
 assert.equal(calls.flat().length,3,'the repeated full block is transferred once');
 assert.ok(calls.every(hashes=>hashes.length===1),'every read frame contains one bounded block');
 assert.equal(snapshotDigest(restored),manifest.sha256);
});

test('read frames contain one block while stage and commit uploads retain their two-block bound',async()=>{
 const source=transport(),frames=[],bytes=randomBytes(deltaBlockBytes*4+123);
 const request=async(action,payload)=>{
  frames.push({action,count:action==='blocks'?payload.length:Object.keys(payload.blocks).length});
  return source.request(action,payload);
 };
 const {head}=await writeDeltaBytes({bytes,request});
 assert.ok((await readDeltaBytes({head,request})).equals(bytes));
 assert.ok(frames.some(frame=>frame.action==='stage'));
 assert.ok(frames.some(frame=>frame.action==='commit'));
 assert.ok(frames.some(frame=>frame.action==='blocks'));
 assert.ok(frames.filter(frame=>frame.action==='blocks').every(frame=>frame.count===1));
 assert.ok(frames.filter(frame=>frame.action!=='blocks').every(frame=>frame.count<=2));
 assert.ok(frames.some(frame=>frame.action!=='blocks'&&frame.count===2),'uploads must retain their existing two-block batching');
});

test('binary framing rejects missing, oversized, wrong-hash and corrupted bodies before accepting a snapshot',async()=>{
 const bytes=randomBytes(deltaBlockBytes*2+61),{manifest,blocks}=snapshotBlocks(bytes),head={...manifest,version:1},first=blocks.get(head.hashes[0]);
 const binary=(value,headers={})=>new Response(value,{headers:{'content-type':'application/octet-stream',...headers}});
 for(const value of[first.subarray(0,-1),Buffer.concat([first,Buffer.from([1])]),blocks.get(head.hashes[1])]){
  await assert.rejects(readDeltaBytes({head,request:async()=>binary(value)}),/Tamanho|Checksum/);
 }
 const corrupt=Buffer.from(first);corrupt[100]^=1;
 await assert.rejects(readDeltaBytes({head,request:async()=>binary(corrupt)}),/Checksum/);
 let cancelled=false;
 const stream=new ReadableStream({cancel(){cancelled=true;}});
 await assert.rejects(readDeltaBytes({head,request:async()=>binary(stream,{'content-length':'999999999999'})}),/Tamanho/);
 assert.equal(cancelled,true,'a bogus large length is rejected and cancelled before allocating from it');
 for(const length of['invalid',String(first.length-1)])await assert.rejects(readDeltaBytes({head,request:async()=>binary(first,{'content-length':length})}),/Tamanho/);
 assert.ok((await readDeltaBytes({head,request:async(_action,hashes)=>binary(blocks.get(hashes[0]),{'content-encoding':'gzip','content-length':'400'})})).equals(bytes),'fetch may retain the compressed length after decoding the HTTP body');
 await assert.rejects(readDeltaBytes({head,request:async()=>new Response('unavailable',{status:503,headers:{'content-type':'application/octet-stream'}})}),error=>error.code==='SNAPSHOT_UNAVAILABLE');
});

test('cached blocks and JSON-only older Edge deployments remain compatible with binary-aware readers',async()=>{
 const original=randomBytes(deltaBlockBytes*2+123),prior=snapshotBlocks(original);
 const changed=Buffer.from(original);changed[deltaBlockBytes+10]^=1;
 const next=snapshotBlocks(changed);let requests=0,received=0;
 const restored=await readDeltaBytes({head:{...next.manifest,version:2},cached:{bytes:original,head:{...prior.manifest,version:1}},request:async(action,hashes)=>{
  requests++;assert.equal(action,'blocks');assert.equal(hashes.length,1);received=next.blocks.get(hashes[0]).length;
  return Response.json({blocks:Object.fromEntries(hashes.map(hash=>[hash,next.blocks.get(hash).toString('base64')]))});
 }});
 assert.ok(restored.equals(changed));assert.equal(requests,1);assert.equal(received,deltaBlockBytes);
});

test('delta capacity accepts exactly 128 MB and rejects a larger manifest before requesting data',async()=>{
 assert.equal(deltaMaxBytes,128_000_000);
 const head={version:1,size:deltaMaxBytes,sha256:'a'.repeat(64),hashes:Array(Math.ceil(deltaMaxBytes/deltaBlockBytes)).fill('b'.repeat(64))};
 assert.equal(validateDeltaHead(head),head);
 let requested=false;
 await assert.rejects(readDeltaBytes({head:{...head,size:deltaMaxBytes+1},request:async()=>{requested=true;assert.fail('oversized manifests cannot read blocks');}}),/Manifesto/);
 assert.equal(requested,false);
});

test('a SQLite snapshot above the former 50 MB limit round-trips with only two distinct transferred blocks',async()=>{
 const a=Buffer.alloc(deltaBlockBytes,65),b=Buffer.alloc(deltaBlockBytes,66);
 Buffer.from('SQLite format 3\0').copy(a);
 const bytes=Buffer.alloc(deltaBlockBytes*98);
 for(let index=0;index<98;index++)bytes.set(index%2?b:a,index*deltaBlockBytes);
 assert.ok(bytes.length>50_000_000);
 const {request,traffic}=transport(),written=await writeDeltaBytes({bytes,request});
 assert.equal(traffic.sent,deltaBlockBytes*2);
 const restored=await readDeltaBytes({head:written.head,request});
 assert.ok(restored.equals(bytes));assert.equal(traffic.received,deltaBlockBytes*2);
 assert.equal(restored.subarray(0,16).toString(),'SQLite format 3\0');
 await assert.rejects(readDeltaBytes({head:written.head,request:async()=>Response.json({blocks:Object.fromEntries(written.head.hashes.map(hash=>[hash,Buffer.alloc(deltaBlockBytes).toString('base64')]))})}),/Checksum/);
});

const edgeSource=transformSync(readFileSync(new URL('../supabase/functions/database-snapshot-delta/index.ts',import.meta.url),'utf8'),{loader:'ts',format:'esm',target:'es2022'}).code;
function edge(fetch,logs=[]){
 let handler;
 runInNewContext(edgeSource,{URL,Request,Response,Headers,TextEncoder,TextDecoder,ReadableStream,AbortController,performance,setTimeout,clearTimeout,console:{error:(prefix,entry)=>logs.push({prefix,entry:JSON.parse(entry)})},crypto:webcrypto,fetch,Deno:{env:{get:key=>({SUPABASE_URL:'https://project.invalid',SUPABASE_SERVICE_ROLE_KEY:'private-service-role-key'})[key]},serve:value=>{handler=value;}}});
 return handler;
}
const company='snapshot-test-012345abcdef',key='synthetic-sync-key-with-32-characters-only';
const edgeRequest=(action,body,headers={})=>new Request(`https://edge.invalid?company=${company}&action=${action}`,{method:action==='head'?'GET':'POST',headers:{'x-atenva-sync-key':key,'content-type':'application/json',...headers},...(action==='head'?{}:{body:JSON.stringify(body)})});

test('Edge binary read uses one authenticated scoped RPC and streams bytes without credential or JSON roundtrips',async()=>{
 const bytes=randomBytes(123),hash=snapshotDigest(bytes),calls=[],logs=[];
 const handler=edge(async(url,options)=>{
  calls.push({url,options});assert.equal(url,'https://project.invalid/rest/v1/rpc/atenva_snapshot_delta_blocks');
  assert.equal(options.headers.accept,'application/octet-stream');
  const args=JSON.parse(options.body);
  assert.equal(args.p_company,company);assert.equal(args.p_secret_hash,snapshotDigest(Buffer.from(key)));assert.deepEqual(args.p_hashes,[hash]);
  return new Response(bytes,{headers:{'content-type':'application/octet-stream','content-length':String(bytes.length)}});
 },logs);
 const response=await handler(edgeRequest('blocks',[hash],{accept:'application/octet-stream'}));
 assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'application/octet-stream');
 assert.ok(Buffer.from(await response.arrayBuffer()).equals(bytes));assert.equal(calls.length,1);
 assert.equal(response.headers.has('authorization'),false);assert.equal(response.headers.has('apikey'),false);
 assert.deepEqual(logs,[],'successful reads must not generate diagnostics per frame');
});

test('Edge rejects oversized hash requests and unauthorized binary reads without broadening company scope',async()=>{
 let calls=0;
 const handler=edge(async(url,options)=>{calls++;assert.equal(JSON.parse(options.body).p_company,company);return Response.json({code:'42501'},{status:403});});
 const hash='a'.repeat(64);
 assert.equal((await handler(edgeRequest('blocks',[hash],{accept:'application/octet-stream'}))).status,403);
 assert.equal(calls,1);
 assert.equal((await handler(edgeRequest('blocks',Array(9).fill(hash),{accept:'application/octet-stream'}))).status,400);
 assert.equal((await handler(edgeRequest('blocks',['not-a-hash'],{accept:'application/octet-stream'}))).status,400);
 assert.equal((await handler(edgeRequest('blocks',['x'.repeat(3000)],{accept:'application/octet-stream'}))).status,400);
 const foreign=edgeRequest('blocks',[hash],{accept:'application/octet-stream'});
 assert.equal((await handler(new Request(foreign.url.replace(company,'unlisted-company'),foreign))).status,400);
 assert.equal(calls,1);
});

test('Edge allows staged deployment with JSON fallback only when the binary RPC is missing',async()=>{
 const bytes=randomBytes(123),hash=snapshotDigest(bytes),calls=[];
 const handler=edge(async(url,options)=>{
  calls.push(url);
  if(url.endsWith('/rpc/atenva_snapshot_delta_blocks'))return Response.json({code:'PGRST202'},{status:404});
  if(url.includes('/app_sync_credentials?'))return Response.json([{id:company}]);
  assert.equal(url,'https://project.invalid/rest/v1/rpc/atenva_snapshot_delta');
  assert.deepEqual(JSON.parse(options.body).p_payload,[hash]);
  return Response.json({blocks:{[hash]:bytes.toString('base64')}});
 });
 const response=await handler(edgeRequest('blocks',[hash],{accept:'application/octet-stream'}));
 assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'application/json');
 assert.equal((await response.json()).blocks[hash],bytes.toString('base64'));assert.equal(calls.length,3);
});

test('Edge cancels malformed binary responses and preserves acquire attestation fields without a second read',async()=>{
 const hash='a'.repeat(64);let cancelled=false;
 const handler=edge(async()=>new Response(new ReadableStream({cancel(){cancelled=true;}}),{headers:{'content-type':'application/octet-stream','content-length':'999999999'}}));
 assert.equal((await handler(edgeRequest('blocks',[hash],{accept:'application/octet-stream'}))).status,503);
 assert.equal(cancelled,true);
 const attestation={lease:'00000000-0000-4000-8000-000000000001',version:12,lease_until:'2026-11-27T20:00:00Z',head:{size:123,sha256:hash,hashes:[hash],version:12,baseline:null}};
 let calls=0;
 const acquire=edge(async(url,options)=>{calls++;assert.ok(url.endsWith('/rpc/atenva_snapshot_delta_authorized'));assert.equal(JSON.parse(options.body).p_action,'acquire');return Response.json(attestation);});
 const response=await acquire(edgeRequest('acquire',{}));
 assert.equal(response.status,200);assert.deepEqual(await response.json(),attestation);assert.equal(calls,1);
});

test('Edge releases failed RPC response bodies and never returns provider diagnostics or service credentials',async()=>{
 for(const binary of[false,true]){
  let cancelled=false;
  const handler=edge(async()=>new Response(new ReadableStream({cancel(){cancelled=true;}}),{status:500,headers:{'content-type':'application/json'}}));
  const response=await handler(edgeRequest(binary?'blocks':'acquire',binary?['a'.repeat(64)]:{},binary?{accept:'application/octet-stream'}:{}));
  assert.equal(response.status,503);assert.equal(cancelled,true);
  const body=await response.text();assert.doesNotMatch(body,/private-service-role-key|secret_hash|57014/);
 }
});

test('Edge failure diagnostics contain only action, count, HTTP status, safe code and elapsed time',async()=>{
 for(const action of['head','blocks']){
  const logs=[],hashes=['a'.repeat(64),'b'.repeat(64)];
  const handler=edge(async()=>Response.json({code:'57014',message:'private-service-role-key '+key,details:company+' '+hashes.join(' ')+' secret_hash Bearer private-token',hint:'Never print this provider body'},{status:500}),logs);
  const response=await handler(edgeRequest(action,action==='blocks'?hashes:undefined,action==='blocks'?{accept:'application/octet-stream'}:{}));
  assert.equal(response.status,503);assert.equal(logs.length,1);assert.equal(logs[0].prefix,'[snapshot-upstream]');
  const entry=logs[0].entry;
  assert.deepEqual(Object.keys(entry).sort(),['action','code','elapsed_ms','requested_blocks','status']);
  assert.equal(entry.action,action);assert.equal(entry.requested_blocks,action==='blocks'?2:null);
  assert.equal(entry.status,500);assert.equal(entry.code,'57014');assert.ok(Number.isFinite(entry.elapsed_ms)&&entry.elapsed_ms>=0);
  const combined=JSON.stringify(logs)+await response.text();
  for(const forbidden of['private-service-role-key',key,company,...hashes,'secret_hash','private-token','Never print'])assert.equal(combined.includes(forbidden),false);
 }
});

test('Edge diagnostics bound error bodies to one KiB and reject non-code strings',async()=>{
 const logs=[];let cancelled=false;
 const oversized=new ReadableStream({start(controller){controller.enqueue(new TextEncoder().encode(JSON.stringify({code:'57014',message:'private-large-body'.repeat(200)})));},cancel(){cancelled=true;}});
 const handler=edge(async()=>new Response(oversized,{status:500,headers:{'content-type':'application/json'}}),logs);
 assert.equal((await handler(edgeRequest('head'))).status,503);assert.equal(cancelled,true);assert.equal(logs[0].entry.code,null);
 assert.equal(JSON.stringify(logs).includes('private-large-body'),false);
 const invalidLogs=[],invalid=edge(async()=>Response.json({code:'private-token-should-not-be-code',message:'private-message'},{status:500}),invalidLogs);
 assert.equal((await invalid(edgeRequest('head'))).status,503);assert.equal(invalidLogs[0].entry.code,null);
 assert.equal(JSON.stringify(invalidLogs).includes('private'),false);
});
