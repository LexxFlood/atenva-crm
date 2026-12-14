import {createHash} from 'node:crypto';
const invalid=()=>Object.assign(new Error('O armazenamento privado do suporte está indisponível.'),{statusCode:503,code:'SUPPORT_MEDIA_UNAVAILABLE'});
const keyPattern=/^support\/([a-z0-9-]{2,80})\/([1-9]\d*)\/([1-9]\d*)\/([a-f\d-]{36})\/([0-5])-([a-f\d]{64})\.(png|jpg|webp)$/;
const mimeFor={png:'image/png',jpg:'image/jpeg',webp:'image/webp'};
function configuration(){
 const secret=process.env.SNAPSHOT_SYNC_KEY||'',anon=process.env.SUPABASE_ANON_KEY||'',namespace=process.env.SNAPSHOT_COMPANY||'atenva-demo';let source;
 try{source=new URL(String(process.env.SUPABASE_DELTA_URL||''));}catch{throw invalid();}
 if(source.username||source.password||source.search||source.hash||source.protocol!=='https:'&&!(source.protocol==='http:'&&['127.0.0.1','[::1]'].includes(source.hostname))||secret.length<32||secret.length>512||!anon||!/^[a-z0-9-]{2,80}$/.test(namespace))throw invalid();
 return {endpoint:new URL('/functions/v1/support-media',source.origin).href,namespace,headers:{apikey:anon,'x-atenva-sync-key':secret,...(!anon.startsWith('sb_publishable_')?{authorization:`Bearer ${anon}`}:{})}};
}
function checkedKey(path,config){const match=typeof path==='string'&&path.match(keyPattern);if(!match||match[1]!==config.namespace)throw invalid();return {path,sha256:match[6],mime_type:mimeFor[match[7]]};}
async function request(config,action,{path,body,headers={},signal}={}){
 const url=new URL(config.endpoint);url.searchParams.set('company',config.namespace);url.searchParams.set('action',action);if(path)url.searchParams.set('path',checkedKey(path,config).path);
 let response;
 try{response=await fetch(url,{method:action==='get'?'GET':action==='delete'?'DELETE':'POST',redirect:'error',headers:{...config.headers,...headers},body,signal:signal?AbortSignal.any([signal,AbortSignal.timeout(20000)]):AbortSignal.timeout(20000)});}catch{throw invalid();}
 if(!response.ok){await response.body?.cancel().catch(()=>{});throw Object.assign(invalid(),action==='get'&&response.status===404?{statusCode:404}:{});}
 return response;
}
export async function uploadSupportImages(attachments,{companyId,userId,uploadId}){
 if(!Array.isArray(attachments)||attachments.length>6)throw invalid();
 if(!attachments.length)return [];
 const config=configuration();if(!Number.isSafeInteger(companyId)||companyId<1||!Number.isSafeInteger(userId)||userId<1||!/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(uploadId))throw invalid();
 const results=new Array(attachments.length),controller=new AbortController(),signal=AbortSignal.any([controller.signal,AbortSignal.timeout(45000)]);let next=0;
 const work=await Promise.allSettled(Array.from({length:Math.min(2,attachments.length)},async()=>{
  try{while(next<attachments.length){
   signal.throwIfAborted();
   const index=next++,item=attachments[index],extension=({'image/png':'png','image/jpeg':'jpg','image/webp':'webp'})[item.mime_type];
   if(!extension||!Buffer.isBuffer(item.bytes)||!item.bytes.length||item.bytes.length>250000||!/^[a-f\d]{64}$/.test(item.sha256))throw invalid();
   const path=`support/${config.namespace}/${companyId}/${userId}/${uploadId}/${index}-${item.sha256}.${extension}`;
   const response=await request(config,'put',{path,body:item.bytes,headers:{'content-type':item.mime_type,'x-atenva-sha256':item.sha256},signal});let stored;
   try{stored=await response.json();}catch{throw invalid();}
   if(stored?.stored!==true||stored.path!==path||stored.size!==item.bytes.length||stored.sha256!==item.sha256||stored.mime_type!==item.mime_type)throw invalid();
   results[index]={storage_provider:'supabase',storage_key:path,sha256:item.sha256,size:item.bytes.length,mime_type:item.mime_type};
  }}catch(error){controller.abort();throw error;}
 }));
 const rejected=work.find(value=>value.status==='rejected');if(rejected)throw invalid();
 return results;
}
export async function readSupportImage(reference){
 const config=configuration(),checked=checkedKey(reference.storage_key,config);
 if(reference.storage_provider!=='supabase'||reference.sha256!==checked.sha256||reference.mime_type!==checked.mime_type||!Number.isSafeInteger(reference.size)||reference.size<1||reference.size>250000)throw invalid();
 const response=await request(config,'get',{path:reference.storage_key});
 if(response.headers.get('content-type')?.split(';')[0]!==reference.mime_type){await response.body?.cancel().catch(()=>{});throw invalid();}
 const reader=response.body?.getReader();if(!reader)throw invalid();const chunks=[];let size=0;
 try{while(true){const item=await reader.read();if(item.done)break;size+=item.value.byteLength;if(size>reference.size)throw invalid();chunks.push(Buffer.from(item.value));}}
 catch{await reader.cancel().catch(()=>{});throw invalid();}finally{reader.releaseLock();}
 const bytes=Buffer.concat(chunks,size);if(size!==reference.size)throw invalid();
 if(createHash('sha256').update(bytes).digest('hex')!==reference.sha256)throw invalid();return bytes;
}
export function supportUploadKeys(attachments,{companyId,userId,uploadId}){
 if(!attachments.length)return [];
 const config=configuration();return attachments.map((item,index)=>checkedKey(`support/${config.namespace}/${companyId}/${userId}/${uploadId}/${index}-${item.sha256}.${({'image/png':'png','image/jpeg':'jpg','image/webp':'webp'})[item.mime_type]}`,config).path);
}
export async function deleteSupportImages(paths){
 if(!paths.length)return false;
 const config=configuration();if(paths.length>6)throw invalid();for(const path of paths)checkedKey(path,config);
 const response=await request(config,'delete',{body:JSON.stringify({paths}),headers:{'content-type':'application/json'}});let value;
 try{value=await response.json();}catch{throw invalid();}if(value?.deleted!==true)throw invalid();return true;
}
