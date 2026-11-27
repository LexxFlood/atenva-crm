import test from 'node:test';import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {snapshotBlocks,readDeltaBytes,deltaBlockBytes} from '../src/snapshot-delta.js';

function fixture(){const bytes=randomBytes(deltaBlockBytes*3),split=snapshotBlocks(bytes);return {bytes,...split,head:{...split.manifest,version:3,baseline:{size:bytes.length,sha256:split.manifest.sha256}}};}
test('a ready exact baseline is preferred over partial progress and requires no PG blocks',async()=>{
 const f=fixture(),hash=f.manifest.hashes[0],partial=new Map([[hash,Buffer.from(f.blocks.get(hash))]]);let loads=0;
 const restored=await readDeltaBytes({head:f.head,verifiedBlocks:partial,preferBaseline:true,loadBaseline:async()=>{loads++;return new Response(f.bytes);},request:async()=>assert.fail('fresh baseline must avoid PG blocks')});
 assert.deepEqual(restored,f.bytes);assert.equal(loads,1);assert.equal(partial.size,0);
});
test('default behavior still resumes partial frames without downloading a baseline again',async()=>{
 const f=fixture(),hash=f.manifest.hashes[0],partial=new Map([[hash,Buffer.from(f.blocks.get(hash))]]),requested=[];
 const restored=await readDeltaBytes({head:f.head,verifiedBlocks:partial,loadBaseline:async()=>assert.fail('old flow must prefer verified progress'),request:async(_action,hashes)=>{requested.push(...hashes);return new Response(Buffer.concat(hashes.map(value=>f.blocks.get(value))),{headers:{'content-type':'application/octet-stream'}});}});
 assert.deepEqual(restored,f.bytes);assert.ok(!requested.includes(hash));
});
test('baseline failure or corrupt bytes retain valid progress and require the current full digest',async()=>{
 for(const status of [503,200]){
  const f=fixture(),hash=f.manifest.hashes[0],partial=new Map([[hash,Buffer.from(f.blocks.get(hash))]]),requested=[];
  const restored=await readDeltaBytes({head:f.head,verifiedBlocks:partial,preferBaseline:true,loadBaseline:async()=>new Response(status===200?randomBytes(f.bytes.length):null,{status}),request:async(_action,hashes)=>{requested.push(...hashes);return new Response(Buffer.concat(hashes.map(value=>f.blocks.get(value))),{headers:{'content-type':'application/octet-stream'}});}});
  assert.deepEqual(restored,f.bytes);assert.ok(!requested.includes(hash));assert.equal(partial.size,0);
 }
});
test('an older accepted baseline still requires the changed blocks and latest whole-file SHA',async()=>{
 const f=fixture(),updated=Buffer.from(f.bytes);updated[deltaBlockBytes+100]^=1;const current=snapshotBlocks(updated),hash=f.manifest.hashes[0],requested=[];
 const restored=await readDeltaBytes({head:{...current.manifest,version:4,baseline:f.head.baseline},verifiedBlocks:new Map([[hash,Buffer.from(f.blocks.get(hash))]]),preferBaseline:true,loadBaseline:async()=>new Response(f.bytes),request:async(_action,hashes)=>{requested.push(...hashes);return new Response(Buffer.concat(hashes.map(value=>current.blocks.get(value))),{headers:{'content-type':'application/octet-stream'}});}});
 assert.deepEqual(restored,updated);assert.deepEqual(requested,[current.manifest.hashes[1]]);
});
