import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {compactSnapshotToLimit} from '../src/snapshot-compaction.js';

const folder=mkdtempSync(join(tmpdir(),'snapshot-compaction-'));
let serial=0;
after(()=>rmSync(folder,{recursive:true,force:true}));
function fixture({blob=false,pageSize=4096,journal='WAL'}={}){
 const path=join(folder,`fixture-${++serial}.sqlite`),database=new DatabaseSync(path);
 database.exec(`PRAGMA page_size=${pageSize}; PRAGMA journal_mode=${journal}; PRAGMA foreign_keys=ON;`);
 database.exec('BEGIN; CREATE TABLE parents(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT UNIQUE); CREATE TABLE children(id INTEGER PRIMARY KEY,parent_id INTEGER REFERENCES parents(id),payload BLOB); CREATE INDEX children_parent ON children(parent_id); CREATE TABLE audit(message TEXT); CREATE TRIGGER parent_audit AFTER INSERT ON parents BEGIN INSERT INTO audit VALUES(NEW.name); END; CREATE VIEW parent_names AS SELECT id,name FROM parents;');
 database.prepare('INSERT INTO parents(name) VALUES(?)').run('Pessoa íntegra, com acentos e histórico');
 database.prepare('INSERT INTO children VALUES(?,?,?)').run(1,1,blob?randomBytes(2_000_000):Buffer.from('Conteúdo original\0e binário'));
 if(!blob)for(let index=0;index<26;index++){
  database.exec(`CREATE TABLE small_${index}(id INTEGER PRIMARY KEY,value TEXT);`);
  database.prepare(`INSERT INTO small_${index} VALUES(?,?)`).run(1,`Registro ${index} preservado`);
 }
 database.exec('COMMIT');database.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
 return {path,database};
}
function snapshot(database){
 const schema=database.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY type,name").all();
 const tables=database.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all();
 const rows=tables.map(({name})=>({name,rows:database.prepare(`SELECT * FROM "${name}" ORDER BY rowid`).all().map(row=>Object.fromEntries(Object.entries(row).map(([key,value])=>[key,value instanceof Uint8Array?{bytes:value.length,sha256:createHash('sha256').update(value).digest('hex')}:value])))}));
 return {schema,rows,foreignKeys:database.prepare('PRAGMA foreign_keys').get().foreign_keys};
}
function integrity(database,expected){
 assert.deepEqual(snapshot(database),expected,'every schema object, row, binary byte and FK setting is retained');
 assert.equal(database.prepare('PRAGMA quick_check').get().quick_check,'ok');
 assert.deepEqual(database.prepare('PRAGMA foreign_key_check').all(),[]);
}

test('over-limit small-table snapshots try 2048 then 1024 and stop as soon as a layout fits',()=>{
 const {path,database}=fixture(),before=snapshot(database);
 try{
  const result=compactSnapshotToLimit(path,database,50_000);
  assert.deepEqual(result.attempts.map(item=>item.pageSize),[4096,2048,1024]);
  assert.equal(result.pageSize,1024);assert.ok(result.afterBytes<=50_000);
  assert.ok(result.beforeBytes>50_000);assert.equal(statSync(path).size,result.afterBytes);
  assert.equal(database.prepare('PRAGMA journal_mode').get().journal_mode,'wal');integrity(database,before);
 }finally{database.close();}
});

test('a snapshot already repacked to 2048 can fall through 1024 to 512 without losing records',()=>{
 const {path,database}=fixture({pageSize:2048}),before=snapshot(database);
 try{
  const result=compactSnapshotToLimit(path,database,25_000);
  assert.deepEqual(result.attempts.map(item=>item.pageSize),[2048,1024,512]);
  assert.equal(result.pageSize,512);assert.ok(result.afterBytes<=25_000);
  assert.equal(database.prepare('PRAGMA journal_mode').get().journal_mode,'wal');integrity(database,before);
  database.prepare('INSERT INTO parents(name) VALUES(?)').run('Novo registro após restaurar WAL');
  assert.equal(database.prepare('SELECT COUNT(*) AS n FROM audit').get().n,2);
  assert.equal(database.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get().busy,0);
 }finally{database.close();}
});

test('blob-heavy full snapshots keep their smallest measured layout when smaller pages increase size',()=>{
 const {path,database}=fixture({blob:true}),before=snapshot(database);
 try{
  const result=compactSnapshotToLimit(path,database,100_000);
  assert.deepEqual(result.attempts.map(item=>item.pageSize),[4096,2048,1024,512]);
  const best=result.attempts.reduce((value,item)=>item.bytes<value.bytes?item:value);
  assert.ok(result.attempts.at(-1).bytes>best.bytes,'the test genuinely exercises a worse final candidate');
  assert.equal(result.pageSize,best.pageSize);assert.equal(result.afterBytes,best.bytes);
  assert.ok(result.afterBytes>100_000,'genuinely full data is retained even when it cannot fit');
  assert.ok(result.afterBytes<=result.attempts[0].bytes);
  assert.equal(database.prepare('PRAGMA journal_mode').get().journal_mode,'wal');integrity(database,before);
 }finally{database.close();}
});

test('a failed repack restores the best prior layout and WAL before propagating the error',()=>{
 const {path,database}=fixture({blob:true}),before=snapshot(database),measured=[];
 let failed=false;
 const failing={prepare:sql=>database.prepare(sql),exec(sql){database.exec(sql);if(sql.includes('page_size=512')){failed=true;throw new Error('Synthetic failure after repack');}if(!failed)measured.push({pageSize:database.prepare('PRAGMA page_size').get().page_size,bytes:statSync(path).size});}};
 try{
  assert.throws(()=>compactSnapshotToLimit(path,failing,100_000),/Synthetic failure after repack/);
  assert.equal(database.prepare('PRAGMA journal_mode').get().journal_mode,'wal');
  const best=measured.reduce((value,item)=>item.bytes<value.bytes?item:value);
  assert.equal(database.prepare('PRAGMA page_size').get().page_size,best.pageSize);
  assert.equal(statSync(path).size,best.bytes);integrity(database,before);
 }finally{database.close();}
});

test('snapshots that fit do not vacuum or change their page layout, freelist, journal or records',()=>{
 const {path,database}=fixture({journal:'DELETE'});
 try{
  database.exec('CREATE TABLE disposable(value BLOB); INSERT INTO disposable VALUES(zeroblob(100000)); DELETE FROM disposable;');
  const before=snapshot(database),size=statSync(path).size,free=database.prepare('PRAGMA freelist_count').get().freelist_count;
  assert.ok(free>0);
  const result=compactSnapshotToLimit(path,database,size);
  assert.deepEqual(result.attempts,[]);assert.equal(result.afterBytes,size);
  assert.equal(database.prepare('PRAGMA freelist_count').get().freelist_count,free);
  assert.equal(database.prepare('PRAGMA journal_mode').get().journal_mode,'delete');integrity(database,before);
 }finally{database.close();}
});

test('fragmentation is removed before page repacking and non-WAL journal mode is preserved',()=>{
 const {path,database}=fixture({journal:'DELETE'});
 try{
  const compactSize=statSync(path).size;
  database.exec('CREATE TABLE transient(value BLOB); INSERT INTO transient VALUES(zeroblob(500000)); DELETE FROM transient;');
  const before=snapshot(database),result=compactSnapshotToLimit(path,database,compactSize+4096);
  assert.deepEqual(result.attempts.map(item=>item.pageSize),[4096]);
  assert.equal(result.pageSize,4096);assert.ok(result.afterBytes<=compactSize+4096);
  assert.equal(database.prepare('PRAGMA journal_mode').get().journal_mode,'delete');integrity(database,before);
 }finally{database.close();}
});
