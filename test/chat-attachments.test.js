import test from 'node:test';
import assert from 'node:assert/strict';
import {validateChatAttachment} from '../src/chat-attachments.js';
test('anexos rejeitam conteúdo disfarçado, formatos ativos e arquivos grandes',()=>{
 const encode=value=>Buffer.from(value).toString('base64');
 for(const body of [{mime_type:'image/jpeg',data_base64:encode('<script>')},{mime_type:'image/svg+xml',data_base64:encode('<svg/>')},{mime_type:'text/plain',data_base64:encode('bad\0text')},{mime_type:'application/pdf',data_base64:'A'.repeat(2600004)}])assert.throws(()=>validateChatAttachment(body),e=>e.statusCode===400);
 const file=validateChatAttachment({mime_type:'application/pdf',data_base64:encode('%PDF-1.4\n%%EOF'),filename:'../../a.pdf',caption:'Olá'});assert.equal(file.type,'document');assert.equal(file.caption,'Olá');assert.equal(file.filename.includes('/'),false);
});
