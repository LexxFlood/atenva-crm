import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,webcrypto} from 'node:crypto';
import {crc32,deflateSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {transformSync} from 'esbuild';

const source=transformSync(readFileSync(new URL('../supabase/functions/support-media/index.ts',import.meta.url),'utf8'),{loader:'ts',format:'esm',target:'es2022'}).code;
const namespace='snapshot-test-123456789abc',key='synthetic-existing-snapshot-key-at-least-32-characters',service='synthetic-private-service-key';
const attempt='12345678-1234-4234-8234-123456789abc';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function chunk(type,bytes){const header=Buffer.alloc(8),checksum=Buffer.alloc(4);header.writeUInt32BE(bytes.length);header.write(type,4);checksum.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type),bytes])));return Buffer.concat([header,bytes,checksum]);}
const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(1);ihdr.writeUInt32BE(1,4);ihdr[8]=8;ihdr[9]=6;
const image=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(Buffer.from([0,255,0,0,255]))),chunk('IEND',Buffer.alloc(0))]);
const path=(company=namespace,index=0,hash=sha(image))=>`support/${company}/12/34/${attempt}/${index}-${hash}.png`;
function fixture({authorized=true,publicBucket=false,provider,shortTimeout=false}={}){
 let handler;const objects=new Map(),calls=[],logs=[];
 const fetch=async(input,options={})=>{
  const url=new URL(input),headers=new Headers(options.headers);calls.push({url,options,headers});
  assert.equal(url.origin,'https://project.invalid');assert.equal(headers.get('apikey'),service);assert.equal(headers.get('authorization'),'Bearer '+service);assert.equal(options.redirect,'error');assert.ok(options.signal);
  if(provider){const response=await provider(url,options);if(response)return response;}
  if(url.pathname==='/rest/v1/app_sync_credentials'){
   assert.equal(url.searchParams.get('select'),'id');assert.equal(url.searchParams.get('limit'),'1');
   const credential=url.searchParams.get('id').slice(3),hash=url.searchParams.get('secret_hash').slice(3);
   return Response.json(authorized&&hash===sha(Buffer.from(key))?[{id:credential}]:[]);
  }
  if(url.pathname==='/storage/v1/bucket/atenva-crm-snapshots')return Response.json({id:'atenva-crm-snapshots',public:publicBucket,file_size_limit:50000000,allowed_mime_types:['application/octet-stream']});
  const prefix='/storage/v1/object/atenva-crm-snapshots/';
  if(options.method==='POST'&&url.pathname.startsWith(prefix)){
   const name=decodeURIComponent(url.pathname.slice(prefix.length));assert.equal(headers.get('content-type'),'application/octet-stream');assert.equal(headers.get('x-upsert'),'false');
   if(objects.has(name))return Response.json({statusCode:'409',error:'Duplicate',message:'The resource already exists'},{status:400});
   objects.set(name,Buffer.from(options.body));return Response.json({Key:'private-object'}, {status:200});
  }
  const download='/storage/v1/object/authenticated/atenva-crm-snapshots/';
  if(url.pathname.startsWith(download)){
   const value=objects.get(decodeURIComponent(url.pathname.slice(download.length)));
   return value?new Response(value,{headers:{'content-type':'application/octet-stream','content-length':String(value.length)}}):Response.json({statusCode:'404',error:'not_found'},{status:400});
  }
  if(options.method==='DELETE'&&url.pathname==='/storage/v1/object/atenva-crm-snapshots'){
   for(const name of JSON.parse(options.body).prefixes)objects.delete(name);return Response.json([]);
  }
  assert.fail('Unexpected provider operation: '+url.pathname);
 };
 runInNewContext(source,{URL,Request,Response,Headers,TextEncoder,TextDecoder,Uint8Array,ReadableStream,AbortController,performance,crypto:webcrypto,fetch,setTimeout:shortTimeout?(fn,delay)=>setTimeout(fn,Math.min(delay,25)):setTimeout,clearTimeout,console:{error:(...args)=>logs.push(args)},Deno:{env:{get:name=>({SUPABASE_URL:'https://project.invalid',SUPABASE_SERVICE_ROLE_KEY:service})[name]},serve:fn=>{handler=fn;}}});
 return {handler,objects,calls,logs};
}
function request(action='put',{company=namespace,object=path(company),credential=key,body=action==='put'?image:undefined,method=({put:'POST',get:'GET',delete:'DELETE'})[action]||'POST',headers={},signal}={}){
 const url=new URL('https://edge.invalid/functions/v1/support-media');url.searchParams.set('company',company);url.searchParams.set('action',action);if(object!==null)url.searchParams.set('path',object);
 return new Request(url,{method,signal,headers:{'x-atenva-sync-key':credential,'content-type':action==='put'?'image/png':'application/json',...headers},...(body===undefined?{}:{body:typeof body==='object'&&!ArrayBuffer.isView(body)&&!(body instanceof ReadableStream)?JSON.stringify(body):body,...(body instanceof ReadableStream?{duplex:'half'}:{})})});
}

test('put and authenticated read reuse the existing credential and private bucket without leases, new keys or public URLs',async()=>{
 const f=fixture(),created=await f.handler(request());assert.equal(created.status,200);
 const dto=await created.json();assert.deepEqual(dto,{stored:true,path:path(),size:image.length,sha256:sha(image),mime_type:'image/png'});
 assert.deepEqual(f.objects.get(path()),image);
 const loaded=await f.handler(request('get'));assert.equal(loaded.status,200);assert.equal(loaded.headers.get('content-type'),'image/png');assert.equal(loaded.headers.get('cache-control'),'no-store');assert.equal(loaded.headers.get('x-atenva-sha256'),sha(image));assert.deepEqual(Buffer.from(await loaded.arrayBuffer()),image);
 assert.equal(f.calls.some(call=>call.url.pathname.includes('/rpc/')||call.url.pathname.includes('/sign/')),false);
 assert.equal(f.logs.length,0);assert.equal(JSON.stringify(dto).includes(service),false);assert.equal(JSON.stringify(dto).includes(key),false);
});

test('production maps to the existing vercel-primary hash and unauthorized keys never reach Storage',async()=>{
 const production=fixture();assert.equal((await production.handler(request('put',{company:'mais-tracao-production'}))).status,200);
 assert.equal(production.calls[0].url.searchParams.get('id'),'eq.vercel-primary');
 const denied=fixture({authorized:false});assert.equal((await denied.handler(request())).status,403);assert.equal(denied.calls.length,1);
 assert.equal(denied.calls.some(call=>call.url.pathname.startsWith('/storage/')),false);
 const short=fixture();assert.equal((await short.handler(request('put',{credential:'invalid'}))).status,403);assert.equal(short.calls.length,0);
});

test('a bucket that becomes public fails closed before any object read or write',async()=>{
 const f=fixture({publicBucket:true});assert.equal((await f.handler(request())).status,503);assert.equal(f.objects.size,0);
 assert.equal(f.calls.some(call=>call.url.pathname.startsWith('/storage/v1/object/')),false);
});

test('foreign namespaces, baseline paths, encoded traversal, unsupported positions and malformed requests cannot store files',async()=>{
 for(const object of [path('foreign-namespace'),path().replace('/12/','/../'),path().replace('/12/','/%2e%2e/'),'oracle/mais-tracao-production-1.sqlite',path().replace('/0-','/6-'),path().replace('.png','.svg'),path()+'\n']){
  const f=fixture();assert.equal((await f.handler(request('put',{object}))).status,400);assert.equal(f.calls.length,0);assert.equal(f.objects.size,0);
 }
 const method=fixture();assert.equal((await method.handler(request('put',{method:'PUT'}))).status,405);assert.equal(method.calls.length,0);
 for(const company of ['../outside','x','x'.repeat(81),namespace+'\n']){const f=fixture();assert.equal((await f.handler(request('put',{company}))).status,403);assert.equal(f.calls.length,0);}
});

test('size, image signature, MIME and SHA constraints reject files before immutable upload',async()=>{
 for(const options of [{body:Buffer.from('not a real image')},{headers:{'content-type':'image/svg+xml'}},{headers:{'x-atenva-sha256':'f'.repeat(64)}},{body:Buffer.alloc(250001)},{headers:{'content-length':'250001'}}]){
  const f=fixture(),response=await f.handler(request('put',options));assert.ok([400,413].includes(response.status));assert.equal(f.objects.size,0);assert.equal(f.calls.some(call=>call.options.method==='POST'),false);
 }
});

test('replayed immutable uploads confirm original bytes and never overwrite a conflicting object',async()=>{
 const f=fixture();assert.equal((await f.handler(request())).status,200);
 const replay=await f.handler(request());assert.equal(replay.status,200);assert.equal((await replay.json()).idempotent,true);
 f.objects.set(path(),Buffer.from('corrupt previous object'));
 const conflict=await f.handler(request());assert.equal(conflict.status,409);assert.equal(f.objects.get(path()).toString(),'corrupt previous object');
});

test('authenticated get detects missing or corrupted images instead of returning unverified bytes',async()=>{
 const f=fixture();assert.equal((await f.handler(request('get'))).status,404);
 f.objects.set(path(),Buffer.from('corrupt object'));assert.equal((await f.handler(request('get'))).status,503);
});

test('delete is bounded to exact own-namespace support files, never a prefix or baseline path',async()=>{
 const f=fixture();f.objects.set(path(),image);f.objects.set(path(namespace,1),image);
 for(const paths of [[path('foreign-namespace')],['oracle/mais-tracao-production-1.sqlite'],['support/'+namespace+'/'],Array(7).fill(path())]){
  const response=await f.handler(request('delete',{object:null,body:{paths}}));assert.equal(response.status,400);assert.equal(f.objects.size,2);
 }
 const deleted=await f.handler(request('delete',{object:null,body:{paths:[path(),path(namespace,1)]}}));assert.equal(deleted.status,200);assert.deepEqual(await deleted.json(),{deleted:true});assert.equal(f.objects.size,0);
 assert.equal((await f.handler(request('delete',{object:null,body:{paths:[path()]}}))).status,200);
});

test('provider failures and timed-out response bodies are honest and never expose private provider details',async()=>{
 const failure=fixture({provider:url=>url.pathname.startsWith('/storage/v1/object/')?new Response('PRIVATE_SERVICE_OR_PROVIDER_DETAILS',{status:500}):null});
 const response=await failure.handler(request());assert.equal(response.status,503);assert.equal((await response.text()).includes('PRIVATE_'),false);
 let cancelled=false;
 const hanging=fixture({shortTimeout:true,provider:url=>url.pathname==='/rest/v1/app_sync_credentials'?new Response(new ReadableStream({cancel(){cancelled=true;}}),{headers:{'content-type':'application/json'}}):null});
 assert.equal((await hanging.handler(request())).status,503);assert.equal(cancelled,true);assert.equal(hanging.objects.size,0);
 const controller=new AbortController();controller.abort();const aborted=fixture();assert.equal((await aborted.handler(request('put',{signal:controller.signal}))).status,503);assert.equal(aborted.calls.length,0);
});

test('an oversized upstream header cancels its unconsumed body and releases the upstream request signal',async()=>{
 let cancelled=false;
 const f=fixture({provider:url=>url.pathname.startsWith('/storage/v1/object/authenticated/')?new Response(new ReadableStream({cancel(){cancelled=true;}}),{headers:{'content-length':'250001','content-type':'application/octet-stream'}}):null});
 const response=await f.handler(request('get'));assert.equal(response.status,413);assert.equal(cancelled,true);
 const read=f.calls.find(call=>call.url.pathname.startsWith('/storage/v1/object/authenticated/'));assert.equal(read.options.signal.aborted,true);
});
