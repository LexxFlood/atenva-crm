// This private memory cache is reached only AFTER sync-key authentication.
// Every hit rechecks the live version and, for writers, their unexpired lease.
export function createSnapshotResponder({maxCacheBytes=8*1024*1024}={}) {
  const cache=new Map(),pending=new Map();let cacheBytes=0;
  function remember(company,entry) {
    const key=JSON.stringify([company,entry.version]);
    const size=entry.bytes.length+entry.gzip.length;
    if(size>maxCacheBytes)return;
    for(const [id,old] of cache)if(old.company===company){cacheBytes-=old.size;cache.delete(id);}
    while(cacheBytes+size>maxCacheBytes&&cache.size){const [id,old]=cache.entries().next().value;cacheBytes-=old.size;cache.delete(id);}
    cache.set(key,{...entry,company,size});cacheBytes+=size;
  }
  return async function snapshotResponse(client,company,request,leaseToken='') {
    const headers={'content-type':'application/octet-stream','cache-control':'no-store',vary:'Accept-Encoding'};
    const failure=(status,message)=>Response.json({error:message},{status});
    let lookup=client.from('app_snapshots').select('version').eq('company_key',company);
    if(leaseToken)lookup=lookup.eq('lock_token',leaseToken).gt('lock_expires_at',new Date().toISOString());
    const head=await lookup.maybeSingle();
    if(head.error)return failure(500,'Falha ao conferir a versão dos dados.');
    if(!head.data)return failure(leaseToken?409:404,leaseToken?'Reserva expirada ou inválida.':'Snapshot ainda não criado');
    const etag=`"snapshot-${head.data.version}"`;
    if(request.headers.get('if-none-match')===etag)return new Response(null,{status:304,headers:{...headers,etag}});
    const cacheKey=JSON.stringify([company,head.data.version]);
    let entry=cache.get(cacheKey);
    if(entry){cache.delete(cacheKey);cache.set(cacheKey,entry);}
    if(!entry){
      const pendingKey=JSON.stringify([company,head.data.version,leaseToken]);
      let loading=pending.get(pendingKey);
      if(!loading){
        loading=(async()=>{
          const result=leaseToken
            ? await client.rpc('read_snapshot_with_lease',{p_company_key:company,p_lease_token:leaseToken})
            : await client.from('app_snapshots').select('database_base64,version').eq('company_key',company).maybeSingle();
          if(result.error)throw new Error('Falha ao carregar os dados.');
          const data=leaseToken?result.data?.[0]:result.data;
          if(!data)throw new Error('Snapshot ou reserva indisponível.');
          const binary=atob(data.database_base64);
          const bytes=Uint8Array.from(binary,character=>character.charCodeAt(0));
          const gzip=new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
          const value={version:leaseToken?head.data.version:data.version,bytes,gzip};remember(company,value);return value;
        })().finally(()=>pending.delete(pendingKey));
        pending.set(pendingKey,loading);
      }
      try{entry=await loading;}catch{return failure(500,'Falha ao carregar os dados.');}
    }
    headers.etag=`"snapshot-${entry.version}"`;
    if(/\bgzip\b/i.test(request.headers.get('accept-encoding')||'')){headers['content-encoding']='gzip';return new Response(entry.gzip,{headers});}
    return new Response(entry.bytes,{headers});
  };
}
export const snapshotResponse=createSnapshotResponder();
