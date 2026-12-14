import {isHolidayCalendar} from '../public/assets/calendar-kind-policy.js';
const invalid = message => Object.assign(new Error(message), {statusCode:400});
const dateOnly = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value||'')) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
export function calendarEventPayload(input) {
  const title=String(input.title||'').trim();if(!title||title.length>300)throw invalid('Informe um título com até 300 caracteres.');
  const color=String(input.color_id??'');if(color&&!/^(?:[1-9]|1[01])$/.test(color))throw invalid('Escolha uma cor válida do Google Agenda.');
  const allDay=input.all_day===true;let start,end;
  if(allDay){if(!dateOnly(input.start)||!dateOnly(input.end)||input.end<=input.start)throw invalid('Informe datas válidas; o fim deve ser posterior ao início.');start={date:input.start};end={date:input.end};}
  else {if(!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(input.start||'')||!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(input.end||'')||!Number.isFinite(Date.parse(input.start))||!Number.isFinite(Date.parse(input.end))||Date.parse(input.end)<=Date.parse(input.start))throw invalid('Informe horários válidos; o fim deve ser posterior ao início.');start={dateTime:new Date(input.start).toISOString()};end={dateTime:new Date(input.end).toISOString()};}
  return {summary:title,description:String(input.description||'').slice(0,10000),location:String(input.location||'').slice(0,1000),start,end,colorId:color||null};
}
export function normalizeCalendarEvent(item, calendar, palette={}) {
  return {id:`google:${encodeURIComponent(calendar.id)}:${item.id}`,google_event_id:item.id,google_calendar_id:calendar.id,calendar_name:calendar.name,calendar_color:calendar.color,event_color:palette.event?.[item.colorId]?.background||calendar.color,event_foreground:palette.event?.[item.colorId]?.foreground||calendar.foreground,color_id:item.colorId||'',all_day:Boolean(item.start?.date),start_date:item.start?.date||null,end_date:item.end?.date||null,title:item.summary||'Evento do Google',description:item.description||'',due_at:item.start?.dateTime||`${item.start?.date}T00:00:00`,end_at:item.end?.dateTime||`${item.end?.date}T00:00:00`,status:'pending',priority:'normal',type:isHolidayCalendar(calendar)?'holiday':'meeting',is_holiday:isHolidayCalendar(calendar),source:'google',read_only:!['owner','writer'].includes(calendar.access_role),html_link:item.htmlLink||null,location:item.location||null,recurring:Boolean(item.recurringEventId)};
}
