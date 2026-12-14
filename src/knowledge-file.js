import {inflateRawSync} from 'node:zlib';
import {MAX_KNOWLEDGE_FILE_BYTES,validateKnowledgeFile,knowledgeText,decodeKnowledgeText} from '../public/assets/knowledge-file-policy.js';
const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const maxExpandedDocx=16*1024*1024,maxZipEntries=2048;
function validateZipExtra(bytes,start,length,name){
 const end=start+length;let offset=start;
 while(offset<end){
  if(offset+4>end)throw fail('Metadados do DOCX inválidos.');
  const tag=bytes.readUInt16LE(offset),size=bytes.readUInt16LE(offset+2),next=offset+4+size;if(next>end)throw fail('Metadados do DOCX inválidos.');
  // JSZip can use this alias instead of the central-directory filename. Keep
  // the name we validate identical to the one its XML parser will consume.
  if(tag===0x7075&&(size<5||bytes[offset+4]!==1||bytes.subarray(offset+9,next).toString('utf8')!==name))throw fail('O DOCX contém nomes de arquivos inconsistentes. Salve uma nova cópia.');
  offset=next;
 }
}

// Check the central directory and actual deflate output before Mammoth opens
// the document. This bounds ZIP expansion even if its size metadata is forged.
export function validateKnowledgeDocx(bytes){
 let end=-1;for(let at=bytes.length-22;at>=Math.max(0,bytes.length-65557);at--)if(bytes.readUInt32LE(at)===0x06054b50){end=at;break;}
 if(end<0)throw fail('DOCX inválido. Salve uma nova cópia do documento e tente novamente.');
 const entries=bytes.readUInt16LE(end+10),size=bytes.readUInt32LE(end+12),start=bytes.readUInt32LE(end+16);
 if(bytes.readUInt16LE(end+4)||bytes.readUInt16LE(end+6)||entries!==bytes.readUInt16LE(end+8)||!entries||entries>maxZipEntries||start+size>end)throw fail('O DOCX contém uma estrutura não suportada. Salve uma nova cópia menor.');
 let expanded=0,offset=start;const names=new Set();
 for(let index=0;index<entries;index++){
  if(offset+46>start+size||bytes.readUInt32LE(offset)!==0x02014b50)throw fail('Estrutura do DOCX inválida.');
  const flags=bytes.readUInt16LE(offset+8),method=bytes.readUInt16LE(offset+10),compressed=bytes.readUInt32LE(offset+20),uncompressed=bytes.readUInt32LE(offset+24),nameLength=bytes.readUInt16LE(offset+28),extra=bytes.readUInt16LE(offset+30),comment=bytes.readUInt16LE(offset+32),local=bytes.readUInt32LE(offset+42),next=offset+46+nameLength+extra+comment;
  if(next>start+size||local+30>start)throw fail('Estrutura do DOCX inválida.');
  const name=bytes.subarray(offset+46,offset+46+nameLength).toString('utf8');
  validateZipExtra(bytes,offset+46+nameLength,extra,name);
  if(flags&1||![0,8].includes(method)||name.includes('..')||name.startsWith('/')||name.includes('\\')||names.has(name))throw fail('O DOCX contém arquivos não suportados. Salve uma nova cópia.');
  names.add(name);expanded+=uncompressed;if(expanded>maxExpandedDocx)throw fail('O DOCX é muito grande após a leitura. Divida-o em fontes menores.');
  if(bytes.readUInt32LE(local)!==0x04034b50||bytes.readUInt16LE(local+8)!==method||bytes.readUInt16LE(local+6)!==flags)throw fail('Estrutura do DOCX inválida.');
  const dataStart=local+30+bytes.readUInt16LE(local+26)+bytes.readUInt16LE(local+28),dataEnd=dataStart+compressed;
  if(dataEnd>start)throw fail('Estrutura do DOCX inválida.');
  const localName=bytes.subarray(local+30,local+30+bytes.readUInt16LE(local+26));
  if(!localName.equals(bytes.subarray(offset+46,offset+46+nameLength)))throw fail('O DOCX contém nomes de arquivos inconsistentes. Salve uma nova cópia.');
  validateZipExtra(bytes,local+30+localName.length,bytes.readUInt16LE(local+28),name);
  const compressedBytes=bytes.subarray(dataStart,dataEnd);let decoded;
  try{decoded=method===0?compressedBytes:inflateRawSync(compressedBytes,{maxOutputLength:Math.max(uncompressed,1)});}catch{throw fail('O DOCX contém conteúdo comprimido inválido ou muito grande.');}
  if(decoded.length!==uncompressed)throw fail('O DOCX contém tamanhos de arquivos inconsistentes.');
  if(/\.(?:xml|rels)$/i.test(name)&&/<!DOCTYPE|<!ENTITY/i.test(decoded.toString('utf8').replace(/\0/g,'')))throw fail('O DOCX contém definições XML não suportadas. Salve uma nova cópia sem conteúdo externo.');
  offset=next;
 }
 if(offset!==start+size||!names.has('[Content_Types].xml')||!names.has('word/document.xml'))throw fail('O arquivo não é um documento DOCX válido.');
}
export function prepareKnowledgeFile(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||typeof input.filename!=='string'||input.filename.length>255||typeof input.data_base64!=='string')throw fail('Arquivo inválido. Escolha o arquivo novamente.');
 const value=input.data_base64;if(value.length>Math.ceil(MAX_KNOWLEDGE_FILE_BYTES/3)*4)throw fail('O arquivo pode ter até 2 MB.',413);
 if(!value||value.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))throw fail('O arquivo não pôde ser lido. Escolha-o novamente.');
 const bytes=Buffer.from(value,'base64');let extension;
 try{extension=validateKnowledgeFile({name:input.filename,size:bytes.length});}catch(error){throw fail(error.message,bytes.length>MAX_KNOWLEDGE_FILE_BYTES?413:400);}
 if(bytes.toString('base64')!==value)throw fail('Arquivo inválido. Escolha-o novamente.');
 if(extension==='pdf'&&!bytes.subarray(0,5).equals(Buffer.from('%PDF-')))throw fail('O conteúdo não corresponde a um arquivo PDF.');
 if(extension==='docx')validateKnowledgeDocx(bytes);
 return {filename:input.filename,extension,bytes};
}
export async function extractKnowledgeFile(prepared){
 const {filename,extension,bytes}=prepared;let content;
 try{
  if(extension==='pdf'){
   const {getDocumentProxy}=await import('unpdf');let document;
   try{
    document=await getDocumentProxy(new Uint8Array(bytes),{isEvalSupported:false,useSystemFonts:true,disableFontFace:true,maxImageSize:0,stopAtErrors:true});
    if(document.numPages>200)throw fail('O PDF pode ter até 200 páginas. Divida-o em arquivos menores.');
    const pages=[];let count=0;
    for(let number=1;number<=document.numPages;number++){const page=await document.getPage(number),text=await page.getTextContent(),parts=[];for(const item of text.items)if(typeof item.str==='string')parts.push(item.str+(item.hasEOL?'\n':' '));const pageText=parts.join('').trim();count+=pageText.length;if(count>100000)throw fail('O conteúdo ultrapassa 100.000 caracteres. Divida-o em fontes menores.');pages.push(pageText);page.cleanup();}
    content=pages.filter(Boolean).join('\n\n');
   }finally{await document?.loadingTask?.destroy();}
  }else if(extension==='docx'){
   const {default:mammoth}=await import('mammoth');const result=await mammoth.extractRawText({buffer:bytes},{externalFileAccess:false});content=result.value;
  }else content=decodeKnowledgeText(bytes);
  return {filename,content:knowledgeText(content)};
 }catch(error){if(error.statusCode)throw error;if(/password/i.test(error?.message||'')||error?.name==='PasswordException')throw fail('O PDF está protegido por senha. Envie uma cópia sem senha.');if(/caracteres|texto no arquivo|conteúdo não corresponde|Não foi possível ler o texto/.test(error?.message||''))throw fail(error.message);throw fail('Não foi possível extrair o texto deste arquivo. Salve uma nova cópia em PDF com texto selecionável, DOCX, TXT ou MD.');}
}
