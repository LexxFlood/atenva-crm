function waitForDrain(response){return new Promise((resolve,reject)=>{const clean=()=>{response.off('drain',done);response.off('close',closed);response.off('error',failed);};const done=()=>{clean();resolve();},failed=error=>{clean();reject(error);},closed=()=>failed(mediaError('Transferência cancelada.',499));response.once('drain',done);response.once('close',closed);response.once('error',failed);if(response.destroyed)closed();});}

export const mediaLimits={image:20*1024*1024,sticker:2*1024*1024,audio:16*1024*1024,video:64*1024*1024,document:64*1024*1024};
const mimeTypes={image:['image/jpeg','image/png','image/webp'],sticker:['image/webp','image/png'],audio:['audio/ogg','audio/mp4','audio/aac','audio/mpeg','audio/amr','audio/webm','audio/wav'],video:['video/mp4','video/3gpp','video/webm'],document:['application/pdf','text/plain','application/zip','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.presentationml.presentation']};
export const mediaError=(message,statusCode=502)=>Object.assign(new Error(message),{statusCode});
export function mediaMime(type,value){const mime=String(value||'').split(';')[0].trim().toLowerCase();if(!mimeTypes[type]?.includes(mime))throw mediaError('Formato de mídia não suportado.',415);return mime;}
export function validateMediaRange(value){if(value&&!/^bytes=(?:\d+-\d*|-\d+)$/.test(value))throw mediaError('Intervalo de mídia inválido.',416);return value||'';}
export function resolveMediaRange(value,size){
 if(!value)return {start:0,end:size-1};validateMediaRange(value);
 const [a,b]=value.slice(6).split('-');const start=a?Number(a):Math.max(0,size-Number(b)),end=a?(b?Math.min(Number(b),size-1):size-1):size-1;
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start> end||start>=size||!a&&Number(b)===0)throw mediaError('Intervalo fora do arquivo.',416);
 return {start,end};
}

// No provider URL or authorization header is returned to the browser.
export async function pipeMediaResponse(upstream,response,{type,filename='arquivo',range='',head=false,headers={},maxBytes=mediaLimits[type],onComplete,cacheMaxBytes=0}={}){
 if(![200,206].includes(upstream.status)){await upstream.body?.cancel();throw mediaError('Não foi possível carregar a mídia.',upstream.status===416?416:502);}
 let mime;try{mime=mediaMime(type,upstream.headers.get('content-type'));}catch(error){await upstream.body?.cancel();throw error;}
 const length=Number(upstream.headers.get('content-length'))||null;
 const contentRange=upstream.headers.get('content-range');
 let status=upstream.status,start=0,end=length===null?Infinity:length-1,total=length,skip=0;
 if(upstream.status===206){
  const match=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(contentRange||'');
  if(!range||!match){await upstream.body?.cancel();throw mediaError('Resposta parcial de mídia inválida.');}
  start=Number(match[1]);end=Number(match[2]);total=Number(match[3]);
  const requested=resolveMediaRange(range,total);
  if(start!==requested.start||end>requested.end||end<start||end>=total||length!==null&&length!==end-start+1){await upstream.body?.cancel();throw mediaError('Intervalo de mídia inconsistente.');}
 }else if(range&&length!==null){
  const part=resolveMediaRange(range,length);start=part.start;end=part.end;skip=start;status=206;
 }
 if(total!==null&&total>maxBytes){await upstream.body?.cancel();throw mediaError('Arquivo maior que o limite de reprodução (64 MB para vídeos).',413);}
 const safeName=String(filename).replace(/[\r\n"\\/]/g,'_').slice(0,180)||'arquivo';
 const download=type==='document';
 const out={...headers,'Content-Type':mime,'Accept-Ranges':'bytes','Content-Disposition':`${download?'attachment':'inline'}; filename*=UTF-8''${encodeURIComponent(safeName)}`};
 const expected=Number.isFinite(end)?end-start+1:null;
 if(expected!==null)out['Content-Length']=String(expected);
 if(status===206)out['Content-Range']=`bytes ${start}-${end}/${total}`;
 response.writeHead(status,out);
 if(head){await upstream.body?.cancel();response.end();return;}
 // write() flushes bytes progressively instead of constructing a base64 JSON body.
 let consumed=0,sent=0,capture=onComplete&&status===200&&!range?[]:null;
 try{
  for await(const chunk of upstream.body||[]){
   const buffer=Buffer.from(chunk);const previous=consumed;consumed+=buffer.length;
   if(capture){if(consumed<=cacheMaxBytes)capture.push(buffer);else capture=null;}
   if(consumed>maxBytes&&upstream.status!==206)throw mediaError('Arquivo de mídia grande demais.',413);
   if(consumed<=skip)continue;
   const data=buffer.subarray(Math.max(0,skip-previous),expected===null?undefined:Math.max(0,Math.min(buffer.length,skip+expected-previous)));
   if(data.length){sent+=data.length;if(!response.write(data))await waitForDrain(response);}
   if(expected!==null&&sent>=expected)break;
  }
  if(expected!==null&&sent!==expected)throw mediaError('A transferência da mídia foi interrompida.');
  if(capture&&sent)onComplete({buffer:Buffer.concat(capture),mime});
  response.end();
 }catch(error){response.destroy?.(error);throw error;}
}
