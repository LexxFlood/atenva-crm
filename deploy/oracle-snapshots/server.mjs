import { createServer } from 'node:http';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SNAPSHOT_CAPACITY_HEADER } from '../../src/snapshot-capacity.js';
import { SnapshotStore } from './store.mjs';

async function readBody(request, maximum) {
  if (Number(request.headers['content-length'] || 0) > maximum) throw Object.assign(new Error('Corpo muito grande.'), { statusCode: 413 });
  const chunks = []; let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maximum) throw Object.assign(new Error('Corpo muito grande.'), { statusCode: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

export function createSnapshotServer({ store, key, company }) {
  if (typeof key !== 'string' || key.length < 32) throw new Error('Configure uma credencial exclusiva para o serviço de dados.');
  const expected = createHash('sha256').update(key).digest();
  const json = (response, status, payload) => {
    response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    response.end(JSON.stringify(payload));
  };
  let cached = null, activeUploads = 0;
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://localhost');
      if (url.pathname === '/healthz' && request.method === 'GET') { store.head(); return json(response, 200, { ok: true }); }
      if (url.pathname !== '/snapshot') return json(response, 404, { error: 'Não encontrado.' });
      const supplied = request.headers['x-atenva-sync-key'];
      if (typeof supplied !== 'string' || supplied.length > 512 || !timingSafeEqual(expected, createHash('sha256').update(supplied).digest())) {
        return json(response, 403, { error: 'Credencial inválida.' });
      }
      if (url.searchParams.get('company') !== company) return json(response, 403, { error: 'Empresa não autorizada.' });
      const lease = String(request.headers['x-atenva-snapshot-lease'] || '');
      const action = url.searchParams.get('action') || '';
      if (request.method === 'POST' && action === 'acquire') {
        let body;
        try { body = JSON.parse((await readBody(request, 4096)).toString()); }
        catch (error) { if (error.statusCode) throw error; return json(response, 400, { error: 'JSON inválido.' }); }
        return json(response, 200, store.acquire(body.owner ?? randomUUID()));
      }
      if (request.method === 'DELETE' && action === 'release') {
        const released = store.release(lease);
        return json(response, released ? 200 : 404, { released });
      }
      if (request.method === 'GET' && !action) {
        const head = store.head(lease); // Recheck lease before cache/304, including after restart.
        const headers = { 'content-type': 'application/octet-stream', 'cache-control': 'no-store',
          'x-content-type-options': 'nosniff', vary: 'Accept-Encoding', etag: head.etag, [SNAPSHOT_CAPACITY_HEADER]: String(store.maximumBytes) };
        if (request.headers['if-none-match'] === head.etag) { response.writeHead(304, headers); return response.end(); }
        if (!cached || cached.etag !== head.etag) {
          const snapshot = store.read(lease);
          cached = { etag: snapshot.etag, bytes: snapshot.body, gzip: gzipSync(snapshot.body) };
        }
        const gzip = /\bgzip\b/i.test(request.headers['accept-encoding'] || '');
        if (gzip) headers['content-encoding'] = 'gzip';
        response.writeHead(200, headers);
        return response.end(gzip ? cached.gzip : cached.bytes);
      }
      if (request.method === 'PUT' && !action) {
        if (!lease) return json(response, 409, { error: 'Gravação sem reserva distribuída.' });
        store.head(lease);
        // Two 30 MB uploads retain the previous four-by-15 MB buffer budget.
        if (activeUploads >= 2) return json(response, 503, { error: 'Aguarde para gravar.' });
        activeUploads++;
        try {
          const bytes = await readBody(request, store.maximumBytes);
          return json(response, 200, store.save(bytes, lease));
        } finally { activeUploads--; }
      }
      return json(response, 405, { error: 'Método não permitido.' });
    } catch (error) {
      if (!response.headersSent && !response.destroyed) json(response, error.statusCode || 500, { error: error.statusCode ? error.message : 'Serviço de dados indisponível.' });
      if (!error.statusCode) console.error('Snapshot service error:', error.code || 'INTERNAL_ERROR');
    }
  });
  server.requestTimeout = 20000;
  server.headersTimeout = 10000;
  server.keepAliveTimeout = 5000;
  server.maxRequestsPerSocket = 100;
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(resolve(process.argv[1]))).href) {
  const host = process.env.SNAPSHOT_HOST || '127.0.0.1';
  const port = Number(process.env.SNAPSHOT_PORT || 3211);
  if (host !== '127.0.0.1' || !Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Use uma porta local atrás do proxy HTTPS.');
  const company = process.env.SNAPSHOT_COMPANY;
  const store = new SnapshotStore({ path: process.env.SNAPSHOT_STORE_PATH || '', company });
  const server = createSnapshotServer({ store, company, key: process.env.SNAPSHOT_ACCESS_KEY });
  server.listen(port, host, () => console.log('Atenva snapshot service ready on loopback.'));
  function stop() { server.close(() => { store.close(); process.exit(0); }); }
  process.once('SIGTERM', stop); process.once('SIGINT', stop);
}
