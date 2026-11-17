import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import {get,run,now} from './db.js';
const encryptionKey=()=>{const secret=process.env.INTEGRATION_ENCRYPTION_KEY||process.env.SESSION_SECRET;return secret?createHash('sha256').update(secret).digest():null;};
export function rememberInvitationUrl(id,url){
 const key=encryptionKey();let sealed=null;
 if(key){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from(`invitation:${id}`));const data=Buffer.concat([cipher.update(url,'utf8'),cipher.final()]);sealed=[iv,cipher.getAuthTag(),data].map(v=>v.toString('base64url')).join('.');}
 run('INSERT INTO invitation_email_delivery(invitation_id,invite_url_encrypted) VALUES(?,?) ON CONFLICT(invitation_id) DO UPDATE SET invite_url_encrypted=excluded.invite_url_encrypted',[id,sealed]);
}
export function invitationUrl(id){
 const value=get('SELECT invite_url_encrypted FROM invitation_email_delivery WHERE invitation_id=?',[id])?.invite_url_encrypted,key=encryptionKey();if(!value||!key)return null;
 try{const [iv,tag,data]=value.split('.').map(v=>Buffer.from(v,'base64url')),decipher=createDecipheriv('aes-256-gcm',key,iv);decipher.setAAD(Buffer.from(`invitation:${id}`));decipher.setAuthTag(tag);return Buffer.concat([decipher.update(data),decipher.final()]).toString('utf8');}catch{return null;}
}
export function beginInvitationEmail(id){run("INSERT INTO invitation_email_delivery(invitation_id,status,attempts,attempted_at) VALUES(?,'sending',1,?) ON CONFLICT(invitation_id) DO UPDATE SET status='sending',attempts=attempts+1,attempted_at=excluded.attempted_at,last_error=NULL",[id,now()]);return get('SELECT attempts FROM invitation_email_delivery WHERE invitation_id=?',[id]).attempts;}
export function finishInvitationEmail(id,result){run('UPDATE invitation_email_delivery SET status=?,provider_message_id=?,last_error=?,sent_at=? WHERE invitation_id=?',[result.sent?'sent':result.reason==='email_provider_not_configured'?'not_configured':'failed',result.id||null,result.sent?null:String(result.reason||'Falha no envio').slice(0,500),result.sent?now():null,id]);}
