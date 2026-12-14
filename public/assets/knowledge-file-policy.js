export const MAX_KNOWLEDGE_FILE_BYTES=2*1024*1024;
export const MAX_KNOWLEDGE_CONTENT_LENGTH=100000;
export const knowledgeFileExtensions=['txt','md','csv','pdf','docx'];
export const knowledgeFileAccept='.txt,.md,.csv,.pdf,.docx,text/plain,text/markdown,text/csv,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export function knowledgeFileExtension(name){
 const extension=String(name||'').trim().toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
 if(!knowledgeFileExtensions.includes(extension))throw new Error('Escolha um arquivo TXT, MD, CSV, PDF ou DOCX. Para arquivos DOC, salve uma cópia em DOCX.');
 return extension;
}
export function validateKnowledgeFile(file){
 if(!file||typeof file.name!=='string'||!Number.isFinite(file.size)||file.size<=0)throw new Error('O arquivo está vazio. Escolha um arquivo com conteúdo.');
 if(file.size>MAX_KNOWLEDGE_FILE_BYTES)throw new Error('O arquivo pode ter até 2 MB. Divida arquivos maiores em fontes menores.');
 return knowledgeFileExtension(file.name);
}
export function knowledgeText(value){
 const text=String(value??'').replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
 if(!text)throw new Error('Não foi encontrado texto no arquivo. Se for um PDF digitalizado, exporte uma versão com texto selecionável ou use TXT, MD ou DOCX.');
 if(text.length>MAX_KNOWLEDGE_CONTENT_LENGTH)throw new Error('O conteúdo ultrapassa 100.000 caracteres. Divida-o em fontes menores.');
 if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text))throw new Error('Não foi possível ler o texto deste arquivo. Exporte-o como TXT em UTF-8, PDF com texto selecionável ou DOCX.');
 return text;
}
export function decodeKnowledgeText(bytes){
 if(bytes[0]===0x25&&bytes[1]===0x50&&bytes[2]===0x44&&bytes[3]===0x46||bytes[0]===0x50&&bytes[1]===0x4b)throw new Error('O conteúdo não corresponde a um arquivo de texto. Use a extensão PDF ou DOCX original.');
 let text;
 if(bytes[0]===0xff&&bytes[1]===0xfe)text=new TextDecoder('utf-16le',{fatal:true}).decode(bytes);
 else if(bytes[0]===0xfe&&bytes[1]===0xff)text=new TextDecoder('utf-16be',{fatal:true}).decode(bytes);
 else try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{text=new TextDecoder('windows-1252').decode(bytes);}
 return knowledgeText(text);
}
