// Decimal byte limits match the proxy and remain within the existing 64 MB backup budget.
export const LEGACY_SNAPSHOT_BYTES = 15_000_000;
export const ORACLE_SNAPSHOT_BYTES = 50_000_000;
export const SNAPSHOT_CAPACITY_HEADER = 'x-atenva-snapshot-max-bytes';
export const SNAPSHOT_UPLOAD_ENCODING_HEADER = 'x-atenva-snapshot-upload-encoding';
