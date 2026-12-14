import test from 'node:test';
import assert from 'node:assert/strict';
import {Writable} from 'node:stream';
import {pipeMediaResponse,resolveMediaRange,validateMediaRange} from '../src/media-stream.js';
function sink(){const chunks=[];const response=new Writable({write(chunk,encoding,next){chunks.push(Buffer.from(chunk));next();}});response.writeHead=(status,headers)=>{response.status=status;response.headers=headers;};response.bytes=()=>Buffer.concat(chunks);return response;}
test('a video above 3 MB starts writing before the provider finishes, without base64',async()=>{
 const response=sink();let finished=false;
 const body=new ReadableStream({start(controller){controller.enqueue(new Uint8Array(1024*1024));},pull(controller){if(response.bytes().length){finished=true;controller.enqueue(new Uint8Array(4*1024*1024));controller.close();}else return new Promise(resolve=>setTimeout(()=>{controller.enqueue(new Uint8Array(1024));resolve();},1));}});
 await pipeMediaResponse(new Response(body,{headers:{'content-type':'video/mp4'}}),response,{type:'video'});
 assert.equal(response.status,200);assert.ok(finished);assert.ok(response.bytes().length>3*1024*1024);assert.equal(response.headers['Content-Type'],'video/mp4');
});
test('seeking works when a provider ignores Range, and suffix ranges are bounded',async()=>{
 const buffer=Buffer.from('0123456789'),response=sink();await pipeMediaResponse(new Response(buffer,{headers:{'content-type':'video/mp4','content-length':'10'}}),response,{type:'video',range:'bytes=4-7'});
 assert.equal(response.status,206);assert.equal(response.headers['Content-Range'],'bytes 4-7/10');assert.equal(response.bytes().toString(),'4567');
 assert.deepEqual(resolveMediaRange('bytes=-3',10),{start:7,end:9});assert.throws(()=>resolveMediaRange('bytes=11-',10),e=>e.statusCode===416);assert.throws(()=>validateMediaRange('bytes=0-1,3-5'),e=>e.statusCode===416);
});
test('native provider partial content is preserved, invalid intervals and unsafe MIME are rejected',async()=>{
 const response=sink();await pipeMediaResponse(new Response(Buffer.from('4567'),{status:206,headers:{'content-type':'video/mp4','content-length':'4','content-range':'bytes 4-7/10'}}),response,{type:'video',range:'bytes=4-7'});assert.equal(response.status,206);assert.equal(response.bytes().toString(),'4567');
 await assert.rejects(pipeMediaResponse(new Response('html',{headers:{'content-type':'text/html'}}),sink(),{type:'image'}),e=>e.statusCode===415);
 await assert.rejects(pipeMediaResponse(new Response('x',{status:206,headers:{'content-type':'video/mp4','content-range':'bytes 3-4/10'}}),sink(),{type:'video',range:'bytes=4-7'}),/inconsistente/);
 await assert.rejects(pipeMediaResponse(new Response('x',{headers:{'content-type':'video/mp4','content-length':String(65*1024*1024)}}),sink(),{type:'video',maxBytes:64*1024*1024}),e=>e.statusCode===413);
});

test('streaming and seeking accept large provider files without a preview size cap',async()=>{
 const total=2*1024*1024*1024;
 for(const type of ['video','document','image','sticker','audio']){
  const mime={video:'video/mp4',document:'application/pdf',image:'image/jpeg',sticker:'image/webp',audio:'audio/ogg'}[type];
  const response=sink();
  await pipeMediaResponse(new Response('abcd',{status:206,headers:{'content-type':mime,'content-length':'4','content-range':`bytes 0-3/${total}`}}),response,{type,range:'bytes=0-3'});
  assert.equal(response.status,206);assert.equal(response.bytes().toString(),'abcd');assert.equal(response.headers['Content-Range'],`bytes 0-3/${total}`);
 }
});
test('unknown-length video streams continue beyond the old 64 MB limit without caching',async()=>{
 let remaining=65,bytes=0,cached=false;
 const response=new Writable({write(chunk,encoding,next){bytes+=chunk.length;next();}});response.writeHead=()=>{};
 const body=new ReadableStream({pull(controller){if(remaining-- >0)controller.enqueue(new Uint8Array(1024*1024));else controller.close();}});
 await pipeMediaResponse(new Response(body,{headers:{'content-type':'video/mp4'}}),response,{type:'video',cacheMaxBytes:2*1024*1024,onComplete:()=>cached=true});
 assert.equal(bytes,65*1024*1024);assert.equal(cached,false);
});
