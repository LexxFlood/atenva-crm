import test from 'node:test';
import assert from 'node:assert/strict';
import {placeChatbotNode,revealChatbotNode} from '../public/assets/chatbot-layout.js';

const node=(id,x,y,width=280,height=220)=>({id,position:{x,y},size:{width,height}});
const overlaps=(a,b)=>a.position.x<b.position.x+b.size.width&&a.position.x+a.size.width>b.position.x&&a.position.y<b.position.y+b.size.height&&a.position.y+a.size.height>b.position.y;
function visible(item,{pan,zoom},viewport,padding=23.99){
 assert.ok(item.position.x*zoom+pan.x>=padding,`${item.id} left edge`);assert.ok(item.position.y*zoom+pan.y>=padding,`${item.id} top edge`);
 assert.ok((item.position.x+item.size.width)*zoom+pan.x<=viewport.width-padding,`${item.id} right edge`);assert.ok((item.position.y+item.size.height)*zoom+pan.y<=viewport.height-padding,`${item.id} bottom edge`);
}

test('insertion uses the selected visible card, avoids occupied neighbours and preserves the three-card context',()=>{
 const original=[node('start',60,130),node('message',390,130),node('end',720,130)],before=structuredClone(original),viewport={width:1100,height:620},view={pan:{x:-20,y:0},zoom:1,viewport};
 const placed=placeChatbotNode(original,{...view,selectedId:'message',size:{width:280,height:320}}),fresh=node('new',placed.position.x,placed.position.y,280,320);
 assert.equal(placed.anchorId,'message');assert.ok(original.every(item=>!overlaps(item,fresh)));assert.ok(Math.hypot(fresh.position.x-390,fresh.position.y-130)<650);
 const next=revealChatbotNode([...original,fresh],fresh.id,{...view,anchorId:placed.anchorId});
 for(const item of [...original,fresh])visible(item,next,viewport);
 assert.deepEqual(original,before);assert.ok(next.zoom<=view.zoom);
});

test('adding after panning and zooming is based on the visible graph region and an offscreen selection cannot pull the view away',()=>{
 const records=[node('old',20,20),node('visible',1900,1400)],viewport={width:720,height:520},view={pan:{x:-1120,y:-820},zoom:.7,viewport};
 const result=placeChatbotNode(records,{...view,selectedId:'old',size:{width:280,height:380}}),fresh=node('new',result.position.x,result.position.y,280,380);
 assert.equal(result.anchorId,'visible');assert.ok(records.every(item=>!overlaps(item,fresh)));assert.ok(Math.hypot(fresh.position.x-1900,fresh.position.y-1400)<650);
 const next=revealChatbotNode([...records,fresh],'new',{...view,anchorId:result.anchorId});for(const item of [records[1],fresh])visible(item,next,viewport);
});

test('inserting into a panned empty viewport remains there instead of jumping back to offscreen nodes',()=>{
 const records=[node('offscreen',10,10)],viewport={width:640,height:520},view={pan:{x:-2200,y:-1700},zoom:1,viewport};
 const result=placeChatbotNode(records,{...view,selectedId:'offscreen',size:{width:280,height:320}}),fresh=node('new',result.position.x,result.position.y,280,320);
 assert.equal(result.anchorId,null);assert.ok(fresh.position.x>=2200&&fresh.position.y>=1700);
 assert.deepEqual(revealChatbotNode([...records,fresh],'new',{...view,anchorId:null}),{pan:view.pan,zoom:1});
});

test('reveal preserves an already useful viewport and otherwise makes the smallest required pan without zooming in',()=>{
 const viewport={width:900,height:600},pan={x:20,y:40},zoom=.8,records=[node('anchor',40,50),node('new',370,50)];
 assert.deepEqual(revealChatbotNode(records,'new',{anchorId:'anchor',pan,zoom,viewport}),{pan,zoom});
 const shifted={pan:{x:-50,y:40},zoom,viewport},next=revealChatbotNode(records,'new',{...shifted,anchorId:'anchor'});
 assert.equal(next.zoom,zoom);assert.equal(next.pan.x,24-records[0].position.x*zoom);assert.equal(next.pan.y,shifted.pan.y);
 for(const item of records)visible(item,next,viewport);
});

test('narrow viewports and resized cards keep the inserted node and its anchor visible at the existing zoom floor',()=>{
 for(const viewport of [{width:320,height:480},{width:390,height:520},{width:1100,height:700}]){
  const records=[node('anchor',100,100,1000,1600)],view={pan:{x:-10,y:4},zoom:.25,viewport};
  const placed=placeChatbotNode(records,{...view,selectedId:'anchor',size:{width:280,height:420}}),fresh=node('new',placed.position.x,placed.position.y,280,420),next=revealChatbotNode([...records,fresh],'new',{...view,anchorId:placed.anchorId});
  assert.equal(placed.anchorId,'anchor');assert.ok(!overlaps(records[0],fresh));assert.ok(next.zoom>=.15&&next.zoom<=view.zoom);
  for(const item of [...records,fresh])visible(item,next,viewport);
 }
});

test('repeated additions in a dense flow remain distinct, bounded and connected to a visible neighbour without mutating earlier cards',()=>{
 const nodes=Array.from({length:25},(_,index)=>node('existing-'+index,(index%5)*340,Math.floor(index/5)*300)),viewport={width:700,height:520};let view={pan:{x:-200,y:-100},zoom:.6,viewport},selected='existing-6';
 const before=structuredClone(nodes);
 for(let index=0;index<10;index++){
  const result=placeChatbotNode(nodes,{...view,selectedId:selected,size:{width:280,height:340}}),fresh=node('added-'+index,result.position.x,result.position.y,280,340);
  assert.ok(nodes.every(item=>!overlaps(item,fresh)));assert.ok(fresh.position.x>=0&&fresh.position.x<=5000&&fresh.position.y>=0&&fresh.position.y<=5000);
  nodes.push(fresh);view={...revealChatbotNode(nodes,fresh.id,{...view,anchorId:result.anchorId}),viewport};visible(fresh,view,viewport);
  if(result.anchorId)visible(nodes.find(item=>item.id===result.anchorId),view,viewport);selected=fresh.id;
 }
 assert.deepEqual(nodes.slice(0,25),before);
});

test('an impossible minimum-zoom union still prioritizes a visible new card and never changes the source graph',()=>{
 const nodes=[node('anchor',0,0,1000,1600),node('new',4900,4900,280,420)],before=structuredClone(nodes),viewport={width:320,height:480};
 const view=revealChatbotNode(nodes,'new',{anchorId:'anchor',pan:{x:0,y:0},zoom:.15,viewport});
 assert.equal(view.zoom,.15);visible(nodes[1],view,viewport);assert.deepEqual(nodes,before);
});
