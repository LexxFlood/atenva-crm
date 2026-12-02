import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('Atenva Gestão requires an Onboarding Manager and keeps tasks scoped to the chosen company', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'atenva-management-'));
  Object.assign(process.env, {
    NODE_ENV: 'test', VERCEL: '1', DATABASE_PATH: join(directory, 'test.db'),
    SESSION_SECRET: 'management-http-fixture-secret', BOOTSTRAP_MASTER_EMAILS: '',
    ADMIN_EMAIL: '', ADMIN_PASSWORD: '', PLATFORM_PRIMARY_ADMIN_EMAIL: 'owner@management.test',
    ATENVA_SNAPSHOT_PROVIDER: '', ORACLE_SNAPSHOT_URL: '', SUPABASE_SNAPSHOT_URL: '',
    WHATSAPP_SIMULATE: 'true'
  });
  const { default: handler } = await import('../server.js');
  const { db, run } = await import('../src/db.js');
  const { hashPassword } = await import('../src/auth.js');
  const password = 'SyntheticGestao!2026';
  const passwordHash = hashPassword(password);
  const company = Number(run("INSERT INTO company_profiles (name,slug,status) VALUES ('Empresa A','management-company','active')").lastInsertRowid);
  const otherCompany = Number(run("INSERT INTO company_profiles (name,slug,status) VALUES ('Empresa B','separate-company','active')").lastInsertRowid);
  const addUser = (email, master, activeCompany) => Number(run(
    "INSERT INTO users (name,email,role,is_active,is_master,password_hash,active_company_id) VALUES (?,?,'admin',1,?,?,?)",
    [email, email, master, passwordHash, activeCompany]
  ).lastInsertRowid);
  addUser('owner@management.test', 1, null);
  const manager = addUser('onboarding@management.test', 1, null);
  const tenant = addUser('tenant@management.test', 0, company);
  run("INSERT INTO user_company_memberships (company_id,user_id,role,is_active) VALUES (?,?,'owner',1)", [company, tenant]);
  run("INSERT INTO tasks (company_id,title,status) VALUES (?,?,'pending')", [company, 'Tarefa da empresa A']);
  run("INSERT INTO tasks (company_id,title,status) VALUES (?,?,'pending')", [otherCompany, 'Tarefa da empresa B']);

  const server = createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const management = { 'X-Atenva-Workspace': 'management' };
  const platform = { ...management, 'X-Atenva-Context': 'platform' };
  const companyContext = { ...management, 'X-Atenva-Company': 'management-company' };
  const login = (email, headers = {}) => fetch(origin + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ email, password })
  });
  const cookie = response => response.headers.get('Set-Cookie')?.split(';')[0];
  const read = (path, headers, session) => fetch(origin + path, {
    headers: { ...headers, ...(session ? { Cookie: session } : {}) }
  });
  const rejected = async response => {
    assert.equal(response.status, 403);
    assert.equal(cookie(response), undefined);
    assert.equal((await response.json()).code, 'MANAGEMENT_ACCESS_REQUIRED');
  };
  try {
    assert.equal((await read('/api/auth/me', platform)).status, 401);
    for (const email of ['owner@management.test', 'tenant@management.test']) {
      await rejected(await login(email, platform));
      const normal = await login(email);
      assert.equal(normal.status, 200);
      await rejected(await read('/api/auth/me', platform, cookie(normal)));
      await rejected(await read('/api/tasks', companyContext, cookie(normal)));
    }
    const allowed = await login('onboarding@management.test', platform);
    assert.equal(allowed.status, 200);
    assert.equal((await allowed.json()).user.isOnboardingManager, true);
    const session = cookie(allowed);
    const admin = await read('/api/platform/workspace', platform, session);
    assert.equal(admin.status, 200);
    const tasks = await read('/api/tasks?all_dates=1&include_undated=1', companyContext, session);
    assert.equal(tasks.status, 200);
    assert.deepEqual((await tasks.json()).map(task => task.title), ['Tarefa da empresa A']);
    run('UPDATE users SET is_master=0 WHERE id=?', [manager]);
    await rejected(await read('/api/auth/me', platform, session));
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
