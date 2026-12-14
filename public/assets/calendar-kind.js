import {isHolidayEntry} from './calendar-kind-policy.js';
export function calendarEntryKind(item){
 if(isHolidayEntry(item))return 'holiday';
 return item.source==='google'||['meeting','reuniao','reunião'].includes(String(item.type||'').toLowerCase())?'meeting':'task';
}
export function filterCalendarEntries(items,kind='all'){
 return kind==='all'?items:items.filter(item=>calendarEntryKind(item)===kind);
}
