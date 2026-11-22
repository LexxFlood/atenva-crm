const dayMilliseconds=86400000;
const localDate=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'});
export const overviewReportPeriods=[['week','Esta semana'],['month','Este mês'],['last30','Últimos 30 dias'],['year','Este ano'],['custom','Selecionar período']];
export const insightReportPeriods=[['today','Hoje'],['week','Esta semana'],['last7','Últimos 7 dias'],['last15','Últimos 15 dias'],['last30','Últimos 30 dias'],['month','Este mês'],['previous_month','Mês passado'],['year','Este ano'],['previous_year','Ano passado'],['custom','Selecionar período']];
const iso=value=>value.toISOString().slice(0,10);
const calendarDate=(year,month,day)=>new Date(Date.UTC(year,month,day,12));
export function reportPresetRange(preset,now=new Date()){
 if(preset==='custom')return null;
 const parts=Object.fromEntries(localDate.formatToParts(now).map(part=>[part.type,part.value]));
 const year=Number(parts.year),month=Number(parts.month)-1,day=Number(parts.day),today=calendarDate(year,month,day);
 let start=new Date(today),end=new Date(today);
 if(preset==='today')return {start:iso(start),end:iso(end)};
 if(preset==='week'){start.setUTCDate(day-((today.getUTCDay()+6)%7));end=new Date(start);end.setUTCDate(start.getUTCDate()+6);}
 else if(['last7','last15','last30'].includes(preset))start.setUTCDate(day-Number(preset.slice(4))+1);
 else if(preset==='month'||preset==='previous_month'){const target=month-(preset==='previous_month'?1:0);start=calendarDate(year,target,1);end=calendarDate(year,target+1,0);}
 else if(preset==='year'||preset==='previous_year'){const target=year-(preset==='previous_year'?1:0);start=calendarDate(target,0,1);end=calendarDate(target,11,31);}
 else return null;
 return {start:iso(start),end:iso(end)};
}
export function selectedReportPeriod(range,choices,preferred='',now=new Date()){
 const matches=key=>{const value=reportPresetRange(key,now);return value&&value.start===range?.start&&value.end===range?.end;};
 if(choices.some(([key])=>key===preferred)&&(preferred==='custom'||matches(preferred)))return preferred;
 return choices.find(([key])=>matches(key))?.[0]||'custom';
}
export function validReportRange(start,end){
 const valid=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T12:00:00Z'))&&iso(new Date(value+'T12:00:00Z'))===value;
 return valid(start)&&valid(end)&&start<=end&&(Date.parse(end)-Date.parse(start))/dayMilliseconds<=365;
}
