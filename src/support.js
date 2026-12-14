import {createHash,randomUUID} from 'node:crypto';
import {crc32} from 'node:zlib';
import {all,get,run,now,transaction} from './db.js';
import {requirePlatformAdmin} from './access-levels.js';
import {privateCompanyAllowed} from './private-company.js';
import {uploadSupportImages,readSupportImage,supportUploadKeys,deleteSupportImages} from './support-media.js';

export const supportLimits=Object.freeze({attachments:6,imageBytes:250000,totalBytes:1500000,descriptionLength:6000});
const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const uuid=/^[a-f\d]{8}-[a-f\d]{4}-[1-5][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const statusLabel=status=>status==='completed'?'Suporte Concluído':'Em aberto';
const columns='id,ticket_uuid,company_id,created_by,company_name,creator_name,creator_email,description,status,version,created_at,updated_at,completed_at,completed_by,completed_by_name';
function positiveId(value){const parsed=typeof value==='number'?value:typeof value==='string'&&/^[1-9]\d*$/.test(value)?Number(value):NaN;if(!Number.isSafeInteger(parsed)||parsed<1)throw fail('Identificador do suporte inválido.');return parsed;}

function tenantActor(context){
 const actor=context?.user;if(!actor)throw fail('Inicie sessão para acessar o suporte.',401);
 const user=get('SELECT id,name,email,is_active,is_master FROM users WHERE id=? AND is_active=1',[positiveId(actor.id)]);
 let companyId;try{companyId=positiveId(actor.companyId);}catch{throw fail('Selecione uma empresa para solicitar suporte.',403);}
 const company=get(`SELECT id,name FROM company_profiles WHERE id=? AND deleted_at IS NULL
  AND(status='active' OR(status='trial' AND(trial_ends_at IS NULL OR julianday(trial_ends_at)>julianday('now'))))`,[companyId]);
 if(!user||!company||!privateCompanyAllowed(companyId,user))throw fail('O suporte não está disponível neste acesso.',403);
 const membership=get('SELECT 1 FROM user_company_memberships WHERE user_id=? AND company_id=? AND is_active=1',[user.id,companyId]);
 if(!membership){if(!user.is_master)throw fail('Você não possui acesso a esta empresa.',403);requirePlatformAdmin(context);}
 return {user,company};
}
function scope(context,platform){return platform?{platform:true,user:requirePlatformAdmin(context)}:{platform:false,...tenantActor(context)};}
function ticketInScope(actor,id){
 const ticket=get(`SELECT ${columns} FROM support_tickets WHERE id=?${actor.platform?'':' AND company_id=?'}`,[positiveId(id),...(actor.platform?[]:[actor.company.id])]);
 if(!ticket)throw fail('Solicitação de suporte não encontrada.',404);return ticket;
}
function decorate(rows,{platform=false}={}){
 if(!rows.length)return [];
 const attachments=all(`SELECT id,ticket_id,position,name,mime_type,byte_size AS size,width,height,sha256 FROM support_attachments
  WHERE ticket_id IN(${rows.map(()=>'?').join(',')}) ORDER BY ticket_id,position,id`,rows.map(row=>row.id));
 const byTicket=new Map();for(const item of attachments){const values=byTicket.get(item.ticket_id)||[];const {ticket_id,...meta}=item;values.push({...meta,url:`/api/${platform?'platform/':''}support/tickets/${ticket_id}/attachments/${item.id}`});byTicket.set(ticket_id,values);}
 return rows.map(row=>({...row,status_label:statusLabel(row.status),attachments:byTicket.get(row.id)||[]}));
}

function imageShape(bytes,mime){
 const invalid=()=>{throw fail('O arquivo não contém uma imagem PNG, JPEG ou WebP válida.');};
 let width=0,height=0;
 if(mime==='image/png'){
  if(bytes.length<57||!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))invalid();
  let offset=8,chunks=0,hasData=false,ended=false;
  while(offset+12<=bytes.length){
   const length=bytes.readUInt32BE(offset),end=offset+12+length,type=bytes.subarray(offset+4,offset+8).toString('ascii');if(end>bytes.length||++chunks>4096)invalid();
   if(crc32(bytes.subarray(offset+4,offset+8+length))!==bytes.readUInt32BE(offset+8+length))invalid();
   if(chunks===1){if(type!=='IHDR'||length!==13)invalid();width=bytes.readUInt32BE(offset+8);height=bytes.readUInt32BE(offset+12);}
   else if(type==='IHDR'||type==='acTL')invalid();
   if(type==='IDAT'){if(!length)invalid();hasData=true;}
   offset=end;if(type==='IEND'){if(length||offset!==bytes.length)invalid();ended=true;break;}
  }
  if(!hasData||!ended)invalid();
 }else if(mime==='image/jpeg'){
  if(bytes.length<25||bytes.readUInt16BE(0)!==0xffd8||bytes.readUInt16BE(bytes.length-2)!==0xffd9)invalid();
  let offset=2,scan=false;
  while(offset<bytes.length-2&&!scan){
   if(bytes[offset++]!==255)invalid();while(bytes[offset]===255)offset++;const marker=bytes[offset++];
   if(!marker||marker===0xd8||marker===0xd9||offset+2>bytes.length)invalid();
   const length=bytes.readUInt16BE(offset);if(length<2||offset+length>bytes.length-2)invalid();
   if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){if(length<8)invalid();height=bytes.readUInt16BE(offset+3);width=bytes.readUInt16BE(offset+5);}
   scan=marker===0xda;offset+=length;
  }
  if(!scan)invalid();
 }else if(mime==='image/webp'){
  if(bytes.length<30||bytes.subarray(0,4).toString()!=='RIFF'||bytes.subarray(8,12).toString()!=='WEBP'||bytes.readUInt32LE(4)!==bytes.length-8)invalid();
  let offset=12,encoded=false,extended=null;
  while(offset+8<=bytes.length){
   const type=bytes.subarray(offset,offset+4).toString(),length=bytes.readUInt32LE(offset+4),data=offset+8,end=data+length;if(end>bytes.length)invalid();
   if(type==='VP8X'){if(length!==10||bytes[data]&2)invalid();extended=[bytes.readUIntLE(data+4,3)+1,bytes.readUIntLE(data+7,3)+1];}
   if(type==='VP8 '){if(length<10||!bytes.subarray(data+3,data+6).equals(Buffer.from([157,1,42])))invalid();width=bytes.readUInt16LE(data+6)&16383;height=bytes.readUInt16LE(data+8)&16383;encoded=true;}
   if(type==='VP8L'){if(length<5||bytes[data]!==47)invalid();const bits=bytes.readUInt32LE(data+1);if(bits>>>29)invalid();width=(bits&16383)+1;height=((bits>>>14)&16383)+1;encoded=true;}
   if(type==='ANIM'||type==='ANMF')invalid();offset=end+(length%2);
  }
  if(offset!==bytes.length||!encoded||extended&&(extended[0]!==width||extended[1]!==height))invalid();
 }else invalid();
 if(!width||!height||width>16000||height>16000||width*height>24_000_000)throw fail('Reduza as dimensões da imagem antes de enviá-la.');
 return {width,height};
}
function normalizedAttachment(input,index){
 if(!input||typeof input!=='object'||Array.isArray(input)||!['image/png','image/jpeg','image/webp'].includes(input.mime_type)||typeof input.data_base64!=='string')throw fail('Envie somente imagens PNG, JPEG ou WebP.');
 const text=input.data_base64;if(!text.length||text.length>Math.ceil(supportLimits.imageBytes/3)*4)throw fail('Cada imagem deve ter no máximo 250 KB.',413);
 if(!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(text))throw fail('Os dados da imagem são inválidos.');
 const bytes=Buffer.from(text,'base64');if(!bytes.length||bytes.length>supportLimits.imageBytes)throw fail('Cada imagem deve ter no máximo 250 KB.',413);
 if(bytes.toString('base64')!==text)throw fail('Os dados da imagem são inválidos.');
 const mime=input.mime_type,extension=({'image/png':'png','image/jpeg':'jpg','image/webp':'webp'})[mime];
 const base=String(input.name||`print-${index+1}`).replaceAll('\\','/').split('/').at(-1).replace(/[^\p{L}\p{N} ._()-]/gu,'_').replace(/\.[A-Za-z0-9]{1,8}$/,'').trim().slice(0,100)||`print-${index+1}`;
 return {name:`${base}.${extension}`,mime_type:mime,bytes,sha256:digest(bytes),...imageShape(bytes,mime)};
}

export function listSupportTickets(context,{platform=false,status,companyId,limit=100,offset=0}={}){
 const actor=scope(context,platform),where=[],params=[];
 if(!platform){where.push('company_id=?');params.push(actor.company.id);}else if(companyId!==undefined&&companyId!==null&&companyId!==''){where.push('company_id=?');params.push(positiveId(companyId));}
 if(status!==undefined&&status!==''){if(!['open','completed'].includes(status))throw fail('Status do suporte inválido.');where.push('status=?');params.push(status);}
 const count=Number(limit),start=Number(offset);if(!Number.isSafeInteger(count)||count<1||count>200||!Number.isSafeInteger(start)||start<0||start>1000000)throw fail('Paginação do suporte inválida.');
 const rows=all(`SELECT ${columns} FROM support_tickets${where.length?' WHERE '+where.join(' AND '):''} ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?`,[...params,count,start]);
 return decorate(rows,{platform});
}
export function getSupportTicket(context,id,{platform=false}={}){return decorate([ticketInScope(scope(context,platform),id)],{platform})[0];}
const preparedTickets=new WeakMap(),preparedAttachments=new WeakMap();
export function prepareSupportTicket(context,input){
 const actor=tenantActor(context);if(!input||typeof input!=='object'||Array.isArray(input)||typeof input.description!=='string')throw fail('Descreva o problema para solicitar suporte.');
 if(input.company_id!==undefined&&Number(input.company_id)!==actor.company.id||input.created_by!==undefined&&Number(input.created_by)!==actor.user.id)throw fail('A solicitação deve pertencer ao usuário e à empresa atuais.',403);
 const description=input.description.trim();if(!description||description.includes('\0')||description.length>supportLimits.descriptionLength)throw fail('Descreva o problema com até 6000 caracteres.');
 const files=input.attachments??[];if(!Array.isArray(files)||files.length>supportLimits.attachments)throw fail('Envie no máximo seis imagens por solicitação.',413);
 const attachments=files.map(normalizedAttachment);if(attachments.reduce((sum,item)=>sum+item.bytes.length,0)>supportLimits.totalBytes)throw fail('As imagens devem totalizar no máximo 1,5 MB.',413);
 const requestId=input.client_request_id??randomUUID();if(typeof requestId!=='string'||requestId.length!==36||!uuid.test(requestId))throw fail('Identificador da solicitação inválido.');
 const fingerprint=digest(JSON.stringify({description,attachments:attachments.map(({name,mime_type,sha256,bytes})=>({name,mime_type,sha256,size:bytes.length}))}));
 const existing=get('SELECT id,request_fingerprint FROM support_tickets WHERE company_id=? AND created_by=? AND client_request_id=?',[actor.company.id,actor.user.id,requestId]);
 if(existing&&existing.request_fingerprint!==fingerprint)throw fail('Esta solicitação já foi usada com outro conteúdo.',409);
 const ticketUUID=randomUUID(),prepared=Object.freeze({user_id:actor.user.id,company_id:actor.company.id,ticket_uuid:ticketUUID,...(existing?{existing:getSupportTicket(context,existing.id)}:{})});
 preparedTickets.set(prepared,{userId:actor.user.id,companyId:actor.company.id,ticketUUID,description,requestId,fingerprint,attachments,receipts:null,linked:false,uploading:false});return prepared;
}
function ticketPreparation(prepared){const proof=preparedTickets.get(prepared);if(!proof)throw fail('Preparação do suporte inválida.');return proof;}
export async function uploadSupportTicketMedia(prepared){
 const proof=ticketPreparation(prepared);if(prepared.existing)return [];
 if(proof.uploading)throw fail('As imagens desta solicitação já estão sendo enviadas.',409);if(proof.receipts)return proof.receipts.map(value=>({...value}));
 proof.uploading=true;
 try{proof.receipts=await uploadSupportImages(proof.attachments,{companyId:proof.companyId,userId:proof.userId,uploadId:proof.ticketUUID});return proof.receipts.map(value=>({...value}));}
 finally{proof.uploading=false;}
}
export function finishSupportTicket(context,prepared,receipts=[]){
 const proof=ticketPreparation(prepared),actor=tenantActor(context);
 if(actor.user.id!==proof.userId||actor.company.id!==proof.companyId)throw fail('O acesso à solicitação mudou durante o envio.',403);
 const result=transaction(()=>{
  const existing=get('SELECT id,request_fingerprint FROM support_tickets WHERE company_id=? AND created_by=? AND client_request_id=?',[proof.companyId,proof.userId,proof.requestId]);
  if(existing){if(existing.request_fingerprint!==proof.fingerprint)throw fail('Esta solicitação já foi usada com outro conteúdo.',409);return getSupportTicket(context,existing.id);}
  if(!Array.isArray(receipts)||receipts.length!==proof.attachments.length||proof.attachments.length&&!proof.receipts)throw fail('O armazenamento das imagens não foi confirmado.',503);
  receipts.forEach((receipt,index)=>{const confirmed=proof.receipts[index];if(!confirmed||Object.keys(confirmed).some(key=>receipt?.[key]!==confirmed[key]))throw fail('O armazenamento das imagens não foi confirmado.',503);});
  const timestamp=now(),created=run(`INSERT INTO support_tickets(ticket_uuid,company_id,created_by,company_name,creator_name,creator_email,description,client_request_id,request_fingerprint,created_at,updated_at)
   VALUES(?,?,?,?,?,?,?,?,?,?,?)`,[proof.ticketUUID,actor.company.id,actor.user.id,actor.company.name,actor.user.name,actor.user.email,proof.description,proof.requestId,proof.fingerprint,timestamp,timestamp]),id=Number(created.lastInsertRowid);
  proof.attachments.forEach((item,index)=>run('INSERT INTO support_attachments(ticket_id,position,name,mime_type,byte_size,width,height,sha256,storage_provider,storage_key) VALUES(?,?,?,?,?,?,?,?,?,?)',[id,index,item.name,item.mime_type,item.bytes.length,item.width,item.height,item.sha256,receipts[index].storage_provider,receipts[index].storage_key]));
  run("INSERT INTO security_events(user_id,event_type,details) VALUES(?,'support_ticket_created',?)",[actor.user.id,JSON.stringify({ticket_id:id,company_id:actor.company.id,attachment_count:proof.attachments.length})]);
  return getSupportTicket(context,id);
 });
 proof.linked=result.ticket_uuid===proof.ticketUUID;return result;
}
export async function cleanupSupportTicketMedia(prepared){
 const proof=ticketPreparation(prepared);if(proof.linked||proof.uploading||prepared.existing||!proof.attachments.length)return false;
 return deleteSupportImages(supportUploadKeys(proof.attachments,{companyId:proof.companyId,userId:proof.userId,uploadId:proof.ticketUUID}));
}
export function createSupportTicket(context,input){
 const prepared=prepareSupportTicket(context,input);if(prepared.existing)return prepared.existing;
 if(ticketPreparation(prepared).attachments.length)throw Object.assign(fail('O envio das imagens requer o armazenamento privado do suporte.',503),{code:'SUPPORT_MEDIA_PHASE_REQUIRED'});
 return finishSupportTicket(context,prepared,[]);
}
export function prepareSupportAttachment(context,ticketId,attachmentId,{platform=false}={}){
 const actor=scope(context,platform),ticket=ticketInScope(actor,ticketId),id=positiveId(attachmentId);
 const attachment=get('SELECT id,ticket_id,position,name,mime_type,byte_size AS size,width,height,sha256,storage_provider,storage_key FROM support_attachments WHERE id=? AND ticket_id=?',[id,ticket.id]);
 if(!attachment)throw fail('Imagem do suporte não encontrada.',404);
 const path=attachment.storage_key?.match(/^support\/[a-z0-9-]{2,80}\/([1-9]\d*)\/([1-9]\d*)\/([a-f\d-]{36})\/([0-5])-([a-f\d]{64})\.(png|jpg|webp)$/);
 if(!path||Number(path[1])!==ticket.company_id||ticket.created_by!==null&&Number(path[2])!==ticket.created_by||path[3]!==ticket.ticket_uuid||Number(path[4])!==attachment.position||path[5]!==attachment.sha256||({'png':'image/png','jpg':'image/jpeg','webp':'image/webp'})[path[6]]!==attachment.mime_type)throw fail('Não foi possível verificar a origem desta imagem.',503);
 const {ticket_id,storage_provider,storage_key,...metadata}=attachment,prepared=Object.freeze({...metadata});
 preparedAttachments.set(prepared,{userId:actor.user.id,companyId:ticket.company_id,platform,ticketId:ticket.id,reference:{storage_provider,storage_key,sha256:attachment.sha256,size:attachment.size,mime_type:attachment.mime_type}});return prepared;
}
export const getSupportAttachment=prepareSupportAttachment;
export async function loadSupportAttachment(prepared){
 const proof=preparedAttachments.get(prepared);if(!proof)throw fail('Preparação da imagem inválida.');
 const bytes=await readSupportImage(proof.reference);return {...prepared,data_base64:bytes.toString('base64')};
}
export function validateSupportAttachment(context,prepared){
 const proof=preparedAttachments.get(prepared);if(!proof)throw fail('Preparação da imagem inválida.');const actor=scope(context,proof.platform);
 if(actor.user.id!==proof.userId||!proof.platform&&actor.company.id!==proof.companyId)throw fail('O acesso à imagem mudou durante o carregamento.',403);
 ticketInScope(actor,proof.ticketId);const current=get('SELECT sha256,storage_key FROM support_attachments WHERE id=? AND ticket_id=?',[prepared.id,proof.ticketId]);
 if(!current||current.sha256!==proof.reference.sha256||current.storage_key!==proof.reference.storage_key)throw fail('A imagem do suporte foi alterada.',409);return true;
}
export function updateSupportTicket(context,id,input){
 const actor=requirePlatformAdmin(context);if(!input||!['open','completed'].includes(input.status))throw fail('Status do suporte inválido.');
 return transaction(()=>{
  const ticket=ticketInScope({platform:true},id);if(input.version!==undefined&&(!Number.isSafeInteger(input.version)||input.version!==ticket.version))throw fail('Esta solicitação foi atualizada. Reabra o suporte.',409);
  if(ticket.status===input.status)return decorate([ticket],{platform:true})[0];
  const completed=input.status==='completed',timestamp=now();
  run('UPDATE support_tickets SET status=?,version=version+1,updated_at=?,completed_at=?,completed_by=?,completed_by_name=? WHERE id=?',[input.status,timestamp,completed?timestamp:null,completed?actor.id:null,completed?actor.name:null,ticket.id]);
  run("INSERT INTO security_events(user_id,event_type,details) VALUES(?,'support_ticket_status_updated',?)",[actor.id,JSON.stringify({ticket_id:ticket.id,company_id:ticket.company_id,status:input.status})]);
  return getSupportTicket(context,ticket.id,{platform:true});
 });
}
