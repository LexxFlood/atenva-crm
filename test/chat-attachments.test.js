import test from 'node:test';
import assert from 'node:assert/strict';
import {validateChatAttachment} from '../src/chat-attachments.js';
test('anexos rejeitam conteúdo disfarçado, formatos ativos e arquivos grandes',()=>{
 const encode=value=>Buffer.from(value).toString('base64');
 for(const body of [{mime_type:'image/jpeg',data_base64:encode('<script>')},{mime_type:'image/svg+xml',data_base64:encode('<svg/>')},{mime_type:'text/plain',data_base64:encode('bad\0text')},{mime_type:'application/pdf',data_base64:'A'.repeat(2600004)}])assert.throws(()=>validateChatAttachment(body),e=>e.statusCode===400);
 const file=validateChatAttachment({mime_type:'application/pdf',data_base64:encode('%PDF-1.4\n%%EOF'),filename:'../../a.pdf',caption:'Olá'});assert.equal(file.type,'document');assert.equal(file.caption,'Olá');assert.equal(file.filename.includes('/'),false);
});

import {MAX_CHAT_UPLOAD_BYTES,MAX_CHAT_UPLOAD_BASE64,MAX_CHAT_UPLOAD_REQUEST_BYTES} from '../public/assets/chat-upload-policy.js';
test('sending accepts a full 3 MB file, rejects one byte extra and fits the hosting JSON envelope',()=>{
 const bytes=Buffer.alloc(MAX_CHAT_UPLOAD_BYTES,65);bytes.write('%PDF-1.4');
 const body={mime_type:'application/pdf',data_base64:bytes.toString('base64'),filename:'arquivo.pdf',caption:'á'.repeat(1024)};
 assert.equal(body.data_base64.length,MAX_CHAT_UPLOAD_BASE64);
 assert.equal(validateChatAttachment(body).bytes.length,MAX_CHAT_UPLOAD_BYTES);
 assert.ok(Buffer.byteLength(JSON.stringify(body))<MAX_CHAT_UPLOAD_REQUEST_BYTES);
 assert.ok(MAX_CHAT_UPLOAD_REQUEST_BYTES<4500000);
 const tooLarge=Buffer.alloc(MAX_CHAT_UPLOAD_BYTES+1,65);tooLarge.write('%PDF-1.4');
 assert.throws(()=>validateChatAttachment({...body,data_base64:tooLarge.toString('base64')}),/3 MB/);
});
