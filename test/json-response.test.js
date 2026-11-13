import test from 'node:test';import assert from 'node:assert/strict';import {gunzipSync} from 'node:zlib';import {encodeJsonResponse} from '../src/json-response.js';
test('large JSON responses compress without changing private message content',()=>{
 const payload={messages:Array.from({length:100},(_,i)=>({id:i,content:'Olá, mensagem de teste com acentos e símbolos 🟢 '.repeat(20)}))};const raw=JSON.stringify(payload),compressed=encodeJsonResponse(payload,'br, gzip;q=0.8');assert.equal(compressed.encoding,'gzip');assert.deepEqual(JSON.parse(gunzipSync(compressed.body)),payload);assert.ok(compressed.body.length<Buffer.byteLength(raw)*.1);
 for(const value of ['','gzip;q=0','gzip;q=0, *;q=1','br']){const result=encodeJsonResponse(payload,value);assert.equal(result.encoding,undefined);assert.equal(result.body,raw);}
 assert.equal(encodeJsonResponse({ok:true},'gzip').encoding,undefined);
});
