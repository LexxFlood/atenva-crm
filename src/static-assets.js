import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

const mimeTypes = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.ttf': 'font/ttf', '.woff2': 'font/woff2'
};

// Assets are compressed once per version, with bounded memory and revalidation
// on every request so unversioned JavaScript never survives a deployment.
export function createStaticAssetHandler(publicDir, securityHeaders = () => ({})) {
  const root = resolve(publicDir);
  const cache = new Map();
  let cachedBytes = 0;
  const maxCacheBytes = 24 * 1024 * 1024;

  function load(filePath, info) {
    const signature = `${info.mtimeMs}:${info.ctimeMs}:${info.size}`;
    let entry = cache.get(filePath);
    if (entry?.signature === signature) return entry;
    if (entry) { cachedBytes -= entry.bytes; cache.delete(filePath); }
    const content = readFileSync(filePath);
    const contentType = mimeTypes[extname(filePath).toLowerCase()] || 'application/octet-stream';
    const compressible = /^(text\/|application\/(javascript|json)|image\/svg)/.test(contentType) && content.length > 1024;
    entry = { signature, contentType, content, etag: `W/"${createHash('sha256').update(content).digest('base64url')}"` };
    if (compressible) {
      entry.br = brotliCompressSync(content, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } });
      entry.gzip = gzipSync(content, { level: 6 });
    }
    entry.bytes = content.length + (entry.br?.length || 0) + (entry.gzip?.length || 0);
    while (cachedBytes + entry.bytes > maxCacheBytes && cache.size) {
      const [key, oldest] = cache.entries().next().value;
      cachedBytes -= oldest.bytes;
      cache.delete(key);
    }
    if (entry.bytes <= maxCacheBytes) { cache.set(filePath, entry); cachedBytes += entry.bytes; }
    return entry;
  }

  return function serveStatic(request, response, pathname) {
    let decoded;
    try { decoded = decodeURIComponent(pathname); }
    catch { response.writeHead(400, securityHeaders()); response.end(); return; }
    if (decoded.includes('\0')) { response.writeHead(400, securityHeaders()); response.end(); return; }
    const requested = decoded === '/' ? (existsSync(resolve(root,'build/index.html'))?'build/index.html':'index.html') : decoded.replace(/^\/+/, '');
    let filePath = resolve(root, requested);
    const localPath = relative(root, filePath);
    if (isAbsolute(localPath) || localPath === '..' || localPath.startsWith(`..${sep}`) || resolve(filePath) === root) {
      response.writeHead(404, securityHeaders()); response.end(); return;
    }
    let info;
    try { info = statSync(filePath); if (!info.isFile()) info = null; } catch { info = null; }
    if (!info) {
      // Only application routes receive the SPA shell. Missing CSS/JS must
      // remain a 404 rather than receiving HTML with a successful status.
      if (extname(requested)) { response.writeHead(404, securityHeaders()); response.end(); return; }
      filePath = resolve(root,existsSync(resolve(root,'build/index.html'))?'build/index.html':'index.html');
      info = statSync(filePath);
    }
    const asset = load(filePath, info);
    const headers = { ...securityHeaders(asset.contentType), 'Cache-Control': /^build\/(?:(?:app|chunk|styles)-[a-zA-Z0-9_-]+\.(?:js|css)|asset-[a-z0-9-]+-[a-f0-9]{12}\.(?:js|png|webp|woff2))$/.test(relative(root,filePath).split(sep).join('/'))?'public, max-age=31536000, immutable':extname(filePath)==='.html'?'no-store':'public, max-age=0, must-revalidate', ETag: asset.etag, Vary: 'Accept-Encoding' };
    const matches = String(request.headers['if-none-match'] || '').split(',').map(value => value.trim().replace(/^W\//, ''));
    if (matches.includes(asset.etag.replace(/^W\//, '')) || matches.includes('*')) {
      response.writeHead(304, headers); response.end(); return;
    }
    const encodings = String(request.headers['accept-encoding'] || '').split(',').map(part => {
      const [encoding, ...parameters] = part.trim().split(';');
      const q = parameters.find(value => value.trim().startsWith('q='));
      return { encoding, quality: q ? Number(q.trim().slice(2)) : 1 };
    });
    const accepted = encoding => (encodings.find(item => item.encoding === encoding) || encodings.find(item => item.encoding === '*'))?.quality > 0;
    const encoding = asset.br && accepted('br') ? 'br' : asset.gzip && accepted('gzip') ? 'gzip' : null;
    const content = encoding ? asset[encoding] : asset.content;
    if (encoding) headers['Content-Encoding'] = encoding;
    headers['Content-Length'] = content.length;
    response.writeHead(200, headers);
    response.end(request.method === 'HEAD' ? undefined : content);
  };
}
