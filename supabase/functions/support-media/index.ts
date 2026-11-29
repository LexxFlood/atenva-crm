// Internal, server-to-server support files. Reuses the snapshot credential and
// private bucket; no browser credentials, public links, leases or SQL writes.
const project = String(Deno.env.get('SUPABASE_URL') || '').replace(/\/$/, '');
const serviceRole = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const bucket = 'atenva-crm-snapshots';
const maxBytes = 250000;
const budgetMs = 15000;
const methods: Record<string,string> = {put:'POST',get:'GET',delete:'DELETE'};
const mimes: Record<string,string> = {png:'image/png',jpg:'image/jpeg',webp:'image/webp'};
const json = (data: unknown,status=200) => new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'}});
const failure = (status=503) => Object.assign(new Error('support_media_unavailable'),{status});
const hash = async(bytes: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(value=>value.toString(16).padStart(2,'0')).join('');

function deadline(request: Request){
 const controller=new AbortController();
 let rejectAbort: (reason: unknown)=>void=()=>{};
 const aborted=new Promise<never>((_,reject)=>{rejectAbort=reject;});
 // Capture rejection immediately, including abort before the first I/O await.
 void aborted.catch(()=>{});
 const stop=()=>{controller.abort();rejectAbort(failure());};
 const timer=setTimeout(stop,budgetMs);
 request.signal.addEventListener('abort',stop,{once:true});
 if(request.signal.aborted)stop();
 return {signal:controller.signal,
  wait:<T>(operation: Promise<T>)=>Promise.race([operation,aborted]),
  close:()=>{clearTimeout(timer);request.signal.removeEventListener('abort',stop);controller.abort();}};
}
type Deadline=ReturnType<typeof deadline>;
async function bytesOf(message: Request|Response,limit: number,scope: Deadline){
 if(Number(message.headers.get('content-length'))>limit){void message.body?.cancel().catch(()=>{});throw failure(413);}
 if(!message.body)return new Uint8Array();
 const reader=message.body.getReader(),chunks: Uint8Array[]=[];let size=0;
 try{
  while(true){const value=await scope.wait(reader.read());if(value.done)break;size+=value.value.length;if(size>limit)throw failure(413);chunks.push(value.value);}
 }catch(error){void reader.cancel().catch(()=>{});throw error;}
 finally{try{reader.releaseLock();}catch{}}
 const combined=new Uint8Array(size);let offset=0;for(const chunk of chunks){combined.set(chunk,offset);offset+=chunk.length;}return combined;
}
async function jsonOf(message: Request|Response,limit: number,scope: Deadline){
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytesOf(message,limit,scope)));}
 catch(error){if((error as {status?:number})?.status)throw error;throw failure(400);}
}
function scopedPath(value: unknown,company: string){
 if(typeof value!=='string'||value.length>350)throw failure(400);
 const match=/^support\/([a-z0-9-]{2,80})\/([1-9]\d{0,14})\/([1-9]\d{0,14})\/([a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})\/([0-5])-([a-f0-9]{64})\.(png|jpg|webp)$/.exec(value);
 if(!match||match[0]!==value||match[1]!==company||!Number.isSafeInteger(Number(match[2]))||!Number.isSafeInteger(Number(match[3])))throw failure(400);
 return {path:value,sha256:match[6],mime:mimes[match[7]],encoded:value.split('/').map(encodeURIComponent).join('/')};
}
function imageSignature(bytes: Uint8Array,mime: string){
 if(bytes.length<12)return false;
 if(mime==='image/png')return [137,80,78,71,13,10,26,10].every((value,index)=>bytes[index]===value);
 if(mime==='image/jpeg')return bytes[0]===255&&bytes[1]===216&&bytes.at(-2)===255&&bytes.at(-1)===217;
 return new TextDecoder().decode(bytes.subarray(0,4))==='RIFF'&&new TextDecoder().decode(bytes.subarray(8,12))==='WEBP';
}
const serviceHeaders=()=>({apikey:serviceRole,authorization:'Bearer '+serviceRole});
async function upstream(url: string,options: RequestInit,scope: Deadline){
 return scope.wait(fetch(url,{...options,redirect:'error',signal:scope.signal}));
}
async function authorize(company: string,key: string,scope: Deadline){
 const credentialId=company==='mais-tracao-production'?'vercel-primary':company;
 const fingerprint=await scope.wait(hash(new TextEncoder().encode(key)));
 const response=await upstream(project+'/rest/v1/app_sync_credentials?select=id&limit=1&id=eq.'+encodeURIComponent(credentialId)+'&secret_hash=eq.'+fingerprint,{headers:serviceHeaders()},scope);
 if(!response.ok){void response.body?.cancel().catch(()=>{});throw failure();}
 const result=await jsonOf(response,1024,scope);
 if(!Array.isArray(result)||result.length>1||result.some(row=>row?.id!==credentialId))throw failure();
 return result.length===1;
}
async function ensurePrivateBucket(scope: Deadline){
 const response=await upstream(project+'/storage/v1/bucket/'+bucket,{headers:serviceHeaders()},scope);
 if(!response.ok){void response.body?.cancel().catch(()=>{});throw failure();}
 const info=await jsonOf(response,4096,scope);
 if(info?.id!==bucket||info.public!==false||info.file_size_limit!=null&&(!Number.isSafeInteger(Number(info.file_size_limit))||Number(info.file_size_limit)<maxBytes)||info.allowed_mime_types!=null&&(!Array.isArray(info.allowed_mime_types)||!info.allowed_mime_types.includes('application/octet-stream')))throw failure();
}
async function storageStatus(response: Response,scope: Deadline){
 if(response.status===404)return 404;if(response.status===409)return 409;
 if(response.status!==400)return response.status;
 let error;try{error=await jsonOf(response,4096,scope);}catch{return 503;}
 const code=String(error?.statusCode||error?.status||''),kind=String(error?.error||error?.code||'').toLowerCase();
 if(code==='409'||kind==='duplicate'||kind==='resourcealreadyexists')return 409;
 if(code==='404'&&!/bucket/i.test(String(error?.message||'')))return 404;
 return 503;
}
async function download(file: ReturnType<typeof scopedPath>,scope: Deadline,corruptStatus=503){
 const response=await upstream(project+'/storage/v1/object/authenticated/'+bucket+'/'+file.encoded,{headers:serviceHeaders()},scope);
 if(!response.ok){const status=await storageStatus(response,scope);void response.body?.cancel().catch(()=>{});throw failure(status===404?404:503);}
 const bytes=await bytesOf(response,maxBytes,scope);
 if(!bytes.length||!imageSignature(bytes,file.mime)||await scope.wait(hash(bytes))!==file.sha256)throw failure(corruptStatus);
 return bytes;
}

Deno.serve(async(request: Request)=>{
 const scope=deadline(request);
 try{
  if(!project.startsWith('https://')||!serviceRole)throw failure();
  const url=new URL(request.url),company=url.searchParams.get('company')||'',action=url.searchParams.get('action')||'',key=request.headers.get('x-atenva-sync-key')||'';
  if(!Object.hasOwn(methods,action)||methods[action]!==request.method)return json({error:'Operação não permitida.'},405);
  if(company.length<2||company.length>80||/[^a-z0-9-]/.test(company)||key.length<32||key.length>512)return json({error:'Acesso negado.'},403);
  let file: ReturnType<typeof scopedPath>|null=null;
  if(action!=='delete')file=scopedPath(url.searchParams.get('path'),company);
  if(!await authorize(company,key,scope))return json({error:'Acesso negado.'},403);
  await ensurePrivateBucket(scope);
  if(action==='delete'){
   const input=await jsonOf(request,4096,scope);
   if(!Array.isArray(input?.paths)||input.paths.length<1||input.paths.length>6)throw failure(400);
   const paths=[...new Set(input.paths.map((path: unknown)=>scopedPath(path,company).path))];
   const response=await upstream(project+'/storage/v1/object/'+bucket,{method:'DELETE',headers:{...serviceHeaders(),'content-type':'application/json'},body:JSON.stringify({prefixes:paths})},scope);
   if(!response.ok){void response.body?.cancel().catch(()=>{});throw failure();}
   void response.body?.cancel().catch(()=>{});return json({deleted:true});
  }
  if(action==='get'){
   const bytes=await download(file!,scope);
   return new Response(bytes,{headers:{'content-type':file!.mime,'content-length':String(bytes.length),'x-atenva-sha256':file!.sha256,'cache-control':'no-store','x-content-type-options':'nosniff'}});
  }
  const mime=(request.headers.get('content-type')||'').split(';')[0].trim().toLowerCase(),declared=request.headers.get('x-atenva-sha256');
  if(mime!==file!.mime||declared&&declared!==file!.sha256)throw failure(400);
  const bytes=await bytesOf(request,maxBytes,scope);
  if(!bytes.length||!imageSignature(bytes,mime)||await scope.wait(hash(bytes))!==file!.sha256)throw failure(400);
  const response=await upstream(project+'/storage/v1/object/'+bucket+'/'+file!.encoded,{method:'POST',headers:{...serviceHeaders(),'content-type':'application/octet-stream','cache-control':'0','x-upsert':'false'},body:bytes},scope);
  let idempotent=false;
  if(!response.ok){
   const status=await storageStatus(response,scope);void response.body?.cancel().catch(()=>{});
   if(status!==409)throw failure();
   const existing=await download(file!,scope,409);
   if(existing.length!==bytes.length)throw failure(409);
   idempotent=true;
  }else void response.body?.cancel().catch(()=>{});
  return json({stored:true,path:file!.path,size:bytes.length,sha256:file!.sha256,mime_type:mime,...(idempotent?{idempotent:true}:{})});
 }catch(error){
  const status=Number((error as {status?:number})?.status),safe=[400,403,404,409,413].includes(status)?status:503;
  return json({error:safe===400?'Arquivo ou caminho inválido.':safe===413?'O arquivo excede o limite de 250 KB.':safe===404?'Arquivo não encontrado.':safe===409?'O arquivo existente não corresponde ao envio.':'Não foi possível acessar o arquivo de suporte.'},safe);
 }finally{scope.close();}
});
