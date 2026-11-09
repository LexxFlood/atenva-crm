import test from 'node:test';
import assert from 'node:assert/strict';
import {gmailPageInfo} from '../public/assets/gmail-page.js';
test('Gmail shows the current cursor page without inventing a total from its estimate',()=>{
 assert.equal(gmailPageInfo(0,30),'Página 1 · 30 mensagem(ns) nesta página');
 assert.equal(gmailPageInfo(1,30),'Página 2 · 30 mensagem(ns) nesta página');
 assert.equal(gmailPageInfo(6,4),'Página 7 · 4 mensagem(ns) nesta página');
 assert.equal(gmailPageInfo(0,0),'Página 1 · 0 mensagem(ns) nesta página');
 assert.equal(gmailPageInfo(-1,NaN),'Página 1 · 0 mensagem(ns) nesta página');
});
