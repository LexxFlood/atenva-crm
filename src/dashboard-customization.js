import {all,get,run,asJson,now} from './db.js';
import {normalizeOverviewLayout} from '../public/assets/overview-layout-model.js';
const key=(company,user)=>`dashboard-layout:${company}:${user}`;
export function overviewLayout(company,user){return asJson(get('SELECT value FROM settings WHERE key=?',[key(company,user)])?.value,{});}
export function saveOverviewLayout(company,user,value){
 let layout;try{layout=normalizeOverviewLayout(value);}catch(error){throw Object.assign(error,{statusCode:400});}
 run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[key(company,user),JSON.stringify(layout),now()]);return layout;
}
export function responseTrend(company,range){
 const {start,end}=range,valid=date=>/^\d{4}-\d{2}-\d{2}$/.test(date||'')&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date;
 if(!valid(start)||!valid(end)||start>end||Date.parse(end)-Date.parse(start)>365*86400000)throw Object.assign(new Error('Selecione um período válido de até 366 dias.'),{statusCode:400});
 // Each received message is paired with its first later reply, as in the overview metric.
 const days=all(`WITH RECURSIVE dates(day) AS (SELECT date(:start) UNION ALL SELECT date(day,'+1 day') FROM dates WHERE day<date(:end)),
 samples AS (SELECT date(i.created_at) AS day,(SELECT MIN(julianday(o.created_at)) FROM messages o WHERE o.conversation_id=i.conversation_id AND o.direction='outbound' AND COALESCE(o.type,'text')<>'reaction' AND o.status NOT IN ('failed','pending','queued') AND julianday(o.created_at)>julianday(i.created_at)) AS replied,julianday(i.created_at) AS received
 FROM messages i JOIN conversations c ON c.id=i.conversation_id JOIN contacts ct ON ct.id=c.contact_id
 WHERE ct.company_id=:company AND i.direction='inbound' AND COALESCE(i.type,'text')<>'reaction' AND date(i.created_at) BETWEEN :start AND :end),
 daily AS (SELECT day,AVG((replied-received)*1440) AS minutes,COUNT(*) AS responses FROM samples WHERE replied IS NOT NULL GROUP BY day)
 SELECT dates.day,daily.minutes,COALESCE(daily.responses,0) AS responses FROM dates LEFT JOIN daily USING(day) ORDER BY dates.day`,{start,end,company});
 const responses=days.reduce((sum,item)=>sum+item.responses,0),minutes=responses?days.reduce((sum,item)=>sum+(item.minutes||0)*item.responses,0)/responses:null;
 return {range,days,responses,minutes};
}
