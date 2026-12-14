import test from 'node:test';
import assert from 'node:assert/strict';
import {bindInboxResize} from '../public/assets/inbox-resize.js';

function fixture(t){
 const previous=new Map(['innerWidth','localStorage','getComputedStyle','addEventListener','removeEventListener'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 const state={current:true,width:1200},writes=[],listeners=new Map(),values=new Map(),classes=new Set(),capture=new Set(),attributes=new Map();
 const handle={setAttribute:(key,value)=>attributes.set(key,value),getAttribute:key=>attributes.get(key),setPointerCapture:id=>capture.add(id),hasPointerCapture:id=>capture.has(id),releasePointerCapture(id){capture.delete(id);this.onlostpointercapture?.({pointerId:id});}};
 const root={isConnected:true,get clientWidth(){return state.width;},style:{setProperty:(key,value)=>values.set(key,value)},classList:{add:key=>classes.add(key),remove:key=>classes.delete(key)},getBoundingClientRect:()=>({left:20}),querySelector:selector=>selector==='.inbox-divider'?handle:selector==='.detail-column.open'?{getBoundingClientRect:()=>({width:300})}:null};
 const globals={innerWidth:1440,localStorage:{getItem:()=> '360',setItem:(key,value)=>writes.push({key,value})},getComputedStyle:()=>({position:'relative'}),addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:(name,fn)=>{if(listeners.get(name)===fn)listeners.delete(name);}};
 for(const [key,value]of Object.entries(globals))Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
 const binding=bindInboxResize({root,key:'tenant:1:inbox-width',isCurrent:()=>state.current});
 t.after(()=>{binding.destroy();for(const [key,descriptor]of previous)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];});
 const event=(pointerId=1,clientX=380)=>({pointerId,clientX,button:0,isPrimary:true,preventDefault(){}});
 return {state,root,handle,values,classes,writes,listeners,binding,event};
}

test('the inbox divider reflows columns live, respects readable neighbours and saves only final pointer coordinates once',t=>{
 const f=fixture(t);assert.equal(f.values.get('--inbox-list-width'),'360px');
 f.handle.onpointerdown(f.event());f.handle.onpointermove(f.event(1,1000));assert.equal(f.values.get('--inbox-list-width'),'572px');assert.deepEqual(f.writes,[]);
 f.handle.onpointerup(f.event(1,440));assert.equal(f.values.get('--inbox-list-width'),'420px');assert.deepEqual(f.writes,[{key:'tenant:1:inbox-width',value:'420'}]);assert.equal(f.classes.has('is-resizing'),false);
 f.handle.onlostpointercapture(f.event());assert.equal(f.writes.length,1);
});

test('cancellation and foreign pointers cannot save or disturb an active inbox resize',t=>{
 const f=fixture(t);f.handle.onpointerdown(f.event());f.handle.onpointermove(f.event(1,510));assert.equal(f.values.get('--inbox-list-width'),'490px');
 f.handle.onpointermove(f.event(2,600));f.handle.onpointercancel(f.event(2));assert.equal(f.values.get('--inbox-list-width'),'490px');assert.equal(f.classes.has('is-resizing'),true);
 f.handle.onpointercancel(f.event());assert.equal(f.values.get('--inbox-list-width'),'360px');assert.deepEqual(f.writes,[]);
 f.handle.onpointerdown(f.event());f.handle.onpointermove(f.event(1,540));f.handle.onkeydown({key:'Escape',preventDefault(){}});assert.equal(f.values.get('--inbox-list-width'),'360px');assert.deepEqual(f.writes,[]);
});

test('viewport changes, stale organization authority and disposal cancel the gesture without persisting it',t=>{
 const f=fixture(t);f.handle.onpointerdown(f.event());f.handle.onpointermove(f.event(1,500));f.listeners.get('resize')();assert.equal(f.values.get('--inbox-list-width'),'360px');assert.deepEqual(f.writes,[]);
 f.handle.onpointerdown(f.event());f.handle.onpointermove(f.event(1,500));f.state.current=false;f.handle.onpointerup(f.event(1,560));assert.equal(f.classes.has('is-resizing'),false);assert.deepEqual(f.writes,[]);
 f.state.current=true;f.handle.onpointerdown(f.event());f.binding.destroy();assert.equal(f.handle.onpointermove,null);assert.equal(f.listeners.size,0);assert.deepEqual(f.writes,[]);
});

test('keyboard resizing and reset preserve constraints and honor the current organization and narrow screens',t=>{
 const f=fixture(t);const key=key=>({key,preventDefault(){}});
 f.handle.onkeydown(key('End'));assert.equal(f.values.get('--inbox-list-width'),'572px');f.handle.onkeydown(key('Home'));assert.equal(f.values.get('--inbox-list-width'),'240px');f.handle.onkeydown(key('ArrowRight'));assert.equal(f.values.get('--inbox-list-width'),'264px');f.handle.ondblclick();assert.equal(f.values.get('--inbox-list-width'),'320px');assert.equal(f.writes.length,4);
 f.state.current=false;f.handle.onkeydown(key('End'));f.handle.ondblclick();assert.equal(f.writes.length,4);
 f.state.current=true;globalThis.innerWidth=700;f.handle.onkeydown(key('End'));f.handle.onpointerdown(f.event());assert.equal(f.classes.has('is-resizing'),false);assert.equal(f.writes.length,4);
});
