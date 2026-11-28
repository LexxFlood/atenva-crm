import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const directory = mkdtempSync(join(tmpdir(), 'atenva-admin-'));
process.env.DATABASE_PATH = join(directory, 'admin.db');
process.env.WHATSAPP_SIMULATE = 'true';
delete process.env.RESEND_API_KEY;
const { db, get, run } = await import('../src/db.js');
const { ensureAdminCredentials, promoteConfiguredMasters, hashPassword, login, authenticate } = await import('../src/auth.js');
const { routeApi } = await import('../src/api.js');
ensureAdminCredentials();
const masterId = Number(run(`INSERT INTO users(name,email,password_hash,role,is_active,is_master,active_company_id)
  VALUES ('Central','central@admin.test',?,'admin',1,1,1)`, [hashPassword('CentralTeste123')]).lastInsertRowid);
const master = { user: { id: masterId, name: 'Central', role: 'admin', isMaster: true, companyId: 1 } };
const call = (method, path, body = {}, context = master) => routeApi({ method, headers: { host: 'atenva.test', 'x-forwarded-proto': 'https' } }, null, new URL(`https://atenva.test${path}`), body, context);
const cookieFor = result => result.cookie.split(';')[0];
const client = (name, extra = {}) => call('POST', '/api/clients', { name, admin_name: 'Cliente Admin', admin_email: `${name.toLowerCase()}@client.test`, status: 'active', ...extra });

test('administrador principal configurado recupera permissão após recarga sem promover clientes', () => {
  const previous = process.env.ADMIN_EMAIL;
  const previousMasters = process.env.BOOTSTRAP_MASTER_EMAILS;
  try {
    process.env.ADMIN_EMAIL = 'principal@admin.test';
    process.env.BOOTSTRAP_MASTER_EMAILS = '';
    const primaryId = Number(run("INSERT INTO users(name,email,role,is_active,is_master,active_company_id) VALUES ('Principal','principal@admin.test','admin',1,0,1)").lastInsertRowid);
    const customerId = Number(run("INSERT INTO users(name,email,role,is_active,is_master,active_company_id) VALUES ('Cliente','nao-promover@client.test','admin',1,0,1)").lastInsertRowid);
    assert.equal(promoteConfiguredMasters(), 1);
    assert.equal(get('SELECT is_master FROM users WHERE id=?', [primaryId]).is_master, 1);
    assert.equal(get('SELECT is_master FROM users WHERE id=?', [customerId]).is_master, 0);
    assert.equal(promoteConfiguredMasters(), 0);
  } finally {
    if (previous === undefined) delete process.env.ADMIN_EMAIL; else process.env.ADMIN_EMAIL = previous;
    if (previousMasters === undefined) delete process.env.BOOTSTRAP_MASTER_EMAILS; else process.env.BOOTSTRAP_MASTER_EMAILS = previousMasters;
  }
});

test('onboarding cria cliente e administrador com senha em transação e login na rota isolada', async () => {
  const result = await client('Direto', { admin_password: 'ClienteSeguro123' });
  assert.equal(result.access_mode, 'password');
  assert.equal(result.invitation, null);
  assert.equal(result.company.access_url, 'https://atenva.test/direto');
  assert.ok(!JSON.stringify(result).includes('ClienteSeguro123'));
  const signed = login({ email: 'direto@client.test', password: 'ClienteSeguro123', companySlug: 'direto' });
  assert.equal(signed.user.companyId, result.company.id);
  assert.equal(signed.user.isMaster, false);
  assert.equal(signed.user.companyRole, 'owner');
  assert.ok(get('SELECT 1 FROM company_agent_config WHERE company_id=?', [result.company.id]));
  assert.ok(get('SELECT 1 FROM pipelines WHERE company_id=?', [result.company.id]));
  assert.equal(login({ email: 'direto@client.test', password: 'ClienteSeguro123', companySlug: 'atenva-demo' }).tenantDenied, true);
  await assert.rejects(() => call('POST', '/api/clients', { name: 'Indevido' }, { user: signed.user }), error=>error.statusCode===403);
});

test('onboarding não deixa cliente incompleto quando configuração inicial falha', async () => {
  const before = get('SELECT COUNT(*) n FROM company_profiles').n;
  db.exec(`CREATE TRIGGER reject_onboarding_config BEFORE INSERT ON company_agent_config WHEN NEW.company_id>1 BEGIN SELECT RAISE(ABORT,'falha controlada'); END`);
  try { await assert.rejects(() => client('Rollback', { admin_password: 'ClienteSeguro123' }), /falha controlada/); }
  finally { db.exec('DROP TRIGGER reject_onboarding_config'); }
  assert.equal(get('SELECT COUNT(*) n FROM company_profiles').n, before);
  assert.equal(get("SELECT id FROM users WHERE email='rollback@client.test'"), undefined);
});

test('convites reemitidos respeitam capacidade e preservam convites do mesmo email em outro cliente', async () => {
  const one = await client('ConviteA', { max_users: 1 });
  const two = await client('ConviteB', { admin_email: 'convitea@client.test', max_users: 1 });
  const resend = await call('POST', '/api/platform/invitations', { name:'Cliente Admin',email: 'convitea@client.test', role: 'admin', company_id: one.company.id });
  assert.ok(get('SELECT revoked_at FROM user_invitations WHERE id=?', [one.invitation.id]).revoked_at);
  assert.equal(get('SELECT revoked_at FROM user_invitations WHERE id=?', [two.invitation.id]).revoked_at, null);
  assert.equal(get('SELECT revoked_at FROM user_invitations WHERE id=?', [resend.id]).revoked_at, null);
  await assert.rejects(() => call('POST', '/api/users', { name: 'Extra', email: 'extra@client.test', password: 'ClienteSeguro123', role: 'agent', company_id: one.company.id }), /permite até 1/);
});

test('limite e lotes de usuários são validados e revertidos integralmente', async () => {
  const company = await client('Limite', { max_users: 1, admin_password: 'ClienteSeguro123' });
  await assert.rejects(() => call('POST', '/api/clients', { name: 'Fracao', admin_name: 'Pessoa', admin_email: 'fracao@client.test', max_users: 2.5 }), /número inteiro/);
  await assert.rejects(() => call('POST', '/api/users', { users: Array(21).fill({}) }), /1 a 20/);
  await assert.rejects(() => call('POST', '/api/users', { users: [
    { name: 'Pessoa A', email: 'lotea@client.test', password: 'ClienteSeguro123', role: 'agent', company_id: 1 },
    { name: 'Pessoa B', email: 'loteb@client.test', password: 'ClienteSeguro123', role: 'agent', company_id: company.company.id }
  ] }), /permite até 1/);
  assert.equal(get("SELECT id FROM users WHERE email='lotea@client.test'"), undefined);
});

test('permissões seguem a associação da empresa e administrador não altera usuário externo', async () => {
  const company = await client('Permissoes', { admin_password: 'ClienteSeguro123' });
  const adminLogin = login({ email: 'permissoes@client.test', password: 'ClienteSeguro123' });
  const context = { user: adminLogin.user };
  const externalId = Number(run("INSERT INTO users(name,email,role,is_active,active_company_id) VALUES ('Externo','externo@client.test','agent',1,1)").lastInsertRowid);
  await assert.rejects(() => call('PATCH', `/api/users/${externalId}`, { role: 'admin' }, context), /nesta empresa/);
  await assert.rejects(() => call('DELETE', `/api/users/${externalId}`, {}, context), /nesta empresa/);
  assert.equal(get('SELECT role FROM users WHERE id=?', [externalId]).role, 'agent');
  run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (1,?,'agent',1)", [context.user.id]);
  const scoped = authenticate({ headers: { cookie: cookieFor(adminLogin), 'x-atenva-company': 'atenva-demo' } });
  assert.equal(scoped.user.role, 'agent');
  await assert.rejects(() => call('POST', '/api/invitations', {name:'Não autorizado',email: 'negado@client.test', role: 'admin',company_id:1}, scoped), error=>error.statusCode===403);
});

test('desativar acesso de uma empresa preserva acesso da mesma pessoa às outras', async () => {
  const company = await client('Equipe', { admin_password: 'ClienteSeguro123' });
  const adminLogin = login({ email: 'equipe@client.test', password: 'ClienteSeguro123' });
  const context = { user: adminLogin.user };
  const employee = await call('POST', '/api/users', { name: 'Equipe Dois', email: 'equipe2@client.test', password: 'ClienteSeguro123', role: 'agent', company_id: company.company.id });
  run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (1,?,'agent',1)", [employee.id]);
  const signed = login({ email: 'equipe2@client.test', password: 'ClienteSeguro123', companySlug: 'equipe' });
  await call('PATCH', `/api/users/${employee.id}`, { is_active: false }, context);
  assert.equal(get('SELECT is_active FROM users WHERE id=?', [employee.id]).is_active, 1);
  assert.throws(() => authenticate({ headers: { cookie: cookieFor(signed), 'x-atenva-company': 'equipe' } }), /não possui acesso/);
  assert.equal(authenticate({ headers: { cookie: cookieFor(signed), 'x-atenva-company': 'atenva-demo' } }).user.companyId, 1);
  const people = await call('GET', '/api/users', {}, context);
  assert.equal(people.find(person => person.id === employee.id).is_active, 0);
  await call('PATCH', `/api/users/${employee.id}`, { is_active: true }, context);
  assert.equal(get('SELECT is_active FROM user_company_memberships WHERE company_id=? AND user_id=?', [company.company.id, employee.id]).is_active, 1);
});

test('reinicializar credenciais não concede acesso à conta principal aos clientes', async () => {
  const company = await client('Bootstrap', { admin_password: 'ClienteSeguro123' });
  ensureAdminCredentials();
  assert.equal(get('SELECT 1 FROM user_company_memberships WHERE company_id=1 AND user_id=?', [company.administrator.id]), undefined);
});

after(() => { db.close(); rmSync(directory, { recursive: true, force: true }); });
