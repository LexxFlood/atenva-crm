import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const folder=mkdtempSync(join(tmpdir(),'atenva-meta-page-routing-'));
process.env.DATABASE_PATH=join(folder,'test.sqlite');
process.env.INTEGRATION_ENCRYPTION_KEY='fixture-meta-page-routing-key';
const { db, run }=await import('../src/db.js');
const { companyForMetaPage }=await import('../src/integrations.js');

function company(name,status='active') {
  return Number(run('INSERT INTO company_profiles(name,slug,status) VALUES(?,?,?)',[name,name,status]).lastInsertRowid);
}
function bind(companyId,pages) {
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY).digest(),iv);
  const ciphertext=Buffer.concat([cipher.update(JSON.stringify({pages}),'utf8'),cipher.final()]);
  const value=['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),ciphertext.toString('base64url')].join('.');
  run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[`integration:meta-marketing:${companyId}`,value]);
}

test('Meta Page webhook resolves a unique owner, never the first of conflicting tenants',()=>{
  const first=company('page-routing-first'),second=company('page-routing-second');
  bind(first,[{id:'91001'},{id:'91001'}]);
  assert.equal(companyForMetaPage('91001'),first);
  assert.equal(companyForMetaPage('missing'),null);
  assert.equal(companyForMetaPage(''),null);
  bind(second,[{id:'91001'},{id:'91002'}]);
  assert.equal(companyForMetaPage('91001'),null);
  assert.equal(companyForMetaPage('91002'),second);
  bind(first,[{id:'91003'}]);
  assert.equal(companyForMetaPage('91001'),second);
  assert.equal(companyForMetaPage('91003'),first);
});

test('suspending a tenant does not release its Page for ambiguous delivery to another tenant',()=>{
  const first=company('page-routing-suspended','suspended'),second=company('page-routing-active');
  bind(first,[{id:'92001'}]);
  bind(second,[{id:'92001'}]);
  assert.equal(companyForMetaPage('92001'),null);
});

after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
