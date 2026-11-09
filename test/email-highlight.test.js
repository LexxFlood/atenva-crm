import test from 'node:test';
import assert from 'node:assert/strict';
import {emailHighlight,emailMatchRanges,emailSearchTerms} from '../public/assets/email-highlight.js';
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

test('mail highlights ignore case and accents while preserving original Unicode text',()=>{
 const text='😀 Seus ANÚNCIOS e anuncios; cafe\u0301.';
 const ranges=emailMatchRanges(text,emailSearchTerms('anuncios café'));
 assert.deepEqual(ranges.map(([a,b])=>text.slice(a,b)),['ANÚNCIOS','anuncios','cafe\u0301']);
 assert.match(emailHighlight(text,'anuncios',escape),/<mark class="email-search-match">ANÚNCIOS<\/mark>/);
});
test('search highlights escape sender text and treat regex punctuation literally',()=>{
 const result=emailHighlight('<img src=x onerror=alert(1)> & [a+b]','[a+b]',escape);
 assert.ok(result.startsWith('&lt;img'));assert.ok(!result.includes('<img'));
 assert.ok(result.includes('<mark class="email-search-match">[a+b]</mark>'));
 assert.equal(emailHighlight('<b>sender</b>','',escape),'&lt;b&gt;sender&lt;/b&gt;');
});
test('gmail operators, excluded terms and overlapping matches do not produce misleading markup',()=>{
 assert.deepEqual(emailSearchTerms('subject:"Seus anúncios" from:meta has:attachment after:2026/01/01 -cancelado OR anúncio'),['seus anuncios','meta','anuncio']);
 assert.deepEqual(emailMatchRanges('anúncios',emailSearchTerms('anuncio anuncios')),[[0,8]]);
 assert.equal(emailSearchTerms(Array.from({length:50},(_,i)=>'term'+i).join(' ')).length,20);
});
