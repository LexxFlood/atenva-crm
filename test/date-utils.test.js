import test from 'node:test';
import assert from 'node:assert/strict';
import { dateFromUtc } from '../public/date-utils.js';

test('SQLite and webhook timestamps represent the same instant and keep explicit offsets',()=>{
  assert.equal(dateFromUtc('2026-11-06 07:02:00').getTime(),dateFromUtc('2026-11-06T07:02:00Z').getTime());
  assert.equal(dateFromUtc('2026-11-06 07:02:00').toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}),'04:02');
  assert.equal(dateFromUtc('2026-11-06T04:02:00-03:00').toISOString(),'2026-11-06T07:02:00.000Z');
});
