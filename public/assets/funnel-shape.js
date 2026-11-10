const greens=['#b6ed38','#7ac978','#55ae8e','#28795c','#205e45'];
export function funnelStageShape(index,count){
 const position=count>1?index/(count-1):0,width=100-position*46;
 return {width,mobileWidth:100-position*16,color:greens[Math.min(4,Math.round(position*4))],text:position<=.5?'#10271a':'#ffffff'};
}
