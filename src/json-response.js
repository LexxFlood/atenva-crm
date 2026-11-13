import {gzipSync} from 'node:zlib';
export function encodeJsonResponse(payload,acceptEncoding=''){
 const text=JSON.stringify(payload);
 if(Buffer.byteLength(text)<4096)return {body:text};
 const encodings=new Map(String(acceptEncoding).toLowerCase().split(',').map(part=>{const [name,...parameters]=part.trim().split(';');const quality=parameters.find(value=>value.trim().startsWith('q='));return [name.trim(),quality?Number(quality.trim().slice(2)):1];}));
 const quality=encodings.get('gzip')??encodings.get('*')??0;
 if(!Number.isFinite(quality)||quality<=0)return {body:text};
 const compressed=gzipSync(text,{level:1});
 return compressed.length<Buffer.byteLength(text)?{body:compressed,encoding:'gzip'}:{body:text};
}
