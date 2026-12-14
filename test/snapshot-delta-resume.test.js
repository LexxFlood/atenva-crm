import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { deltaBlockBytes, snapshotBlocks, snapshotDigest, readDeltaBytes } from '../src/snapshot-delta.js';

const split = bytes => { const value = snapshotBlocks(bytes); return { ...value, head: { ...value.manifest, version: 1 } }; };
function binary(blocks, hashes) {
  return new Response(Buffer.concat(hashes.map(hash => blocks.get(hash))), { headers: { 'content-type': 'application/octet-stream' } });
}

for (const isBinary of [true, false]) {
  test(`a failed ${isBinary ? 'binary' : 'JSON'} restore resumes only missing verified blocks and clears progress on success`, async () => {
    const bytes = randomBytes(deltaBlockBytes * 4 + 97), { head, blocks } = split(bytes);
    const verifiedBlocks = new Map(), firstCalls = [];
    await assert.rejects(readDeltaBytes({ head, verifiedBlocks, request: async (_action, hashes) => {
      firstCalls.push(hashes);
      if (firstCalls.length === 2) return Response.json({}, { status: 503 });
      return isBinary ? binary(blocks,hashes) : Response.json({ blocks: Object.fromEntries(hashes.map(hash => [hash,blocks.get(hash).toString('base64')])) });
    } }), /503/);
    assert.deepEqual([...verifiedBlocks.keys()], head.hashes.slice(0,1));
    for (const [hash,block] of verifiedBlocks) assert.equal(snapshotDigest(block),hash);
    const resumedCalls = [];
    const restored = await readDeltaBytes({ head, verifiedBlocks, request: async (_action, hashes) => {
      resumedCalls.push(hashes);
      return binary(blocks,hashes);
    } });
    assert.ok(restored.equals(bytes));
    assert.deepEqual(resumedCalls.flat(),head.hashes.slice(1));
    assert.equal(verifiedBlocks.size,0);
  });
}

test('a changed head reuses only referenced hashes and prunes obsolete progress before its first request', async () => {
  const a = randomBytes(deltaBlockBytes), b = randomBytes(deltaBlockBytes), c = randomBytes(deltaBlockBytes), tail = randomBytes(53);
  const old = split(Buffer.concat([a,b]));
  const current = split(Buffer.concat([a,c,tail]));
  const verifiedBlocks = new Map(old.blocks), requested = [];
  await assert.rejects(readDeltaBytes({ head: current.head, verifiedBlocks, request: async (_action,hashes) => {
    requested.push(...hashes);
    assert.equal(verifiedBlocks.has(old.head.hashes[1]),false);
    assert.deepEqual([...verifiedBlocks.keys()],[current.head.hashes[0]]);
    return Response.json({}, { status: 503 });
  } }), /503/);
  assert.deepEqual(requested,current.head.hashes.slice(1,2));
  assert.deepEqual([...verifiedBlocks.keys()],[current.head.hashes[0]]);
});

test('malicious cache values cannot bypass current block lengths, hashes or head references', async () => {
  const bytes = randomBytes(deltaBlockBytes * 3 + 71), { head,blocks } = split(bytes);
  const verifiedBlocks = new Map([
    [head.hashes[0],Buffer.alloc(deltaBlockBytes)],
    [head.hashes[1],Buffer.from('short')],
    [head.hashes[2],blocks.get(head.hashes[2]).toString('base64')],
    ['f'.repeat(64),randomBytes(100)]
  ]), requested = [];
  const restored = await readDeltaBytes({ head,verifiedBlocks,request: async (_action,hashes) => {
    if (!requested.length) assert.equal(verifiedBlocks.size,0,'all invalid or unrelated entries must be pruned before transport');
    requested.push(...hashes);
    return binary(blocks,hashes);
  } });
  assert.deepEqual(requested,head.hashes);
  assert.ok(restored.equals(bytes));
  assert.equal(verifiedBlocks.size,0);
  await assert.rejects(readDeltaBytes({ head,verifiedBlocks:{},request:async()=>assert.fail('invalid cache must fail before transport') }),/Cache/);
});

test('valid per-block progress never weakens the final whole-snapshot checksum', async () => {
  const { head,blocks } = split(randomBytes(deltaBlockBytes * 2 + 89));
  const verifiedBlocks = new Map(blocks);
  const forged = { ...head,sha256:'0'.repeat(64) };
  await assert.rejects(readDeltaBytes({ head:forged,verifiedBlocks,request:async()=>assert.fail('all blocks already verified') }),/Checksum do banco/);
  assert.equal(verifiedBlocks.size,blocks.size);
  for (const [hash,block] of verifiedBlocks) assert.equal(snapshotDigest(block),hash);
});

test('a legacy JSON block with a valid hash but wrong manifest length is never retained', async () => {
  const short = randomBytes(73), hash = snapshotDigest(short), verifiedBlocks = new Map();
  await assert.rejects(readDeltaBytes({
    head:{version:1,size:100,sha256:hash,hashes:[hash]},verifiedBlocks,
    request:async()=>Response.json({blocks:{[hash]:short.toString('base64')}})
  }),/Tamanho dos blocos/);
  assert.equal(verifiedBlocks.size,0);
});

test('complete verified progress skips both baseline and block reads and clears on success', async () => {
  const bytes = randomBytes(deltaBlockBytes + 73), { head,blocks } = split(bytes);
  const verifiedBlocks = new Map(blocks);
  const restored = await readDeltaBytes({
    head:{...head,baseline:{size:bytes.length,sha256:head.sha256}},verifiedBlocks,
    loadBaseline:async()=>assert.fail('verified progress was complete'),request:async()=>assert.fail('verified progress was complete')
  });
  assert.ok(restored.equals(bytes));
  assert.equal(verifiedBlocks.size,0);
});

test('verified baseline blocks survive a failed final frame and retry skips downloading the baseline again', async () => {
  const bytes = randomBytes(deltaBlockBytes * 4 + 73), { head,blocks } = split(bytes);
  const baselineBytes = bytes.subarray(0,deltaBlockBytes * 4), verifiedBlocks = new Map();
  const current = { ...head,baseline:{size:baselineBytes.length,sha256:snapshotDigest(baselineBytes)} };
  let baselineCalls = 0;
  const loadBaseline = async () => { baselineCalls++; return new Response(baselineBytes); };
  await assert.rejects(readDeltaBytes({ head:current,verifiedBlocks,loadBaseline,request:async(_action,hashes)=>{
    assert.deepEqual(hashes,[head.hashes.at(-1)]);
    return Response.json({}, {status:503});
  } }),/503/);
  assert.deepEqual([...verifiedBlocks.keys()],head.hashes.slice(0,4));
  const calls = [];
  const restored = await readDeltaBytes({ head:current,verifiedBlocks,loadBaseline,request:async(_action,hashes)=>{
    calls.push(...hashes);
    return binary(blocks,hashes);
  } });
  assert.equal(baselineCalls,1);
  assert.deepEqual(calls,[head.hashes.at(-1)]);
  assert.ok(restored.equals(bytes));
  assert.equal(verifiedBlocks.size,0);
});

test('unrelated or corrupt progress does not suppress the original baseline recovery path', async () => {
  const bytes = randomBytes(deltaBlockBytes + 73), { head } = split(bytes);
  const verifiedBlocks = new Map([[head.hashes[0],Buffer.alloc(deltaBlockBytes)],['f'.repeat(64),Buffer.alloc(100)]]);
  let calls = 0;
  const restored = await readDeltaBytes({
    head:{...head,baseline:{size:bytes.length,sha256:head.sha256}},verifiedBlocks,
    loadBaseline:async()=>{calls++;return new Response(bytes);},request:async()=>assert.fail('complete baseline requires no block request')
  });
  assert.equal(calls,1);
  assert.ok(restored.equals(bytes));
});
