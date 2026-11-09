export function calendarEntryKind(item){
 return item.source==='google'||['meeting','reuniao','reunião'].includes(String(item.type||'').toLowerCase())?'meeting':'task';
}
export function filterCalendarEntries(items,kind='all'){
 return kind==='all'?items:items.filter(item=>calendarEntryKind(item)===kind);
}
