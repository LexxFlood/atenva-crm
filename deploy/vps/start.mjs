import '../../src/env.js';
import { validateVpsEnvironment, inspectMigratedDatabase } from './preflight.mjs';

// These changes apply only to this explicit VPS entrypoint, never to Vercel.
// Load env.js first so a legacy .env cannot reactivate snapshot synchronization.
const settings = validateVpsEnvironment(process.env);
const database = inspectMigratedDatabase(settings.databasePath, { adminEmail: process.env.ADMIN_EMAIL });
process.env.SUPABASE_SNAPSHOT_URL = '';
delete process.env.ORACLE_SNAPSHOT_URL;
delete process.env.ORACLE_SNAPSHOT_KEY;
delete process.env.VERCEL;
console.log('Atenva VPS: banco persistente validado; sincronização de snapshots desativada.', database.counts);
await import('../../server.js');
