import {taskIcon} from './assets/task-policy.js';
import { calendarEntryKind } from './assets/calendar-kind.js?v=20261110.3';
// Reuse formatters: building Intl objects for every half-hour cell blocks navigation.
const timeFormat=new Intl.DateTimeFormat('pt-BR',{hour:'2-digit',minute:'2-digit'});
const dateFormat=new Intl.DateTimeFormat('pt-BR');
const weekdayFormat=new Intl.DateTimeFormat('pt-BR',{weekday:'short'});
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const dateKey = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
const dayDate = key => new Date(`${key}T00:00:00`);
export function calendarRange(anchor, view) {
  const start = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());
  if(view === 'month') { start.setDate(1); start.setDate(1-((start.getDay()+6)%7)); }
  else if(view === 'week') start.setDate(start.getDate()-((start.getDay()+6)%7));
  const days = view === 'month' ? 42 : view === 'week' ? 7 : 1;
  const end = new Date(start); end.setDate(end.getDate()+days-1);
  return {start:dateKey(start),end:dateKey(end),days};
}
export function moveCalendar(anchor, view, direction) {
  const date = new Date(anchor);
  if(view === 'month') { date.setDate(1); date.setMonth(date.getMonth()+direction); }
  else date.setDate(date.getDate()+direction*(view === 'week'?7:1));
  return date;
}
export function eventBounds(task) {
  const start = task.all_day ? dayDate(task.start_date || String(task.due_at).slice(0,10)) : new Date(task.due_at);
  let end = task.all_day ? dayDate(task.end_date || String(task.end_at || '').slice(0,10)) : new Date(task.end_at);
  if(!Number.isFinite(end.getTime()) || end <= start) end = new Date(start.getTime()+(task.all_day?86400000:3600000));
  return {start,end};
}
export function eventsOnDay(tasks, date) {
  const start = dayDate(dateKey(date)); const end = new Date(start); end.setDate(end.getDate()+1);
  return tasks.filter(task => {const b=eventBounds(task);return b.start<end && b.end>start;})
    .sort((a,b)=>Number(Boolean(b.all_day))-Number(Boolean(a.all_day)) || eventBounds(a).start-eventBounds(b).start);
}
export function eventStyle(task) {
  const color = task.event_color || task.calendar_color;
  if(!/^#[0-9a-f]{6}$/i.test(color || '')) return '';
  const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  const luminance=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
  const foreground=luminance>.179?'#13251a':'#ffffff';
  return `--event-bg:${color};--event-fg:${foreground};`;
}
// Allocate columns within each connected overlap group, including chained overlaps.
export function layoutDay(tasks, date, dayTasks = null) {
  const start = dayDate(dateKey(date)); const end = new Date(start); end.setDate(end.getDate()+1);
  const items = (dayTasks || eventsOnDay(tasks,date)).filter(t=>!t.all_day).map(task=>{const b=eventBounds(task);return {task,start:Math.max(0,(b.start-start)/60000),end:Math.min(1440,(b.end-start)/60000)};});
  let group=[],groupEnd=0;
  const finish=()=>{if(!group.length)return;const columns=[];for(const item of group){let col=columns.findIndex(until=>until<=item.start);if(col<0)col=columns.length;columns[col]=item.end;item.column=col;}for(const item of group)item.columns=columns.length;group=[];};
  for(const item of items){if(group.length && item.start>=groupEnd)finish();if(!group.length)groupEnd=item.end;groupEnd=Math.max(groupEnd,item.end);group.push(item);}finish();return items;
}
function eventButton(task, className='month-event', position='') {
  const time=task.all_day?'Dia inteiro':timeFormat.format(new Date(task.due_at));
  const kind=calendarEntryKind(task),kindLabel=kind==='holiday'?'Feriado':kind==='task'?'Tarefa':task.all_day?'Agenda':'Reunião';
  const style=eventStyle(task);const label=`${kindLabel} · ${time} · ${task.title}${task.calendar_name?' · '+task.calendar_name:''}`;
  return `<button type="button" class="${className} calendar-entry-${kind} ${task.source==='google'?'google':''} ${style?'has-event-color':''}" style="${style}${position}" ${task.source==='google'?'':`draggable="true" data-task-drag="${escape(task.id)}"`} data-calendar-task="${escape(task.id)}" title="${escape(label)}" aria-label="${escape(label)}"><b>${escape(time)}</b><span><em class="calendar-event-kind" aria-hidden="true">${kind==='holiday'?'Feriado':task.task_type_definition?`${taskIcon(task.task_type_definition.icon,task.task_type_definition.color)} ${escape(task.task_type_definition.name)}`:kind==='task'?'✓ Tarefa':task.all_day?'Agenda':'Reunião'}</em> ${escape(task.title)}</span></button>`;
}
// Reuse event bounds and visit only the visible days an event can overlap.
export function indexCalendarDays(tasks, dates) {
  const byDate = new Map();
  for (const date of dates) {
    const key = dateKey(date);
    if (byDate.has(key)) continue;
    const start = dayDate(key);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    byDate.set(key, { start: start.getTime(), end: end.getTime(), items: [] });
  }
  const days = [...byDate.values()].filter(day => Number.isFinite(day.start)).sort((a, b) => a.start - b.start);

  const firstDayStart = days[0]?.start;
  const lastDayEnd = days.at(-1)?.end;
  for (const task of tasks) {
    const bounds = eventBounds(task);
    const start = bounds.start.getTime();
    const end = bounds.end.getTime();
    if (!(start < lastDayEnd && end > firstDayStart)) continue;

    // Find the first visible day whose end is after the event starts.
    let low = 0;
    let high = days.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (days[middle].end <= start) low = middle + 1;
      else high = middle;
    }
    const item = { task, start, allDay: Number(Boolean(task.all_day)) };
    for (let index = low; index < days.length && days[index].start < end; index += 1) {
      days[index].items.push(item);
    }
  }

  return new Map([...byDate].map(([key, day]) => [key, day.items
    .sort((a, b) => b.allDay - a.allDay || a.start - b.start)
    .map(item => item.task)]));
}
// Cache only static slot labels, never appointments or other tenant data.
const slotMarkup = new Map();
function timeSlotButtons(date) {
  const key = dateKey(date);
  if (slotMarkup.has(key)) return slotMarkup.get(key);
  const html = Array.from({length:48},(_,slot)=>{const time=new Date(date);time.setHours(Math.floor(slot/2),slot%2*30,0,0);return `<button type="button" class="calendar-time-slot" style="top:${slot*32}px" data-calendar-slot="${dateKey(time)}T${String(time.getHours()).padStart(2,'0')}:${String(time.getMinutes()).padStart(2,'0')}:00" aria-label="Criar compromisso em ${dateFormat.format(time)} às ${timeFormat.format(time)}"></button>`;}).join('');
  slotMarkup.set(key, html);
  if (slotMarkup.size > 14) slotMarkup.delete(slotMarkup.keys().next().value);
  return html;
}
const calendarTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
export function renderCalendar(tasks, anchor, view) {
  const range=calendarRange(anchor,view);const start=dayDate(range.start);
  const dates=Array.from({length:range.days},(_,i)=>{const d=new Date(start);d.setDate(d.getDate()+i);return d;});
  const days=indexCalendarDays(tasks,dates);
  const today=dateKey(new Date());const heading=view==='day'?anchor.toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long',year:'numeric'}):view==='week'?`${start.toLocaleDateString('pt-BR',{day:'numeric',month:'short'})} – ${dates.at(-1).toLocaleDateString('pt-BR',{day:'numeric',month:'short',year:'numeric'})}`:anchor.toLocaleDateString('pt-BR',{month:'long',year:'numeric'});
  const header=`<header class="calendar-toolbar"><div class="calendar-navigation"><button class="soft-button" id="calendar-today">Hoje</button><button class="icon-button" id="calendar-prev" aria-label="Período anterior">‹</button><button class="icon-button" id="calendar-next" aria-label="Próximo período">›</button></div><h3 aria-live="polite">${escape(heading)}</h3><span class="calendar-timezone">${escape(calendarTimeZone)}</span></header>`;
  const legend=[...new Map(tasks.filter(t=>t.calendar_name).map(t=>[t.google_calendar_id,{name:t.calendar_name,color:t.calendar_color}])).values()];
  const footer=legend.length?`<div class="calendar-legend">${legend.map(t=>`<span><i style="background:${/^#[0-9a-f]{6}$/i.test(t.color||'')?t.color:'#4285f4'}"></i>${escape(t.name)}</span>`).join('')}</div>`:'';
  if(view==='month')return `<section class="month-calendar agenda-calendar">${header}<div class="calendar-month-scroll"><div class="month-weekdays">${['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'].map(d=>`<span>${d}</span>`).join('')}</div><div class="month-grid">${dates.map(date=>{const items=days.get(dateKey(date));return `<div class="month-cell ${date.getMonth()!==anchor.getMonth()?'outside-month':''} ${dateKey(date)===today?'today':''}"><button class="calendar-date" data-calendar-day="${dateKey(date)}" aria-label="Abrir ${dateFormat.format(date)}">${date.getDate()}</button><button type="button" class="calendar-month-create" data-calendar-slot="${dateKey(date)}T09:00:00" aria-label="Criar compromisso em ${dateFormat.format(date)}">+</button><div class="month-events">${items.slice(0,4).map(task=>eventButton(task)).join('')}</div>${items.length>4?`<button class="calendar-more" data-calendar-day="${dateKey(date)}">+${items.length-4} eventos</button>`:''}</div>`;}).join('')}</div></div>${footer}</section>`;
  return `<section class="agenda-calendar time-calendar" style="--calendar-days:${dates.length}">${header}<div class="time-calendar-scroll"><div class="time-calendar-inner"><div class="time-days"><span></span>${dates.map(date=>`<button class="${dateKey(date)===today?'today':''}" data-calendar-day="${dateKey(date)}"><small>${weekdayFormat.format(date)}</small><b>${date.getDate()}</b></button>`).join('')}</div><div class="time-allday"><span>Dia inteiro</span>${dates.map(date=>`<div>${days.get(dateKey(date)).filter(t=>t.all_day).map(t=>eventButton(t,'all-day-event')).join('')}</div>`).join('')}</div><div class="time-hours"><div class="time-labels">${Array.from({length:24},(_,h)=>`<span style="top:${h*64}px">${String(h).padStart(2,'0')}:00</span>`).join('')}</div>${dates.map(date=>`<div class="time-day-column">${timeSlotButtons(date)}${layoutDay(tasks,date,days.get(dateKey(date))).map(item=>eventButton(item.task,'timed-event',`top:${item.start/60*64}px;height:${Math.max(22,(item.end-item.start)/60*64)}px;left:calc(${item.column/item.columns*100}% + 2px);width:calc(${100/item.columns}% - 4px);`)).join('')}</div>`).join('')}</div></div></div>${footer}</section>`;
}
