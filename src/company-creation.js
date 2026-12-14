import {createHash,createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {get,run} from './db.js';

const key=()=>createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY||process.env.SESSION_SECRET||'verde-local-integration-key').digest();
function seal(value){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(),iv);const data=Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()]);return [iv,cipher.getAuthTag(),data].map(b=>b.toString('base64url')).join('.');}
function unseal(value){const [iv,tag,data]=value.split('.').map(v=>Buffer.from(v,'base64url'));const cipher=createDecipheriv('aes-256-gcm',key(),iv);cipher.setAuthTag(tag);return JSON.parse(Buffer.concat([cipher.update(data),cipher.final()]).toString('utf8'));}

// Receipts are stored in the same transaction as the tenant. Even if the
// response or invitation delivery fails, retrying cannot create another tenant.
export function companyCreationAttempt(context,route,body){
 const requestId=body.creation_request_id;
 if(requestId!==undefined&&!/^[A-Za-z0-9_-]{16,100}$/.test(String(requestId)))throw Object.assign(Error('Identificador de cadastro inválido.'),{statusCode:400});
 const fields=Object.fromEntries(Object.keys(body).filter(k=>k!=='creation_request_id').sort().map(k=>[k,body[k]]));
 const hash=createHash('sha256').update(JSON.stringify(fields)).digest('hex');
 const requestKey=requestId?String(requestId):`legacy:${hash}`;
 let receipt=get('SELECT * FROM company_creation_receipts WHERE user_id=? AND route=? AND request_key=?',[context.user.id,route,requestKey]);
 if(receipt&&!requestId&&Date.now()-Date.parse(receipt.created_at+'Z')>10*60_000){run('DELETE FROM company_creation_receipts WHERE user_id=? AND route=? AND request_key=?',[context.user.id,route,requestKey]);receipt=null;}
 if(receipt&&receipt.payload_hash!==hash)throw Object.assign(Error('Este cadastro já foi processado com outros dados. Inicie um novo cadastro.'),{statusCode:409});
 return {
  replay:receipt?unseal(receipt.response):null,
  save(response){run(`INSERT INTO company_creation_receipts(user_id,route,request_key,payload_hash,response) VALUES (?,?,?,?,?)
   ON CONFLICT(user_id,route,request_key) DO UPDATE SET response=excluded.response`,[context.user.id,route,requestKey,hash,seal(response)]);return response;}
 };
}
