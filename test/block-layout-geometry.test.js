import test from 'node:test';
import assert from 'node:assert/strict';
import {blockColumns,blockGap,maxBlockY,blocksIntersect,resolveBlockLayout,reflowBlockLayout,resizeBlockRect} from '../public/assets/block-layout-geometry.js';

function validLayout(items){
 for(const item of items){for(const key of ['x','y','span','height'])assert.ok(Number.isInteger(item[key]),`${item.id}.${key} must be integral`);assert.ok(item.x>=0&&item.x+item.span<=blockColumns);assert.ok(item.y>=0&&item.y<=maxBlockY);assert.ok(item.span>=6&&item.span<=blockColumns);assert.ok(item.height>=100&&item.height<=1000);}
 for(let a=0;a<items.length;a++)for(let b=a+1;b<items.length;b++)assert.equal(blocksIntersect(items[a],items[b]),false,`${items[a].id} overlaps ${items[b].id}`);
}

test('collision resolution pushes a chain below its neighbours while preserving input order and unrelated blank space',()=>{
 const items=[{id:'first',x:0,y:0,span:30,height:100},{id:'second',x:0,y:0,span:30,height:100},{id:'third',x:0,y:0,span:30,height:100},{id:'right',x:30,y:0,span:30,height:100},{id:'blank-space',x:20,y:2000,span:20,height:200}],before=structuredClone(items);
 const result=resolveBlockLayout(items);validLayout(result);assert.deepEqual(result.map(item=>item.id),items.map(item=>item.id));assert.deepEqual(items,before);
 assert.deepEqual(result.slice(0,3).map(item=>item.y),[0,100+blockGap,2*(100+blockGap)]);assert.equal(result.find(item=>item.id==='right').y,0);assert.equal(result.find(item=>item.id==='blank-space').y,2000);
 assert.deepEqual(resolveBlockLayout(result),result);
});

test('the pinned block keeps its chosen coordinates and blank space, with only conflicting neighbours displaced',()=>{
 const items=[{id:'neighbour',x:10,y:800,span:20,height:180},{id:'fixed',x:45,y:0,span:15,height:100},{id:'pinned',x:10,y:800,span:20,height:240}];
 const result=resolveBlockLayout(items,{pinnedId:'pinned'});validLayout(result);
 assert.deepEqual(result.find(item=>item.id==='pinned'),items[2]);assert.equal(result.find(item=>item.id==='neighbour').y,800+240+blockGap);assert.deepEqual(result.find(item=>item.id==='fixed'),items[1]);
 assert.deepEqual(result.map(item=>item.id),['neighbour','fixed','pinned']);
});

test('explicit zero coordinates remain valid while auto-positioning fills an actual available top-row gap',()=>{
 const zero=resolveBlockLayout([{id:'far',x:30,y:1000,span:30,height:100},{id:'zero',x:0,y:0,span:30,height:100,autoPosition:false}]);validLayout(zero);assert.equal(zero[1].x,0);assert.equal(zero[1].y,0);
 const auto=resolveBlockLayout([{id:'left',x:0,y:0,span:30,height:100},{id:'auto',x:0,y:18000,span:30,height:100,autoPosition:true}]);validLayout(auto);assert.equal(auto[1].x,30);assert.equal(auto[1].y,0);
 const boundaries=resolveBlockLayout([{id:'too-large',x:100,y:99999,span:999,height:9999},{id:'negative',x:-50,y:-40,span:1,height:20},{id:'fraction',x:20.6,y:400.6,span:10.6,height:200.6}]);validLayout(boundaries);
 assert.deepEqual(boundaries[0],{id:'too-large',x:0,y:maxBlockY,span:blockColumns,height:1000});assert.deepEqual(boundaries[1],{id:'negative',x:0,y:0,span:6,height:100});assert.deepEqual(boundaries[2],{id:'fraction',x:21,y:401,span:11,height:201});
});

test('a collision at maximum Y falls back to free top space and a full canvas reports exhaustion instead of invalid positions',()=>{
 const items=[{id:'bottom',x:0,y:maxBlockY,span:60,height:1000},{id:'overflow',x:0,y:maxBlockY,span:60,height:100}];
 const result=resolveBlockLayout(items);validLayout(result);assert.equal(result[0].y,maxBlockY);assert.equal(result[1].y,0);
 const pinned=resolveBlockLayout(items,{pinnedId:'overflow'});validLayout(pinned);assert.equal(pinned[1].y,maxBlockY);assert.equal(pinned[0].y,0);
 assert.throws(()=>resolveBlockLayout(Array.from({length:21},(_,id)=>({id,x:0,y:0,span:60,height:1000,autoPosition:true}))),/Não há espaço/);
});

test('mixed saved layouts remain bounded and non-overlapping after collision resolution and a subsequent pinned move',()=>{
 const items=Array.from({length:32},(_,id)=>({id,x:(id*17)%65-3,y:(id*61)%700,span:6+(id*7)%36,height:100+(id*31)%400,autoPosition:id%5===0}));
 const result=resolveBlockLayout(items);validLayout(result);
 const changed=result.map(item=>item.id===17?{...item,x:12,y:200,autoPosition:false}:{...item,autoPosition:false}),moved=resolveBlockLayout(changed,{pinnedId:17});validLayout(moved);
 assert.equal(moved.find(item=>item.id===17).x,12);assert.equal(moved.find(item=>item.id===17).y,200);
});

test('all eight resize handles anchor the opposite edges and respect width, height and coordinate bounds',()=>{
 const directions=['n','ne','e','se','s','sw','w','nw'],rect={id:'tile',x:10,y:300,span:20,height:240,title:'Preserved title'},before=structuredClone(rect);
 for(const direction of directions){
  const result=resizeBlockRect(rect,direction,40,40,10);assert.equal(result.x,direction.includes('w')?14:10);assert.equal(result.y,direction.includes('n')?340:300);assert.equal(result.span,direction.includes('w')?16:direction.includes('e')?24:20);assert.equal(result.height,direction.includes('n')?200:direction.includes('s')?280:240);assert.equal(result.title,rect.title);assert.equal(result.autoPosition,false);
  for(const dx of [-999999,-40,0,40,999999])for(const dy of [-999999,-40,0,40,999999]){
   const sized=resizeBlockRect(rect,direction,dx,dy,10);validLayout([sized]);
   if(direction.includes('w'))assert.equal(sized.x+sized.span,rect.x+rect.span);else assert.equal(sized.x,rect.x);
   if(direction.includes('n'))assert.equal(sized.y+sized.height,rect.y+rect.height);else assert.equal(sized.y,rect.y);
   if(!/[we]/.test(direction))assert.equal(sized.span,rect.span);if(!/[ns]/.test(direction))assert.equal(sized.height,rect.height);
  }
 }
 assert.deepEqual(rect,before);
 const bottom={id:'bottom',x:0,y:maxBlockY,span:60,height:500};for(const direction of directions)validLayout([resizeBlockRect(bottom,direction,-999999,999999,10)]);
 const limits={minSpan:12,minHeight:160};assert.equal(resizeBlockRect(rect,'e',-99999,0,10,limits).span,12);assert.equal(resizeBlockRect(rect,'w',99999,0,10,limits).span,12);assert.equal(resizeBlockRect(rect,'s',0,-99999,10,limits).height,160);assert.equal(resizeBlockRect(rect,'n',0,99999,10,limits).height,160);
});

test('live dragging reuses the released slot instead of sending a neighbour off the current row',()=>{
 const start=[{id:'a',x:0,y:0,span:30,height:180},{id:'b',x:30,y:0,span:30,height:180},{id:'below',x:0,y:600,span:60,height:220}],before=structuredClone(start);
 const preview=reflowBlockLayout(start.map(item=>item.id==='a'?{...item,x:30}:item),{pinnedId:'a',origin:start[0]});validLayout(preview);
 assert.equal(preview.find(item=>item.id==='a').x,30);assert.equal(preview.find(item=>item.id==='b').x,0);assert.equal(preview.find(item=>item.id==='b').y,0);
 assert.deepEqual(preview.map(({id})=>id),start.map(({id})=>id));assert.equal(preview.find(item=>item.id==='below').y,600);assert.deepEqual(start,before);
 const returned=reflowBlockLayout(start,{pinnedId:'a',origin:start[0]});assert.deepEqual(returned.map(({x,y})=>({x,y})),start.map(({x,y})=>({x,y})));
});

test('resizing fills nearby row space and preserves every visible block without accumulating preview displacement',()=>{
 const start=[{id:'a',x:0,y:0,span:20,height:180},{id:'b',x:20,y:0,span:20,height:180},{id:'c',x:40,y:0,span:20,height:180},{id:'d',x:0,y:196,span:20,height:180}];
 for(const width of [25,40,50,60,35,20]){
  const result=reflowBlockLayout(start.map(item=>item.id==='a'?{...item,span:width}:item),{pinnedId:'a'});validLayout(result);
  assert.equal(result.length,start.length);assert.equal(result[0].span,width);assert.ok(Math.max(...result.map(item=>item.y))<=392,'Neighbours stay close to the adjusted row');
 }
 const restored=reflowBlockLayout(start,{pinnedId:'a'});assert.deepEqual(restored.map(({x,y})=>({x,y})),start.map(({x,y})=>({x,y})));
});

test('interactive layouts remain bounded and stable through mixed dense previews, and exhaustion never drops tiles',()=>{
 const start=resolveBlockLayout(Array.from({length:24},(_,id)=>({id,span:12+(id%3)*6,height:120+(id%4)*30,autoPosition:true})));
 for(let step=0;step<50;step++){
  const id=step%start.length,origin=start[id],preview=start.map(item=>item.id===id?{...item,x:step%25,y:step*13,span:Math.min(60-step%25,12+(step%4)*6)}:item);
  const result=reflowBlockLayout(preview,{pinnedId:id,origin});validLayout(result);assert.deepEqual(result.map(item=>item.id),start.map(item=>item.id));
 }
 const full=Array.from({length:40},(_,id)=>({id,x:id%2?30:0,y:Math.floor(id/2)*1016,span:30,height:1000}));
 assert.throws(()=>reflowBlockLayout(full.map(item=>item.id===0?{...item,span:60}:item),{pinnedId:0}),/Não há espaço/);
});
