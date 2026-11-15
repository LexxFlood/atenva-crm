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
 // Scan each conversation once. Timestamp + id also pairs replies in the same second.
 const days=all(`WITH RECURSIVE dates(day) AS (SELECT date(:start) UNION ALL SELECT date(day,'+1 day') FROM dates WHERE day<date(:end)),
 eligible AS (
  SELECT m.id,m.conversation_id,m.direction,date(m.created_at) AS day,julianday(m.created_at) AS received,
   CASE WHEN m.direction='outbound' THEN julianday(m.created_at) END AS outbound_at
  FROM contacts ct JOIN conversations c ON c.contact_id=ct.id JOIN messages m ON m.conversation_id=c.id
  WHERE ct.company_id=:company AND julianday(m.created_at)>=julianday(:start) AND COALESCE(m.type,'text')<>'reaction'
   AND (m.direction='inbound' OR (m.direction='outbound' AND m.status IN ('sent','delivered','read')))
 ), paired AS (
  SELECT *,MIN(outbound_at) OVER (PARTITION BY conversation_id ORDER BY received,id ROWS BETWEEN 1 FOLLOWING AND UNBOUNDED FOLLOWING) AS replied FROM eligible
 ), daily AS (
  SELECT day,AVG((replied-received)*1440) AS minutes,COUNT(*) AS responses FROM paired
  WHERE direction='inbound' AND day BETWEEN :start AND :end AND replied IS NOT NULL GROUP BY day
 ) SELECT dates.day,daily.minutes,COALESCE(daily.responses,0) AS responses FROM dates LEFT JOIN daily USING(day) ORDER BY dates.day`,{start,end,company});
 const responses=days.reduce((sum,item)=>sum+item.responses,0),minutes=responses?days.reduce((sum,item)=>sum+(item.minutes||0)*item.responses,0)/responses:null;
 return {range,days,responses,minutes};
}
