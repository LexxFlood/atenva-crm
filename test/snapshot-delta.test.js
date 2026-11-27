import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { deltaBlockBytes, readDeltaBytes, writeDeltaBytes } from '../src/snapshot-delta.js';

function transport() {
  const objects = new Map();
  let current;
  const traffic = { sent: 0, received: 0, stages: 0 };
  async function request(action, data) {
    if (action === 'blocks') {
      const blocks = Object.fromEntries(data.map(hash => [hash, objects.get(hash)]));
      traffic.received += Object.values(blocks).reduce((bytes, value) => bytes + Buffer.from(value, 'base64').length, 0);
      return Response.json({ blocks });
    }
    for (const [hash, encoded] of Object.entries(data.blocks)) {
      traffic.sent += Buffer.from(encoded, 'base64').length;
      objects.set(hash, encoded);
    }
    if (action === 'stage') {
      traffic.stages++;
      return Response.json({ staged: true });
    }
    if ((current?.version || 0) !== data.base) return Response.json({}, { status: 409 });
    current = { ...data.manifest, version: data.base + 1 };
    return Response.json({ version: current.version });
  }
  return { request, traffic };
}

test('integral restore, reordered blocks and low transfer on small updates', async () => {
  const { request, traffic } = transport();
  const original = randomBytes(42_573_824);
  const first = await writeDeltaBytes({ bytes: original, request });
  assert.ok(traffic.stages > 0);
  const cold = await readDeltaBytes({ head: first.head, request });
  assert.ok(cold.equals(original));
  const changed = Buffer.from(original);
  changed.set([1,2,3,4], deltaBlockBytes + 12);
  traffic.sent = traffic.received = 0;
  const second = await writeDeltaBytes({ bytes: changed, previous: first.head, request });
  const cached = { head: first.head, bytes: cold };
  const warm = await readDeltaBytes({ head: second.head, cached, request });
  assert.ok(warm.equals(changed));
  assert.equal(traffic.sent, deltaBlockBytes);
  assert.equal(traffic.received, deltaBlockBytes);
  const moved = Buffer.concat([warm.subarray(deltaBlockBytes, 2*deltaBlockBytes), warm.subarray(0,deltaBlockBytes), warm.subarray(2*deltaBlockBytes)]);
  traffic.sent = traffic.received = 0;
  const third = await writeDeltaBytes({ bytes: moved, previous: second.head, request });
  assert.ok((await readDeltaBytes({ head: third.head, cached:{ head:second.head, bytes:warm }, request })).equals(moved));
  assert.deepEqual([traffic.sent,traffic.received],[0,0]);
  await assert.rejects(writeDeltaBytes({ bytes: changed, previous: first.head, request }), /409/);
});

test('rejects corrupted remote chunks, invalid manifests and missing data', async () => {
  const { request } = transport();
  const { head } = await writeDeltaBytes({ bytes: randomBytes(1100), request });
  await assert.rejects(readDeltaBytes({ head:{...head,size:42}, request }), /Manifesto/);
  await assert.rejects(readDeltaBytes({ head, request: async () => Response.json({ blocks:{} }) }), /ausente/);
  await assert.rejects(readDeltaBytes({ head, request: async () => Response.json({ blocks:{[head.hashes[0]]:'AQI='} }) }), /Checksum/);
});

test('an authenticated baseline skips cold block requests or loads only newer blocks', async () => {
  const {request,traffic} = transport();
  const bytes = randomBytes(deltaBlockBytes * 4);
  const first = await writeDeltaBytes({bytes,request});
  const baseline = { size: bytes.length, sha256: first.head.sha256 };
  const loadBaseline = async () => new Response(bytes);
  const result = await readDeltaBytes({head:{...first.head,baseline},request,loadBaseline});
  assert.ok(result.equals(bytes));
  assert.equal(traffic.received,0);
  const changed = Buffer.from(bytes);
  changed[12345] ^= 1;
  const second=await writeDeltaBytes({bytes:changed,previous:first.head,request});
  assert.ok((await readDeltaBytes({head:{...second.head,baseline},request,loadBaseline})).equals(changed));
  assert.equal(traffic.received,deltaBlockBytes);
  traffic.received=0;
  assert.ok((await readDeltaBytes({head:{...second.head,baseline},request,loadBaseline:async()=>new Response(Buffer.alloc(bytes.length))})).equals(changed));
  assert.equal(traffic.received,bytes.length);
});
