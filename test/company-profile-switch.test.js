import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { mutationAffectedViews } from '../public/assets/workspace-performance.js';

const directory = mkdtempSync(join(tmpdir(), 'atenva-profile-switch-'));
process.env.DATABASE_PATH = join(directory, 'switch.db');
for (const name of ['ORACLE_SNAPSHOT_URL', 'ORACLE_SNAPSHOT_KEY', 'SUPABASE_SNAPSHOT_URL']) {
  delete process.env[name];
}
const { db, get, run } = await import('../src/db.js');
const { routeApi } = await import('../src/api.js');
after(() => {
  db.close();
  rmSync(directory, { recursive: true, force: true });
});

const addCompany = (name, slug) => Number(run(
  "INSERT INTO company_profiles(name,slug,status) VALUES (?,?,'active')", [name, slug]
).lastInsertRowid);
const target = addCompany('Empresa de destino', 'destino');
const foreign = addCompany('Outra empresa', 'outra');
const privateCompany = addCompany('Padock', 'padock-camiseteria');
const userId = Number(run(
  "INSERT INTO users (name,email,role,is_active,active_company_id) VALUES ('Teste','switch@example.test','admin',1,1)"
).lastInsertRowid);
run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (?,?,'agent',1)", [target, userId]);

const context = { user: { id: userId, companyId: 1, role: 'admin' }, csrfToken: 'current-session' };
const select = (method, companyId, actor = context) => routeApi(
  { method, headers: {} }, null, new URL(`https://atenva.test/api/companies/${companyId}/activate`), {}, actor
);
const lastCompany = () => get('SELECT active_company_id FROM users WHERE id=?', [userId]).active_company_id;

test('reads the authorized target session before writing the last-profile preference', async () => {
  const { user, csrfToken } = await select('GET', target);
  assert.equal(csrfToken, context.csrfToken);
  assert.equal(user.companyId, target);
  assert.equal(user.companyName, 'Empresa de destino');
  assert.equal(user.role, 'agent');
  assert.equal(lastCompany(), 1);
  assert.deepEqual(await select('POST', target), { user, csrfToken, active_company_id: target });
  assert.equal(lastCompany(), target);
  assert.deepEqual(mutationAffectedViews(`/api/companies/${target}/activate`), []);
});

test('read and write enforce company membership, current status and private-company restrictions', async () => {
  for (const method of ['GET', 'POST']) {
    await assert.rejects(select(method, foreign), { statusCode: 403 });
    await assert.rejects(select(method, privateCompany, { ...context, user: { ...context.user, isMaster: true } }), { statusCode: 403 });
    await assert.rejects(select(method, 9999), { statusCode: 404 });
  }
  run("UPDATE company_profiles SET status='suspended' WHERE id=?", [target]);
  for (const method of ['GET', 'POST']) await assert.rejects(select(method, target), { statusCode: 403 });
});
