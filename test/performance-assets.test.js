import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { createStaticAssetHandler } from '../src/static-assets.js';

test('assets revalidate, compress and invalidate after a new deployment', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'atenva-assets-'));
  const script = '/* Atenva */\n'.repeat(3000);
  writeFileSync(join(folder, 'app.js'), script);
  writeFileSync(join(folder, 'index.html'), '<html>Atenva</html>');
  const serve = createStaticAssetHandler(folder, contentType => ({ 'Content-Type': contentType || 'text/plain' }));
  const server = createServer((request, response) => serve(request, response, new URL(request.url, 'http://localhost').pathname));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const compressed = await fetch(`${base}/app.js`, { headers: { 'accept-encoding': 'br' } });
    assert.equal(compressed.headers.get('content-encoding'), 'br');
    assert.ok(Number(compressed.headers.get('content-length')) < script.length / 10);
    assert.equal(await compressed.text(), script);
    const etag = compressed.headers.get('etag');
    const unchanged = await fetch(`${base}/app.js`, { headers: { 'if-none-match': etag } });
    assert.equal(unchanged.status, 304);
    assert.equal(await unchanged.text(), '');
    writeFileSync(join(folder, 'app.js'), `${script}\n// Updated`);
    const updated = await fetch(`${base}/app.js`, { headers: { 'if-none-match': etag } });
    assert.equal(updated.status, 200);
    assert.notEqual(updated.headers.get('etag'), etag);
    assert.ok((await updated.text()).endsWith('// Updated'));
    const head = await fetch(`${base}/app.js`, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
    assert.equal((await fetch(`${base}/does-not-exist.js`)).status, 404);
    assert.equal(await (await fetch(`${base}/novo-cliente`)).text(), '<html>Atenva</html>');
  } finally {
    await new Promise(resolve => server.close(resolve));
    rmSync(folder, { recursive: true, force: true });
  }
});

test('asset handler respects rejected compression and blocks traversal', () => {
  const folder = mkdtempSync(join(tmpdir(), 'atenva-path-'));
  writeFileSync(join(folder, 'app.js'), 'const a = 1;\n'.repeat(200));
  const serve = createStaticAssetHandler(folder);
  function request(pathname, encoding) {
    const response = { writeHead(status, headers) { this.status = status; this.headers = headers; }, end(body) { this.body = body; } };
    serve({ method: 'GET', headers: { 'accept-encoding': encoding } }, response, pathname);
    return response;
  }
  try {
    assert.equal(request('/../secret.txt', '').status, 404);
    assert.equal(request('/%2e%2e/secret.txt', '').status, 404);
    assert.equal(request('/%00', '').status, 400);
    assert.equal(request('/app.js', 'br;q=0, gzip;q=0, *;q=1').headers['Content-Encoding'], undefined);
    const br = request('/app.js', 'br');
    const gzip = request('/app.js', 'gzip');
    assert.deepEqual(brotliDecompressSync(br.body), gunzipSync(gzip.body));
  } finally { rmSync(folder, { recursive: true, force: true }); }
});

test('only content-hashed build assets use immutable caching and the current shell never does',()=>{
 const folder=mkdtempSync(join(tmpdir(),'atenva-build-cache-'));mkdirSync(join(folder,'build'));writeFileSync(join(folder,'build','app-ABC12345.js'),'export const ready=true;');writeFileSync(join(folder,'build','index.html'),'<html>Optimized Atenva</html>');writeFileSync(join(folder,'index.html'),'<html>Source fallback</html>');writeFileSync(join(folder,'app.js'),'export const source=true;');const serve=createStaticAssetHandler(folder);const request=path=>{const result={writeHead(status,headers){this.status=status;this.headers=headers;},end(body){this.body=body;}};serve({method:'GET',headers:{}},result,path);return result;};try{assert.match(request('/build/app-ABC12345.js').headers['Cache-Control'],/immutable/);assert.doesNotMatch(request('/app.js').headers['Cache-Control'],/immutable/);const shell=request('/');assert.equal(shell.headers['Cache-Control'],'no-store');assert.match(shell.body.toString(),/Optimized Atenva/);assert.equal(request('/missing.js').status,404);}finally{rmSync(folder,{recursive:true,force:true});}
});
