import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';

export const deltaBlockBytes = 524288;
export const deltaMaxBytes = 128_000_000;
const baselineMaxBytes = 50_000_000;
// Uploads stay near 1.4 MiB JSON. Cold restores keep single-block reads and
// preserve progress one block at a time on slow connections.
const batchSize = 2;
const warmReadBatchSize = 2;
const maxWarmMissingBlocks = 8;
const validHash = /^[a-f0-9]{64}$/;
export const snapshotDigest = bytes => createHash('sha256').update(bytes).digest('hex');

export function snapshotBlocks(bytes) {
  const hashes = [], blocks = new Map();
  for (let start = 0; start < bytes.length; start += deltaBlockBytes) {
    const block = bytes.subarray(start, start + deltaBlockBytes);
    const hash = snapshotDigest(block);
    hashes.push(hash);
    blocks.set(hash, block);
  }
  return { manifest: { size: bytes.length, sha256: snapshotDigest(bytes), hashes }, blocks };
}

function batches(items, size = batchSize) {
  const output = [];
  for (let offset = 0; offset < items.length; offset += size) output.push(items.slice(offset, offset + size));
  return output;
}

export function validateDeltaHead(head) {
  if (!Number.isSafeInteger(head?.version) || head.version < 1 ||
      !Number.isSafeInteger(head.size) || head.size < 100 || head.size > deltaMaxBytes ||
      !validHash.test(head.sha256) || !Array.isArray(head.hashes) ||
      head.hashes.length !== Math.ceil(head.size / deltaBlockBytes) ||
      head.hashes.some(hash => !validHash.test(hash) || typeof hash !== 'string')) {
    throw new Error('Manifesto do banco persistente inválido.');
  }
  return head;
}

async function requireJson(response) {
  if (!response.ok) throw Object.assign(new Error(`Falha na persistência Supabase (${response.status}).`), {
    statusCode: 503, code: response.status === 402 ? 'SNAPSHOT_QUOTA' : 'SNAPSHOT_UNAVAILABLE'
  });
  return response.json();
}

async function readBinaryBlocks(response, hashes, lengths) {
  const expected=hashes.reduce((sum,hash)=>sum+lengths.get(hash),0);
  const declared=response.headers.get('content-length');
  const encoded=response.headers.get('content-encoding');
  if(declared!==null&&(!/^\d+$/.test(declared)||!Number.isSafeInteger(Number(declared))||
      ((!encoded||encoded==='identity')&&Number(declared)!==expected))){
    await response.body?.cancel();
    throw new Error('Tamanho dos blocos persistentes inválido.');
  }
  const reader=response.body?.getReader();
  if(!reader)throw new Error('Blocos do banco persistente ausentes.');
  // The validated manifest bounds this allocation, never the remote header.
  const bytes=Buffer.allocUnsafe(expected);let offset=0;
  try{
    while(true){
      const {done,value}=await reader.read();if(done)break;
      if(value.byteLength>expected-offset)throw new Error('Tamanho dos blocos persistentes inválido.');
      bytes.set(value,offset);offset+=value.byteLength;
    }
    if(offset!==expected)throw new Error('Tamanho dos blocos persistentes inválido.');
  }catch(error){await reader.cancel().catch(()=>{});throw error;}
  finally{reader.releaseLock();}
  const blocks=new Map();offset=0;
  for(const hash of hashes){
    const block=bytes.subarray(offset,offset+lengths.get(hash));offset+=block.length;
    if(snapshotDigest(block)!==hash)throw new Error('Checksum do bloco persistente inválido.');
    blocks.set(hash,block);
  }
  return blocks;
}

export async function readDeltaBytes({ head, cached, request, loadBaseline, verifiedBlocks, preferBaseline=false }) {
  validateDeltaHead(head);
  if (verifiedBlocks !== undefined && !(verifiedBlocks instanceof Map)) throw new Error('Cache dos blocos persistentes inválido.');
  const blocks = new Map();
  const lengths = new Map();
  for (const [index,hash] of head.hashes.entries()) {
    const length = Math.min(deltaBlockBytes,head.size-index*deltaBlockBytes);
    if (lengths.has(hash) && lengths.get(hash) !== length) throw new Error('Manifesto do banco persistente inválido.');
    lengths.set(hash,length);
  }
  // Partial progress is only an optimization: validate every retained byte
  // against this freshly authenticated head and discard anything else.
  for (const [hash,block] of verifiedBlocks || []) {
    if (!lengths.has(hash) || !Buffer.isBuffer(block) || block.length !== lengths.get(hash) || snapshotDigest(block) !== hash) {
      verifiedBlocks.delete(hash);
      continue;
    }
    const retained = Buffer.from(block);
    verifiedBlocks.set(hash,retained);
    blocks.set(hash,retained);
  }
  const retain = (hash,block) => {
    if (block.length !== lengths.get(hash)) throw new Error('Tamanho dos blocos persistentes inválido.');
    // Own only this block's bytes, rather than keeping an obsolete frame alive
    // through a subarray. The map is bounded by the current head's references.
    const retained = verifiedBlocks ? Buffer.from(block) : block;
    blocks.set(hash,retained);
    verifiedBlocks?.set(hash,retained);
  };
  if (!cached && (blocks.size === 0||preferBaseline) && loadBaseline && Number.isSafeInteger(head.baseline?.size) &&
      head.baseline.size >= 100 && head.baseline.size <= baselineMaxBytes &&
      validHash.test(head.baseline.sha256)) {
    try {
      const baseline = await loadBaseline();
      if (baseline.ok) {
        const bytes = Buffer.from(await baseline.arrayBuffer());
        // The private baseline pointer may advance after HEAD while a warmer
        // finishes. An exact current digest is sufficient even if the older
        // baseline metadata described a different file size or checksum.
        if (bytes.length === head.size && snapshotDigest(bytes) === head.sha256) {
          verifiedBlocks?.clear();
          return bytes;
        }
        if (bytes.length === head.baseline.size) {
          const { manifest } = snapshotBlocks(bytes);
          if (manifest.sha256 === head.baseline.sha256) cached = { bytes, head: manifest };
        }
      } else {
        await baseline.body?.cancel();
      }
    } catch { /* The authoritative manifest remains sufficient to recover. */ }
  }
  const missing = [];
  const reusable = new Map();
  if (cached?.head && cached?.bytes) {
    for (const [index, hash] of cached.head.hashes.entries()) {
      const offset = index * deltaBlockBytes;
      reusable.set(hash, cached.bytes.subarray(offset, offset + deltaBlockBytes));
    }
  }
  for (const hash of new Set(head.hashes)) {
    if (blocks.has(hash)) continue;
    const reused = reusable.get(hash);
    if (reused && reused.length === lengths.get(hash) && snapshotDigest(reused) === hash) retain(hash,reused);
    else missing.push(hash);
  }
  async function readFrame(hashes,signal){
    const response=await request('blocks',hashes,signal);
    if(response.ok&&response.headers.get('content-type')?.includes('application/octet-stream')){
      for(const [hash,block]of await readBinaryBlocks(response,hashes,lengths))retain(hash,block);
      return;
    }
    const retryIndividually=hashes.length>1&&[408,422,429,500,502,503,504].includes(response.status);
    if(retryIndividually){
      await response.body?.cancel().catch(()=>{});
      throw Object.assign(new Error('Frame persistente indisponível.'),{retryIndividually:true});
    }
    const reply=await requireJson(response);
    for(const hash of hashes){
      if(typeof reply.blocks?.[hash]!=='string')throw new Error('Bloco do banco persistente ausente.');
      const block=Buffer.from(reply.blocks[hash],'base64');
      if(snapshotDigest(block)!==hash)throw new Error('Checksum do bloco persistente inválido.');
      retain(hash,block);
    }
  }
  // Transfer small warm updates with fewer round trips. Only one frame is
  // in flight. A slow frame falls back to the existing single-block policy.
  let frameSize=cached&&missing.length<=maxWarmMissingBlocks?warmReadBatchSize:1;
  for(let offset=0;offset<missing.length;){
    const hashes=missing.slice(offset,offset+frameSize);
    const deadline=hashes.length>1?AbortSignal.timeout(2500):undefined;
    try{
      await readFrame(hashes,deadline);
      offset+=hashes.length;
    }catch(error){
      if(!deadline||(!deadline.aborted&&!error.retryIndividually))throw error;
      frameSize=1;
    }
  }
  const pieces = head.hashes.map(hash => blocks.get(hash));
  const length = pieces.reduce((sum, block) => sum + block.length, 0);
  if (length !== head.size) throw new Error('Tamanho do banco persistente inválido.');
  const bytes = Buffer.concat(pieces, length);
  if (snapshotDigest(bytes) !== head.sha256) throw new Error('Checksum do banco persistente inválido.');
  verifiedBlocks?.clear();
  return bytes;
}

export async function writeDeltaBytes({ bytes, previous, request }) {
  if (bytes.length < 100 || bytes.length > deltaMaxBytes) throw new Error('Tamanho do banco persistente inválido.');
  const { manifest, blocks } = snapshotBlocks(bytes);
  const existing = new Set(previous?.hashes || []);
  const payload = batches([...blocks.entries()].filter(([hash]) => !existing.has(hash)));
  const encode = entries => Object.fromEntries(entries.map(([hash, block]) => [hash, block.toString('base64')]));
  const last = encode(payload.pop() || []);
  for (const batch of payload) await requireJson(await request('stage', { blocks: encode(batch) }));
  const base = previous?.version || 0;
  const result = await requireJson(await request('commit', { base, manifest, blocks: last }));
  if (result.version !== base + 1) throw new Error('Versão gravada do Supabase inválida.');
  const head = { ...manifest, version: result.version };
  return { head, etag: `"delta-${head.version}-${head.sha256.slice(0,16)}"` };
}
