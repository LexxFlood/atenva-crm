import {randomBytes,randomUUID} from 'node:crypto';
import {all,get,run,now,transaction} from './db.js';
import {hashPassword,verifyPassword} from './auth.js';
import {privateCompanyAllowed} from './private-company.js';

const normalizedEmail=value=>typeof value==='string'?value.trim().toLowerCase():'';
const normalizedSlug=value=>typeof value==='string'?value.trim().toLowerCase():'';
const validEmail=value=>value.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const validSlug=value=>!value||/^[a-z0-9-]{1,100}$/.test(value);
const validTemporary=value=>typeof value==='string'&&/^ATV-[A-Za-z0-9_-]{32}$/.test(value);
const currentUser=email=>get('SELECT * FROM users WHERE lower(email)=? AND is_active=1',[email]);
const liveCompany=companyId=>get("SELECT id,name,slug FROM company_profiles WHERE id=? AND deleted_at IS NULL AND (status='active' OR(status='trial' AND (trial_ends_at IS NULL OR julianday(trial_ends_at)>julianday('now'))))",[companyId]);
const eligibleCompany=(user,id)=>{const company=liveCompany(id);return company&&privateCompanyAllowed(company.id,user)&&(user.is_master||get('SELECT 1 FROM user_company_memberships WHERE user_id=? AND company_id=? AND is_active=1',[user.id,company.id]))?company:null;};
function eligibleUser(user){return Boolean(user?.is_active&&typeof user.password_hash==='string'&&/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/i.test(user.password_hash));}
function chooseCompany(user,slug){
 if(slug){const company=get('SELECT id FROM company_profiles WHERE slug=?',[slug]);return company?eligibleCompany(user,company.id):null;}
 const current=eligibleCompany(user,user.active_company_id);if(current)return current;
 const candidates=user.is_master?all("SELECT id FROM company_profiles WHERE deleted_at IS NULL AND status IN('active','trial') ORDER BY id"):all('SELECT company_id AS id FROM user_company_memberships WHERE user_id=? AND is_active=1 ORDER BY company_id',[user.id]);
 for(const candidate of candidates){const company=eligibleCompany(user,candidate.id);if(company)return company;}
 return user.is_master?{id:null,name:'Atenva',slug:''}:null;
}
function validRecordUser(record,user,slug=''){
 if(!eligibleUser(user)||user.email.trim().toLowerCase()!==record.email||user.password_hash!==record.base_password_hash)return false;
 if(record.company_id===null)return Boolean(user.is_master&&!slug);
 const company=eligibleCompany(user,record.company_id);return Boolean(company&&(!slug||company.slug===slug));
}
const safeFailure=reason=>['email_provider_not_configured','email_send_failed','email_send_unconfirmed','email_timeout','eligibility_changed','expired'].includes(reason)?reason:'email_send_failed';
function audit(userId,type,record,code){run('INSERT INTO security_events(user_id,event_type,details) VALUES(?,?,?)',[userId,type,JSON.stringify({recovery_id:record.id,company_id:record.company_id,code})]);}
export const passwordRecoveryEmailConfigured=()=>Boolean(process.env.RESEND_API_KEY);

export function preparePasswordRecovery({email,companySlug=''}={}){
 const address=normalizedEmail(email),slug=normalizedSlug(companySlug);
 if(!validEmail(address)||!validSlug(slug)||!passwordRecoveryEmailConfigured())return null;
 return transaction(()=>{
  const user=currentUser(address);if(!eligibleUser(user))return null;
  const company=chooseCompany(user,slug);if(!company)return null;
  prunePasswordRecoveries({limit:100});
  const recent=get("SELECT COUNT(*) AS total,MAX(julianday(created_at))>julianday('now','-60 seconds') AS cooling_down FROM password_recoveries WHERE user_id=? AND julianday(created_at)>julianday('now','-1 hour')",[user.id]);
  if(recent.total>=3||recent.cooling_down)return null;
  const id=randomUUID(),temporaryPassword=`ATV-${randomBytes(24).toString('base64url')}`,createdAt=now(),expiresAt=new Date(Date.now()+30*60_000).toISOString();
  run('INSERT INTO password_recoveries(id,user_id,company_id,email,temporary_hash,base_password_hash,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?)',[id,user.id,company.id,address,hashPassword(temporaryPassword),user.password_hash,createdAt,expiresAt]);
  audit(user.id,'password_recovery_requested',{id,company_id:company.id},'prepared');
  return {id,user_id:user.id,company_id:company.id,company_slug:company.slug,to:address,name:user.name,company_name:company.name,temporaryPassword,expiresAt,emailConfigured:true};
 });
}

export function finishPasswordRecovery(prepared,{sent=false,id=null,reason=null}={}){
 if(!prepared||typeof prepared.id!=='string')return false;
 return transaction(()=>{
  const record=get("SELECT *,julianday(expires_at)>julianday('now') AS unexpired FROM password_recoveries WHERE id=? AND status='pending'",[prepared.id]);if(!record)return false;
  const user=get('SELECT * FROM users WHERE id=?',[record.user_id]);
  const confirmed=sent===true&&typeof id==='string'&&id.trim().length>0&&id.length<=200;
  const unexpired=Boolean(record.unexpired),eligible=validRecordUser(record,user);
  if(confirmed&&get("SELECT 1 FROM password_recoveries WHERE user_id=? AND status='sent' AND julianday(created_at)>julianday(?) LIMIT 1",[record.user_id,record.created_at])){run("UPDATE password_recoveries SET status='failed',failure_code='superseded' WHERE id=? AND status='pending'",[record.id]);audit(record.user_id,'password_recovery_mail_failed',record,'superseded');return false;}
  if(!confirmed||!unexpired||!eligible){const code=!unexpired?'expired':!eligible?'eligibility_changed':safeFailure(reason);run("UPDATE password_recoveries SET status='failed',failure_code=? WHERE id=? AND status='pending'",[code,record.id]);audit(record.user_id,'password_recovery_mail_failed',record,code);return false;}
  run("UPDATE password_recoveries SET status='revoked' WHERE user_id=? AND status='sent' AND id!=?",[record.user_id,record.id]);
  run("UPDATE password_recoveries SET status='sent',provider_id=?,sent_at=? WHERE id=? AND status='pending'",[id.trim(),now(),record.id]);audit(record.user_id,'password_recovery_mail_sent',record,'sent');return true;
 });
}

function findVerified({email,temporaryPassword,companySlug=''}){
 const address=normalizedEmail(email),slug=normalizedSlug(companySlug);
 if(!validEmail(address)||!validSlug(slug)||!validTemporary(temporaryPassword))return null;
 const user=currentUser(address);if(!eligibleUser(user))return null;
 const records=all("SELECT * FROM password_recoveries WHERE user_id=? AND status='sent' AND julianday(expires_at)>julianday('now') ORDER BY created_at DESC LIMIT 3",[user.id]);
 for(const record of records)if(validRecordUser(record,user,slug)&&verifyPassword(temporaryPassword,record.temporary_hash))return {record,user};
 return null;
}
export function verifyPasswordRecovery(input={}){return Boolean(findVerified(input));}

export function completePasswordRecovery({email,temporaryPassword,password,companySlug=''}={}){
 const invalid=()=>Object.assign(new Error('A senha temporária é inválida ou expirou. Solicite uma nova recuperação.'),{statusCode:400,code:'PASSWORD_RECOVERY_INVALID'});
 if(typeof password!=='string'||password.length<10||password.length>256||!/[a-z]/.test(password)||!/[A-Z]/.test(password)||!/\d/.test(password))throw Object.assign(new Error('A senha precisa ter pelo menos 10 caracteres e no máximo 256, com letra maiúscula, minúscula e número.'),{statusCode:400,code:'PASSWORD_POLICY'});
 if(password===temporaryPassword)throw Object.assign(new Error('Escolha uma nova senha diferente da senha temporária.'),{statusCode:400,code:'PASSWORD_POLICY'});
 return transaction(()=>{
  const verified=findVerified({email,temporaryPassword,companySlug});if(!verified)throw invalid();
  const {record,user}=verified,newHash=hashPassword(password);
  if(!run('UPDATE users SET password_hash=?,failed_login_count=0,locked_until=NULL WHERE id=? AND is_active=1 AND password_hash=?',[newHash,user.id,record.base_password_hash]).changes)throw invalid();
  run('DELETE FROM sessions WHERE user_id=?',[user.id]);
  run("UPDATE password_recoveries SET status=CASE WHEN id=? THEN 'used' ELSE 'revoked' END,used_at=CASE WHEN id=? THEN ? ELSE used_at END WHERE user_id=? AND status IN('pending','sent')",[record.id,record.id,now(),user.id]);
  audit(user.id,'password_recovery_completed',record,'completed');return {completed:true};
 });
}

export function prunePasswordRecoveries({limit=100}={}){
 const bounded=Number.isSafeInteger(limit)?Math.max(1,Math.min(500,limit)):100;
 return Number(run("DELETE FROM password_recoveries WHERE id IN(SELECT id FROM password_recoveries WHERE julianday(expires_at)<julianday('now','-1 day') ORDER BY expires_at LIMIT ?)",[bounded]).changes);
}
