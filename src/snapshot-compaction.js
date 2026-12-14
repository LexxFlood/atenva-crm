import {statSync} from 'node:fs';

const checkpoint=database=>{
  if(database.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get()?.busy)throw new Error('Banco ocupado durante a compactação. Tente novamente.');
};

// Only SQLite's physical layout changes. The caller retains its write lease
// and must still reject an oversized result before attempting any upload.
export function compactSnapshotToLimit(databasePath,database,maximumBytes){
  if(!Number.isSafeInteger(maximumBytes)||maximumBytes<=0)throw new TypeError('Limite de snapshot inválido.');
  const beforeBytes=statSync(databasePath).size;
  const originalPageSize=database.prepare('PRAGMA page_size').get().page_size;
  const result={beforeBytes,afterBytes:beforeBytes,pageSize:originalPageSize,attempts:[]};
  if(beforeBytes<=maximumBytes)return result;
  checkpoint(database);
  database.exec('VACUUM');checkpoint(database);
  let best={pageSize:originalPageSize,bytes:statSync(databasePath).size};
  result.attempts.push({...best});
  const journal=database.prepare('PRAGMA journal_mode').get().journal_mode;
  const repack=pageSize=>{
    database.exec(`PRAGMA page_size=${pageSize}; VACUUM`);
    checkpoint(database);
    return {pageSize:database.prepare('PRAGMA page_size').get().page_size,bytes:statSync(databasePath).size};
  };
  let changedJournal=false;
  try{
    if(best.bytes>maximumBytes&&originalPageSize>512){
      if(journal==='wal'){
        const mode=database.prepare('PRAGMA journal_mode=DELETE').get().journal_mode;
        if(mode!=='delete')throw new Error('Banco ocupado durante a compactação. Tente novamente.');
        changedJournal=true;
      }
      for(const pageSize of [2048,1024,512].filter(size=>size<originalPageSize)){
        const candidate=repack(pageSize);result.attempts.push(candidate);
        if(candidate.bytes<best.bytes)best=candidate;
        if(candidate.bytes<=maximumBytes)break;
      }
    }
  }finally{
    // Blob-heavy databases may grow on smaller pages. Rebuild the smallest
    // measured layout, including when none can meet the provider's capacity.
    try{
      if(database.prepare('PRAGMA page_size').get().page_size!==best.pageSize)repack(best.pageSize);
    }finally{
      if(changedJournal){
        const mode=database.prepare('PRAGMA journal_mode=WAL').get().journal_mode;
        if(mode!=='wal')throw new Error('Não foi possível restaurar o diário do banco.');
      }
    }
  }
  checkpoint(database);
  result.afterBytes=statSync(databasePath).size;
  result.pageSize=database.prepare('PRAGMA page_size').get().page_size;
  return result;
}
