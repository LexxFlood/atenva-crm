import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarRange,moveCalendar,eventsOnDay,layoutDay,eventStyle,renderCalendar,indexCalendarDays} from '../public/calendar.js';
const date = value => new Date(`${value}T12:00:00`);
test('calendar navigation requests entire displayed range across year boundaries',()=>{
  assert.deepEqual(calendarRange(date('2026-11-06'),'week'),{start:'2026-11-02',end:'2026-11-08',days:7});
  assert.deepEqual(calendarRange(date('2026-11-06'),'month'),{start:'2026-10-26',end:'2026-12-06',days:42});
  assert.equal(moveCalendar(date('2026-12-31'),'month',1).getMonth(),0);
  assert.equal(moveCalendar(date('2026-11-06'),'week',1).getDate(),13);
});
test('all-day end dates are exclusive and timed events continue across midnight',()=>{
 const tasks=[{id:1,all_day:true,start_date:'2026-11-06',end_date:'2026-11-08'},{id:2,due_at:'2026-11-06T23:00:00',end_at:'2026-11-07T01:00:00'}];
 assert.equal(eventsOnDay(tasks,date('2026-11-06')).length,2);
 assert.equal(eventsOnDay(tasks,date('2026-11-07')).length,2);
 assert.equal(eventsOnDay(tasks,date('2026-11-08')).length,0);
});
test('overlapping appointments occupy separate lanes while adjacent ones reuse columns',()=>{
 const task=(id,start,end)=>({id,due_at:`2026-11-06T${start}:00`,end_at:`2026-11-06T${end}:00`});
 const items=layoutDay([task(1,'09:00','10:00'),task(2,'09:30','11:00'),task(3,'10:00','11:30'),task(4,'12:00','13:00')],date('2026-11-06'));
 assert.deepEqual(items.map(t=>[t.column,t.columns]),[[0,2],[1,2],[0,2],[0,1]]);
});
test('Google event color overrides calendar color with readable text and safe styles',()=>{
 assert.equal(eventStyle({event_color:'#ffffff',calendar_color:'#000000'}),'--event-bg:#ffffff;--event-fg:#13251a;');
 assert.match(eventStyle({calendar_color:'#000000'}),/#ffffff/);
 assert.equal(eventStyle({event_color:'red;background:url(x)'}),'');
 const html=renderCalendar([{id:'google:1',source:'google',title:'<script>x</script>',due_at:'2026-11-06T09:00:00',event_color:'#ffffff'}],date('2026-11-06'),'day');
 assert.ok(html.includes('&lt;script&gt;'));assert.ok(!html.includes('<script>'));assert.ok(html.includes('09:00'));
});

test('indexed calendar preserves exclusive all-day ends, midnight spans and chronological order',()=>{
 const dates=['2026-11-06','2026-11-07','2026-11-08'].map(date);
 const tasks=[{id:1,all_day:true,start_date:'2026-11-06',end_date:'2026-11-08'},{id:2,due_at:'2026-11-06T23:00:00',end_at:'2026-11-07T01:00:00'},{id:3,due_at:'2026-11-07T09:00:00',end_at:'2026-11-07T10:00:00'}];
 const indexed=indexCalendarDays(tasks,dates);
 assert.deepEqual(indexed.get('2026-11-06').map(t=>t.id),[1,2]);
 assert.deepEqual(indexed.get('2026-11-07').map(t=>t.id),[1,2,3]);
 assert.deepEqual(indexed.get('2026-11-08'),[]);
 tasks[2].due_at='2026-11-08T09:00:00';tasks[2].end_at='2026-11-08T10:00:00';
 assert.deepEqual(indexCalendarDays(tasks,dates).get('2026-11-08').map(t=>t.id),[3],'Edits must not reuse stale bounds');
});


test('calendar indexing preserves stable event order for nonconsecutive visible days and midnight boundaries', () => {
 const dates = ['2026-11-08', '2026-10-31', '2026-11-06', '2026-11-06'].map(date);
 const tasks = [
  { id: 'invalid', due_at: 'invalid' },
  { id: 'same-time-a', due_at: '2026-11-06T08:00:00', end_at: '2026-11-06T09:00:00' },
  { id: 'span', all_day: true, start_date: '2026-11-01', end_date: '2026-11-08' },
  { id: 'same-time-b', due_at: '2026-11-06T08:00:00', end_at: '2026-11-06T09:00:00' },
  { id: 'ends-at-midnight', due_at: '2026-11-05T23:00:00', end_at: '2026-11-06T00:00:00' },
  { id: 'starts-at-midnight', due_at: '2026-11-08T00:00:00', end_at: '2026-11-08T01:00:00' }
 ];
 const indexed = indexCalendarDays(tasks, dates);
 assert.deepEqual([...indexed.keys()], ['2026-11-08', '2026-10-31', '2026-11-06']);
 for (const day of indexed.keys()) assert.deepEqual(indexed.get(day), eventsOnDay(tasks, date(day)));
});
