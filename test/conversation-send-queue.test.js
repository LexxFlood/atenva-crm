import assert from 'node:assert/strict';
import test from 'node:test';
import { createConversationSendQueue } from '../src/conversation-send-queue.js';

function setup() {
  let tail = Promise.resolve();
  const trace = [];
  const secondReserved = Promise.withResolvers();
  const queue = createConversationSendQueue({
    withSynchronizedDatabase(options, callback) {
      const result = tail.then(callback);
      tail = result.catch(() => {});
      return result;
    },
    reloadDatabaseFromSnapshot() {},
    authenticateConversationSend(request, previous) {
      trace.push(`${previous ? 'recheck' : 'authorize'}:${request.id}`);
      if (request.id === 'second' && !previous) secondReserved.resolve();
      if (previous && request.revoked) throw Object.assign(new Error('Revoked session'), { statusCode: 403 });
      return { user: { companyId: 1 } };
    }
  });
  const write = callback => {
    const result = tail.then(callback);
    tail = result.catch(() => {});
    return result;
  };
  return { queue, trace, secondReserved, write };
}

test('the next WhatsApp text reaches the provider before the previous history write finishes', { timeout: 2000 }, async () => {
  const { queue, trace, secondReserved, write } = setup();
  const firstProvider = Promise.withResolvers(), secondProvider = Promise.withResolvers();
  const allowHistory = Promise.withResolvers(), firstHistory = Promise.withResolvers();
  const send = (id, provider) => queue({ id }, 5, () => id, async (input, _, { handOffToNextSender, writeHistory }) => {
    trace.push('provider:' + input);
    if (input === 'second') secondProvider.resolve();
    await provider.promise;
    await handOffToNextSender();
    return writeHistory(() => write(async () => {
      trace.push('history:' + input);
      if (input === 'first') {
        firstHistory.resolve();
        await allowHistory.promise;
      }
    }));
  });
  const first = send('first', firstProvider);
  const second = send('second', secondProvider);
  await secondReserved.promise;
  firstProvider.resolve();
  await Promise.all([secondProvider.promise, firstHistory.promise]);
  assert.ok(trace.indexOf('recheck:second') < trace.indexOf('provider:second'));
  assert.ok(trace.indexOf('provider:first') < trace.indexOf('provider:second'));
  assert.ok(!trace.includes('history:second'));
  allowHistory.resolve();
  await Promise.all([first, second]);
  assert.deepEqual(trace.filter(entry => entry.startsWith('history:')), ['history:first', 'history:second']);
});

test('early handoff checks a queued session again and never sends after failed authorization', { timeout: 2000 }, async () => {
  const { queue, trace, secondReserved, write } = setup();
  const firstProvider = Promise.withResolvers();
  const first = queue({ id: 'first' }, 5, () => 'first', async (_, __, { handOffToNextSender, writeHistory }) => {
    await firstProvider.promise;
    await handOffToNextSender();
    return writeHistory(() => write(() => trace.push('history:first')));
  });
  const second = queue({ id: 'second', revoked: true }, 5, () => 'second', () => assert.fail('Provider called after revocation'));
  const rejected = assert.rejects(second, { statusCode: 403 });
  await secondReserved.promise;
  firstProvider.resolve();
  await Promise.all([first, rejected]);
  assert.ok(trace.includes('history:first'));
});
