import test from 'node:test';
import assert from 'node:assert/strict';
import {Writable} from 'node:stream';
import {createMediaCache} from '../src/media-cache.js';
import {pipeMediaResponse} from '../src/media-stream.js';
test('small media cache isolates keys, expires, copies bytes and evicts least recent entries',async()=>{
 let time=0;const cache=createMediaCache({maxBytes:6,maxEntryBytes:4,maxEntries:2,ttl:10,now:()=>time});
 const buffer=Buffer.from('abc');cache.put('tenant-a',{buffer,mime:'image/webp'});buffer.fill(0);
 assert.equal(cache.get('tenant-b'),null);assert.equal(await cache.get('tenant-a').text(),'abc');
 cache.put('tenant-b',{buffer:Buffer.from('def'),mime:'image/webp'});cache.get('tenant-a');cache.put('tenant-c',{buffer:Buffer.from('ghi'),mime:'image/webp'});
 assert.equal(cache.get('tenant-b'),null);assert.ok(cache.get('tenant-a'));
 cache.put('huge',{buffer:Buffer.alloc(5),mime:'image/webp'});assert.equal(cache.get('huge'),null);
 time=11;assert.equal(cache.get('tenant-a'),null);
});
test('only complete bounded streams populate the cache; partial and oversized streams bypass it',async()=>{
 let saved=0;
 function sink(){const response=new Writable({write(chunk,encoding,next){next();}});response.writeHead=()=>{};return response;}
 const run=(body,options={})=>pipeMediaResponse(new Response(body,{headers:{'content-type':'image/webp','content-length':String(body.length)}}),sink(),{type:'sticker',cacheMaxBytes:4,onComplete:file=>{saved++;assert.equal(file.buffer.toString(),'abc');},...options});
 await run('abc');assert.equal(saved,1);
 await run('abcde');await run('abc',{range:'bytes=0-1'});await run('abc',{head:true});assert.equal(saved,1);
 const broken=new ReadableStream({start(controller){controller.enqueue(Buffer.from('ab'));controller.close();}});
 const response=sink();response.on('error',()=>{});
 await assert.rejects(pipeMediaResponse(new Response(broken,{headers:{'content-type':'image/webp','content-length':'3'}}),response,{type:'sticker',cacheMaxBytes:4,onComplete:()=>saved++}),/interrompida/);assert.equal(saved,1);
});
