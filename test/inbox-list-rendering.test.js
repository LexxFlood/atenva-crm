import test from 'node:test';
import assert from 'node:assert/strict';
import {createInboxBatches,primeInboxList,reconcileInboxList} from '../public/assets/inbox-list.js';
import {InboxList,InboxNode} from './helpers/inbox-dom.js';

const emptyMarkup='<p>Nenhuma conversa corresponde aos filtros.</p>';
const markup=item=>`<div class="conversation-row" data-inbox-row="${item.id}"><b>${item.name}: ${item.unread_count}</b></div>`;
test('bounded inbox batches expose every matching conversation and reset only when company or filters change',()=>{
 const batches=createInboxBatches(),items=Array.from({length:806},(_,i)=>({id:i+1,name:`Pessoa ${i+1}`}));let view=batches.view(items,{filterKey:'a:all'});assert.equal(view.items.length,80);assert.equal(view.remaining,726);assert.equal(view.total,806);
 const seen=new Set(view.items.map(item=>item.id));while(view.remaining){batches.more();view=batches.view(items,{filterKey:'a:all'});view.items.forEach(item=>seen.add(item.id));}assert.equal(seen.size,806);assert.equal(view.shown,806);
 assert.equal(batches.view(items,{filterKey:'a:search',selectedId:806}).shown,81,'The selected offscreen conversation is included without rendering the whole prefix');assert.equal(batches.view(items,{filterKey:'a:search',selectedId:806}).items.at(-1).id,806);
 assert.deepEqual(batches.view(items.filter(item=>item.name==='Pessoa 800'),{filterKey:'a:search800'}).items,[items[799]],'Search evaluates the full collection');assert.equal(batches.view(items,{filterKey:'b:all'}).shown,80);
});
test('batch boundaries stay bounded after insertion, removal, reordering and explicit selection',()=>{
 const batches=createInboxBatches({size:3}),items=Array.from({length:8},(_,i)=>({id:i+1}));batches.view(items,{filterKey:'same'});batches.more();assert.deepEqual(batches.view(items,{filterKey:'same'}).items.map(item=>item.id),[1,2,3,4,5,6]);
 const inserted=[{id:99},...items];assert.deepEqual(batches.view(inserted,{filterKey:'same'}).items.map(item=>item.id),[99,1,2,3,4,5]);const reversed=inserted.slice().reverse();assert.deepEqual(batches.view(reversed,{filterKey:'same',selectedId:99}).items.map(item=>item.id),[8,7,6,5,4,3,99]);assert.equal(batches.view(reversed.slice(2),{filterKey:'same'}).shown,6);assert.equal(batches.view([],{filterKey:'none'}).remaining,0);
});
test('inbox selection and unchanged refreshes preserve all row nodes, scroll and focus targets',()=>{
 const list=new InboxList(),items=[{id:1,name:'Ana',unread_count:0},{id:2,name:'Bia',unread_count:1}],rendered=[];
 const options={emptyMarkup,renderRow:item=>{rendered.push(item.id);return markup(item);}};
 assert.equal(reconcileInboxList(list,items,1,options),true);const [first,second]=list.children,focused=first;
 assert.equal(reconcileInboxList(list,items,1,options),false);assert.deepEqual(rendered,[1,2]);assert.deepEqual(list.children,[first,second]);assert.equal(list.scrollTop,140);
 assert.equal(reconcileInboxList(list,items,2,options),true);assert.deepEqual(rendered,[1,2]);assert.deepEqual(list.children,[first,second]);assert.equal(focused,first);assert.equal(first.classList.contains('active'),false);assert.equal(second.classList.contains('active'),true);
 items[1].unread_count=2;assert.equal(reconcileInboxList(list,items,2,options),true);assert.deepEqual(rendered,[1,2,2]);assert.equal(list.children[0],first);assert.notEqual(list.children[1],second);assert.equal(list.scrollTop,140);
 const other=new InboxList();reconcileInboxList(other,items,2,options);assert.notEqual(other.children[0],first,'A new company-mounted list never reuses another list’s contact nodes');
});
test('priming server-rendered rows avoids another render and filters/reordering retain every matching conversation',()=>{
 const list=new InboxList(),items=[{id:1,name:'Ana',unread_count:0},{id:2,name:'Bia',unread_count:0},{id:3,name:'Caio',unread_count:0}];list.innerHTML=items.map(markup).join('');primeInboxList(list,items);const original=[...list.children];let renders=0;const options={emptyMarkup,renderRow:item=>{renders++;return markup(item);}};
 assert.equal(reconcileInboxList(list,items,null,options),false);assert.equal(renders,0);
 assert.equal(reconcileInboxList(list,[items[2],items[0],items[1]],null,options),true);assert.deepEqual(list.children,[original[2],original[0],original[1]]);assert.equal(renders,0);
 reconcileInboxList(list,[items[1]],null,options);assert.deepEqual(list.children,[original[1]]);assert.equal(original[0].parent,null);assert.equal(original[2].parent,null);
 reconcileInboxList(list,[],null,options);assert.equal(list.innerHTML,emptyMarkup);const writes=list.writes;assert.equal(reconcileInboxList(list,[],null,options),false);assert.equal(list.writes,writes);
 reconcileInboxList(list,items,null,options);assert.deepEqual(list.children.map(node=>Number(node.dataset.inboxRow)),[1,2,3]);assert.equal(renders,3);assert.equal(list.scrollTop,140);
});
test('relative-time and branding revisions refresh rows without discarding unchanged rendered content',()=>{
 const list=new InboxList(),item={id:1,name:'Ana',unread_count:0};let minute=0,renders=0;const options={emptyMarkup,revision:()=>minute,renderRow:value=>{renders++;return markup(value);}};
 reconcileInboxList(list,[item],null,options);const node=list.children[0];minute++;assert.equal(reconcileInboxList(list,[item],null,options),false);assert.equal(renders,2);assert.equal(list.children[0],node);
});
test('new contiguous rows use a single parse and insertion while existing rows and the load-more footer remain mounted',()=>{
 const list=new InboxList(),items=Array.from({length:500},(_,index)=>({id:index+1,name:'Pessoa '+index,unread_count:0}));let templates=0,inserts=0;
 const create=list.ownerDocument.createElement,insert=list.insertBefore.bind(list);list.ownerDocument.createElement=(...args)=>{templates++;return create(...args);};list.insertBefore=(node,cursor)=>{if(node.children)inserts++;return insert(node,cursor);};
 const options={emptyMarkup,renderRow:markup};reconcileInboxList(list,items,null,options);assert.equal(templates,1);assert.equal(inserts,1);const originals=[...list.children],footer=new InboxNode('footer');list.insertBefore(footer,null);
 const next=[{id:900,name:'Nova no início',unread_count:1},...items.slice(0,200),{id:901,name:'Nova no meio',unread_count:1},...items.slice(200),{id:902,name:'Nova no fim',unread_count:1}];reconcileInboxList(list,next,901,options);
 assert.deepEqual(list.children.slice(0,-1).map(node=>Number(node.dataset.inboxRow)),next.map(item=>item.id));assert.equal(list.children.at(-1),footer);for(const node of originals)assert.equal(list.children.find(row=>row.dataset.inboxRow===node.dataset.inboxRow),node);assert.equal(list.children[201].classList.contains('active'),true);assert.equal(templates,2,'All insertion ranges reuse one template per reconciliation');assert.equal(inserts,4);
});
