import test from 'node:test';
import assert from 'node:assert/strict';
import { gmailContent, gmailListParameters } from '../src/gmail-message.js';
const part = (mimeType, text, extra = {}) => ({ mimeType, body: { data: Buffer.from(text).toString('base64url') }, ...extra });

test('MIME alternatives preserve the original HTML and prefer actual plain text over stripped markup', () => {
  const html = '<html><body><table><tr><td style="color:red">Olá<br>Mundo</td></tr></table></body></html>';
  const payload = { mimeType: 'multipart/mixed', parts: [
    part('text/html', '<b>Attachment</b>', { filename: 'attachment.html' }),
    { mimeType: 'multipart/alternative', parts: [part('text/html', html), part('text/plain', 'Olá\nMundo')] }
  ] };
  assert.deepEqual(gmailContent(payload), { html, text: 'Olá\nMundo' });
  assert.deepEqual(gmailContent(part('text/html', html)), { html, text: '' });
  assert.deepEqual(gmailContent(part('text/plain', 'ignore', { headers: [{ name: 'Content-Disposition', value: 'attachment' }] })), { html: '', text: '' });
});

test('Gmail folder, inclusive date range and pagination reach the provider query', () => {
  const params = gmailListParameters({ folder: 'spam', query: 'from:cliente@exemplo.com', start: '2026-11-01', end: '2026-11-30', pageToken: 'next-token' });
  assert.equal(params.get('labelIds'), 'SPAM');
  assert.equal(params.get('includeSpamTrash'), 'true');
  assert.equal(params.get('q'), `from:cliente@exemplo.com after:${Date.parse('2026-11-01T03:00:00Z')/1000} before:${Date.parse('2026-12-01T03:00:00Z')/1000}`);
  assert.equal(params.get('pageToken'), 'next-token');
  assert.equal(gmailListParameters({ folder: 'all' }).has('labelIds'), false);
  assert.equal(gmailListParameters().get('labelIds'), 'INBOX');
  assert.equal(gmailListParameters({ end: '2026-12-31' }).get('q'), `before:${Date.parse('2027-01-01T03:00:00Z')/1000}`);
});

test('Gmail date bounds use São Paulo midnight, including UTC-adjacent days and leap February',()=>{
  const query=gmailListParameters({query:'subject:"Reunião"',start:'2024-02-29',end:'2024-02-29'}).get('q');
  assert.ok(query.startsWith('subject:"Reunião" '));
  const from=Number(query.match(/after:(\d+)/)[1])*1000,to=Number(query.match(/before:(\d+)/)[1])*1000;
  assert.equal(new Date(from).toISOString(),'2024-02-29T03:00:00.000Z');
  assert.equal(new Date(to).toISOString(),'2024-03-01T03:00:00.000Z');
  for(const instant of ['2024-02-29T03:00:00Z','2024-03-01T02:59:59Z'])assert.ok(Date.parse(instant)>=from&&Date.parse(instant)<to);
  for(const instant of ['2024-02-29T02:59:59Z','2024-03-01T03:00:00Z'])assert.ok(!(Date.parse(instant)>=from&&Date.parse(instant)<to));
});

test('invalid folders and impossible or inverted dates fail with an actionable validation error', () => {
  for (const options of [{ folder: '__proto__' }, { folder: 'other' }, { start: '2026-99-01' }, { start: '2026-02-30' }, { start: '2026-11-06', end: '2026-11-01' }]) {
    assert.throws(() => gmailListParameters(options), error => error.statusCode === 400);
  }
  assert.equal(gmailListParameters({ maxResults: 100 }).get('maxResults'), '50');
});
