import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeCalendarEvent} from '../src/calendar-event.js';
import {calendarEntryKind,filterCalendarEntries} from '../public/assets/calendar-kind.js';
import {richMessageBody} from '../public/assets/chat-media.js';
test('holidays stay visible in all events, never in meetings or tasks, including older cached events',()=>{
 const holiday=normalizeCalendarEvent({id:'h',summary:'Independência',start:{date:'2026-09-07'},end:{date:'2026-09-08'}},{id:'pt.brazilian#holiday@group.v.calendar.google.com',name:'Brasil',access_role:'reader'});
 const cached={source:'google',type:'meeting',google_calendar_id:'legacy',calendar_name:'Feriados no Brasil'};
 const meeting={source:'google',type:'meeting',title:'Planejamento para o feriado',google_calendar_id:'primary',calendar_name:'Trabalho'};
 assert.equal(holiday.type,'holiday');assert.equal(calendarEntryKind(holiday),'holiday');assert.equal(calendarEntryKind(cached),'holiday');assert.equal(calendarEntryKind(meeting),'meeting');
 const items=[holiday,cached,meeting];assert.deepEqual(filterCalendarEntries(items,'meeting'),[meeting]);assert.deepEqual(filterCalendarEntries(items,'task'),[]);assert.equal(filterCalendarEntries(items,'all'),items);
});
test('rich media UI is opt-in and escapes captions; unavailable provider content is explained honestly',()=>{
 const image={id:12,type:'image',content:'[image]',metadata:{media:{type:'image',caption:'<script>alert(1)</script>'}}};
 assert.equal(richMessageBody(image,false),null);assert.match(richMessageBody(image,true),/data-chat-media="12"/);assert.ok(!richMessageBody(image,true).includes('<script>'));
 const unavailable=richMessageBody({type:'unsupported'},true);assert.match(unavailable,/API não enviou/);assert.ok(!unavailable.includes('em processamento'));
});
