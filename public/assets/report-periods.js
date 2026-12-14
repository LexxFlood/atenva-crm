const dayMilliseconds=86400000;
const localDate=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'});
// Keep date filters consistent; day/week/month calendar navigation is separate.
export const reportPeriods=[['today','Hoje'],['yesterday','Ontem'],['tomorrow','Amanhã'],['week','Esta semana'],['last7','Últimos 7 dias'],['last15','Últimos 15 dias'],['last30','Últimos 30 dias'],['month','Este mês'],['year','Este ano'],['custom','Selecionar período']];
export const overviewReportPeriods=reportPeriods;
export const insightReportPeriods=reportPeriods;
const aliases={'7':'last7','15':'last15','30':'last30',this_week:'week',this_month:'month',this_year:'year'};
export const canonicalReportPeriod=key=>aliases[key]||key;
const iso=value=>value.toISOString().slice(0,10);
const calendarDate=(year,month,day)=>new Date(Date.UTC(year,month,day,12));
export function reportPresetRange(value,now=new Date()){
 const preset=canonicalReportPeriod(value);
 if(preset==='custom'||preset==='all')return null;
 const parts=Object.fromEntries(localDate.formatToParts(now).map(part=>[part.type,part.value]));
 const year=Number(parts.year),month=Number(parts.month)-1,day=Number(parts.day),today=calendarDate(year,month,day);
 let start=new Date(today),end=new Date(today);
 if(preset==='yesterday'||preset==='tomorrow'){start.setUTCDate(day+(preset==='yesterday'?-1:1));end=new Date(start);}
 else if(preset==='today'){}
 else if(preset==='week'||preset==='next_week'){start.setUTCDate(day-((today.getUTCDay()+6)%7)+(preset==='next_week'?7:0));end=new Date(start);end.setUTCDate(start.getUTCDate()+6);}
 else if(['last7','last15','last30'].includes(preset))start.setUTCDate(day-Number(preset.slice(4))+1);
 // Legacy presets remain resolvable while saved preferences migrate to explicit dates.
 else if(['month','previous_month','next_month'].includes(preset)){const target=month+(preset==='previous_month'?-1:preset==='next_month'?1:0);start=calendarDate(year,target,1);end=calendarDate(year,target+1,0);}
 else if(['year','previous_year','next_year'].includes(preset)){const target=year+(preset==='previous_year'?-1:preset==='next_year'?1:0);start=calendarDate(target,0,1);end=calendarDate(target,11,31);}
 else return null;
 return {start:iso(start),end:iso(end)};
}
export function selectedReportPeriod(range,choices=reportPeriods,preferred='',now=new Date()){
 preferred=canonicalReportPeriod(preferred);
 const matches=key=>{const value=reportPresetRange(key,now);return value&&value.start===range?.start&&value.end===range?.end;};
 if(choices.some(([key])=>key==='all')&&!range?.start&&!range?.end)return 'all';
 if(choices.some(([key])=>key===preferred)&&(preferred==='custom'||matches(preferred)))return preferred;
 return choices.find(([key])=>matches(key))?.[0]||'custom';
}
export function validCalendarDay(value){return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T12:00:00Z'))&&iso(new Date(value+'T12:00:00Z'))===value;}
export function validReportRange(start,end){return validCalendarDay(start)&&validCalendarDay(end)&&start<=end&&(Date.parse(end)-Date.parse(start))/dayMilliseconds<=365;}
export function normalizeReportFilter(value={}, {defaultPreset='last30',allowAll=false,now=new Date()}={}){
 const input=value&&typeof value==='object'&&!Array.isArray(value)?value:{},preferred=canonicalReportPeriod(input.period||input.preset||'');
 if(validReportRange(input.start,input.end))return {...input,start:input.start,end:input.end,period:selectedReportPeriod(input,reportPeriods,preferred,now)};
 if(allowAll&&(preferred==='all'||(!preferred&&defaultPreset==='all')))return {...input,period:'all',start:'',end:''};
 const range=reportPresetRange(preferred,now)||reportPresetRange(defaultPreset,now)||reportPresetRange('last30',now);
 return {...input,...range,period:reportPeriods.some(([key])=>key===preferred)&&preferred!=='custom'?preferred:preferred&&reportPresetRange(preferred,now)?'custom':defaultPreset};
}
export function reportPeriodOptions(range,{preferred='',allowAll=false,allLabel='Todo o período',now=new Date()}={}){
 const choices=allowAll?[['all',allLabel],...reportPeriods]:reportPeriods,current=selectedReportPeriod(range,choices,preferred,now);
 return choices.map(([key,label])=>'<option value="'+key+'" '+(current===key?'selected':'')+'>'+label+'</option>').join('');
}
export function bindReportPeriodFields(form,{select='period',start='start',end='end',onChange}={}){
 const period=form?.elements.namedItem(select),from=form?.elements.namedItem(start),until=form?.elements.namedItem(end);if(!period||!from||!until)return;
 period.addEventListener('change',()=>{const range=reportPresetRange(period.value);from.setCustomValidity('');until.setCustomValidity('');if(period.value==='all'){from.value='';until.value='';}else if(range){from.value=range.start;until.value=range.end;}else{from.focus();return;}onChange?.(period.value);});
 for(const field of [from,until])field.addEventListener('input',()=>{period.value='custom';field.setCustomValidity('');});
}
