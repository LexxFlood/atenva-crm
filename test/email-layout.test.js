import test from 'node:test';
import assert from 'node:assert/strict';
import {emailPaneMode,emailPaneShare} from '../public/assets/email-layout.js';

test('reader expansion requires a selected message and closing returns to the list',()=>{
 assert.equal(emailPaneMode('reader',false),'list');
 assert.equal(emailPaneMode('reader',true),'reader');
 assert.equal(emailPaneMode('split',true),'split');
 assert.equal(emailPaneMode('list',true),'list');
 assert.equal(emailPaneMode('unknown',true),'list');
});
test('pointer and keyboard resizing always leave usable space for both panes',()=>{
 assert.equal(emailPaneShare(-1),25);assert.equal(emailPaneShare(99),65);
 assert.equal(emailPaneShare(42.5),42.5);assert.equal(emailPaneShare(NaN),38);
});
