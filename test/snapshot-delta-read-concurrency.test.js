import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { deltaBlockBytes, snapshotBlocks, readDeltaBytes } from '../src/snapshot-delta.js';

for (const binary of [true, false]) {
  test(`delta ${binary ? 'binary' : 'legacy JSON'} restore finishes each bounded frame before starting the next`, async () => {
    const bytes = randomBytes(deltaBlockBytes * 4 + 97);
    const { manifest, blocks } = snapshotBlocks(bytes);
    const entered = Array.from({ length: 5 }, () => Promise.withResolvers());
    const releases = Array.from({ length: 5 }, () => Promise.withResolvers());
    const calls = [];
    let active = 0, peak = 0;
    const request = async (action, hashes) => {
      assert.equal(action, 'blocks');
      assert.equal(hashes.length, 1);
      const index = calls.push([...hashes]) - 1;
      peak = Math.max(peak, ++active);
      entered[index].resolve();
      // Headers arrive immediately, but the body remains in flight. A limiter
      // around fetch alone would wrongly dispatch another request at this point.
      return new Response(new ReadableStream({
        async start(controller) {
          await releases[index].promise;
          const payload = binary ? Buffer.concat(hashes.map(hash => blocks.get(hash))) :
            Buffer.from(JSON.stringify({ blocks: Object.fromEntries(hashes.map(hash => [hash, blocks.get(hash).toString('base64')])) }));
          controller.enqueue(payload);
          controller.close();
          active--;
        }
      }), { headers: { 'content-type': binary ? 'application/octet-stream' : 'application/json' } });
    };
    const restoring = readDeltaBytes({ head: { ...manifest, version: 1 }, request });
    try {
      for (let index = 0; index < 5; index++) {
        await entered[index].promise;
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(calls.length, index + 1, 'no request may overtake an unfinished response body');
        assert.equal(active, 1);
        releases[index].resolve();
      }
      const restored = await restoring;
      assert.ok(restored.equals(bytes));
      assert.equal(peak, 1);
      assert.equal(active, 0);
      assert.deepEqual(calls.map(hashes => hashes.length), [1, 1, 1, 1, 1]);
    } finally {
      for (const gate of releases) gate.resolve();
      await restoring.catch(() => {});
    }
  });
}

test('a failed first delta frame does not leave sibling downloads running or start later frames', async () => {
  const { manifest } = snapshotBlocks(randomBytes(deltaBlockBytes * 6));
  let calls = 0;
  await assert.rejects(readDeltaBytes({
    head: { ...manifest, version: 1 },
    request: async () => { calls++; return Response.json({ error: 'unavailable' }, { status: 503 }); }
  }), /503/);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 1);
});

test('warm updates frame two new blocks together and fall back to separate reads when the frame is unavailable',async()=>{
  const previousBytes=randomBytes(deltaBlockBytes*3);
  const currentBytes=Buffer.concat([previousBytes.subarray(0,deltaBlockBytes),randomBytes(deltaBlockBytes*2)]);
  const previous=snapshotBlocks(previousBytes),current=snapshotBlocks(currentBytes);
  for(const unavailable of [false,true]){
    const requests=[];
    const restored=await readDeltaBytes({
      head:{...current.manifest,version:2},
      cached:{head:previous.manifest,bytes:previousBytes},
      request:async(action,hashes,signal)=>{
        assert.equal(action,'blocks');
        assert.equal(Boolean(signal),hashes.length>1);
        requests.push(hashes.length);
        if(unavailable&&hashes.length>1)return new Response(null,{status:503});
        return new Response(Buffer.concat(hashes.map(hash=>current.blocks.get(hash))),{headers:{'content-type':'application/octet-stream'}});
      }
    });
    assert.deepEqual(restored,currentBytes);
    assert.deepEqual(requests,unavailable?[2,1,1]:[2]);
  }
});
