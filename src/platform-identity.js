import {createHash} from 'node:crypto';
import {get,run,asJson,now} from './db.js';

export const configuredPrimaryAdminEmail=()=>String(process.env.PLATFORM_PRIMARY_ADMIN_EMAIL||process.env.ADMIN_EMAIL||'').trim().toLowerCase();
export const configuredPrivateOwnerEmail='daniel10fernandess@gmail.com';
const normalize=value=>String(value||'').trim().toLowerCase();
const ownerKey='platform-owner-identity:v1',privateKey='private-owner-identity:v1:padock-camiseteria';
const bootstrapKey=email=>'platform-bootstrap-identity:v1:'+createHash('sha256').update(normalize(email)).digest('hex');
const userById=id=>get('SELECT * FROM users WHERE id=?',[id]);
function savedIdentity(key){
 const row=get('SELECT value FROM settings WHERE key=?',[key]);if(!row)return null;
 const value=asJson(row.value,{}),id=Number(value?.user_id),user=Number.isSafeInteger(id)&&id>0?userById(id):null;
 // An established identity never falls back to an email if its record is
 // missing or invalid. A reused bootstrap address cannot inherit authority.
 return {bound:true,user:user&&(!value.created_at||user.created_at===value.created_at)?user:null,userId:id,email:normalize(value.bootstrap_email)};
}
function pinIdentity(key,user,email){
 const saved=savedIdentity(key);if(saved)return saved;
 if(!user?.id)return null;
 run('INSERT OR IGNORE INTO settings(key,value,updated_at) VALUES(?,?,?)',[key,JSON.stringify({user_id:user.id,created_at:user.created_at,bootstrap_email:normalize(email)}),now()]);
 return savedIdentity(key);
}
function currentIdentity(key,email,{platform=false}={}){
 const saved=savedIdentity(key);if(saved)return saved;
 const candidate=email?get(`SELECT * FROM users WHERE lower(trim(email))=?${platform?' AND is_master=1':''} ORDER BY id LIMIT 1`,[normalize(email)]):null;
 return {bound:false,user:candidate,userId:candidate?.id||null,email:normalize(email)};
}
export const platformOwnerIdentity=()=>currentIdentity(ownerKey,configuredPrimaryAdminEmail(),{platform:true});
export const privateOwnerIdentity=()=>currentIdentity(privateKey,configuredPrivateOwnerEmail);
export const platformOwnerUserId=()=>platformOwnerIdentity().user?.id||null;
export const privateOwnerUserId=()=>privateOwnerIdentity().user?.id||null;
export const platformOwnerEmail=()=>platformOwnerIdentity().user?.email||(!platformOwnerIdentity().bound?configuredPrimaryAdminEmail():'');
export const privateOwnerCurrentEmail=()=>privateOwnerIdentity().user?.email||(!privateOwnerIdentity().bound?configuredPrivateOwnerEmail:'');

// Bootstrap aliases identify the original user, not whoever later registers
// that address. Reads are pure; only authorized writes/startup establish pins.
export function configuredBootstrapIdentity(email){
 const saved=savedIdentity(bootstrapKey(email));if(saved)return saved;
 for(const identity of [platformOwnerIdentity(),privateOwnerIdentity()])if(identity.bound&&identity.email===normalize(email))return identity;
 return {bound:false,user:email?get('SELECT * FROM users WHERE lower(trim(email))=?',[normalize(email)]):null};
}
export function pinConfiguredBootstrapIdentity(email,user){return pinIdentity(bootstrapKey(email),user,email);}
export function ensurePlatformIdentityPins(){
 const platform=platformOwnerIdentity(),privateOwner=privateOwnerIdentity();
 if(!platform.bound&&platform.user)pinIdentity(ownerKey,platform.user,configuredPrimaryAdminEmail());
 if(!privateOwner.bound&&privateOwner.user)pinIdentity(privateKey,privateOwner.user,configuredPrivateOwnerEmail);
}
export function preserveConfiguredPlatformIdentity(user){
 ensurePlatformIdentityPins();
 const aliases=[process.env.ADMIN_EMAIL||'',...String(process.env.BOOTSTRAP_MASTER_EMAILS||'').split(',')].map(normalize).filter(Boolean);
 for(const email of new Set(aliases))if(normalize(user.email)===email)pinConfiguredBootstrapIdentity(email,user);
}
