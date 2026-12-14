// Kept as a compatibility entrypoint for existing deployment scripts/tests.
// The Edge Function and the tests import the same implementation.
export { createSnapshotResponder, snapshotResponse } from '../../supabase/functions/database-snapshot/snapshot-response.js';
