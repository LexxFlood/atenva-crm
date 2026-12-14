import test from 'node:test';
import assert from 'node:assert/strict';
import {createLiveOrderPreview,bindLiveOrderGestures} from '../public/assets/live-order-preview.js';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const classes=()=>{const values=new Set();return{add:(...names)=>names.forEach(name=>values.add(name)),remove:(...names)=>names.forEach(name=>values.delete(name)),contains:name=>values.has(name)};};
function fixture(){
 const listeners=new Map(),documentListeners=new Map();let hit=null,current=true,focused=null;
 const doc={elementFromPoint:()=>hit,addEventListener:(name,listener)=>documentListeners.set(name,listener),removeEventListener:(name,listener)=>{if(documentListeners.get(name)===listener)documentListeners.delete(name);}};
 const parents=[0,1].map(()=>({children:[],classList:classes(),contains(node){return node===this||this.children.includes(node)||this.children.some(row=>row.handle===node);},append(node){this.children=this.children.filter(item=>item!==node);this.children.push(node);},insertBefore(node,before){this.children=this.children.filter(item=>item!==node);const at=this.children.indexOf(before);this.children.splice(at<0?this.children.length:at,0,node);}}));
 const nodes=['a','b','c','foreign'].map((id,index)=>{const parent=parents[index===3?1:0],row={dataset:{id},parentElement:parent,ownerDocument:doc,classList:classes(),value:'unsaved '+id,style:{},isConnected:true,closest:selector=>selector==='[data-item]'?row:null,get nextSibling(){return parent.children[parent.children.indexOf(row)+1]||null;},getBoundingClientRect(){return{left:0,top:parent.children.indexOf(row)*50,width:100,height:50};}};row.handle={closest:selector=>selector==='[data-handle]'?row.handle:selector==='[data-item]'?row:null,focus:()=>focused=id};parent.children.push(row);return row;});
 const root={ownerDocument:doc,isConnected:true,querySelectorAll:()=>parents.flatMap(parent=>parent.children),contains:node=>nodes.includes(node),addEventListener:(name,listener)=>listeners.set(name,listener),removeEventListener:(name,listener)=>{if(listeners.get(name)===listener)listeners.delete(name);}};
 const event=(target,extra={})=>({target,button:0,preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;},...extra});
 const dispatch=(name,target,extra={})=>{const e=event(target,extra);listeners.get(name)?.(e);return e;};
 const pointer=(name,target,extra={})=>{const e=event(target,{pointerId:9,pointerType:'touch',clientX:20,clientY:20,...extra});(name==='pointerdown'?listeners:documentListeners).get(name)?.(e);return e;};
 return{root,doc,nodes,parents,dispatch,pointer,order:()=>parents[0].children.map(row=>row.dataset.id),hit:value=>hit=value,current:()=>current,stale:()=>current=false,focused:()=>focused,listeners,documentListeners};
}
const options=f=>({rows:()=>f.root.querySelectorAll(),key:row=>row.dataset.id,isCurrent:f.current});
const transfer=()=>({setData(){},effectAllowed:'',dropEffect:''});

test('live preview reflows the original nodes, preserves values and restores cancellation without hiding siblings',()=>{
 const f=fixture(),preview=createLiveOrderPreview(options(f));assert.equal(preview.begin('a'),true);preview.move('c');assert.deepEqual(f.order(),['b','c','a']);assert.deepEqual(preview.keys(),['b','c','a']);
 for(const row of f.nodes){assert.equal(row.value,'unsaved '+row.dataset.id);assert.equal(row.style.display,undefined);assert.equal(row.style.visibility,undefined);}
 preview.move('c');assert.deepEqual(f.order(),['b','c','a'],'repeated hover is stable');preview.cancel();assert.deepEqual(f.order(),['a','b','c']);assert.equal(f.nodes[0].classList.contains('live-order-moving'),false);
});

test('a committed preview exposes exact keys and rollback cannot overwrite a refreshed renderer',()=>{
 const f=fixture(),preview=createLiveOrderPreview(options(f));preview.begin('c');preview.move('a');const committed=preview.finish();assert.equal(committed.changed,true);assert.deepEqual(committed.keys,['c','a','b']);assert.equal(preview.active(),false);preview.restore(committed);assert.deepEqual(f.order(),['a','b','c']);
 preview.begin('a');preview.move('c');const stale=preview.finish();f.parents[0].children=f.parents[0].children.map(node=>({...node}));preview.restore(stale);assert.deepEqual(f.order(),['b','c','a'],'new nodes retain their render order');
});

test('native mouse drag survives browser pointercancel and persists only once at valid drop',async()=>{
 const f=fixture(),saved=[],controller=bindLiveOrderGestures(f.root,{itemSelector:'[data-item]',handleSelector:'[data-handle]',key:row=>row.dataset.id,isCurrent:f.current,onCommit:keys=>saved.push(keys)});
 f.dispatch('dragstart',f.nodes[0].handle,{dataTransfer:transfer()});f.pointer('pointercancel',f.nodes[0].handle,{pointerType:'mouse'});f.dispatch('dragover',f.nodes[2],{dataTransfer:transfer()});assert.deepEqual(f.order(),['b','c','a']);assert.deepEqual(saved,[]);
 f.dispatch('drop',f.nodes[2],{dataTransfer:transfer()});f.dispatch('dragend',f.nodes[0]);await tick();assert.deepEqual(saved,[['b','c','a']]);controller.destroy();assert.equal(f.documentListeners.size,0);
});

test('outside/native cancellation and cross-group drop restore the original list without persisting',()=>{
 for(const kind of ['outside','foreign','escape']){const f=fixture(),saved=[],controller=bindLiveOrderGestures(f.root,{itemSelector:'[data-item]',handleSelector:'[data-handle]',key:row=>row.dataset.id,onCommit:keys=>saved.push(keys)});f.dispatch('dragstart',f.nodes[0].handle,{dataTransfer:transfer()});f.dispatch('dragover',f.nodes[2],{dataTransfer:transfer()});if(kind==='foreign')f.dispatch('drop',f.nodes[3],{dataTransfer:transfer()});else if(kind==='escape')f.dispatch('keydown',f.nodes[0].handle,{key:'Escape'});else f.dispatch('dragend',f.nodes[0]);assert.deepEqual(saved,[],kind);assert.deepEqual(f.order(),['a','b','c'],kind);assert.equal(f.parents[1].children[0],f.nodes[3]);controller.destroy();}
});

test('touch reflows live and the final hit test rejects an outside release without another move',async()=>{
 const f=fixture(),saved=[],controller=bindLiveOrderGestures(f.root,{itemSelector:'[data-item]',handleSelector:'[data-handle]',key:row=>row.dataset.id,onCommit:keys=>saved.push(keys)});
 f.pointer('pointerdown',f.nodes[0].handle);f.hit(f.nodes[2]);f.pointer('pointermove',f.nodes[0].handle,{clientY:140});assert.deepEqual(f.order(),['b','c','a']);f.hit(null);f.pointer('pointerup',f.nodes[0].handle,{clientY:400});assert.deepEqual(saved,[]);assert.deepEqual(f.order(),['a','b','c']);
 f.pointer('pointerdown',f.nodes[0].handle);f.hit(f.nodes[2]);f.pointer('pointermove',f.nodes[0].handle,{clientY:140});f.hit(f.nodes[0]);f.pointer('pointerup',f.nodes[0].handle,{clientY:140});await tick();assert.deepEqual(saved,[['b','c','a']]);controller.destroy();
});

test('keyboard persists one order, a rejected save rolls back, and stale scope cannot commit',async()=>{
 const f=fixture(),saved=[],controller=bindLiveOrderGestures(f.root,{itemSelector:'[data-item]',handleSelector:'[data-handle]',key:row=>row.dataset.id,isCurrent:f.current,onCommit:keys=>{saved.push(keys);return false;}});
 f.dispatch('keydown',f.nodes[0].handle,{key:'End'});assert.deepEqual(f.order(),['b','c','a']);await tick();assert.deepEqual(f.order(),['a','b','c']);assert.equal(f.focused(),'a');assert.deepEqual(saved,[['b','c','a']]);
 f.dispatch('dragstart',f.nodes[0].handle,{dataTransfer:transfer()});f.dispatch('dragover',f.nodes[2],{dataTransfer:transfer()});f.stale();f.dispatch('drop',f.nodes[2],{dataTransfer:transfer()});assert.equal(saved.length,1);assert.deepEqual(f.order(),['a','b','c']);controller.destroy();
});

test('hovering across the same neighbor midpoint can reverse an in-progress order',()=>{
 const f=fixture(),preview=createLiveOrderPreview(options(f));preview.begin('a');preview.moveAt('b',{clientY:99});assert.deepEqual(f.order(),['b','a','c']);preview.moveAt('b',{clientY:1});assert.deepEqual(f.order(),['a','b','c']);assert.equal(preview.finish().changed,false);
});

test('dropping in a valid list gap retains the live position and commits exactly once',async()=>{
 const f=fixture(),saved=[],controller=bindLiveOrderGestures(f.root,{itemSelector:'[data-item]',handleSelector:'[data-handle]',key:row=>row.dataset.id,onCommit:keys=>saved.push(keys)});f.dispatch('dragstart',f.nodes[0].handle,{dataTransfer:transfer()});f.dispatch('dragover',f.nodes[2],{dataTransfer:transfer()});const over=f.dispatch('dragover',f.parents[0],{dataTransfer:transfer()});assert.equal(over.prevented,true);f.dispatch('drop',f.parents[0],{dataTransfer:transfer()});f.dispatch('dragend',f.nodes[0]);await tick();assert.deepEqual(saved,[['b','c','a']]);controller.destroy();
});
