const finite=(value,fallback)=>Number.isFinite(value)?value:fallback;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const dimensions=value=>({width:Math.max(1,finite(value?.width,280)),height:Math.max(1,finite(value?.height,220))});
const rectangle=node=>({...dimensions(node?.size),x:finite(node?.position?.x,0),y:finite(node?.position?.y,0)});
const center=rect=>({x:rect.x+rect.width/2,y:rect.y+rect.height/2});
const intersects=(a,b,gap=0)=>a.x<b.x+b.width+gap&&a.x+a.width+gap>b.x&&a.y<b.y+b.height+gap&&a.y+a.height+gap>b.y;
const boundsOf=rects=>{const x=Math.min(...rects.map(rect=>rect.x)),y=Math.min(...rects.map(rect=>rect.y));return{x,y,width:Math.max(...rects.map(rect=>rect.x+rect.width))-x,height:Math.max(...rects.map(rect=>rect.y+rect.height))-y};};
function viewOf({pan={},zoom=1,viewport={}}={}){
 const scale=Number.isFinite(zoom)&&zoom>0?zoom:1,width=Math.max(1,finite(viewport.width,800)),height=Math.max(1,finite(viewport.height,600)),offset={x:finite(pan.x,0),y:finite(pan.y,0)};
 return{pan:offset,zoom:scale,width,height,rect:{x:-offset.x/scale,y:-offset.y/scale,width:width/scale,height:height/scale}};
}

// Work in graph coordinates. The active node is useful only while visible;
// panning to an empty area must not make insertion jump back to an old node.
export function placeChatbotNode(nodes,{selectedId,pan,zoom,viewport,size}={}){
 const view=viewOf({pan,zoom,viewport}),newSize=dimensions(size),records=nodes.map(node=>({node,rect:rectangle(node)})),visible=records.filter(record=>intersects(record.rect,view.rect)),focus=center(view.rect);
 const distance=rect=>Math.hypot(center(rect).x-focus.x,center(rect).y-focus.y);
 const anchor=visible.find(record=>record.node.id===selectedId)||[...visible].sort((a,b)=>distance(a.rect)-distance(b.rect))[0]||null;
 const origin=anchor?.rect||{x:focus.x-newSize.width/2,y:focus.y-newSize.height/2,...newSize},originCenter=center(origin),candidates=[],seen=new Set(),gap=40;
 function add(x,y){
  if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>5000||y>5000)return;
  const key=x+':'+y;if(seen.has(key))return;seen.add(key);
  const rect={x,y,...newSize},point=center(rect),overflow=Math.max(0,view.rect.x-x)+Math.max(0,x+rect.width-view.rect.x-view.rect.width)+Math.max(0,view.rect.y-y)+Math.max(0,y+rect.height-view.rect.y-view.rect.height),pair=anchor?boundsOf([origin,rect]):rect;
  const fittingZoom=Math.min(Math.max(1,view.width-48)/pair.width,Math.max(1,view.height-48)/pair.height),floorPenalty=Math.max(0,Math.min(.15,view.zoom)-fittingZoom)*100000;
  candidates.push({position:{x,y},rect,score:Math.hypot(point.x-originCenter.x,point.y-originCenter.y)+overflow*2+floorPenalty,order:candidates.length});
 }
 if(!anchor)add(clamp(origin.x,0,5000),clamp(origin.y,0,5000));
 add(origin.x+origin.width+gap,origin.y);add(origin.x,origin.y+origin.height+gap);add(origin.x-newSize.width-gap,origin.y);add(origin.x,origin.y-newSize.height-gap);
 const stepX=Math.max(origin.width,newSize.width)+gap,stepY=Math.max(origin.height,newSize.height)+gap;
 for(let radius=1;radius<=20;radius++)for(let offset=-radius;offset<=radius;offset++){
  add(origin.x+radius*stepX,origin.y+offset*stepY);add(origin.x+offset*stepX,origin.y+radius*stepY);add(origin.x-radius*stepX,origin.y+offset*stepY);add(origin.x+offset*stepX,origin.y-radius*stepY);
 }
 candidates.sort((a,b)=>a.score-b.score||a.order-b.order);
 let candidate=candidates.find(item=>records.every(record=>!intersects(item.rect,record.rect,20)));
 if(!candidate){
  // Resized cards can leave narrow irregular gaps outside the regular grid.
  const xs=[0,...records.flatMap(({rect})=>[rect.x+rect.width+gap,rect.x-newSize.width-gap])],ys=[0,...records.flatMap(({rect})=>[rect.y+rect.height+gap,rect.y-newSize.height-gap])];
  for(const x of xs)for(const y of ys)add(x,y);
  candidates.sort((a,b)=>a.score-b.score||a.order-b.order);candidate=candidates.find(item=>records.every(record=>!intersects(item.rect,record.rect,20)));
 }
 if(!candidate)throw Error('Não há espaço livre para outro bloco. Mova ou reduza alguns blocos e tente novamente.');
 return{position:candidate.position,anchorId:anchor?.node.id??null};
}

// Reveal just the inserted card and its visible neighbour. Fitting every card
// would make a large flow unreadable each time another block is added.
export function revealChatbotNode(nodes,newId,{anchorId,pan,zoom,viewport}={}){
 const view=viewOf({pan,zoom,viewport}),node=nodes.find(item=>item.id===newId);if(!node)return{pan:{...view.pan},zoom:view.zoom};
 const fresh=rectangle(node),anchor=nodes.find(item=>item.id===anchorId&&item.id!==newId),pair=anchor?boundsOf([fresh,rectangle(anchor)]):fresh;
 const fits=(rect,padding=24)=>rect.x*view.zoom+view.pan.x>=padding&&rect.y*view.zoom+view.pan.y>=padding&&(rect.x+rect.width)*view.zoom+view.pan.x<=view.width-padding&&(rect.y+rect.height)*view.zoom+view.pan.y<=view.height-padding;
 if(fits(pair))return{pan:{...view.pan},zoom:view.zoom};
 const nextZoom=Math.min(view.zoom,Math.max(Math.min(.15,view.zoom),Math.min(Math.max(1,view.width-48)/pair.width,Math.max(1,view.height-48)/pair.height)));
 // At the minimum zoom, unusually large/distant pairs may not physically fit.
 // Prefer a fully visible new card over centering an impossible union.
 const target=pair.width*nextZoom<=view.width&&pair.height*nextZoom<=view.height?pair:fresh;
 const paddingX=Math.min(24,Math.max(0,(view.width-target.width*nextZoom)/2)),paddingY=Math.min(24,Math.max(0,(view.height-target.height*nextZoom)/2)),previousCenter=center(view.rect);
 const preferred=nextZoom===view.zoom?view.pan:{x:view.width/2-previousCenter.x*nextZoom,y:view.height/2-previousCenter.y*nextZoom};
 function axis(value,start,span,extent,padding){const min=padding-start*nextZoom,max=extent-padding-(start+span)*nextZoom;return min<=max?clamp(value,min,max):(extent-span*nextZoom)/2-start*nextZoom;}
 return{zoom:nextZoom,pan:{x:axis(preferred.x,target.x,target.width,view.width,paddingX),y:axis(preferred.y,target.y,target.height,view.height,paddingY)}};
}
