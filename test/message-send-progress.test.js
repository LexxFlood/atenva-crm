import assert from 'node:assert/strict';
import test from 'node:test';
import { readMessageSendProgress } from '../public/assets/message-send-progress.js';

const encode = value => new TextEncoder().encode(value);

test('provider confirmation is reported before the durable result, even across chunks', async () => {
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  const confirmed = Promise.withResolvers();
  let completed = false;
  const result = readMessageSendProgress(readable, confirmed.resolve).finally(() => { completed = true; });
  await writer.write(encode('{"type":"provider_'));
  await writer.write(encode('accepted"}\n'));
  await confirmed.promise;
  assert.equal(completed, false);
  await writer.write(encode('{"type":"result","status":200,"payload":{"message":{"id":123}}}\n'));
  assert.deepEqual(await result, { status: 200, payload: { message: { id: 123 } } });
});

test('a confirmed provider send can report a separate history failure', async () => {
  let accepted = 0;
  const response = new Response(
    '{"type":"provider_accepted"}\n{"type":"provider_accepted"}\n' +
    '{"type":"result","status":503,"payload":{"code":"TEXT_HISTORY_UNCONFIRMED"}}\n'
  );
  assert.deepEqual(await readMessageSendProgress(response.body, () => accepted++), {
    status: 503, payload: { code: 'TEXT_HISTORY_UNCONFIRMED' }
  });
  assert.equal(accepted, 1);
});

test('a closed connection never reports a successful write just from provider confirmation', async () => {
  let accepted = false;
  const response = new Response('{"type":"provider_accepted"}\n{"type":"res');
  await assert.rejects(readMessageSendProgress(response.body, () => { accepted = true; }), { status: 502 });
  assert.equal(accepted, true);
});
