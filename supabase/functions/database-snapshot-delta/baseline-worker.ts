import { createHash } from "node:crypto";

const blockSize = 524288;
const maximumSize = 50_000_000;
const bucket = "atenva-crm-snapshots";
const hashPattern = /^[a-f0-9]{64}$/;
const companyPattern = /^(mais-tracao-production|snapshot-test-[a-f0-9]{12})$/;
const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const sqliteHeader = new TextEncoder().encode("SQLite format 3\0");
type Manifest = { size: number; sha256: string; hashes: string[]; block_size?: number };
type Job = { id: number | string; company: string; owner: string; manifest: Manifest; headVersion: number; objectPath: string; checkpointPrefix: string; expires: string };
type FetchOptions = RequestInit & { duplex?: "half" };
type Options = { project: string; serviceRole: string; company: string; secretHash: string; job: Job; fetch?: typeof fetch; now?: () => number; maxDurationMs?: number };
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const sqlite = (bytes: Uint8Array) => sqliteHeader.every((value, index) => bytes[index] === value);
const unavailable = () => new Error("Cache de leitura indisponível");

function validateJob(company: string, secretHash: string, job: Job) {
  const manifest = job?.manifest;
  if (!companyPattern.test(company) || !hashPattern.test(secretHash) || !job ||
      !/^\d+$/.test(String(job.id)) || !uuidPattern.test(job.owner) || job.company !== company ||
      !Number.isSafeInteger(job.headVersion) || job.headVersion < 0 ||
      job.objectPath !== `oracle/mais-tracao-production-${job.id}.sqlite` ||
      job.checkpointPrefix !== `baseline-cache/${company}/${job.id}/` ||
      !Number.isFinite(Date.parse(job.expires)) || !manifest ||
      !Number.isSafeInteger(manifest.size) || manifest.size < 100 || manifest.size > maximumSize ||
      manifest.block_size !== undefined && manifest.block_size !== blockSize || !hashPattern.test(manifest.sha256) ||
      !Array.isArray(manifest.hashes) || manifest.hashes.length !== Math.ceil(manifest.size / blockSize) ||
      manifest.hashes.some(hash => typeof hash !== "string" || !hashPattern.test(hash))) throw unavailable();
}

export async function runBaselineWorker(options: Options) {
  const { project, serviceRole, company, secretHash, job } = options;
  const fetcher = options.fetch || fetch, now = options.now || Date.now;
  const started = now(), duration = Math.min(300_000, options.maxDurationMs ?? 300_000);
  const workerAbort = new AbortController(), wallTimer = setTimeout(() => workerAbort.abort(), duration);
  let phase = "validation", completedBlocks = 0, totalBlocks = 0, reusedBlocks = 0, sqlBlocks = 0, lastStatus: number | null = null;
  const diagnostic = (state: "started" | "ready" | "failed") => {
    const details = JSON.stringify({ state, phase, completed_blocks: completedBlocks, total_blocks: totalBlocks, elapsed_ms: Math.max(0, Math.round(now() - started)), http_status: lastStatus, reused_blocks: reusedBlocks, sql_blocks: sqlBlocks });
    if (state === "failed") console.error("[snapshot-baseline]", details);
    else console.info("[snapshot-baseline]", details);
  };
  const headers = { apikey: serviceRole, authorization: "Bearer " + serviceRole };
  const objectUrl = (path: string, read = false) => project + `/storage/v1/object/${read ? "authenticated/" : ""}${bucket}/` + path;
  const remaining = () => Math.min(duration - (now() - started), Date.parse(job.expires) - now() - 1000);

  async function operation<T>(url: string, init: FetchOptions, consume: (response: Response, wait: <V>(promise: Promise<V>, cancel?: () => void) => Promise<V>) => Promise<T>): Promise<T> {
    const budget = Math.min(65_000, remaining());
    if (!(budget > 0) || workerAbort.signal.aborted) throw unavailable();
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), budget);
    const abort = () => controller.abort();
    workerAbort.signal.addEventListener("abort", abort, { once: true });
    async function wait<V>(promise: Promise<V>, cancel?: () => void): Promise<V> {
      let abort: (() => void) | undefined;
      const stopped = new Promise<never>((_resolve, reject) => {
        abort = () => { reject(unavailable()); try { cancel?.(); } catch { /* Best effort. */ } };
        controller.signal.addEventListener("abort", abort, { once: true });
        if (controller.signal.aborted) abort();
      });
      try { return await Promise.race([promise, stopped]); }
      finally { if (abort) controller.signal.removeEventListener("abort", abort); }
    }
    let response: Response | undefined;
    try {
      response = await wait(fetcher(url, { ...init, signal: controller.signal }));
      lastStatus = response.status;
      return await consume(response, wait);
    } catch (error) {
      controller.abort();
      void response?.body?.cancel().catch(() => {});
      throw error;
    } finally { clearTimeout(timer); workerAbort.signal.removeEventListener("abort", abort); }
  }

  async function bytes(response: Response, size: number, wait: <V>(promise: Promise<V>, cancel?: () => void) => Promise<V>) {
    if (!response.ok || !response.body || Number(response.headers.get("content-length")) > size) throw unavailable();
    const value = new Uint8Array(size), reader = response.body.getReader();
    let length = 0, complete = false;
    try {
      while (true) {
        const part = await wait(reader.read(), () => { void reader.cancel().catch(() => {}); });
        if (part.done) { complete = true; break; }
        if (length + part.value.byteLength > size) throw unavailable();
        value.set(part.value, length); length += part.value.byteLength;
      }
      if (length !== size) throw unavailable();
      return value;
    } finally { if (!complete) void reader.cancel().catch(() => {}); reader.releaseLock(); }
  }

  async function rpc(name: string, body: object) {
    return await operation(project + "/rest/v1/rpc/" + name, {
      method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(body)
    }, async (response, wait) => {
      if (!response.ok) { void response.body?.cancel().catch(() => {}); throw unavailable(); }
      return await wait(response.json());
    });
  }
  const cache = (action: string, payload: object) => rpc("atenva_snapshot_baseline_cache", {
    p_company: company, p_secret_hash: secretHash, p_action: action, p_owner: job.owner, p_payload: payload
  });
  const lengthAt = (index: number) => Math.min(blockSize, job.manifest.size - index * blockSize);
  const checkpoint = (index: number) => `${job.checkpointPrefix}${index}-${job.manifest.hashes[index]}.block`;

  // Storage also wraps known object errors in HTTP400. Inspect only its small
  // structured code; authentication, bucket and unknown failures stay closed.
  async function storageStatus(response: Response, wait: <V>(promise: Promise<V>, cancel?: () => void) => Promise<V>) {
    if (response.status === 404 || response.status === 409) return response.status;
    if (response.status !== 400 || !response.body || Number(response.headers.get("content-length")) > 1024) return null;
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let size = 0, text = "", complete = false;
    try {
      while (true) {
        const part = await wait(reader.read(), () => { void reader.cancel().catch(() => {}); });
        if (part.done) { complete = true; break; }
        size += part.value.byteLength;
        if (size > 1024) return null;
        text += decoder.decode(part.value, { stream: true });
      }
      const data = JSON.parse(text + decoder.decode());
      if (!data || typeof data !== "object" || Array.isArray(data)) return null;
      const token = (value: unknown) => typeof value === "string" ? value.trim().toLowerCase().replace(/[^a-z0-9]/g, "") : "";
      const error = token(data.error), code = token(data.code), errorCode = token(data.errorCode), message = token(data.message);
      if ([error, code, errorCode, message].some(value => /invalidjwt|invalidapikey|unauthor|forbid|accessdenied|bucketnotfound|nosuchbucket/.test(value))) return null;
      const status = Number(data.statusCode ?? data.status);
      if (status === 404 && (error === "notfound" || error === "objectnotfound" || error === "nosuchkey" || code === "nosuchkey" || errorCode === "nosuchkey" || !error && message === "objectnotfound")) return 404;
      if ((status === 409 && error === "duplicate") || ((code === "keyalreadyexists" || errorCode === "keyalreadyexists" || error === "keyalreadyexists") && (status === 409 || (!Object.hasOwn(data, "statusCode") && !Object.hasOwn(data, "status"))))) return 409;
      return null;
    } catch { return null; }
    finally { if (!complete) void reader.cancel().catch(() => {}); reader.releaseLock(); }
  }

  async function readObject(path: string, size: number, hash: string, optional = false) {
    return await operation(objectUrl(path, true), { headers }, async (response, wait) => {
      if (optional && await storageStatus(response, wait) === 404) { void response.body?.cancel().catch(() => {}); return null; }
      const value = await bytes(response, size, wait);
      if (sha256(value) !== hash) throw unavailable();
      return value;
    });
  }

  async function saveCheckpoint(index: number, value: Uint8Array) {
    phase = "checkpoint-write";
    const size = lengthAt(index), hash = job.manifest.hashes[index];
    if (value.byteLength !== size || sha256(value) !== hash) throw unavailable();
    const conflict = await operation(objectUrl(checkpoint(index)), {
      method: "POST", headers: { ...headers, "content-type": "application/octet-stream", "x-upsert": "false" }, body: value
    }, async (response, wait) => {
      const status = await storageStatus(response, wait);
      void response.body?.cancel().catch(() => {});
      if (status === 409) return true;
      if (!response.ok) throw unavailable();
      return false;
    });
    if (conflict) await readObject(checkpoint(index), size, hash);
  }

  async function verifyCandidate() {
    await operation(objectUrl(job.objectPath, true), { headers }, async (response, wait) => {
      if (!response.ok || !response.body || Number(response.headers.get("content-length")) > job.manifest.size) throw unavailable();
      const reader = response.body.getReader(), digest = createHash("sha256");
      let size = 0, complete = false;
      const header = new Uint8Array(sqliteHeader.length);
      try {
        while (true) {
          const part = await wait(reader.read(), () => { void reader.cancel().catch(() => {}); });
          if (part.done) { complete = true; break; }
          if (size < header.length) header.set(part.value.subarray(0, header.length - size), size);
          size += part.value.byteLength;
          if (size > job.manifest.size) throw unavailable();
          digest.update(part.value);
        }
        if (size !== job.manifest.size || !sqlite(header) || digest.digest("hex") !== job.manifest.sha256) throw unavailable();
      } finally { if (!complete) void reader.cancel().catch(() => {}); reader.releaseLock(); }
    });
  }

  // An older verified private snapshot often contains almost every current
  // block. Keep only this one bounded buffer; the new head is always streamed.
  let oldBaseline: Uint8Array | null = null, oldAttempted = false;
  const oldBlocks = new Map<string, [number, number]>();
  async function reuseOldBaseline() {
    if (oldAttempted) return;
    oldAttempted = true;
    phase = "baseline-reuse";
    try {
      const data = await rpc("atenva_snapshot_delta_authorized", { p_company: company, p_secret_hash: secretHash, p_action: "baseline", p_lease: null });
      const ownedCache = data.source === "cache" && /^oracle\/mais-tracao-production-\d+\.sqlite$/.test(data.path);
      const legacyProduction = company === "mais-tracao-production" && /^oracle\/mais-tracao-production(?:-[a-zA-Z0-9_-]+)?\.sqlite$/.test(data.path);
      if (data.status || typeof data.path !== "string" || !(ownedCache || legacyProduction) ||
          !Number.isSafeInteger(data.size) || data.size < 100 || data.size > maximumSize || !hashPattern.test(data.sha256)) return;
      const value = await readObject(data.path, data.size, data.sha256);
      if (value && sqlite(value)) {
        oldBaseline = value;
        const wanted = new Set(job.manifest.hashes);
        for (let offset = 0; offset < value.byteLength; offset += blockSize) {
          const part = value.subarray(offset, Math.min(offset + blockSize, value.byteLength)), hash = sha256(part);
          if (wanted.has(hash)) oldBlocks.set(hash, [offset, offset + part.byteLength]);
        }
      }
    } catch { /* Reuse is optional; unverified bytes never enter checkpoints. */ }
  }

  async function fillCheckpoint(index: number) {
    phase = "checkpoint-read";
    if (await readObject(checkpoint(index), lengthAt(index), job.manifest.hashes[index], true)) { reusedBlocks++; return; }
    await reuseOldBaseline();
    const previous = oldBlocks.get(job.manifest.hashes[index]);
    if (oldBaseline && previous) {
      const candidate = oldBaseline.subarray(previous[0], previous[1]);
      if (candidate.length === lengthAt(index) && sha256(candidate) === job.manifest.hashes[index]) {
        await saveCheckpoint(index, candidate); reusedBlocks++; return;
      }
    }
    phase = "maintenance-read";
    const value = await operation(project + "/rest/v1/rpc/atenva_snapshot_baseline_block", {
      method: "POST", headers: { ...headers, accept: "application/octet-stream", "content-type": "application/json" },
      body: JSON.stringify({ p_company: company, p_secret_hash: secretHash, p_hash: job.manifest.hashes[index] })
    }, async (response, wait) => {
      if (!response.headers.get("content-type")?.includes("application/octet-stream")) throw unavailable();
      return await bytes(response, lengthAt(index), wait);
    });
    sqlBlocks++;
    await saveCheckpoint(index, value);
  }

  async function uploadBaseline() {
    phase = "upload";
    let index = 0, size = 0, complete = false;
    const digest = createHash("sha256"), eof = Promise.withResolvers<void>();
    void eof.promise.catch(() => {});
    const body = new ReadableStream<Uint8Array>({
      async pull(output) {
        try {
          if (index === job.manifest.hashes.length) {
            if (size !== job.manifest.size || digest.digest("hex") !== job.manifest.sha256) throw unavailable();
            complete = true; output.close(); eof.resolve(); return;
          }
          const value = await readObject(checkpoint(index), lengthAt(index), job.manifest.hashes[index]);
          if (!value || index === 0 && !sqlite(value)) throw unavailable();
          digest.update(value); size += value.byteLength; index++; output.enqueue(value);
        } catch { eof.reject(unavailable()); output.error(unavailable()); }
      },
      cancel() { eof.reject(unavailable()); }
    });
    try {
      await operation(objectUrl(job.objectPath), {
        method: "POST", headers: { ...headers, "content-type": "application/octet-stream", "x-upsert": "false" }, body, duplex: "half"
      }, async (response, wait) => {
        const status = await storageStatus(response, wait);
        void response.body?.cancel().catch(() => {});
        if (status === 409) {
          await body.cancel().catch(() => {});
          // A previous upload may have committed despite an ambiguous reply.
          // Verify the immutable candidate before installing its pointer.
          await verifyCandidate();
          return;
        }
        if (!response.ok) throw unavailable();
        await wait(eof.promise, () => { void body.cancel().catch(() => {}); });
        if (!complete) throw unavailable();
      });
    } finally {
      if (!complete) void body.cancel().catch(() => {});
    }
  }

  async function collectRetired() {
    if (remaining() < 10_000) return;
    phase = "gc";
    const collected = await cache("gc_claim", { limit: 2 });
    if (collected.state !== "gc" || !Array.isArray(collected.jobs)) return;
    for (const retired of collected.jobs) {
      if (!/^\d+$/.test(String(retired.id)) || String(retired.id) === String(job.id) ||
          retired.objectPath !== `oracle/mais-tracao-production-${retired.id}.sqlite` ||
          retired.checkpointPrefix !== `baseline-cache/${company}/${retired.id}/`) continue;
      const listed = await operation(project + `/storage/v1/object/list/${bucket}`, {
        method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ prefix: retired.checkpointPrefix, limit: 1000, offset: 0 })
      }, async (response, wait) => { if (!response.ok) throw unavailable(); return await wait(response.json()); });
      if (!Array.isArray(listed) || listed.some(entry => !/^\d+-[a-f0-9]{64}\.block$/.test(entry.name))) continue;
      await operation(project + `/storage/v1/object/${bucket}`, {
        method: "DELETE", headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ prefixes: [...listed.map(entry => retired.checkpointPrefix + entry.name), retired.objectPath] })
      }, async response => { void response.body?.cancel().catch(() => {}); if (!response.ok) throw unavailable(); });
      await cache("gc_done", { jobIds: [retired.id] });
    }
  }

  try {
    validateJob(company, secretHash, job);
    totalBlocks = job.manifest.hashes.length;
    diagnostic("started");
    for (let index = 0; index < job.manifest.hashes.length; index++) { await fillCheckpoint(index); completedBlocks++; }
    oldBaseline = null; oldBlocks.clear();
    await uploadBaseline();
    phase = "install";
    const installed = await cache("finish", { jobId: job.id, version: job.headVersion, sha256: job.manifest.sha256, size: job.manifest.size, objectPath: job.objectPath });
    if (installed.state !== "ready") throw unavailable();
    try { await collectRetired(); } catch { /* Retired metadata is retained for a later bounded GC pass. */ }
    phase = "ready";
    diagnostic("ready");
    return installed;
  } catch {
    // A timed-out upload or finish may already have committed. Retain every
    // immutable object/checkpoint and let the fixed SQL lease expire safely.
    diagnostic("failed");
    return { state: "failed" };
  } finally {
    workerAbort.abort();
    clearTimeout(wallTimer);
  }
}
