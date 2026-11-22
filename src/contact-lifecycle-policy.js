// Pure policy shared by lifecycle storage, ingestion and reporting. Canonical
// names preserve legacy classification history rather than rewriting records.
export function contactTypeSql(alias='ct'){if(!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(alias))throw new TypeError('Invalid SQL alias');return `(CASE WHEN ${alias}.commercial_type IN ('supplier','other') THEN 'other' WHEN ${alias}.commercial_type IN ('employee','collaborator','staff') THEN 'staff' WHEN ${alias}.commercial_type IN ('lead','prospect','customer','partner') THEN ${alias}.commercial_type WHEN ${alias}.lifecycle='customer' OR ${alias}.qualification='customer' THEN 'customer' ELSE 'lead' END)`;}
export const commercialContactSql=(alias='ct')=>`${contactTypeSql(alias)} IN ('lead','prospect')`;
export const inboundLeadSql=(alias='ct')=>`${contactTypeSql(alias)}='lead'`;
export function contactPipelineSql(contactAlias='ct',pipelineAlias='p'){if(!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(pipelineAlias))throw new TypeError('Invalid SQL alias');return `((${commercialContactSql(contactAlias)} AND ${pipelineAlias}.kind<>'customers') OR (${contactTypeSql(contactAlias)}='customer' AND ${pipelineAlias}.kind='customers'))`;}
