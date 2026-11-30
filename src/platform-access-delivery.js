import {createHash} from 'node:crypto';
import {all,get,run,now,transaction,asJson} from './db.js';
import {requirePlatformAdmin} from './access-levels.js';
import {platformUsers} from './platform-administration.js';
import {privateCompanyAllowed} from './private-company.js';
import {sendCurrentAccessEmail} from './email.js';

const fail=(message,statusCode,code)=>Object.assign(new Error(message),{statusCode,code});
const hash=value=>createHash('sha256').update(value).digest('hex');
const validId=value=>['number','string'].includes(typeof value)&&/^[1-9]\d*$/.test(String(value))&&Number.isSafeInteger(Number(value));
const requestKey=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value)?value.toLowerCase():null;
const liveCompany=id=>get("SELECT id,name,slug FROM company_profiles WHERE id=? AND deleted_at IS NULL AND (status='active' OR(status='trial' AND (trial_ends_at IS NULL OR julianday(trial_ends_at)>julianday('now'))))",[id]);
const resultMessage='O link de acesso foi enviado por e-mail. A pessoa poderá entrar com a senha atual.';
const success=()=>({email_sent:true,status:'sent',message:resultMessage});
const write=(key,value)=>run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[key,JSON.stringify(value),now()]);
const record=key=>asJson(get('SELECT value FROM settings WHERE key=?',[key])?.value,null);
const audit=(actorId,event,prepared,extra={})=>{
 // The operator may be deleted while the provider is pending. Resolve the
 // original event's nullable FK instead of linking a recycled numeric user ID.
 const requested=event==='platform_access_email_requested'?null:get('SELECT user_id,event_type,details FROM security_events WHERE id=?',[prepared.audit_event_id||null]);
 const original=requested?.event_type==='platform_access_email_requested'&&asJson(requested.details,{}).request_id===hash(prepared.receipt_key);
 const userId=event==='platform_access_email_requested'?actorId:original?requested.user_id:null;
 return Number(run('INSERT INTO security_events(user_id,event_type,details) VALUES(?,?,?)',[userId,event,JSON.stringify({actor_user_id:actorId,target_user_id:prepared.user_id,company_id:prepared.company_id,request_id:hash(prepared.receipt_key),...extra})]).lastInsertRowid);
};

function target(context,userId,input){
 const actor=requirePlatformAdmin(context);
 if(context.user.companyId&&!privateCompanyAllowed(Number(context.user.companyId),actor))throw fail('Este ambiente é exclusivo do seu proprietário.',403,'PRIVATE_COMPANY');
 if(!validId(userId))throw fail('Acesso inválido.',400,'ACCESS_INVALID');
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>key!=='company_id'))throw fail('Informe somente a organização do acesso, quando necessário.',400,'ACCESS_INPUT_INVALID');
 const requested=input.company_id===undefined||input.company_id===null||input.company_id===''?null:input.company_id;
 if(requested!==null&&!validId(requested))throw fail('Organização inválida.',400,'ACCESS_COMPANY_INVALID');
 const user=get('SELECT id,name,email,password_hash,is_active,is_master FROM users WHERE id=?',[Number(userId)]);
 if(!user)throw fail('Acesso não encontrado.',404,'ACCESS_NOT_FOUND');
 const listing=platformUsers(context).find(person=>person.id===user.id);
 if(!listing?.can_edit_identity)throw fail('Seu acesso não permite reenviar este acesso.',403,'ACCESS_FORBIDDEN');
 if(!user.is_active||listing.platform_access_disabled)throw fail('Ative este acesso antes de reenviar o link.',409,'ACCESS_INACTIVE');
 if(typeof user.password_hash!=='string'||!/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/i.test(user.password_hash))throw fail('Este acesso ainda não tem uma senha. Reenvie o convite de criação de acesso.',409,'ACCESS_PASSWORD_PENDING');
 if(!listing.can_resend_access)throw fail('Este acesso não possui uma organização ativa disponível.',409,'ACCESS_UNAVAILABLE');
 let company=null;
 if(requested!==null){
  if(user.is_master)throw fail('O acesso da Equipe Atenva não é vinculado a uma organização.',400,'ACCESS_STAFF_COMPANY');
  company=liveCompany(Number(requested));
  if(!company||!privateCompanyAllowed(company.id,actor)||!privateCompanyAllowed(company.id,user)||!get('SELECT 1 FROM user_company_memberships WHERE user_id=? AND company_id=? AND is_active=1',[user.id,company.id]))throw fail('O acesso não está ativo nesta organização.',409,'ACCESS_COMPANY_UNAVAILABLE');
 }
 let base;
 try{base=new URL(process.env.PUBLIC_URL||'https://atenva.com.br');const local=['localhost','127.0.0.1','[::1]'].includes(base.hostname)&&process.env.NODE_ENV!=='production';if(base.username||base.password||base.search||base.hash||base.protocol!=='https:'&&!(local&&base.protocol==='http:'))throw Error();}catch{throw fail('O endereço de acesso da plataforma precisa ser configurado.',503,'ACCESS_URL_UNAVAILABLE');}
 const loginUrl=new URL(company?`/${encodeURIComponent(company.slug)}`:'/',base).href,to=String(user.email||'').trim().toLowerCase();
 if(to.length>254||!/^\S+@\S+\.\S+$/.test(to))throw fail('O e-mail deste acesso é inválido.',409,'ACCESS_EMAIL_INVALID');
 const payload={actor_id:actor.id,user_id:user.id,company_id:company?.id??null,company_slug:company?.slug||'',access_kind:user.is_master?'platform':'organization',to,name:user.name,companyName:company?.name||'Atenva',loginUrl,from:process.env.EMAIL_FROM||'Atenva <convites@atenva.com.br>'};
 return {...payload,target_fingerprint:hash(JSON.stringify(payload))};
}

export function preparePlatformAccessEmail(context,userId,input={}, {idempotencyKey}={}){
 const key=requestKey(idempotencyKey);if(!key)throw fail('Informe um identificador válido para reenviar o acesso.',400,'ACCESS_REQUEST_KEY_REQUIRED');
 const destination=target(context,userId,input),receipt_key=`platform-access-email:${destination.actor_id}:${destination.user_id}:${key}`,provider_key=`atenva-access-${hash(receipt_key)}`,target_key=`platform-access-email-target:${destination.user_id}`,time=Date.now();
 return transaction(()=>{
  const existing=record(receipt_key);
  if(existing){
   if(existing.target_fingerprint!==destination.target_fingerprint)throw fail('Os dados deste acesso mudaram. Atualize a lista para reenviar.',409,'ACCESS_IDENTITY_CHANGED');
   if(existing.status==='sent')return {done:true,result:success()};
   if(existing.status==='sending'&&time-existing.attempted_at<90_000)throw fail('O reenvio deste acesso já está em andamento. Aguarde a confirmação.',409,'ACCESS_EMAIL_IN_PROGRESS');
   if(time-existing.created_at>=23*60*60_000)throw fail('Esta solicitação expirou. Atualize a página para reenviar o acesso.',409,'ACCESS_REQUEST_EXPIRED');
   if(existing.attempts>=5)throw fail('Atualize a página para fazer uma nova solicitação de acesso.',409,'ACCESS_REQUEST_RETRY_LIMIT');
  }
  if(!process.env.RESEND_API_KEY)throw fail('O serviço de e-mail precisa ser configurado antes do reenvio.',503,'EMAIL_PROVIDER_NOT_CONFIGURED');
  const recent=record(target_key);
  if(recent&&recent.receipt_key!==receipt_key&&time-recent.attempted_at<30_000)throw Object.assign(fail('Aguarde alguns segundos antes de reenviar este acesso novamente.',429,'ACCESS_EMAIL_COOLDOWN'),{retryAfterMs:30_000-(time-recent.attempted_at)});
  const prepared={done:false,...destination,receipt_key,provider_key},stored={actor_id:destination.actor_id,user_id:destination.user_id,company_id:destination.company_id,target_fingerprint:destination.target_fingerprint,recipient_hash:hash(destination.to),provider_key,status:'sending',created_at:existing?.created_at||time,attempted_at:time,attempts:(existing?.attempts||0)+1};
  const audit_event_id=audit(destination.actor_id,'platform_access_email_requested',prepared);prepared.audit_event_id=audit_event_id;stored.audit_event_id=audit_event_id;
  write(receipt_key,stored);write(target_key,{receipt_key,attempted_at:time});
  return prepared;
 });
}

export function validatePlatformAccessEmail(context,prepared){
 if(!prepared||prepared.done||typeof prepared.receipt_key!=='string')throw fail('Solicitação de acesso inválida.',400,'ACCESS_REQUEST_INVALID');
 const fresh=target(context,prepared.user_id,{company_id:prepared.company_id}),stored=record(prepared.receipt_key);
 if(fresh.actor_id!==prepared.actor_id||fresh.target_fingerprint!==prepared.target_fingerprint||!stored||stored.status!=='sending'||stored.target_fingerprint!==fresh.target_fingerprint||stored.provider_key!==prepared.provider_key||stored.audit_event_id!==prepared.audit_event_id)throw fail('Os dados deste acesso mudaram. Atualize a lista para reenviar.',409,'ACCESS_IDENTITY_CHANGED');
 return true;
}
export async function sendPlatformAccessEmail(prepared){
 if(!prepared||prepared.done)return {sent:false,reason:'email_send_failed'};
 return sendCurrentAccessEmail({...prepared,providerKey:prepared.provider_key});
}
function currentRecipientMatches(prepared){
 const user=get('SELECT id,name,email,password_hash,is_active,is_master FROM users WHERE id=?',[prepared.user_id]);
 if(!user?.is_active||typeof user.password_hash!=='string'||!/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/i.test(user.password_hash)||String(user.email||'').trim().toLowerCase()!==prepared.to||user.name!==prepared.name||(user.is_master?'platform':'organization')!==prepared.access_kind)return false;
 if(prepared.company_id!==null){const company=liveCompany(prepared.company_id);return Boolean(company&&company.slug===prepared.company_slug&&company.name===prepared.companyName&&privateCompanyAllowed(company.id,user)&&get('SELECT 1 FROM user_company_memberships WHERE user_id=? AND company_id=? AND is_active=1',[user.id,company.id]));}
 return Boolean(user.is_master||all('SELECT company_id FROM user_company_memberships WHERE user_id=? AND is_active=1',[user.id]).some(membership=>liveCompany(membership.company_id)&&privateCompanyAllowed(membership.company_id,user)));
}
export function finishPlatformAccessEmail(prepared,delivery={}){
 if(!prepared||prepared.done||typeof prepared.receipt_key!=='string')return {email_sent:false,status:'failed',email_error:'email_send_failed'};
 return transaction(()=>{
  const stored=record(prepared.receipt_key);if(!stored||stored.target_fingerprint!==prepared.target_fingerprint||stored.provider_key!==prepared.provider_key)return {email_sent:false,status:'unconfirmed',email_error:'email_send_unconfirmed'};
  if(!currentRecipientMatches(prepared)){
   if(stored.status!=='sent'){write(prepared.receipt_key,{...stored,status:'unconfirmed',provider_id:delivery.sent&&typeof delivery.id==='string'?delivery.id.slice(0,200):null,last_error:'eligibility_changed'});audit(prepared.actor_id,'platform_access_email_unconfirmed',prepared,{code:'eligibility_changed'});}
   return {email_sent:false,status:'unconfirmed',email_error:'eligibility_changed',message:'Os dados deste acesso mudaram durante o envio. Atualize a lista antes de reenviar.'};
  }
  if(stored.status==='sent')return success();
  const confirmed=delivery.sent===true&&typeof delivery.id==='string'&&delivery.id.trim().length>0&&delivery.id.length<=200,reason=['email_provider_not_configured','email_send_failed','email_send_unconfirmed','email_timeout'].includes(delivery.reason)?delivery.reason:'email_send_failed';
  write(prepared.receipt_key,{...stored,status:confirmed?'sent':'failed',provider_id:confirmed?delivery.id.trim():null,sent_at:confirmed?Date.now():null,last_error:confirmed?null:reason});
  audit(prepared.actor_id,confirmed?'platform_access_email_sent':'platform_access_email_failed',prepared,{code:confirmed?'sent':reason});
  return confirmed?success():{email_sent:false,status:reason==='email_send_unconfirmed'||reason==='email_timeout'?'unconfirmed':'failed',email_error:reason,message:'Não foi possível confirmar o envio do e-mail. Tente novamente.'};
 });
}

export function prunePlatformAccessEmails({limit=100}={}){
 const amount=Number.isSafeInteger(limit)?Math.max(1,Math.min(limit,500)):100;
 const expired=all("SELECT key FROM settings WHERE key GLOB 'platform-access-email:*' AND json_valid(value) AND CAST(json_extract(CASE WHEN json_valid(value) THEN value ELSE '{}' END,'$.created_at') AS INTEGER)<? ORDER BY key LIMIT ?",[Date.now()-2*24*60*60_000,amount]);
 for(const item of expired)run('DELETE FROM settings WHERE key=?',[item.key]);return expired.length;
}
