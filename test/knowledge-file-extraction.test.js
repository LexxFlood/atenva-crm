import test from 'node:test';
import assert from 'node:assert/strict';
import {zipSync,strToU8} from 'fflate';
import {crc32} from 'node:zlib';
import {prepareKnowledgeFile,extractKnowledgeFile} from '../src/knowledge-file.js';
import {knowledgePdf,knowledgeDocx} from '../test-support/knowledge-files.js';
const prepare=(filename,bytes)=>prepareKnowledgeFile({filename,data_base64:Buffer.from(bytes).toString('base64')});

test('text playbooks preserve UTF-8, Windows CSV and UTF-16 contents without silently truncating',async()=>{
 for(const [name,bytes,wanted]of[['playbook.md',Buffer.from('\uFEFF# Preços\r\nAtendimento acolhedor.'),'# Preços\nAtendimento acolhedor.'],['base.csv',Buffer.from('servi\xe7o;valor\r\nconsultoria;100','latin1'),'serviço;valor\nconsultoria;100'],['documento.txt',Buffer.concat([Buffer.from([255,254]),Buffer.from('Regras gerais e execução','utf16le')]),'Regras gerais e execução']])assert.equal((await extractKnowledgeFile(prepare(name,bytes))).content,wanted);
 await assert.rejects(extractKnowledgeFile(prepare('grande.txt',Buffer.from('a'.repeat(100001)))),/100.000 caracteres/);
});
test('real PDFs with selectable text and DOCX files become reviewable plain text without external requests',async()=>{
 const previous=globalThis.fetch;globalThis.fetch=()=>assert.fail('Document extraction cannot contact a provider or external URL');
 try{for(const[name,bytes]of[['playbook.pdf',knowledgePdf('Atendimento consultivo e claro')],['playbook.docx',knowledgeDocx('Atendimento consultivo e claro\nUma pergunta por vez.')]]){const result=await extractKnowledgeFile(prepare(name,bytes));assert.equal(result.filename,name);assert.match(result.content,/Atendimento consultivo e claro/);if(name.endsWith('docx'))assert.match(result.content,/Uma pergunta por vez/);assert.doesNotMatch(result.content,/<w:|<html/);}}
 finally{globalThis.fetch=previous;}
});
test('empty, renamed binary, oversized and corrupt uploads fail honestly instead of saving unreadable data',async()=>{
 assert.throws(()=>prepare('empty.txt',Buffer.alloc(0)),/arquivo|Arquivo/);
 assert.throws(()=>prepare('binary.exe',Buffer.from('body')),/TXT, MD, CSV, PDF ou DOCX/);
 assert.throws(()=>prepare('huge.pdf',Buffer.alloc(2*1024*1024+1)),error=>error.statusCode===413);
 assert.throws(()=>prepare('renamed.pdf',Buffer.from('not a PDF')),/não corresponde/);
 assert.throws(()=>prepareKnowledgeFile({filename:'playbook.txt',data_base64:'%%%%'}),/não pôde ser lido/);
 await assert.rejects(extractKnowledgeFile(prepare('rename.txt',knowledgePdf())),/não corresponde/);
 await assert.rejects(extractKnowledgeFile(prepare('broken.pdf',Buffer.from('%PDF-broken'))),/Não foi possível extrair/);
 await assert.rejects(extractKnowledgeFile(prepare('scan.pdf',knowledgePdf(''))),/texto no arquivo/);
});
test('PDF page count and DOCX expansion are bounded before document parsing',async()=>{
 await assert.rejects(extractKnowledgeFile(prepare('large.pdf',knowledgePdf('Text',201))),/200 páginas/);
 assert.throws(()=>prepare('bomb.docx',knowledgeDocx('Safe',{'word/bomb.xml':strToU8(' '.repeat(16*1024*1024+1))})),/muito grande/);
 assert.throws(()=>prepare('entity.docx',knowledgeDocx('Safe',{'word/malicious.xml':strToU8('<!DOCTYPE x [<!ENTITY p "content">]><x>&p;</x>')})),/XML não suportadas/);
 assert.throws(()=>prepare('wrong.docx',zipSync({'test.txt':strToU8('not a word document')})),/documento DOCX válido/);
});
test('DOCX cannot forge uncompressed sizes or include duplicate/traversing payload entries',()=>{
 const forged=knowledgeDocx('a'.repeat(5000));const central=forged.indexOf(Buffer.from([0x50,0x4b,0x01,0x02]));forged.writeUInt32LE(1,central+24);
 assert.throws(()=>prepare('size.docx',forged),/comprimido inválido|tamanhos/);
 assert.throws(()=>prepare('path.docx',knowledgeDocx('Safe',{'../outside.xml':strToU8('outside')})),/não suportados/);
});
test('DOCX local names and Unicode path aliases cannot bypass the validated XML entry names',()=>{
 const alias='word/payloadx.bin',target='word/document.xml',xml=strToU8('<!DOCTYPE x><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>UNVALIDATED</w:t></w:r></w:p></w:body></w:document>');
 const localMismatch=knowledgeDocx('Safe',{[alias]:xml}),local=localMismatch.indexOf(Buffer.from(alias));assert.equal(alias.length,target.length);Buffer.from(target).copy(localMismatch,local);
 assert.throws(()=>prepare('names.docx',localMismatch),/nomes de arquivos inconsistentes/);
 const unicode=Buffer.alloc(5+Buffer.byteLength(target));unicode[0]=1;unicode.writeUInt32LE(crc32(Buffer.from(alias)),1);unicode.write(target,5);
 assert.throws(()=>prepare('unicode.docx',knowledgeDocx('Safe',{[alias]:[xml,{extra:{0x7075:unicode}}]})),/nomes de arquivos inconsistentes/);
});
