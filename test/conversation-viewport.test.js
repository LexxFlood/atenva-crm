import test from 'node:test';
import assert from 'node:assert/strict';
import {captureConversationPosition,restoreConversationPosition,createConversationViewportMemory,bindConversationViewport} from '../public/assets/conversation-viewport.js';

function fixture(){
 const button=new EventTarget();Object.assign(button,{style:{},setAttribute(){},remove(){this.removed=true;}});
 const scroll=new EventTarget();let top=150;
 Object.assign(scroll,{isConnected:true,clientHeight:200,scrollHeight:1000,ownerDocument:{createElement:()=>button},parentElement:{append(){},querySelector:()=>({offsetHeight:80})},getBoundingClientRect:()=>({top:0}),querySelectorAll:()=>scroll.nodes});
 Object.defineProperty(scroll,'scrollTop',{get:()=>top,set:value=>{top=Math.max(0,Math.min(value,scroll.scrollHeight-scroll.clientHeight));}});
 scroll.nodes=Array.from({length:10},(_,index)=>({dataset:{messageId:String(index+1)},offset:index*100,getBoundingClientRect(){return {top:this.offset-top,bottom:this.offset+100-top};}}));
 const memory=createConversationViewportMemory(),key='company:1:user:2:conversation:3';memory.set(key,captureConversationPosition(scroll));
 let current=true;const callbacks=[];
 const bind=options=>bindConversationViewport({scroll,key,memory,isCurrent:()=>current,schedule:fn=>{callbacks.push(fn);return callbacks.length;},cancel(){},...options});
 return {scroll,button,memory,key,bind,stale(){current=false;},flush(){callbacks.splice(0).forEach(fn=>fn());}};
}
test('a restored reading anchor survives content inserted above it while bottom-follow remains explicit',()=>{
 const f=fixture(),position=captureConversationPosition(f.scroll);assert.equal(position.anchorId,'2');assert.equal(position.offset,-50);assert.equal(position.atBottom,false);
 f.scroll.nodes.forEach(node=>node.offset+=250);f.scroll.scrollHeight+=250;restoreConversationPosition(f.scroll,position);assert.equal(f.scroll.scrollTop,400);assert.equal(captureConversationPosition(f.scroll).offset,-50);
 restoreConversationPosition(f.scroll,{atBottom:true});assert.equal(f.scroll.scrollTop,1050);
});
test('viewport memory is bounded and separates organizations, users and conversations',()=>{
 const memory=createConversationViewportMemory({limit:2});memory.set('company:1:user:1:chat:1',{top:10});memory.set('company:2:user:1:chat:1',{top:20});assert.equal(memory.get('company:1:user:2:chat:1'),undefined);memory.set('third',{top:30});assert.equal(memory.get('company:1:user:1:chat:1'),undefined);assert.equal(memory.get('company:2:user:1:chat:1').top,20);memory.clear();assert.equal(memory.get('third'),undefined);
});
test('new messages do not pull a reader down; the explicit jump clears the arrival count',()=>{
 const f=fixture(),binding=f.bind();assert.equal(f.scroll.scrollTop,150);f.scroll.scrollHeight+=200;binding.notify(2,{atBottom:false});assert.equal(f.scroll.scrollTop,150);assert.match(f.button.textContent,/2 novas mensagens/);assert.equal(f.button.hidden,false);f.button.dispatchEvent(new Event('click'));assert.equal(f.scroll.scrollTop,1000);assert.equal(f.button.hidden,true);binding.destroy();assert.equal(f.button.removed,true);
});
test('history autoload is single-flight, bounded and stops after the controller loses its scope',async()=>{
 const f=fixture();let loads=0,finish;const binding=f.bind({hasOlder:()=>true,loadOlder:()=>{loads++;return new Promise(resolve=>{finish=resolve;});}});
 f.scroll.scrollTop=40;f.scroll.dispatchEvent(new Event('scroll'));f.scroll.dispatchEvent(new Event('scroll'));await Promise.resolve();assert.equal(loads,1);finish();await new Promise(resolve=>setImmediate(resolve));
 for(let index=0;index<3;index++){f.scroll.dispatchEvent(new Event('scroll'));await Promise.resolve();finish();await new Promise(resolve=>setImmediate(resolve));}assert.equal(loads,3);
 f.stale();const top=f.scroll.scrollTop;binding.notify(3,{atBottom:true});f.scroll.dispatchEvent(new Event('scroll'));f.flush();assert.equal(f.scroll.scrollTop,top);assert.equal(loads,3);binding.destroy();
});
