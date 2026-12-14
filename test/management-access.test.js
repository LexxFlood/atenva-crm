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
    const bootstrapPath = '/api/auth/me?include=management-workspace';
    assert.equal((await read('/api/auth/me', platform)).status, 401);
    assert.equal((await read(bootstrapPath, platform)).status, 401);
    assert.equal((await read('/api/gestao', platform)).status, 401);
    for (const email of ['owner@management.test', 'tenant@management.test']) {
      await rejected(await login(email, platform));
      const normal = await login(email);
      assert.equal(normal.status, 200);
      await rejected(await read('/api/auth/me', platform, cookie(normal)));
      await rejected(await read(bootstrapPath, platform, cookie(normal)));
      await rejected(await read('/api/tasks', companyContext, cookie(normal)));
      await rejected(await read('/api/gestao', {}, cookie(normal)));
    }
    const allowed = await login('onboarding@management.test', platform);
    assert.equal(allowed.status, 200);
    const identity = await allowed.json();
    assert.equal(identity.user.isOnboardingManager, true);
    const session = cookie(allowed);
    const admin = await read('/api/platform/workspace', platform, session);
    assert.equal(admin.status, 200);
    const tasks = await read('/api/tasks?all_dates=1&include_undated=1', companyContext, session);
    assert.equal(tasks.status, 200);
    assert.deepEqual((await tasks.json()).map(task => task.title), ['Tarefa da empresa A']);

    const page = await read('/gestao', {});
    assert.equal(page.status, 200);
    assert.match(await page.text(), /\/gestao\/gestao\.js/);
    const readManagement = async () => {
      const response = await read('/api/gestao', platform, session);
      assert.equal(response.status, 200);
      return response.json();
    };
    const mutate = (path, method, body, csrf = identity.csrfToken) => fetch(origin + '/api/gestao' + path, {
      method, headers: { ...platform, Cookie: session, Origin: origin, 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
      body: JSON.stringify(body)
    });
    const records = await readManagement();
    const bootstrap = await read(bootstrapPath, platform, session);
    assert.equal(bootstrap.status, 200);
    assert.equal(bootstrap.headers.get('Cache-Control'), 'no-store');
    const bootstrapData = await bootstrap.json();
    assert.equal(bootstrapData.user.id, manager);
    assert.equal(bootstrapData.csrfToken, identity.csrfToken);
    assert.deepEqual(bootstrapData.workspace, records);
    const ordinaryIdentity = await read(bootstrapPath, {}, session);
    assert.equal(ordinaryIdentity.status, 200);
    assert.equal((await ordinaryIdentity.json()).workspace, undefined);
    assert.deepEqual(records.clients.map(item => item.name), ['Catedral','Gostinho Mineiro','Cobel','Vilas Boas Advogados Associados','Olimpo']);
    assert.deepEqual(records.finance, []);
    assert.deepEqual(records.tasks, []);
    const newTask = { revision: 0, clientId: 'catedral', date: '2026-12-06', title: 'Produzir arte', status: 'a-fazer' };
    assert.equal((await mutate('/tarefas', 'POST', newTask, 'invalid')).status, 403);
    const savedTask = await mutate('/tarefas', 'POST', newTask);
    assert.equal(savedTask.status, 200);
    const withTask = await savedTask.json();
    assert.equal(withTask.tasks[0].title, newTask.title);
    assert.equal(withTask.tasks[0].clientId, 'catedral');
    const duplicate = await mutate('/tarefas', 'POST', newTask);
    assert.equal(duplicate.status, 409);
    const clientInput = { revision: 1, name: 'Catedral', fonts: 'Inter', logoUrl: 'https://assets.example.test/catedral.png', driveUrl: 'https://drive.google.com/drive/folders/test' };
    assert.equal((await mutate('/clientes/catedral', 'PATCH', { ...clientInput, driveUrl: 'javascript:alert(1)' })).status, 400);
    assert.equal((await mutate('/clientes/catedral', 'PATCH', clientInput)).status, 200);
    const invoice = { revision: 2, revenueCents: 145999, entryDate: '2026-11-20', invoiceStatus: 'emitida', invoiceNumber: '006', paymentStatus: 'recebido' };
    assert.equal((await mutate('/financeiro/catedral/2026-12', 'PATCH', invoice)).status, 200);
    assert.equal((await mutate('/financeiro/catedral/2027-01', 'PATCH', { ...invoice, revision: 3, revenueCents: null })).status, 200);
    const persisted = await readManagement();
    assert.equal(persisted.clients[0].fonts, 'Inter');
    assert.equal(persisted.clients[0].entryDate, '2026-11-20');
    assert.equal(persisted.finance[0].revenueCents, 145999);
    assert.equal(persisted.finance[1].revenueCents, null);
    assert.equal(persisted.finance[1].month, '2027-01');
    assert.equal(persisted.tasks.length, 1);
    assert.equal((await mutate('/tarefas/' + withTask.tasks[0].id, 'DELETE', { revision: 4 })).status, 200);
    assert.deepEqual((await readManagement()).tasks, []);
    run('UPDATE users SET is_master=0 WHERE id=?', [manager]);
    await rejected(await read('/api/auth/me', platform, session));
    assert.equal((await read('/api/gestao', {}, session)).status, 401);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
