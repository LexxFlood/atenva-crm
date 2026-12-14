const greens=['#b6ed38','#7ac978','#55ae8e','#28795c','#205e45'];
export function funnelStageShape(index,count){
 const position=count>1?index/(count-1):0,width=100-position*28;
 return {width,mobileWidth:100-position*12,color:greens[Math.min(4,Math.round(position*4))],text:position<=.5?'#10271a':'#ffffff'};
}

export function funnelBarPercent(value,values){
 const quantity=number=>Number.isFinite(Number(number))?Math.max(0,Number(number)):0;
 const max=Math.max(0,...values.map(quantity));
 return max?quantity(value)/max*100:0;
}
