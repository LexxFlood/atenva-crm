import { execFileSync } from 'node:child_process';
import { readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { backupSnapshotStore } from './store.mjs';

const directory = '/var/lib/atenva/snapshot-backups';
const report = await backupSnapshotStore({ path: process.env.SNAPSHOT_STORE_PATH,
  company: process.env.SNAPSHOT_COMPANY, directory });
const output = execFileSync('/opt/atenva/backup-sdk/bin/python',
  [join(dirname(fileURLToPath(import.meta.url)), 'upload-backup.py'), report.file],
  { encoding: 'utf8', timeout: 180000, stdio: ['ignore', 'pipe', 'inherit'] });
const uploaded = JSON.parse(output);
if (!uploaded.remote_checksum_verified || uploaded.sha256 !== report.sha256) throw new Error('External backup not confirmed');
writeFileSync('/var/lib/atenva/last-external-backup.json', JSON.stringify(uploaded) + '\n', { mode: 0o600 });
// Retain seven verified local recovery points; failed uploads never prune them.
const files = readdirSync(directory).filter(name => /^snapshot-store-.*\.sqlite$/.test(name))
  .map(name => join(directory, name)).filter(path => statSync(path).isFile())
  .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
for (const path of files.slice(7)) {
  unlinkSync(path);
  try { unlinkSync(path + '.json'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
}
console.log(JSON.stringify(uploaded));
