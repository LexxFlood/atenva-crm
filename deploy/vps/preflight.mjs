import { DatabaseSync } from 'node:sqlite';
import { isAbsolute, resolve } from 'node:path';
import { statSync } from 'node:fs';

const requiredTables = ['company_profiles', 'users', 'user_company_memberships', 'sessions', 'contacts', 'conversations', 'messages'];

export function validateVpsEnvironment(env) {
  if (env.APP_STORAGE_MODE !== 'local') throw new Error('Defina APP_STORAGE_MODE=local para a implantação VPS.');
  if (env.NODE_ENV !== 'production') throw new Error('O VPS deve executar NODE_ENV=production.');
  if (!env.SESSION_SECRET?.trim()) throw new Error('Transfira o SESSION_SECRET existente antes da migração.');
  if (!env.ADMIN_EMAIL?.trim() || !(env.ADMIN_PASSWORD || env.ADMIN_PASSWORD_B64)) throw new Error('Transfira a configuração administrativa existente antes da migração.');
  if (env.RESET_ADMIN_PASSWORD === 'true') throw new Error('A migração não deve redefinir senhas administrativas.');
  if (env.HOST !== '127.0.0.1') throw new Error('O aplicativo deve escutar somente em 127.0.0.1, atrás do proxy HTTPS.');
  if (env.TRUST_PROXY !== 'true') throw new Error('Configure TRUST_PROXY=true com o proxy local que sobrescreve X-Forwarded-For.');
  const port = Number(env.PORT);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('PORT deve ser uma porta local válida, a partir de 1024.');
  if (!env.DATABASE_PATH || !isAbsolute(env.DATABASE_PATH)) throw new Error('DATABASE_PATH deve apontar para o banco persistente importado.');
  const path = resolve(env.DATABASE_PATH);
  if (['/tmp', '/var/tmp', '/run', '/dev/shm'].some(prefix => path === prefix || path.startsWith(`${prefix}/`))) throw new Error('O banco não pode ficar em armazenamento temporário.');
  let publicUrl;
  try { publicUrl = new URL(env.PUBLIC_URL); } catch { throw new Error('Defina PUBLIC_URL com o domínio HTTPS atual do Atenva.'); }
  if (publicUrl.protocol !== 'https:' || publicUrl.username || publicUrl.password || publicUrl.pathname !== '/' || publicUrl.search || publicUrl.hash) throw new Error('PUBLIC_URL deve ser uma origem HTTPS sem credenciais, caminhos ou parâmetros.');
  return { databasePath: path, port, publicUrl: publicUrl.origin };
}

// Does not import db.js: a missing file must never create a new database or demo.
export function inspectMigratedDatabase(databasePath, { adminEmail } = {}) {
  const info = statSync(databasePath, { throwIfNoEntry: false });
  if (!info?.isFile() || info.size < 100) throw new Error('Importe o banco de produção antes de iniciar; nenhum banco novo foi criado.');
  const database = new DatabaseSync(databasePath, { readOnly: true });
  try {
    if (database.prepare('PRAGMA quick_check').all().some(row => row.quick_check !== 'ok')) throw new Error('A verificação de integridade do banco falhou.');
    const tables = new Set(database.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all().map(row => row.name));
    for (const name of requiredTables) if (!tables.has(name)) throw new Error(`Banco incompleto: tabela ${name} ausente.`);
    const counts = Object.fromEntries(requiredTables.map(name => [name, database.prepare(`SELECT count(*) AS count FROM "${name}"`).get().count]));
    if (!counts.company_profiles || !counts.users || !counts.user_company_memberships) throw new Error('O banco importado não contém perfis, usuários e vínculos válidos.');
    if (adminEmail) {
      const admin = database.prepare('SELECT password_hash FROM users WHERE lower(email)=lower(?)').get(adminEmail);
      if (!admin?.password_hash) throw new Error('O administrador configurado não existe no banco importado com senha definida.');
    }
    const violations = database.prepare('PRAGMA foreign_key_check').all();
    if (violations.length) throw new Error(`O banco contém ${violations.length} referências inválidas; revise a importação antes de iniciar.`);
    return { bytes: info.size, counts };
  } finally { database.close(); }
}
