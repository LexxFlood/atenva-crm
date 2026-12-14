import { initializeSnapshotStore, backupSnapshotStore, exportSnapshot, SnapshotStore } from './store.mjs';
const [command, ...args] = process.argv.slice(2);
try {
  let result;
  if (command === 'init' && args.length === 5) {
    const [path, sourcePath, company, version, expectedSha256] = args;
    result = initializeSnapshotStore({ path, sourcePath, company, version: Number(version), expectedSha256 });
  } else if (command === 'backup' && args.length === 3) {
    const [path, company, directory] = args;
    result = await backupSnapshotStore({ path, company, directory });
  } else if (command === 'export' && args.length === 3) {
    const [path, company, destination] = args;
    result = exportSnapshot({ path, company, destination });
  } else if (command === 'verify' && args.length === 2) {
    const store = new SnapshotStore({ path: args[0], company: args[1], readOnly: true });
    try { const head = store.head(); result = { version: head.version, bytes: head.size, sha256: head.digest }; }
    finally { store.close(); }
  } else {
    console.log('Usage: manage.mjs init STORE SOURCE COMPANY VERSION SHA256 | backup STORE COMPANY DIRECTORY | export STORE COMPANY DESTINATION | verify STORE COMPANY');
    process.exitCode = command === '--help' ? 0 : 1;
  }
  if (result) console.log(JSON.stringify(result));
} catch (error) {
  console.error('Snapshot management failed:', error.message);
  process.exitCode = 1;
}
