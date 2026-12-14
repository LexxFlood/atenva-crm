const project = Deno.env.get("SUPABASE_URL")!;
const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const serviceHeaders = {
  apikey: serviceRole,
  authorization: "Bearer " + serviceRole,
  "content-type": "application/json"
};
const result = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status, headers: { "cache-control": "no-store", "content-type": "application/json", ...headers }
  });
const allowedMethods: Record<string, string> = {
  head: "GET", baseline: "GET", "prepare-baseline": "POST", acquire: "POST", release: "DELETE", blocks: "POST", stage: "POST", commit: "POST"
};
const maxBody = 5_650_000;
const upstreamBudgetMs = 10_000;
type OperationPhase = "validate" | "request-body" | "credential-hash" | "credential-request" | "credential-body" | "rpc-request" | "rpc-body" | "baseline-request" | "baseline-body" | "worker-import" | "complete";

function upstreamDeadline(request: Request, onFailure: () => void) {
  const controller = new AbortController();
  const unavailable = () => new Error("Persistência indisponível");
  const abort = () => { controller.abort(); onFailure(); };
  const timer = setTimeout(abort, upstreamBudgetMs);
  request.signal.addEventListener("abort", abort, { once: true });
  if (request.signal.aborted) abort();
  const signal = controller.signal;
  const check = () => { if (signal.aborted) throw unavailable(); };
  const finish = () => {
    clearTimeout(timer);
    request.signal.removeEventListener("abort", abort);
  };
  async function wait<T>(operation: Promise<T>, cancel?: () => void): Promise<T> {
    let stopped: (() => void) | undefined;
    const aborted = new Promise<never>((_resolve, reject) => {
      stopped = () => { reject(unavailable()); try { cancel?.(); } catch { /* Cancellation is best effort. */ } };
      signal.addEventListener("abort", stopped, { once: true });
      if (signal.aborted) stopped();
    });
    try { return await Promise.race([operation, aborted]); }
    finally { if (stopped) signal.removeEventListener("abort", stopped); }
  }
  async function upstream(url: string, options: RequestInit) {
    check();
    return await wait(fetch(url, { ...options, signal }));
  }
  function stream(body: ReadableStream<Uint8Array>) {
    const reader = body.getReader();
    let ended = false;
    let stop: () => void;
    const close = () => {
      if (ended) return;
      ended = true;
      signal.removeEventListener("abort", stop);
      reader.releaseLock();
      finish();
    };
    return new ReadableStream<Uint8Array>({
      start(output) {
        stop = () => {
          if (ended) return;
          void reader.cancel().catch(() => {});
          close();
          output.error(unavailable());
        };
        signal.addEventListener("abort", stop, { once: true });
        if (signal.aborted) stop();
      },
      async pull(output) {
        if (ended) return;
        try {
          const part = await wait(reader.read());
          if (ended) return;
          if (part.done) { close(); output.close(); }
          else output.enqueue(part.value);
        } catch {
          if (!ended) { onFailure(); void reader.cancel().catch(() => {}); close(); output.error(unavailable()); }
        }
      },
      cancel() {
        if (ended) return;
        void reader.cancel().catch(() => {});
        close();
        controller.abort();
      }
    });
  }
  return { upstream, wait, stream, finish, check };
}
type UpstreamDeadline = ReturnType<typeof upstreamDeadline>;

async function upstreamFailure(response: Response, action: string, requestedBlocks: number | null, started: number, upstream: UpstreamDeadline) {
  const elapsed = Math.max(0, Math.round(performance.now() - started));
  let code: string | null = null;
  const declared = response.headers.get("content-length");
  if (response.body && (declared === null || /^\d+$/.test(declared) && Number(declared) <= 1024)) {
    const reader = response.body.getReader();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 250); });
    let size = 0, text = "";
    const decoder = new TextDecoder();
    try {
      while (true) {
        const part = await upstream.wait(Promise.race([reader.read(), deadline]), () => { void reader.cancel().catch(() => {}); });
        if (!part) break;
        if (part.done) {
          const value = JSON.parse(text + decoder.decode());
          if (typeof value?.code === "string" && /^[A-Z0-9]{5,10}$/.test(value.code)) code = value.code;
          break;
        }
        size += part.value.byteLength;
        if (size > 1024) break;
        text += decoder.decode(part.value, { stream: true });
      }
    } catch { /* Diagnostic parsing must never expose an upstream body. */ }
    finally {
      if (timer !== undefined) clearTimeout(timer);
      void reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  } else void response.body?.cancel().catch(() => {});
  console.error("[snapshot-upstream]", JSON.stringify({ action, requested_blocks: requestedBlocks, status: response.status, code, elapsed_ms: elapsed }));
  return code;
}

async function credentialHash(key: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

async function authorized(hash: string, company: string, action: string, upstream: UpstreamDeadline, phase: (value: OperationPhase) => void) {
  const credentialId = company === "mais-tracao-production" ? "vercel-primary" : company;
  const started = performance.now();
  phase("credential-request");
  const response = await upstream.upstream(
    project + "/rest/v1/app_sync_credentials?select=id&limit=1&id=eq." + credentialId + "&secret_hash=eq." + hash,
    { headers: serviceHeaders }
  );
  phase("credential-body");
  if (!response.ok) { await upstreamFailure(response, action, null, started, upstream); throw new Error("Falha na verificação da credencial"); }
  return (await readJson(response, Infinity, false, upstream)).length > 0;
}

async function readJson(request: Request | Response, limit = maxBody, allowEmpty = false, upstream?: UpstreamDeadline) {
  if (Number(request.headers.get("content-length")) > limit) throw new Error();
  if (!request.body) {
    if (allowEmpty) return {};
    throw new Error();
  }
  const decoder = new TextDecoder();
  let size = 0;
  let value = "";
  const reader = request.body.getReader();
  let complete = false;
  try {
    while (true) {
      const reading = reader.read();
      const part = upstream ? await upstream.wait(reading, () => { void reader.cancel().catch(() => {}); }) : await reading;
      if (part.done) { complete = true; break; }
      size += part.value.length;
      if (size > limit) throw new Error();
      value += decoder.decode(part.value, { stream: true });
    }
  } finally {
    if (!complete) void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  const text = value + decoder.decode();
  upstream?.check();
  return allowEmpty && !text.trim() ? {} : JSON.parse(text);
}

Deno.serve(async request => {
  const operationStarted = performance.now();
  let operationAction = "unknown", operationPhase: OperationPhase = "validate";
  let diagnosed = false;
  const phase = (value: OperationPhase) => { operationPhase = value; };
  const diagnostic = () => {
    if (diagnosed) return;
    diagnosed = true;
    try { console.error("[snapshot-operation]", JSON.stringify({ action: operationAction, phase: operationPhase, elapsed_ms: Math.max(0, Math.round(performance.now() - operationStarted)) })); }
    catch { /* Diagnostics must not affect persistence responses. */ }
  };
  const upstream = upstreamDeadline(request, diagnostic);
  let streamed = false;
  try {
    const parameters = new URL(request.url).searchParams;
    const action = parameters.get("action") || "head";
    if (!Object.hasOwn(allowedMethods, action) || allowedMethods[action] !== request.method) {
      return result({ error: "Método inválido" }, 405);
    }
    operationAction = action;
    const company = parameters.get("company") || "";
    if (!/^(mais-tracao-production|snapshot-test-[a-f0-9]{12})$/.test(company)) {
      return result({ error: "Empresa inválida" }, 400);
    }
    const key = request.headers.get("x-atenva-sync-key") || "";
    if (key.length < 32 || key.length > 512) {
      return result({ error: "Acesso negado" }, 403);
    }
    const lease = request.headers.get("x-atenva-snapshot-lease");
    if (lease && !/^[a-f0-9-]{36}$/.test(lease)) return result({ error: "Reserva inválida" }, 400);
    let owner: string | null = null;
    if (action === "acquire") {
      let body: unknown;
      phase("request-body");
      try { body = await readJson(request, 1024, true, upstream); } catch { upstream.check(); return result({ error: "Corpo inválido" }, 400); }
      if (!body || typeof body !== "object" || Array.isArray(body)) return result({ error: "Corpo inválido" }, 400);
      if (Object.hasOwn(body, "owner")) {
        const value = (body as { owner: unknown }).owner;
        if (typeof value !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value)) {
          return result({ error: "Reserva inválida" }, 400);
        }
        owner = value.toLowerCase();
      }
    }
    phase("credential-hash");
    const hash = await credentialHash(key);
    const runtime = (globalThis as typeof globalThis & { EdgeRuntime?: { waitUntil?: (work: Promise<unknown>) => void } }).EdgeRuntime;
    const canWarm = typeof runtime?.waitUntil === "function";
    const headResult = (head: Record<string, unknown>, allowUnchanged = true) => {
      if (!Number.isSafeInteger(head.version) || typeof head.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(head.sha256)) throw new Error();
      const etag = '"delta-' + head.version + '-' + head.sha256.slice(0, 16) + '"';
      const warm: Record<string, string> = canWarm && head.baseline_warm === true ? { "x-atenva-baseline-warm": "v1" } : {};
      if (allowUnchanged && etag === request.headers.get("x-atenva-snapshot-known")) return result({ unchanged: true, etag }, 200, warm);
      return result({ ...head, etag }, 200, warm);
    };
    if (action === "prepare-baseline") {
      if (!canWarm) return result({ error: "Preparação indisponível" }, 405);
      let input: unknown;
      phase("request-body");
      try { input = await readJson(request, 1024, false, upstream); } catch { upstream.check(); return result({ error: "Corpo inválido" }, 400); }
      if (!input || typeof input !== "object" || Array.isArray(input)) return result({ error: "Corpo inválido" }, 400);
      const expected = Object.hasOwn(input, "expected") ? (input as { expected: unknown }).expected : input;
      if (!expected || typeof expected !== "object" || Array.isArray(expected)) return result({ error: "Corpo inválido" }, 400);
      const proof = expected as { version: number; sha256: string; size: number };
      if (!Number.isSafeInteger(proof.version) || proof.version < 0 || !/^[a-f0-9]{64}$/.test(proof.sha256) ||
          !Number.isSafeInteger(proof.size) || proof.size < 100 || proof.size > 128_000_000) return result({ error: "Corpo inválido" }, 400);
      const started = performance.now();
      const owner = crypto.randomUUID();
      phase("rpc-request");
      const response = await upstream.upstream(project + "/rest/v1/rpc/atenva_snapshot_baseline_cache", {
        method: "POST", headers: serviceHeaders, body: JSON.stringify({ p_company: company, p_secret_hash: hash, p_action: "begin", p_owner: owner, p_payload: { expected: proof } })
      });
      phase("rpc-body");
      if (!response.ok) {
        const code = await upstreamFailure(response, action, null, started, upstream);
        if (response.status === 404 && code === "PGRST202") return result({ error: "Preparação indisponível" }, 405);
        return result({ error: "Preparação indisponível" }, response.status === 403 ? 403 : 503);
      }
      const prepared = await readJson(response, Infinity, false, upstream);
      if (prepared.status === 403) return result({ error: "Acesso negado" }, 403);
      if (prepared.status === 423 || prepared.state === "busy") return result({ error: "Cache de leitura em preparação" }, 423, { "retry-after": "10" });
      if ((prepared.state === "ready" || prepared.state === "unsupported") && prepared.head) return headResult(prepared.head, false);
      if (prepared.status) return result({ error: "Preparação indisponível" }, [404, 409].includes(prepared.status) ? prepared.status : 503);
      if (prepared.state !== "claimed" || !prepared.job || prepared.job.owner !== owner) return result({ error: "Preparação indisponível" }, 503);
      phase("worker-import");
      const { runBaselineWorker } = await upstream.wait(import("./baseline-worker.ts"));
      runtime!.waitUntil!(runBaselineWorker({ project, serviceRole, company, secretHash: hash, job: prepared.job }));
      return result({ warming: true }, 202, { "retry-after": "10" });
    }
    const operation = { p_company: company, p_action: action, p_lease: action === "acquire" ? owner : lease };
    let rpc = "atenva_snapshot_delta_authorized";
    let args: object = { ...operation, p_secret_hash: hash };
    let payload: unknown;
    if (action === "blocks" && request.headers.get("accept")?.includes("application/octet-stream")) {
      // Hashes are a tiny bounded request. The RPC verifies this company's
      // credential before it reads any block, eliminating a second HTTP query.
      phase("request-body");
      try { payload = await readJson(request, 2048, false, upstream); } catch { upstream.check(); return result({ error: "Corpo inválido" }, 400); }
      if (!Array.isArray(payload) || payload.length < 1 || payload.length > 8 ||
          payload.some(value => typeof value !== "string" || !/^[a-f0-9]{64}$/.test(value))) {
        return result({ error: "Blocos inválidos" }, 400);
      }
      const binaryStarted = performance.now();
      phase("rpc-request");
      const binary = await upstream.upstream(project + "/rest/v1/rpc/atenva_snapshot_delta_blocks", {
        method: "POST", headers: { ...serviceHeaders, accept: "application/octet-stream" },
        body: JSON.stringify({ p_company: company, p_secret_hash: hash, p_hashes: payload })
      });
      phase("rpc-body");
      if (binary.ok) {
        if (!binary.body || !binary.headers.get("content-type")?.includes("application/octet-stream") ||
            Number(binary.headers.get("content-length")) > payload.length * 524288) {
          void binary.body?.cancel().catch(() => {});
          return result({ error: "Blocos indisponíveis" }, 503);
        }
        streamed = true;
        return new Response(upstream.stream(binary.body), { headers: { "cache-control": "no-store", "content-type": "application/octet-stream" } });
      }
      // Allow a staggered SQL/Edge rollout without changing the old JSON path.
      const errorCode = await upstreamFailure(binary, action, payload.length, binaryStarted, upstream);
      const missing = binary.status === 404 && errorCode === "PGRST202";
      if (!missing) {
        return result({ error: "Operação de persistência recusada" }, binary.status === 403 ? 403 : binary.status < 500 ? 422 : 503);
      }
    }
    if (["blocks", "stage", "commit"].includes(action)) {
      // Authenticate before buffering the potentially large block payload.
      if (!await authorized(hash, company, action, upstream, phase)) return result({ error: "Acesso negado" }, 403);
      phase("request-body");
      try { payload ??= await readJson(request, maxBody, false, upstream); } catch { upstream.check(); return result({ error: "Corpo inválido" }, 400); }
      rpc = "atenva_snapshot_delta";
      args = { ...operation, p_payload: payload };
    }
    const started = performance.now();
    phase("rpc-request");
    const response = await upstream.upstream(project + "/rest/v1/rpc/" + rpc, {
      method: "POST", headers: serviceHeaders, body: JSON.stringify(args)
    });
    phase("rpc-body");
    if (!response.ok) {
      await upstreamFailure(response, action, Array.isArray(payload) ? payload.length : null, started, upstream);
      return result({ error: "Operação de persistência recusada" }, response.status < 500 ? 422 : 503);
    }
    // Block RPCs return only {blocks: ...}; forward the validated response stream
    // instead of parsing and serializing several megabytes again in the worker.
    if (action === "blocks") {
      if (!response.body) return result({ error: "Blocos indisponíveis" }, 503);
      streamed = true;
      return new Response(upstream.stream(response.body), {
        status: 200,
        headers: { "cache-control": "no-store", "content-type": "application/json" }
      });
    }
    const data = await readJson(response, Infinity, false, upstream);
    if (data.status === 403) return result({ error: "Acesso negado" }, 403);
    if (data.status) return result({ error: "Snapshot indisponível para esta operação" }, data.status);
    if (action === "baseline") {
      const fileStarted = performance.now();
      phase("baseline-request");
      const file = await upstream.upstream(project + "/storage/v1/object/authenticated/atenva-crm-snapshots/" + data.path, {
        headers: {apikey: serviceRole, authorization: "Bearer " + serviceRole}
      });
      phase("baseline-body");
      if (!file.ok) { await upstreamFailure(file, action, null, fileStarted, upstream); return result({error:"Base de leitura indisponível"},503); }
      if (!file.body) return result({error:"Base de leitura indisponível"},503);
      streamed = true;
      return new Response(upstream.stream(file.body),{headers:{"cache-control":"no-store","content-type":"application/octet-stream"}});
    }
    if (action === "head") {
      return headResult(data);
    }
    if (action === "acquire" && owner && data.lease === owner) {
      // Advertise replay safety only when the deployed SQL honored this owner.
      return result(data, 200, { "x-atenva-snapshot-lease-owner": "v1" });
    }
    if (action === "release" && data.released === true && canWarm) {
      try {
        runtime!.waitUntil!(import("./garbage-collection.js").then(({ runSnapshotGarbageCollection }) =>
          runSnapshotGarbageCollection({ project, serviceRole, company })).catch(() => {}));
      } catch { /* Cleanup must not change a completed release response. */ }
    }
    return result(data);
  } catch {
    diagnostic();
    return result({ error: "Persistência indisponível" }, 503);
  } finally {
    if (!streamed) upstream.finish();
  }
});
