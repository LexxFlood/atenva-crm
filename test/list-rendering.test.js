import test from 'node:test';
import {filterInboxConversations} from '../public/assets/inbox-filters.js';
import {sortInboundActivity} from '../public/assets/inbound-order.js';
import {createOriginCatalog,originFilterOptions} from '../public/assets/inbox-business.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');

test('contact pagination bounds rendered rows and retains every matching contact',()=>{
 const context={};runInNewContext(app.slice(app.indexOf('function contactPage('),app.indexOf('function updateContactSelectionState('))+';this.page=contactPage;',context);
 const contacts=Array.from({length:5001},(_,id)=>({id}));const all=[];
 for(let i=0;i<101;i++){const page=context.page(contacts,i);assert.ok(page.items.length<=50);all.push(...page.items.map(c=>c.id));}
 assert.deepEqual(all,contacts.map(c=>c.id));
 assert.equal(context.page(contacts,999).number,100);assert.equal(context.page(contacts,-4).number,0);
 assert.equal(context.page([],3).start,0);assert.equal(context.page([],3).end,0);
 assert.equal(context.page(contacts.slice(0,3),100).number,0,'Filtering clamps the current page');
});

test('page checkbox reflects only visible selections while total selection spans pages',()=>{
 const all={};const count={};let boxes=[{checked:true},{checked:false}];
 const context={state:{selectedContacts:new Set([1,80,99])},document:{querySelectorAll:()=>boxes,querySelector:selector=>selector==='#select-all-contacts'?all:count}};
 runInNewContext(app.slice(app.indexOf('function updateContactSelectionState('),app.indexOf('function contactRows('))+';this.update=updateContactSelectionState;',context);
 context.update();assert.equal(all.indeterminate,true);assert.equal(all.checked,false);assert.equal(count.textContent,'3 selecionado(s)');
 boxes=[{checked:true},{checked:true}];context.update();assert.equal(all.indeterminate,false);assert.equal(all.checked,true);
 boxes=[];context.update();assert.equal(all.disabled,true);assert.equal(all.checked,false);
});

test('inbox search and funnel selection remain combined with unread state across rerenders',()=>{
 const state={inboxQuery:'daniel',inboxFilter:'unread',inboxTag:'stage:10',conversations:[{id:1,name:'Daniel',stage_id:10,unread_count:1,last_inbound_at:'2026-11-22T10:00:00Z',last_inbound_id:10},{id:2,name:'Daniel',stage_id:11,unread_count:0,last_inbound_at:'2026-11-21T10:00:00Z',last_inbound_id:9},{id:3,name:'Maria',stage_id:10,unread_count:1,last_inbound_at:'2026-11-23T10:00:00Z',last_inbound_id:11}]};
 const originField={innerHTML:'',value:'',classList:{toggle:()=>{}}};
 const context={state,filterInboxConversations,sortInboundActivity,createOriginCatalog,originFilterOptions,scopedPreference:key=>`company-1:user-1:${key}`,document:{querySelector:selector=>selector==='#inbox-origin-filter'?originField:null}};
 runInNewContext(app.slice(app.indexOf('function filteredInboxRows('),app.indexOf('function syncInboxFunnelStages('))+';this.filter=filteredInboxRows;this.refresh=refreshInboxTags;',context);
 context.refresh();assert.deepEqual(Array.from(context.filter(),c=>c.id),[1]);assert.equal(state.inboxQuery,'daniel');assert.equal(state.inboxTag,'stage:10');
 state.inboxFilter='all';context.refresh();assert.deepEqual(Array.from(context.filter(),c=>c.id),[1]);assert.equal(state.inboxTag,'stage:10');
 state.inboxTag='';context.refresh();assert.deepEqual(Array.from(context.filter(),c=>c.id),[1,2]);assert.equal(state.inboxQuery,'daniel');
});

test('money and relative-time formatters are reused across repeated rows',()=>{
 let numbers=0,relative=0;
 const context={Intl:{NumberFormat:function(...args){numbers++;return new Intl.NumberFormat(...args);},RelativeTimeFormat:function(...args){relative++;return new Intl.RelativeTimeFormat(...args);}},Date,dateFromUtc:value=>new Date(value)};
 runInNewContext(app.slice(app.indexOf('const moneyFormats='),app.indexOf('function initials('))+';this.money=money;this.relative=relativeTime;',context);
 for(let i=0;i<100;i++){assert.match(context.money(10000),/100/);assert.ok(context.money(10000000,true).includes('R$'));assert.ok(context.relative('2026-01-01'));}
 assert.equal(numbers,2);assert.equal(relative,1);
});
