import {createCipheriv,createDecipheriv,createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {get,run,now} from './db.js';
const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const storage=id=>`integration:meta-own-app:${Number(id)}`;
const key=()=>{const secret=process.env.INTEGRATION_ENCRYPTION_KEY||process.env.SESSION_SECRET;if(!secret)throw fail('Configure a criptografia das integrações no servidor.',503);return createHash('sha256').update(secret).digest();};
function signedVerifyToken(companyId,hookId){const payload=Buffer.from(JSON.stringify({companyId:Number(companyId),hookId})).toString('base64url');return payload+'.'+createHmac('sha256',key()).update('atenva:own-meta-hook:v1:'+payload).digest('base64url');}
// Meta confirms subscriptions from a separate request while the original write
// may still own the database lease. The signed challenge requires no DB read.
export function statelessClientMetaChallenge(path,params){
 const match=path.match(/^\/api\/webhooks\/meta-client\/([A-Za-z0-9_-]{32})\/(leads|instagram|whatsapp)$/);if(!match||params['hub.mode']!=='subscribe')return null;
 const [payload,signature,extra]=String(params['hub.verify_token']||'').split('.');if(!payload||!signature||extra||!/^[A-Za-z0-9_-]{43}$/.test(signature))return null;
 try{const expected=createHmac('sha256',key()).update('atenva:own-meta-hook:v1:'+payload).digest('base64url');if(!timingSafeEqual(Buffer.from(expected),Buffer.from(signature)))return null;const decoded=JSON.parse(Buffer.from(payload,'base64url').toString('utf8'));if(!Number.isSafeInteger(decoded.companyId)||decoded.companyId<1||decoded.hookId!==match[1])return null;return String(params['hub.challenge']||'');}catch{return null;}
}
export function clientMetaApp(companyId){
 const value=get('SELECT value FROM settings WHERE key=?',[storage(companyId)])?.value;if(!value)return null;
 try{const [iv,tag,data]=value.split('.').map(value=>Buffer.from(value,'base64url'));const cipher=createDecipheriv('aes-256-gcm',key(),iv);cipher.setAAD(Buffer.from(storage(companyId)));cipher.setAuthTag(tag);return JSON.parse(Buffer.concat([cipher.update(data),cipher.final()]).toString('utf8'));}
 catch{throw fail('Não foi possível abrir as credenciais deste aplicativo. Solicite a revisão da configuração.',503);}
}
export function storeClientMetaApp(companyId,app){
 const previous=clientMetaApp(companyId);if(previous?.hookId&&previous.hookId!==app.hookId)run('DELETE FROM settings WHERE key=?',[`meta-own-hook:${previous.hookId}`]);
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(),iv);cipher.setAAD(Buffer.from(storage(companyId)));const data=Buffer.concat([cipher.update(JSON.stringify(app),'utf8'),cipher.final()]);
 run(`INSERT INTO settings(key,value,updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`,[storage(companyId),[iv,cipher.getAuthTag(),data].map(value=>value.toString('base64url')).join('.'),now()]);
 run(`INSERT INTO settings(key,value,updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`,[`meta-own-hook:${app.hookId}`,String(companyId),now()]);
 run(`INSERT INTO settings(key,value,updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`,[`meta-own-app-owner:${app.appId}`,String(companyId),now()]);
}
export function removeClientMetaApp(companyId){const app=clientMetaApp(companyId);if(!app)throw fail('Nenhum aplicativo próprio está conectado.',404);for(const item of [storage(companyId),`meta-own-hook:${app.hookId}`,`meta-own-app-owner:${app.appId}`,`integration:instagram-webhook:${companyId}`])run('DELETE FROM settings WHERE key=?',[item]);}
export function clientMetaAppStatus(companyId){const app=clientMetaApp(companyId);const expired=Boolean(app?.expiresAt&&Date.parse(app.expiresAt)<=Date.now());return {configured:Boolean(app),token_expired:expired,mode:app?'own':'central',app_id:app?.appId||null,verified_at:app?.verifiedAt||null,expires_at:app?.expiresAt||null,permissions:app?.permissions||[],lead_retrieval_enabled:Boolean(app?.permissions?.includes('leads_retrieval'))};}
export function clientMetaAppSetup(companyId,baseUrl){const app=clientMetaApp(companyId);const result=clientMetaAppStatus(companyId);if(!app)return result;const base=new URL(baseUrl);if(base.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(base.hostname))throw fail('Use uma origem HTTPS válida.');return {...result,verify_token:app.verifyToken,webhooks:Object.fromEntries(['leads','instagram','whatsapp'].map(channel=>[channel,new URL(`/api/webhooks/meta-client/${app.hookId}/${channel}`,base).href]))};}
export async function validateClientMetaApp(companyId,input,existingToken=''){
 const previous=clientMetaApp(companyId),appId=String(input.app_id||previous?.appId||'').trim(),appSecret=String(input.app_secret||previous?.appSecret||'').trim(),token=String(input.access_token||existingToken||'').trim();
 if(!/^\d{5,40}$/.test(appId)||!appSecret||appSecret.length>512||!token||token.length>8192)throw fail('Informe App ID, segredo do aplicativo e token de acesso válidos.');
 const owner=get('SELECT value FROM settings WHERE key=?',[`meta-own-app-owner:${appId}`]);if(owner&&Number(owner.value)!==Number(companyId))throw fail('Este aplicativo já pertence a outro cliente no Atenva.',409);
 let response,payload;try{response=await fetch(`https://graph.facebook.com/v26.0/debug_token?input_token=${encodeURIComponent(token)}`,{headers:{Authorization:`Bearer ${appId}|${appSecret}`},signal:AbortSignal.timeout(15000)});payload=await response.json();}catch{throw fail('Não foi possível validar o aplicativo na Meta. A conexão anterior foi preservada.',502);}
 const data=payload?.data,expiresAt=Number(data?.expires_at||0),dataExpiresAt=Number(data?.data_access_expires_at||0);
 if(!Number.isFinite(expiresAt)||!Number.isFinite(dataExpiresAt)||!response.ok||data?.is_valid!==true||String(data.app_id)!==appId||expiresAt&&expiresAt*1000<=Date.now()||dataExpiresAt&&dataExpiresAt*1000<=Date.now())throw fail('A Meta não confirmou um token válido para este aplicativo. Confira o App ID, o segredo e as permissões.',403);
 const permissions=Array.isArray(data.scopes)?data.scopes.filter(scope=>typeof scope==='string'):[];
 if(!permissions.some(scope=>['ads_read','ads_management','pages_show_list','instagram_basic','whatsapp_business_messaging'].includes(scope)))throw fail('O token não tem permissões para os produtos configurados no Atenva.',403);
 const hookId=previous?.hookId||randomBytes(24).toString('base64url');return {app:{appId,appSecret,hookId,verifyToken:previous?.verifyToken||signedVerifyToken(companyId,hookId),verifiedAt:now(),expiresAt:expiresAt?new Date(expiresAt*1000).toISOString():null,permissions},token};
}
export function clientMetaWebhook(path){const match=path.match(/^\/api\/webhooks\/meta-client\/([A-Za-z0-9_-]{32})\/(leads|instagram|whatsapp)$/);if(!match)return null;const companyId=Number(get('SELECT value FROM settings WHERE key=?',[`meta-own-hook:${match[1]}`])?.value);if(!companyId)return null;const company=get('SELECT status,trial_ends_at,deleted_at FROM company_profiles WHERE id=?',[companyId]);if(!company||company.deleted_at||!['active','trial'].includes(company.status)||company.status==='trial'&&company.trial_ends_at&&Date.parse(company.trial_ends_at)<=Date.now())return null;const app=clientMetaApp(companyId);return app&&app.hookId===match[1]?{companyId,channel:match[2],app}:null;}
export function clientMetaChallenge(hook,params){const supplied=Buffer.from(String(params['hub.verify_token']||'')),expected=Buffer.from(hook.app.verifyToken);return params['hub.mode']==='subscribe'&&supplied.length===expected.length&&timingSafeEqual(supplied,expected)?String(params['hub.challenge']||''):null;}
export function verifyClientMetaSignature(hook,raw,signature){if(!/^sha256=[a-f0-9]{64}$/.test(String(signature||'')))return false;const expected=createHmac('sha256',hook.app.appSecret).update(raw).digest('hex');return timingSafeEqual(Buffer.from(expected),Buffer.from(signature.slice(7)));}
