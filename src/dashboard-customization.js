import {all,get,run,asJson,now} from './db.js';
import {normalizeOverviewLayout} from '../public/assets/overview-layout-model.js';
import {responseTurnsCte} from './response-time.js';
// Report dates are civil days in São Paulo. All-day values already identify a
// civil day; only timestamps must be converted from their stored UTC instant.
export const reportDateSql=column=>`CASE WHEN length(${column})=10 THEN date(${column}) ELSE date(${column},'-3 hours') END`;
const reportDayFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'});
export function reportDateRange(url,{days=30,maxSpanDays=365}={}){
 const today=reportDayFormat.format(new Date());
 const valid=value=>/^\d{4}-\d{2}-\d{2}$/.test(value||'')&&Number.isFinite(Date.parse(value))&&new Date(`${value}T12:00:00Z`).toISOString().slice(0,10)===value;
 const end=url.searchParams.get('end')||today;
 if(!valid(end))throw Object.assign(new Error('Selecione um período válido.'),{statusCode:400});
 const fallback=new Date(`${end}T12:00:00Z`);fallback.setUTCDate(fallback.getUTCDate()-days+1);
 const start=url.searchParams.get('start')||fallback.toISOString().slice(0,10);
 if(!valid(start)||start>end||Date.parse(end)-Date.parse(start)>maxSpanDays*86400000)throw Object.assign(new Error('Selecione um período válido de até 12 meses.'),{statusCode:400});
 return {start,end};
}
const key=(company,user)=>`dashboard-layout:${company}:${user}`;
export function overviewLayout(company,user){return asJson(get('SELECT value FROM settings WHERE key=?',[key(company,user)])?.value,{});}
export function saveOverviewLayout(company,user,value){
 let layout;try{layout=normalizeOverviewLayout(value);}catch(error){throw Object.assign(error,{statusCode:400});}
 run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[key(company,user),JSON.stringify(layout),now()]);return layout;
}
export function responseTrend(company,range){
 const {start,end}=range,valid=date=>/^\d{4}-\d{2}-\d{2}$/.test(date||'')&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date;
 if(!valid(start)||!valid(end)||start>end||Date.parse(end)-Date.parse(start)>365*86400000)throw Object.assign(new Error('Selecione um período válido de até 366 dias.'),{statusCode:400});
 // Only the period plus one boundary message on either side is needed per
 // active conversation. The predecessor preserves a wait that began earlier;
 // the successor lets a later answer complete a turn without scanning future history.
 const days=all(`WITH RECURSIVE dates(day) AS (SELECT date(:start) UNION ALL SELECT date(day,'+1 day') FROM dates WHERE day<date(:end)),
 ${responseTurnsCte({numberTurns:false})}, daily AS (
  SELECT day,AVG(seconds)/60.0 AS minutes,COUNT(*) AS responses FROM response_turns
  WHERE day BETWEEN :start AND :end AND replied_at IS NOT NULL GROUP BY day
 ) SELECT dates.day,daily.minutes,COALESCE(daily.responses,0) AS responses FROM dates LEFT JOIN daily USING(day) ORDER BY dates.day`,{start,end,companyId:company});
 const responses=days.reduce((sum,item)=>sum+item.responses,0),minutes=responses?days.reduce((sum,item)=>sum+(item.minutes||0)*item.responses,0)/responses:null;
 return {range,days,responses,minutes};
}
