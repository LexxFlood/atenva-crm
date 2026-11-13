export function pipelinePeriod(preset,now=new Date()){
 const end=new Date(now),start=new Date(now),day=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
 if(preset==='all'||preset==='custom')return null;
 if(preset==='week')start.setDate(start.getDate()-((start.getDay()+6)%7));if(preset==='month')start.setDate(1);if(preset==='30')start.setDate(start.getDate()-29);if(preset==='yesterday'){start.setDate(start.getDate()-1);end.setDate(end.getDate()-1);}return {start:day(start),end:day(end)};
}
