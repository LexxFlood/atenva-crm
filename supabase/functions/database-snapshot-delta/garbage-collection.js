const budgetMs = 10_000;
const maximumCalls = 7;
const maximumResponseBytes = 1024;
const companyPattern = /^(mais-tracao-production|snapshot-test-[a-f0-9]{12})$/;

// Best effort only: the release response must never depend on cleanup.
export async function runSnapshotGarbageCollection({ project, serviceRole, company, fetch: fetcher = fetch }) {
  if (typeof project !== "string" || typeof serviceRole !== "string" || !serviceRole || !companyPattern.test(company)) return { collected: 0 };
  const controller = new AbortController(), signal = controller.signal;
  const started = performance.now(), timer = setTimeout(() => controller.abort(), budgetMs);
  const stopped = () => {
    if (performance.now() - started >= budgetMs) controller.abort();
    return signal.aborted;
  };
  const cancelBody = response => {
    try { void response?.body?.cancel().catch(() => {}); } catch { /* Cleanup must not retain the worker. */ }
  };
  async function wait(operation, cancel) {
    let abort;
    const cancelled = new Promise((_, reject) => {
      abort = () => { try { cancel?.(); } catch { /* Best effort. */ } reject(new Error("Cleanup stopped")); };
      signal.addEventListener("abort", abort, { once: true });
      if (stopped()) abort();
    });
    try { return await Promise.race([operation, cancelled]); }
    finally { signal.removeEventListener("abort", abort); }
  }
  async function readSmallJson(response) {
    const length = response.headers.get("content-length");
    if (!response.body || length !== null && (!/^\d+$/.test(length) || Number(length) > maximumResponseBytes) || !response.headers.get("content-type")?.includes("application/json")) {
      cancelBody(response); return null;
    }
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let complete = false, size = 0, text = "";
    try {
      while (!stopped()) {
        const part = await wait(reader.read(), () => { void reader.cancel().catch(() => {}); });
        if (part.done) { complete = true; return stopped() ? null : JSON.parse(text + decoder.decode()); }
        size += part.value.byteLength;
        if (size > maximumResponseBytes) return null;
        text += decoder.decode(part.value, { stream: true });
      }
      return null;
    } finally {
      if (!complete) void reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }
  let collected = 0;
  try {
    for (let call = 0; call < maximumCalls && !stopped(); call++) {
      const pending = Promise.resolve().then(() => {
        if (stopped()) throw new Error("Cleanup stopped");
        return fetcher(project.replace(/\/$/, "") + "/rest/v1/rpc/atenva_snapshot_delta", {
        method: "POST", signal, redirect: "error",
        headers: { apikey: serviceRole, authorization: "Bearer " + serviceRole, "content-type": "application/json" },
        body: JSON.stringify({ p_company: company, p_action: "gc", p_lease: null, p_payload: null })
        });
      });
      // A transport that ignores abort may resolve after the worker has stopped.
      void pending.then(response => { if (signal.aborted) cancelBody(response); }, () => {});
      const response = await wait(pending);
      if (stopped() || response.status !== 200) { cancelBody(response); break; }
      const data = await readSmallJson(response);
      if (!data || typeof data !== "object" || Array.isArray(data) || Object.hasOwn(data, "status") || Object.hasOwn(data, "skipped") || Object.hasOwn(data, "error") || data.collected !== 1) break;
      collected++;
    }
  } catch { /* Missing old SQL, contention and transport errors are all terminal for this bounded run. */ }
  finally { clearTimeout(timer); controller.abort(); }
  return { collected };
}
