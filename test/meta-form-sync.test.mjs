import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../src/integrations.js',import.meta.url),'utf8');
const fn=source.slice(source.indexOf('export async function metaFormLeadIds'),source.indexOf('export async function metaAdsInsights')).replace('export async function','async function');
function fixture(overrides={}){
 const calls=[];
 const context={URLSearchParams,companyForMetaPage:()=>1,metaPages:async()=>[{id:'123',access_token:'test-key'}],metaLeadForms:async()=>[{id:'88'}],metaMarketingConfig:()=>({apiVersion:'v26.0'}),graphJson:async(url)=>{calls.push(url);return {data:[{id:'42'},{id:'42'},{id:'invalid'}],paging:{next:'https://untrusted.example/never-follow',cursors:{after:'cursor_1'}}};},...overrides};
 return {call:runInNewContext(fn+';metaFormLeadIds',context),calls};
}
test('imports only IDs from a form on the uniquely owned page',async()=>{
 const f=fixture();const result=await f.call(1,'123','88');
 assert.deepEqual(Array.from(result.ids),['42']);assert.equal(result.nextCursor,'cursor_1');
 assert.equal(f.calls.length,1);const url=new URL(f.calls[0]);assert.equal(url.hostname,'graph.facebook.com');assert.equal(url.pathname,'/v26.0/88/leads');assert.equal(url.searchParams.get('limit'),'25');assert.equal(url.searchParams.get('fields'),'id');
});
test('rejects another tenant and ambiguous page ownership before querying Graph',async()=>{
 for(const owner of [2,null]){const f=fixture({companyForMetaPage:()=>owner});await assert.rejects(f.call(1,'123','88'),{statusCode:409});assert.equal(f.calls.length,0);}
});
test('rejects a form outside the authorized page',async()=>{
 const f=fixture();await assert.rejects(f.call(1,'123','999'),{statusCode:404});assert.equal(f.calls.length,0);
});
test('rejects invalid IDs and cursors',async()=>{
 const f=fixture();await assert.rejects(f.call(1,'../123','88'),{statusCode:400});await assert.rejects(f.call(1,'123','88','https://evil.example'),{statusCode:400});assert.equal(f.calls.length,0);
});
test('paginates using an encoded cursor and never follows upstream next URLs',async()=>{
 const f=fixture();await f.call(1,'123','88','cursor_1');assert.equal(new URL(f.calls[0]).searchParams.get('after'),'cursor_1');
});
