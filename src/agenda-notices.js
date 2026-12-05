import {internalTaskSql,isInternalTask} from './task-origin.js';
import {isHolidayEntry} from '../public/assets/calendar-kind-policy.js';
import {all} from './db.js';
import {googleStatus,googleCalendarView,googleConnectionVersion} from './google-calendar.js';
const calendarCache=new Map();
async function upcomingEvents(companyId,clock){
 const key=`${companyId}:${googleConnectionVersion(companyId)}`;const cached=calendarCache.get(key);if(cached&&clock-cached.at<30000)return cached.promise;
 if(calendarCache.size>=100)calendarCache.delete(calendarCache.keys().next().value);
 const start=new Date(clock-86400000).toISOString().slice(0,10),end=new Date(clock+2*86400000).toISOString().slice(0,10);
 const promise=googleCalendarView(companyId,start,end).then(result=>({events:(result.events||[]).map(event=>({...event,primary_calendar:(result.calendars||[]).some(calendar=>calendar.primary&&calendar.id===event.google_calendar_id)})),sync_error:false})).catch(()=>({events:[],sync_error:true}));
 calendarCache.set(key,{at:clock,promise});return promise;
}
const internal=isInternalTask;
export function buildAgendaNotices(tasks,events=[],clock=Date.now()) {
 const until=clock+86400000,seen=new Set(tasks.filter(t=>internal(t)&&t.google_event_id).map(t=>`${t.google_calendar_id||'primary'}:${t.google_event_id}`));
 const items=tasks.filter(t=>internal(t)&&t.status==='pending'&&t.due_at&&Number.isFinite(Date.parse(t.due_at))&&Date.parse(t.due_at)<=until).map(t=>({id:t.id,title:t.title,due_at:t.due_at,kind:['meeting','reuniao'].includes(t.type)?'meeting':'task',overdue:Date.parse(t.due_at)<clock}));
 for(const event of events){const start=Date.parse(event.due_at),end=Date.parse(event.end_at)||start+3600000;if(isHolidayEntry(event)||event.all_day||event.status==='cancelled'||!Number.isFinite(start)||start>until||end<=clock||(seen.has(`${event.google_calendar_id||'primary'}:${event.google_event_id}`)||(event.primary_calendar&&seen.has(`primary:${event.google_event_id}`))))continue;items.push({id:String(event.id),title:event.title,due_at:event.due_at,kind:'meeting',overdue:false,ongoing:start<=clock});}
 items.sort((a,b)=>Date.parse(a.due_at)-Date.parse(b.due_at));
 return {items:items.slice(0,50),total:items.length,pending_count:tasks.filter(t=>internal(t)&&t.status==='pending').length};
}
export function agendaTasks(companyId,{includeSyncedHistory=true}={}){
 // Completed CRM tasks are only needed to suppress duplicate Google events.
 const status=includeSyncedHistory?"(status='pending' OR google_event_id IS NOT NULL)":"status='pending'";
 return all(`SELECT id,title,due_at,status,type,created_by,google_event_id,google_calendar_id,contact_id,deal_id,conversation_id
   FROM tasks WHERE company_id=? AND ${status} AND (${internalTaskSql()} OR google_event_id='') ORDER BY id`,[companyId]);
}
export async function agendaNotices(companyId,{tasks}={}) {
 let events=[],sync_error=false;const clock=Date.now(),connected=googleStatus(companyId).connected;
 const localTasks=tasks??agendaTasks(companyId,{includeSyncedHistory:connected});
 if(connected){const result=await upcomingEvents(companyId,clock);events=result.events;sync_error=result.sync_error;}
 return {...buildAgendaNotices(localTasks,events,clock),sync_error};
}
