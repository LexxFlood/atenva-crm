import {MAX_CHAT_UPLOAD_BYTES,MAX_CHAT_UPLOAD_BASE64,CHAT_UPLOAD_LIMIT_LABEL} from '../public/assets/chat-upload-policy.js';
const formats={
 'image/jpeg':['image','jpg'], 'image/png':['image','png'],
 'video/mp4':['video','mp4'], 'video/3gpp':['video','3gp'],
 'application/pdf':['document','pdf'], 'text/plain':['document','txt'],
 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':['document','docx'],
 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':['document','xlsx'],
 'application/vnd.openxmlformats-officedocument.presentationml.presentation':['document','pptx']
};
const invalid=message=>Object.assign(new Error(message),{statusCode:400});
export function validateChatAttachment(body){
 const mime=String(body?.mime_type||'').toLowerCase().trim(),format=formats[mime];
 if(!format)throw invalid('Formato não suportado. Use JPG, PNG, MP4, 3GP, PDF, TXT, DOCX, XLSX ou PPTX.');
 const raw=String(body?.data_base64||'');
 if(!raw||raw.length>MAX_CHAT_UPLOAD_BASE64||raw.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(raw))throw invalid(`Arquivo inválido. O tamanho máximo é ${CHAT_UPLOAD_LIMIT_LABEL}.`);
 const bytes=Buffer.from(raw,'base64');if(!bytes.length||bytes.length>MAX_CHAT_UPLOAD_BYTES)throw invalid(`O arquivo deve ter até ${CHAT_UPLOAD_LIMIT_LABEL}.`);
 const starts=signature=>bytes.subarray(0,signature.length).equals(Buffer.from(signature));
 const valid=mime==='image/jpeg'?starts([255,216,255]):mime==='image/png'?starts([137,80,78,71,13,10,26,10]):mime==='application/pdf'?starts([37,80,68,70,45]):mime.startsWith('video/')?bytes.subarray(4,8).toString()==='ftyp':mime==='text/plain'?!bytes.includes(0):starts([80,75,3,4]);
 if(!valid)throw invalid('O conteúdo do arquivo não corresponde ao formato informado.');
 const filename=String(body.filename||`arquivo.${format[1]}`).replace(/[\x00-\x1f/\\<>"']/g,'_').slice(0,120);
 const caption=String(body.caption||'').trim();if(caption.length>1024)throw invalid('A legenda deve ter até 1.024 caracteres.');
 return {type:format[0],mime,filename,caption,bytes,base64:raw};
}
