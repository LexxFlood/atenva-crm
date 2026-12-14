import { DatabaseSync, backup } from 'node:sqlite';
import { chmodSync, createReadStream, linkSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspectMigratedDatabase } from './preflight.mjs';

export async function createDatabaseBackup(databasePath, directory) {
  inspectMigratedDatabase(databasePath);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const name = `atenva-${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID()}.sqlite`;
  const destination = join(directory, name);
  const temporary = `${destination}.partial`;
  const source = new DatabaseSync(databasePath, { readOnly: true });
  let installed = false;
  try {
    // The SQLite backup API includes committed WAL data; copying only .db does not.
    await backup(source, temporary);
    chmodSync(temporary, 0o600);
    const integrity = inspectMigratedDatabase(temporary);
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(temporary)) hash.update(chunk);
    const sha256 = hash.digest('hex');
    linkSync(temporary, destination); // Atomic, refuses to overwrite any existing file.
    installed = true;
    const report = { file: name, sha256, ...integrity };
    writeFileSync(`${destination}.json`, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
    return report;
  } catch (error) {
    // Only remove files created by this invocation, never previous backups.
    if (installed) { try { unlinkSync(destination); } catch {} }
    throw error;
  } finally {
    source.close();
    try { unlinkSync(temporary); } catch {}
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (!process.env.DATABASE_PATH || !process.env.BACKUP_DIRECTORY) throw new Error('Defina DATABASE_PATH e BACKUP_DIRECTORY.');
    console.log(JSON.stringify(await createDatabaseBackup(process.env.DATABASE_PATH, process.env.BACKUP_DIRECTORY)));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
