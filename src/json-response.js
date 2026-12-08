import {brotliCompressSync,constants,gzipSync} from 'node:zlib';

export function encodeJsonResponse(payload,acceptEncoding='',{allowBrotli=false}={}){
 const text=JSON.stringify(payload);
 const bytes=Buffer.byteLength(text);
 if(bytes<4096)return {body:text};
 const encodings=new Map(String(acceptEncoding).toLowerCase().split(',').map(part=>{const [name,...parameters]=part.trim().split(';');const quality=parameters.find(value=>value.trim().startsWith('q='));return [name.trim(),quality?Number(quality.trim().slice(2)):1];}));
 const quality=name=>{
  const value=encodings.get(name)??encodings.get('*')??0;
  return Number.isFinite(value)&&value>0?value:0;
 };
 const gzip=quality('gzip'),brotli=allowBrotli?quality('br'):0;
 if(!gzip&&!brotli)return {body:text};
 // Low-effort Brotli shrinks the inbox's repeated row data without adding
 // the CPU cost of the default quality used for precompressed assets.
 const encoding=brotli>=gzip?'br':'gzip';
 const compressed=encoding==='br'
  ?brotliCompressSync(text,{params:{[constants.BROTLI_PARAM_QUALITY]:3}})
  :gzipSync(text,{level:1});
 return compressed.length<bytes?{body:compressed,encoding}:{body:text};
}
