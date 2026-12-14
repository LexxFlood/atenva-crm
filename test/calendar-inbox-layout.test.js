import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarEntryKind,filterCalendarEntries} from '../public/assets/calendar-kind.js';
import {inboxWidth} from '../public/assets/inbox-resize.js';

test('calendar distinguishes meetings from internal tasks, including mirrored tasks',()=>{
 const meeting={id:1,source:'google',type:'event'},manual={id:2,type:'meeting'},task={id:3,type:'follow_up',google_event_id:'mirror'};
 assert.equal(calendarEntryKind(meeting),'meeting');assert.equal(calendarEntryKind(manual),'meeting');assert.equal(calendarEntryKind(task),'task');
 const items=[meeting,manual,task];assert.deepEqual(filterCalendarEntries(items,'meeting'),[meeting,manual]);assert.deepEqual(filterCalendarEntries(items,'task'),[task]);assert.equal(filterCalendarEntries(items),items);
});
test('inbox divider preserves readable chat and contact panel widths',()=>{
 assert.equal(inboxWidth(100,1200,300),240);assert.equal(inboxWidth(1000,1200,300),572);assert.equal(inboxWidth(1000,1200),672);assert.equal(inboxWidth('420',1200,300),420);assert.equal(inboxWidth(null,1200),320);assert.equal(inboxWidth('bad',1200),320);assert.equal(inboxWidth(420,900,300),272);
});
