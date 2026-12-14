import test from 'node:test';
import assert from 'node:assert/strict';
import {bindChatMedia} from '../public/assets/chat-media.js';
import {createChatImageCache} from '../public/assets/chat-image-cache.js';

test('a cached image mounts immediately while visible downloads are occupied and stays scoped', async t => {
 const callbacks={};
 const makeElement=()=>({
  children:[],dataset:{},isConnected:false,nodeType:1,
  classList:{add(){}},setAttribute(){},removeAttribute(){},addEventListener(){},
  append(...children){this.children.push(...children);},replaceChildren(...children){this.children=children;},
  matches(selector){return selector==='[data-chat-media]'&&Boolean(this.dataset.chatMedia);},
  querySelector(){return null;},querySelectorAll(){return [];},
  getBoundingClientRect(){return {top:20,bottom:80};}
 });
 const imageNode=id=>Object.assign(makeElement(),{dataset:{chatMedia:String(id),mediaType:'image',mediaId:'asset-'+id}});
 const images=Array.from({length:4},(_,i)=>imageNode(i+1));
 const scroll=Object.assign(makeElement(),{scrollHeight:100,clientHeight:100,scrollTop:0,removeEventListener(){}});
 const root=Object.assign(makeElement(),{
  querySelector:selector=>selector==='#message-scroll'?scroll:null,
  querySelectorAll:selector=>selector==='[data-chat-media]'?images:[],
  contains:node=>images.includes(node),removeEventListener(){}
 });
 const replacement={
  document:{createElement:()=>makeElement()},
  IntersectionObserver:class {observe(){} disconnect(){}},
  MutationObserver:class {constructor(callback){callbacks.mutate=callback;} observe(){} disconnect(){}}
 };
 for(const [key,value] of Object.entries(replacement)){
  const before=globalThis[key];globalThis[key]=value;
  t.after(()=>{if(before===undefined)delete globalThis[key];else globalThis[key]=before;});
 }
 const cache=createChatImageCache();
 const mediaUrl=(conversation,id)=>`/chat/${conversation}/${id}`;
 const preview=Object.assign(makeElement(),{complete:true,naturalWidth:100,naturalHeight:100});
 const otherScope=Object.assign(makeElement(),{complete:true,naturalWidth:100,naturalHeight:100});
 cache.put(JSON.stringify(['company-a',mediaUrl(7,5),'asset-5']),preview);
 cache.put(JSON.stringify(['company-b',mediaUrl(7,6),'asset-6']),otherScope);
 const stop=bindChatMedia({root,scope:'company-a',conversationId:7,mediaUrl,imagePreviews:cache,isCurrent:()=>true});
 t.after(stop);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(images.filter(node=>node.children[0]?.children[0]?.src).length,4);
 const cached=imageNode(5),isolated=imageNode(6);
 images.push(cached,isolated);
 callbacks.mutate([{addedNodes:[cached,isolated]}]);
 assert.equal(cached.children[0]?.children[0],preview);
 assert.equal(isolated.children.length,0);
});
