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

async function authorized(key: string, company: string) {
  if (key.length < 32 || key.length > 512) return false;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  const hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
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
    if (!await authorized(request.headers.get("x-atenva-sync-key") || "", company)) {
      return result({ error: "Acesso negado" }, 403);
    }
    const lease = request.headers.get("x-atenva-snapshot-lease");
    if (lease && !/^[a-f0-9-]{36}$/.test(lease)) return result({ error: "Reserva inválida" }, 400);
    let payload = null;
    if (["blocks", "stage", "commit"].includes(action)) {
      try { payload = await readJson(request); } catch { return result({ error: "Corpo inválido" }, 400); }
    }
    const response = await fetch(project + "/rest/v1/rpc/atenva_snapshot_delta", {
      method: "POST", headers: serviceHeaders,
      body: JSON.stringify({ p_company: company, p_action: action, p_lease: lease, p_payload: payload })
    });
    if (!response.ok) return result({ error: "Operação de persistência recusada" }, response.status < 500 ? 422 : 503);
    const data = await response.json();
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
