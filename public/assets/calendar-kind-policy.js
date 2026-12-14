// Classify by calendar identity, not by event titles (a meeting may mention a holiday).
export function isHolidayCalendar(calendar={}){
 return /(?:^|[.#@])holiday(?:@|\.|$)/i.test(String(calendar.id||'')) || /(?:^|\b)(?:feriados?|holidays?)(?:\b|$)/i.test(String(calendar.name||''));
}
export function isHolidayEntry(item={}){
 return item.is_holiday===true || item.type==='holiday' || item.event_type==='holiday' || isHolidayCalendar({id:item.google_calendar_id,name:item.calendar_name});
}
