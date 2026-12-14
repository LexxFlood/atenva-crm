export const blockColumns=60,blockGap=16,maxBlockY=20000;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
export function blocksIntersect(a,b,gap=blockGap){return a.x<b.x+b.span&&a.x+a.span>b.x&&a.y<b.y+b.height+gap&&a.y+a.height+gap>b.y;}
export function resolveBlockLayout(items,{pinnedId=null,gap=blockGap}={}){
 const placed=[],result=new Map(),ordered=[...items];
 if(pinnedId!==null)ordered.sort((a,b)=>Number(b.id===pinnedId)-Number(a.id===pinnedId));
 const firstSpace=item=>{
  const ys=[0,...placed.map(other=>other.y+other.height+gap)].filter(y=>y<=maxBlockY).sort((a,b)=>a-b);
  for(const y of ys){const xs=[0,...placed.map(other=>other.x+other.span)].filter(x=>x+item.span<=blockColumns).sort((a,b)=>a-b);for(const x of xs){const candidate={...item,x,y};if(!placed.some(other=>blocksIntersect(candidate,other,gap)))return candidate;}}
  throw new Error('Não há espaço para este bloco. Reduza o tamanho de outros blocos.');
 };
 for(const input of ordered){
  const span=clamp(Math.round(Number(input.span)||30),6,blockColumns),rawHeight=Number(input.height),naturalHeight=Math.max(100,Math.round(Number.isFinite(rawHeight)&&rawHeight>0?rawHeight:220)),height=input.autoHeight?naturalHeight:Math.min(1000,naturalHeight);
  let item={...input,span,height,x:clamp(Math.round(Number(input.x)||0),0,blockColumns-span),y:clamp(Math.round(Number(input.y)||0),0,maxBlockY)};
  if(input.autoPosition)item=firstSpace(item);
  else for(let attempts=0;attempts<=placed.length;attempts++){
   const collisions=placed.filter(other=>blocksIntersect(item,other,gap));if(!collisions.length)break;
   const y=Math.max(...collisions.map(other=>other.y+other.height+gap));if(y>maxBlockY){item=firstSpace(item);break;}item={...item,y};
  }
  placed.push(item);result.set(item.id,item);
 }
 return items.map(item=>result.get(item.id));
}
// Interactive previews reuse the space released by the moving tile before
// sending neighbours farther down the page. Unaffected saved positions stay put.
export function reflowBlockLayout(items,{pinnedId,origin=null,gap=blockGap}={}){
 const pinned=items.find(item=>item.id===pinnedId);if(!pinned)return resolveBlockLayout(items,{gap});
 const placed=[],result=new Map(),normalized=resolveBlockLayout([pinned],{gap})[0];
 placed.push(normalized);result.set(pinnedId,normalized);
 const fits=item=>!placed.some(other=>blocksIntersect(item,other,gap));
 for(const input of items){
  if(input.id===pinnedId)continue;
  let item=resolveBlockLayout([{...input,autoPosition:false}],{gap})[0];
  if(!fits(item)){
   const preferred=origin&&Number.isInteger(origin.x)&&Number.isInteger(origin.y)?{...item,x:clamp(origin.x,0,blockColumns-item.span),y:clamp(origin.y,0,maxBlockY)}:null;
   if(preferred&&fits(preferred))item=preferred;
   else{
    const xs=[item.x,0,...placed.flatMap(other=>[other.x,other.x+other.span])],ys=[item.y,0,...placed.map(other=>other.y+other.height+gap)];
    const candidates=[];
    for(const y of new Set(ys))for(const x of new Set(xs)){
     if(x<0||x+item.span>blockColumns||y<0||y>maxBlockY)continue;
     const candidate={...item,x,y};if(fits(candidate))candidates.push(candidate);
    }
    candidates.sort((a,b)=>Math.abs(a.y-item.y)-Math.abs(b.y-item.y)||Math.abs(a.x-item.x)-Math.abs(b.x-item.x)||a.y-b.y||a.x-b.x);
    if(!candidates.length)throw new Error('Não há espaço para este bloco. Reduza o tamanho de outros blocos.');
    item=candidates[0];
   }
  }
  placed.push(item);result.set(item.id,item);
 }
 return items.map(item=>result.get(item.id));
}
export function resizeBlockRect(rect,direction,dx,dy,unit,{minSpan=6,minHeight=100}={}){
 const right=rect.x+rect.span,bottom=rect.y+rect.height;let x=rect.x,y=rect.y,span=rect.span,height=clamp(rect.height,minHeight,1000);
 if(direction.includes('e'))span=clamp(Math.round(rect.span+dx/unit),minSpan,blockColumns-rect.x);
 if(direction.includes('w')){x=clamp(Math.round(rect.x+dx/unit),0,right-minSpan);span=right-x;}
 if(direction.includes('s'))height=clamp(Math.round(rect.height+dy),minHeight,1000);
 if(direction.includes('n')){y=clamp(Math.round(rect.y+dy),Math.max(0,bottom-1000),Math.min(maxBlockY,bottom-minHeight));height=bottom-y;}
 return {...rect,x,y,span,height,autoHeight:false,autoPosition:false};
}
