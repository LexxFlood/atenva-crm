import { createServer } from 'node:http';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { gzip, gunzip } from 'node:zlib';
import { promisify } from 'node:util';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SNAPSHOT_CAPACITY_HEADER, SNAPSHOT_UPLOAD_ENCODING_HEADER } from '../../src/snapshot-capacity.js';
import { SnapshotStore } from './store.mjs';

const encodeSnapshot = promisify(gzip);
const decodeSnapshot = promisify(gunzip);

async function snapshotFromUpload(wire, encoding, maximum) {
  if (encoding === 'identity') return wire;
  try {
    return await decodeSnapshot(wire, { maxOutputLength: maximum });
  } catch (error) {
    if (error.code === 'ERR_BUFFER_TOO_LARGE') throw Object.assign(new Error('Corpo muito grande.'), { statusCode: 413 });
    throw Object.assign(new Error('Snapshot gzip inválido.'), { statusCode: 400 });
  }
}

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
          'x-content-type-options': 'nosniff', vary: 'Accept-Encoding', etag: head.etag,
          [SNAPSHOT_CAPACITY_HEADER]: String(store.maximumBytes), [SNAPSHOT_UPLOAD_ENCODING_HEADER]: 'gzip' };
        if (request.headers['if-none-match'] === head.etag) { response.writeHead(304, headers); return response.end(); }
        if (!cached || cached.etag !== head.etag) {
          const snapshot = store.read(lease);
          cached = { etag: snapshot.etag, bytes: snapshot.body };
        }
        const entry = cached;
        const wantsGzip = /\bgzip\b/i.test(request.headers['accept-encoding'] || '');
        if (wantsGzip) headers['content-encoding'] = 'gzip';
        const body = wantsGzip ? await (entry.gzip ??= encodeSnapshot(entry.bytes, { level: 1 }).catch(error => {
          entry.gzip = null;
          throw error;
        })) : entry.bytes;
        response.writeHead(200, headers);
        return response.end(body);
      }
      if (request.method === 'PUT' && !action) {
        if (!lease) return json(response, 409, { error: 'Gravação sem reserva distribuída.' });
        store.head(lease);
        const encoding = String(request.headers['content-encoding'] || 'identity').trim().toLowerCase();
        if (encoding !== 'identity' && encoding !== 'gzip') return json(response, 415, { error: 'Codificação de snapshot não suportada.' });
        // Bound wire buffers and decompression to one upload. A rejected
        // attempt has not read or saved any bytes and can safely be retried.
        if (activeUploads >= 1) return json(response, 503, { error: 'Aguarde para gravar.' });
        activeUploads++;
        try {
          const wire = await readBody(request, store.maximumBytes);
          const bytes = await snapshotFromUpload(wire, encoding, store.maximumBytes);
          const saved = store.save(bytes, lease);
          const { etag } = saved;
          if (cached?.etag !== etag) cached = { etag, bytes, ...(encoding === 'gzip' ? { gzip: wire } : {}) };
          return json(response, 200, saved);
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
