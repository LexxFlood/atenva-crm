import test from 'node:test';import assert from 'node:assert/strict';import {linkifyMessageText} from '../public/assets/message-links.js';
test('links preserve query strings, accents and balanced punctuation without including sentence punctuation',()=>{
 const html=linkifyMessageText('Veja https://exemplo.com/a_(b)?x=1&y=2.\nOu (www.exemplo.com/ação).');assert.match(html,/href="https:\/\/exemplo.com\/a_\(b\)\?x=1&amp;y=2"/);assert.match(html,/href="https:\/\/www.exemplo.com\/a%C3%A7%C3%A3o"/);assert.match(html,/<\/a>\.\nOu \(/);assert.match(html,/<\/a>\)\./);assert.equal((html.match(/target="_blank" rel="noopener noreferrer"/g)||[]).length,2);
});
test('HTML and executable protocols remain inert text while web links are escaped',()=>{
 const html=linkifyMessageText('<img src=x onerror=alert(1)> javascript:alert(1) data:text/html,test https://example.com/?q=<script>');assert.ok(!html.includes('<img'));assert.ok(!html.includes('<script'));assert.match(html,/&lt;img/);assert.ok(!/href="(?:javascript|data):/.test(html));assert.match(html,/href="https:\/\/example.com\/\?q="/);
 assert.equal(linkifyMessageText('Texto simples & seguro'),'Texto simples &amp; seguro');
});
