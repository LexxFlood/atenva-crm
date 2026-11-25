import { DatabaseSync, backup } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { closeSync, chmodSync, existsSync, mkdirSync, openSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { inspectMigratedDatabase } from '../vps/preflight.mjs';

import { ORACLE_SNAPSHOT_BYTES } from '../../src/snapshot-capacity.js';
export const MAX_SNAPSHOT_BYTES = ORACLE_SNAPSHOT_BYTES;
export const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const failure = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const snapshotTag = (version, hash) => `"snapshot-${version}-${hash.slice(0,16)}"`;

function inspectBytes(bytes, directory, maximumBytes = MAX_SNAPSHOT_BYTES) {
  if (bytes.length < 100 || bytes.length > maximumBytes) throw failure(413, 'Tamanho de banco inválido.');
  if (bytes.subarray(0, 15).toString() !== 'SQLite format 3') throw failure(400, 'Arquivo SQLite inválido.');
  const path = join(directory, `snapshot-validation-${randomUUID()}.sqlite`);
  try {
    writeFileSync(path, bytes, { flag: 'wx', mode: 0o600 });
    return inspectMigratedDatabase(path);
  } catch (error) {
    if (error.statusCode) throw error;
    throw failure(400, 'Integridade do banco não confirmada.');
  } finally {
    try { unlinkSync(path); } catch {}
  }
}

export function initializeSnapshotStore({ path, sourcePath, company, version, expectedSha256 }) {
  if (!isAbsolute(path) || !/^[a-z0-9-]{2,80}$/.test(company) || !Number.isSafeInteger(version) || version < 1) {
    throw new Error('Informe caminho absoluto, empresa e versão de origem válidos.');
  }
  const source = readFileSync(sourcePath);
  if (!expectedSha256 || digest(source) !== expectedSha256) throw new Error('Hash da origem não confere.');
  const integrity = inspectMigratedDatabase(sourcePath);
  if (source.length > MAX_SNAPSHOT_BYTES) throw new Error('A origem excede o limite de snapshot.');
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const descriptor = openSync(path, 'wx', 0o600); // Never replace a store already receiving writes.
  closeSync(descriptor);
  let db;
  try {
    db = new DatabaseSync(path);
    db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
      CREATE TABLE snapshots (
        company TEXT PRIMARY KEY, body BLOB NOT NULL, size INTEGER NOT NULL,
        version INTEGER NOT NULL, digest TEXT NOT NULL, updated_at TEXT NOT NULL,
        lease_token TEXT, lease_holder TEXT, lease_expires INTEGER NOT NULL DEFAULT 0
      ) STRICT;`);
    db.prepare('INSERT INTO snapshots(company,body,size,version,digest,updated_at) VALUES (?,?,?,?,?,?)')
      .run(company, source, source.length, version, expectedSha256, new Date().toISOString());
  } catch (error) {
    db?.close(); db = null;
    for (const suffix of ['', '-wal', '-shm']) { try { unlinkSync(path + suffix); } catch {} }
    throw error;
  } finally { db?.close(); }
  return { company, version, sha256: expectedSha256, ...integrity };
}

export class SnapshotStore {
  constructor({ path, company, now = Date.now, leaseMilliseconds = 300_000, readOnly = false, maximumBytes = MAX_SNAPSHOT_BYTES }) {
    if (!Number.isSafeInteger(maximumBytes) || maximumBytes < 100 || maximumBytes > MAX_SNAPSHOT_BYTES) throw new Error('Capacidade de snapshot inválida.');
    this.maximumBytes = maximumBytes;
    if (!isAbsolute(path) || !statSync(path, { throwIfNoEntry: false })?.isFile()) throw new Error('Importe o armazenamento antes de iniciar.');
    this.path = path;
    this.company = company;
    this.now = now;
    this.leaseMilliseconds = leaseMilliseconds;
    this.db = new DatabaseSync(path, { readOnly });
    try {
      this.db.exec('PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=5000;');
      if (!readOnly) this.db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;');
      const row = this.db.prepare('SELECT company,version,size,digest FROM snapshots WHERE company=?').get(company);
      if (!row || this.db.prepare('SELECT count(*) AS n FROM snapshots').get().n !== 1) throw new Error('Armazenamento não corresponde à empresa configurada.');
      if (this.db.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw new Error('Armazenamento corrompido.');
      const body = this.db.prepare('SELECT body FROM snapshots WHERE company=?').get(company).body;
      if (body.length !== row.size || digest(body) !== row.digest) throw new Error('Integridade do snapshot não confere.');
    } catch (error) { this.db.close(); throw error; }
  }

  transaction(callback) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = callback(); this.db.exec('COMMIT'); return result; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }

  head(lease = '') {
    const row = this.db.prepare('SELECT version,size,digest,lease_token,lease_expires FROM snapshots WHERE company=?').get(this.company);
    if (!row) throw failure(503, 'Snapshot indisponível.');
    if (lease && (row.lease_token !== lease || row.lease_expires <= this.now())) throw failure(409, 'Reserva expirada ou inválida.');
    return { version: row.version, size: row.size, digest: row.digest, etag: snapshotTag(row.version, row.digest) };
  }

  read(lease = '') {
    const head = this.head(lease);
    const body = Buffer.from(this.db.prepare('SELECT body FROM snapshots WHERE company=?').get(this.company).body);
    return { ...head, body };
  }

  acquire(owner) {
    if (typeof owner !== 'string' || !owner.length || owner.length > 120) throw failure(400, 'Responsável pela reserva inválido.');
    return this.transaction(() => {
      const row = this.db.prepare('SELECT version,lease_token,lease_holder,lease_expires FROM snapshots WHERE company=?').get(this.company);
      if (row.lease_token && row.lease_expires > this.now() && row.lease_holder !== owner) throw failure(423, 'Snapshot ocupado.');
      const lease = row.lease_token && row.lease_expires > this.now() ? row.lease_token : randomUUID();
      this.db.prepare('UPDATE snapshots SET lease_token=?,lease_holder=?,lease_expires=? WHERE company=?')
        .run(lease, owner, this.now() + this.leaseMilliseconds, this.company);
      return { lease, version: row.version };
    });
  }

  save(bytes, lease) {
    if (!lease) throw failure(409, 'Gravação sem reserva distribuída.');
    this.head(lease);
    inspectBytes(bytes, dirname(this.path), this.maximumBytes);
    const hash = digest(bytes);
    return this.transaction(() => {
      const head = this.head(lease);
      if (head.digest === hash) return { saved: true, bytes: bytes.length, version: head.version, etag: head.etag };
      this.db.prepare('UPDATE snapshots SET body=?,size=?,version=version+1,digest=?,updated_at=? WHERE company=?')
        .run(bytes, bytes.length, hash, new Date(this.now()).toISOString(), this.company);
      const version = head.version + 1;
      return { saved: true, bytes: bytes.length, version, etag: snapshotTag(version, hash) };
    });
  }

  release(lease) {
    if (!lease) throw failure(400, 'Reserva ausente.');
    return this.transaction(() => Boolean(this.db.prepare('UPDATE snapshots SET lease_token=NULL,lease_holder=NULL,lease_expires=0 WHERE company=? AND lease_token=?')
      .run(this.company, lease).changes));
  }

  close() { this.db.close(); }
}

export async function backupSnapshotStore({ path, company, directory }) {
  const store = new SnapshotStore({ path, company, readOnly: true });
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const destination = join(directory, `snapshot-store-${new Date().toISOString().replace(/[:.]/g,'-')}-${randomUUID()}.sqlite`);
  try {
    if (existsSync(destination)) throw new Error('Destino de backup já existe.');
    await backup(store.db, destination);
    chmodSync(destination, 0o600);
    // The wrapper retains old BLOB pages as snapshots grow. Compact only this
    // new, offline backup; never VACUUM or change a lease in the live store.
    const copy = new DatabaseSync(destination);
    try {
      const state = () => copy.prepare('SELECT company,size,version,digest,updated_at,lease_token,lease_holder,lease_expires FROM snapshots ORDER BY company').all();
      const before = JSON.stringify(state());
      copy.exec('VACUUM');
      if (JSON.stringify(state()) !== before || copy.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw new Error('A compactação alterou a integridade do backup.');
    } finally { copy.close(); }
    if (statSync(destination).size > 64_000_000) throw new Error('Backup excede o limite verificado de 64 MB.');
    const restored = new SnapshotStore({ path: destination, company, readOnly: true });
    try {
      const snapshot = restored.read();
      const integrity = inspectBytes(snapshot.body, directory);
      const report = { file: destination, company, version: snapshot.version, bytes: statSync(destination).size,
        sha256: digest(readFileSync(destination)), snapshot_sha256: snapshot.digest, counts: integrity.counts };
      writeFileSync(destination + '.json', JSON.stringify(report, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
      return report;
    } finally { restored.close(); }
  } finally { store.close(); }
}

export function exportSnapshot({ path, company, destination }) {
  const store = new SnapshotStore({ path, company, readOnly: true });
  try {
    const snapshot = store.read();
    writeFileSync(destination, snapshot.body, { flag: 'wx', mode: 0o600 });
    return { version: snapshot.version, sha256: snapshot.digest, ...inspectMigratedDatabase(destination) };
  } finally { store.close(); }
}
