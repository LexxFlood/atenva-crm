import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('inbox queries use covering indexes and reuse statements without sharing parameters', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'atenva-query-'));
  process.env.DATABASE_PATH = join(folder, 'test.db');
  for (const key of ['SUPABASE_SNAPSHOT_URL', 'SUPABASE_ANON_KEY', 'SNAPSHOT_SYNC_KEY']) delete process.env[key];
  const database = await import('../src/db.js');
  try {
    const latest = database.all('EXPLAIN QUERY PLAN SELECT content FROM messages WHERE conversation_id=? ORDER BY id DESC LIMIT 1', [1]);
    assert.ok(latest.some(row => row.detail.includes('idx_messages_conversation_id')));
    assert.ok(!latest.some(row => row.detail.includes('TEMP B-TREE')));
    const tasks = database.all("EXPLAIN QUERY PLAN SELECT * FROM tasks WHERE company_id=? AND status='pending' ORDER BY due_at LIMIT 8", [1]);
    assert.ok(tasks.some(row => row.detail.includes('idx_tasks_company_status_due')));
    const prepare = database.db.prepare.bind(database.db);
    let preparations = 0;
    database.db.prepare = sql => { preparations += 1; return prepare(sql); };
    assert.equal(database.get('SELECT ? AS current_value', [11]).current_value, 11);
    assert.equal(database.get('SELECT ? AS current_value', [22]).current_value, 22);
    assert.equal(preparations, 1);
    database.db.prepare = prepare;
  } finally {
    database.closeDatabase();
    rmSync(folder, { recursive: true, force: true });
  }
});

test('database restart preserves tenant membership and migrates only users without an active company', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'atenva-restart-'));
  process.env.DATABASE_PATH = join(folder, 'test.db');
  for (const key of ['SUPABASE_SNAPSHOT_URL', 'SUPABASE_ANON_KEY', 'SNAPSHOT_SYNC_KEY']) delete process.env[key];
  let database = await import('../src/db.js?membership-fixture');
  try {
    database.run("INSERT INTO company_profiles(id,name,slug,status) VALUES (42,'Cliente isolado','cliente-isolado','active')");
    database.run("INSERT INTO users(id,name,email,role,active_company_id) VALUES (100,'Cliente','client@example.test','admin',42)");
    database.run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (42,100,'owner',1)");
    database.run("INSERT INTO users(id,name,email,role,active_company_id) VALUES (101,'Administrador legado','legacy@example.test','admin',NULL)");
    database.run("INSERT INTO users(id,name,email,role,active_company_id) VALUES (102,'Vendedor legado','seller@example.test','agent',NULL)");
    database.closeDatabase();
    database = null;
    for (let restart = 1; restart <= 2; restart += 1) {
      database = await import(`../src/db.js?membership-restart-${restart}`);
      assert.equal(database.get('SELECT active_company_id FROM users WHERE id=100').active_company_id, 42);
      assert.equal(database.get('SELECT COUNT(*) AS count FROM user_company_memberships WHERE user_id=100').count, 1);
      assert.equal(database.get('SELECT company_id FROM user_company_memberships WHERE user_id=100').company_id, 42);
      assert.equal(database.get('SELECT 1 AS leaked FROM user_company_memberships WHERE user_id=100 AND company_id=1'), undefined);
      assert.equal(database.get('SELECT active_company_id FROM users WHERE id=101').active_company_id, 1);
      assert.equal(database.get('SELECT role FROM user_company_memberships WHERE user_id=101 AND company_id=1').role, 'owner');
      assert.equal(database.get('SELECT role FROM user_company_memberships WHERE user_id=102 AND company_id=1').role, 'agent');
      assert.equal(database.get('SELECT COUNT(*) AS count FROM user_company_memberships WHERE user_id IN (101,102)').count, 2);
      database.closeDatabase();
      database = null;
    }
  } finally {
    database?.closeDatabase();
    rmSync(folder, { recursive: true, force: true });
  }
});
