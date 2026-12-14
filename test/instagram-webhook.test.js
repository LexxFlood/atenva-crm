import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';

const directory = mkdtempSync(join(tmpdir(), 'atenva-instagram-webhook-'));
process.env.DATABASE_PATH = join(directory, 'fixture.db');
for (const name of ['ORACLE_SNAPSHOT_URL', 'ORACLE_SNAPSHOT_KEY', 'SUPABASE_SNAPSHOT_URL']) {
  delete process.env[name];
}
const { closeDatabase, get, run } = await import('../src/db.js');
const { instagramStatus, processInstagramWebhook } = await import('../src/instagram.js');
after(() => {
  closeDatabase();
  rmSync(directory, { recursive: true, force: true });
});

run("INSERT INTO company_profiles(id,name,slug,status) VALUES(2,'Outra empresa','outra-empresa','active')");
run(`INSERT INTO instagram_connections(company_id,instagram_id,page_id,username,token_cipher,connected_at)
VALUES(1,'100','200','principal','fixture','2025-01-01'),(2,'101','201','outra','fixture','2025-01-01')`);

const payload = (entryId, ...events) => ({
  object: 'instagram',
  entry: [{ id: entryId, messaging: events }]
});
const message = (recipient, mid, timestamp = Date.now()) => ({
  sender: { id: '300' },
  recipient: { id: recipient },
  timestamp,
  message: { mid, text: 'Mensagem de teste' }
});

test('Instagram webhook validates the connected account and tracks receipt separately from import', async context => {
  const warning = context.mock.method(console, 'warn', () => {});
  const initial = instagramStatus(1);
  const legacyDate = '2025-01-01T10:00:00.000Z';
  assert.equal(initial.waiting_for_first_message, true);
  assert.equal(initial.account.last_webhook_received_at, null);
  run('UPDATE instagram_connections SET last_webhook_at=? WHERE company_id=2', [legacyDate]);
  assert.equal(instagramStatus(2).account.last_webhook_received_at, legacyDate);
  assert.equal(instagramStatus(2).account.last_message_imported_at, legacyDate);

  const invalid = payload('200', message('101', 'foreign'), message('100', ''), message('100', 'old', 0));
  assert.deepEqual(await processInstagramWebhook(invalid, { expectedCompanyId: 1 }), []);
  const rejected = instagramStatus(1);
  assert.ok(rejected.account.last_webhook_received_at);
  assert.equal(rejected.account.last_message_imported_at, null);
  assert.equal(rejected.waiting_for_first_message, true);
  assert.deepEqual(warning.mock.calls[0].arguments, ['instagram_webhook_discarded', {
    companyId: 1,
    discarded: { participant_mismatch: 1, invalid_message_id: 1, invalid_timestamp: 1 }
  }]);

  const foreign = payload('201', message('101', 'foreign'));
  await assert.rejects(
    processInstagramWebhook(foreign, { expectedCompanyId: 1 }),
    { statusCode: 403 }
  );
  assert.equal(instagramStatus(2).account.last_webhook_received_at, legacyDate);
  assert.deepEqual(await processInstagramWebhook(payload('999', message('100', 'unknown'))), []);
  assert.equal(warning.mock.calls.at(-1).arguments[1].discarded.unknown_account, 1);

  const valid = payload('200', message('100', 'first'), message('200', 'second'));
  const outcomes = await processInstagramWebhook(valid, { expectedCompanyId: 1 });
  assert.equal(outcomes.length, 2);
  assert.equal(outcomes[0].conversation_id, outcomes[1].conversation_id);
  const imported = instagramStatus(1);
  assert.ok(imported.account.last_message_imported_at);
  assert.equal(imported.waiting_for_first_message, false);
  assert.equal(get('SELECT company_id FROM instagram_bindings WHERE conversation_id=?', [outcomes[0].conversation_id]).company_id, 1);

  assert.deepEqual(await processInstagramWebhook(valid, { expectedCompanyId: 1 }), []);
  assert.equal(instagramStatus(1).account.last_message_imported_at, imported.account.last_message_imported_at);
  assert.equal((await processInstagramWebhook(payload('101', message('101', 'first')))).length, 1);
  assert.equal(get('SELECT COUNT(*) AS count FROM messages').count, 3);
});

test('tenant ownership precedes legacy ID and ambiguous page validation without admitting invalid messages', async context => {
  context.mock.method(console, 'warn', () => {});
  const original = get('SELECT instagram_id,page_id FROM instagram_connections WHERE company_id=2');
  const before = get('SELECT COUNT(*) AS count FROM messages').count;
  const receipt = instagramStatus(1).account.last_webhook_received_at;
  const foreignReceipt = instagramStatus(2).account.last_webhook_received_at;
  try {
    run("UPDATE instagram_connections SET instagram_id='legacy-account',page_id='legacy-page' WHERE company_id=2");
    for (const id of ['legacy-account', 'legacy-page']) {
      await assert.rejects(processInstagramWebhook(payload(id, message(id, 'legacy-message')), {expectedCompanyId: 1}), {statusCode: 403});
      assert.deepEqual(await processInstagramWebhook(payload(id, message(id, 'legacy-message')), {expectedCompanyId: 2}), []);
    }
    assert.equal(instagramStatus(2).account.last_webhook_received_at, foreignReceipt);
    run("UPDATE instagram_connections SET instagram_id='101',page_id='100' WHERE company_id=2");
    // 100 is both this tenant's account and another tenant's page. Reject the
    // whole callback before updating even an earlier, otherwise valid entry.
    await assert.rejects(processInstagramWebhook({object:'instagram',entry:[...payload('200',message('100','before-collision')).entry,...payload('100',message('100','ambiguous')).entry]}, {expectedCompanyId:1}), {statusCode:403});
    assert.deepEqual(await processInstagramWebhook(payload('100',message('100','ambiguous'))), []);
    assert.equal(get('SELECT COUNT(*) AS count FROM messages').count, before);
    assert.equal(instagramStatus(1).account.last_webhook_received_at, receipt);
  } finally {
    run('UPDATE instagram_connections SET instagram_id=?,page_id=? WHERE company_id=2',[original.instagram_id,original.page_id]);
  }
});
