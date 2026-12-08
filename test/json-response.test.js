import test from 'node:test';import assert from 'node:assert/strict';import {brotliDecompressSync,gunzipSync} from 'node:zlib';import {encodeJsonResponse} from '../src/json-response.js';
test('large JSON responses compress without changing private message content',()=>{
 const payload={messages:Array.from({length:100},(_,i)=>({id:i,content:'Olá, mensagem de teste com acentos e símbolos 🟢 '.repeat(20)}))};const raw=JSON.stringify(payload),compressed=encodeJsonResponse(payload,'br, gzip;q=0.8');assert.equal(compressed.encoding,'gzip');assert.deepEqual(JSON.parse(gunzipSync(compressed.body)),payload);assert.ok(compressed.body.length<Buffer.byteLength(raw)*.1);
 for(const value of ['','gzip;q=0','gzip;q=0, *;q=1','br']){const result=encodeJsonResponse(payload,value);assert.equal(result.encoding,undefined);assert.equal(result.body,raw);}
 assert.equal(encodeJsonResponse({ok:true},'gzip').encoding,undefined);
});

test('the inbox opts in to Brotli and respects the client’s encoding preferences',()=>{
 const payload={conversations:Array.from({length:300},(_,id)=>({id,name:'Contato fictício',last_message:'Olá 🟢',unread_count:id%3}))};
 const options={allowBrotli:true};
 const brotli=encodeJsonResponse(payload,'gzip, br',options);
 assert.equal(brotli.encoding,'br');
 assert.deepEqual(JSON.parse(brotliDecompressSync(brotli.body)),payload);
 assert.ok(brotli.body.length<encodeJsonResponse(payload,'gzip').body.length);
 for(const header of ['gzip, br;q=0.5','gzip, br;q=0','gzip, br;q=invalid']){
  const gzip=encodeJsonResponse(payload,header,options);
  assert.equal(gzip.encoding,'gzip');
  assert.deepEqual(JSON.parse(gunzipSync(gzip.body)),payload);
 }
 for(const header of ['','br;q=0, gzip;q=0, *;q=1','br;q=NaN']){
  assert.deepEqual(encodeJsonResponse(payload,header,options),{body:JSON.stringify(payload)});
 }
 assert.deepEqual(encodeJsonResponse({conversations:[]},'br',options),{body:'{"conversations":[]}'});
});
