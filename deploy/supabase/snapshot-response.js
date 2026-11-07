// Called only after the Edge Function authenticates the server sync credential.
export async function snapshotResponse(client, company, request, leaseToken = '') {
  const options = { 'content-type': 'application/octet-stream', 'cache-control': 'private, no-cache', 'vary': 'Accept-Encoding' };
  const error = message => Response.json({error:message}, {status:500});
  if (!leaseToken && request.headers.has('if-none-match')) {
    const head = await client.from('app_snapshots').select('version').eq('company_key',company).maybeSingle();
    if (head.error) return error('Falha ao conferir a versão dos dados.');
    if (!head.data) return Response.json({error:'Snapshot ainda não criado'},{status:404});
    const etag=`"snapshot-${head.data.version}"`;
    if (request.headers.get('if-none-match')===etag) return new Response(null,{status:304,headers:{...options,etag}});
  }
  const result = leaseToken
    ? await client.rpc('read_snapshot_with_lease',{p_company_key:company,p_lease_token:leaseToken})
    : await client.from('app_snapshots').select('database_base64,version').eq('company_key',company).maybeSingle();
  if (result.error) return error('Falha ao carregar os dados.');
  const data=leaseToken?result.data?.[0]:result.data;
  if (!data) return Response.json({error:'Snapshot ainda não criado'},{status:404});
  if (!leaseToken && Number.isSafeInteger(Number(data.version))) options.etag=`"snapshot-${data.version}"`;
  const binary=atob(data.database_base64);
  const bytes=Uint8Array.from(binary,character=>character.charCodeAt(0));
  const body=new Blob([bytes]).stream();
  if (/\bgzip\b/i.test(request.headers.get('accept-encoding')||'')) {
    options['content-encoding']='gzip';
    return new Response(body.pipeThrough(new CompressionStream('gzip')),{headers:options});
  }
  return new Response(bytes,{headers:options});
}
