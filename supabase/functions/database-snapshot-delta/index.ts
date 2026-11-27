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
  head: "GET", baseline: "GET", acquire: "POST", release: "DELETE", blocks: "POST", stage: "POST", commit: "POST"
};
const maxBody = 5_650_000;

async function credentialHash(key: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

async function authorized(hash: string, company: string) {
  const credentialId = company === "mais-tracao-production" ? "vercel-primary" : company;
  const response = await fetch(
    project + "/rest/v1/app_sync_credentials?select=id&limit=1&id=eq." + credentialId + "&secret_hash=eq." + hash,
    { headers: serviceHeaders }
  );
  if (!response.ok) throw new Error("Falha na verificação da credencial");
  return (await response.json()).length > 0;
}

async function readJson(request: Request) {
  if (!request.body || Number(request.headers.get("content-length")) > maxBody) throw new Error();
  const decoder = new TextDecoder();
  let size = 0;
  let value = "";
  for await (const chunk of request.body) {
    size += chunk.length;
    if (size > maxBody) throw new Error();
    value += decoder.decode(chunk, { stream: true });
  }
  return JSON.parse(value + decoder.decode());
}

Deno.serve(async request => {
  try {
    const parameters = new URL(request.url).searchParams;
    const action = parameters.get("action") || "head";
    if (!Object.hasOwn(allowedMethods, action) || allowedMethods[action] !== request.method) {
      return result({ error: "Método inválido" }, 405);
    }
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
    const hash = await credentialHash(key);
    const operation = { p_company: company, p_action: action, p_lease: lease };
    let rpc = "atenva_snapshot_delta_authorized";
    let args: object = { ...operation, p_secret_hash: hash };
    if (["blocks", "stage", "commit"].includes(action)) {
      // Authenticate before buffering the potentially large block payload.
      if (!await authorized(hash, company)) return result({ error: "Acesso negado" }, 403);
      let payload;
      try { payload = await readJson(request); } catch { return result({ error: "Corpo inválido" }, 400); }
      rpc = "atenva_snapshot_delta";
      args = { ...operation, p_payload: payload };
    }
    const response = await fetch(project + "/rest/v1/rpc/" + rpc, {
      method: "POST", headers: serviceHeaders, body: JSON.stringify(args)
    });
    if (!response.ok) return result({ error: "Operação de persistência recusada" }, response.status < 500 ? 422 : 503);
    // Block RPCs return only {blocks: ...}; forward the validated response stream
    // instead of parsing and serializing several megabytes again in the worker.
    if (action === "blocks") {
      return new Response(response.body, {
        status: 200,
        headers: { "cache-control": "no-store", "content-type": "application/json" }
      });
    }
    const data = await response.json();
    if (data.status === 403) return result({ error: "Acesso negado" }, 403);
    if (data.status) return result({ error: "Snapshot indisponível para esta operação" }, data.status);
    if (action === "baseline") {
      const file = await fetch(project + "/storage/v1/object/authenticated/atenva-crm-snapshots/" + data.path, {
        headers: {apikey: serviceRole, authorization: "Bearer " + serviceRole}
      });
      if (!file.ok || !file.body) return result({error:"Base de leitura indisponível"},503);
      return new Response(file.body,{headers:{"cache-control":"no-store","content-type":"application/octet-stream"}});
    }
    if (action === "head") {
      const etag = '"delta-' + data.version + '-' + data.sha256.slice(0,16) + '"';
      if (etag === request.headers.get("x-atenva-snapshot-known")) {
        return result({ unchanged: true, etag });
      }
      return result({ ...data, etag });
    }
    return result(data);
  } catch {
    return result({ error: "Persistência indisponível" }, 503);
  }
});
