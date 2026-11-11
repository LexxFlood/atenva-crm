import { all, asJson, get, now, run, transaction } from './db.js';

function eligibleOwners(companyId) {
  const base = `SELECT u.id,u.name,u.status FROM users u
    JOIN user_company_memberships m ON m.user_id=u.id
    WHERE m.company_id=? AND m.is_active=1 AND u.is_active=1 AND COALESCE(u.is_master,0)=0`;
  const available = all(`${base} AND u.status IN ('online','away') ORDER BY u.id`, [companyId]);
  return available.length ? available : all(`${base} ORDER BY u.id`, [companyId]);
}

export function nextLeadOwner(companyId) {
  return transaction(() => {
    const owners = eligibleOwners(companyId);
    if (!owners.length) return null;
    const key = `lead-round-robin:${companyId}`;
    const cursor = asJson(get('SELECT value FROM settings WHERE key=?', [key])?.value, {});
    const previousIndex = owners.findIndex(owner => Number(owner.id) === Number(cursor.last_user_id));
    const owner = owners[previousIndex >= 0 ? (previousIndex + 1) % owners.length : 0];
    const value = JSON.stringify({ last_user_id: owner.id, sequence: Number(cursor.sequence || 0) + 1 });
    run(`INSERT INTO settings(key,value,updated_at) VALUES (?,?,?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`, [key, value, now()]);
    return owner;
  });
}

export function existingLeadOwner(contactId, companyId) {
  return get(`SELECT u.id,u.name,u.status FROM deals d
    JOIN contacts c ON c.id=d.contact_id
    JOIN users u ON u.id=d.owner_id
    JOIN user_company_memberships m ON m.user_id=u.id AND m.company_id=c.company_id AND m.is_active=1
    WHERE d.contact_id=? AND c.company_id=? AND d.status='open' AND u.is_active=1
    ORDER BY d.created_at,d.id LIMIT 1`, [contactId, companyId]);
}

export function messageSignature(companyId,userId){
 if(!userId)return {enabled:false,name:''};
 const company=get('SELECT slug,name FROM company_profiles WHERE id=?',[companyId]);
 const user=get(`SELECT u.name FROM users u WHERE u.id=? AND u.is_active=1 AND (u.is_master=1 OR EXISTS(SELECT 1 FROM user_company_memberships m WHERE m.user_id=u.id AND m.company_id=? AND m.is_active=1))`,[userId,companyId]);
 if(!user)return {enabled:false,name:''};
 const saved=asJson(get('SELECT value FROM settings WHERE key=?',[`message-signature:${companyId}:${userId}`])?.value,null);
 const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 const generic=normalize(user.name)===normalize(company?.name)||/^(parceiros|equipe|atendimento|comercial|administrador|admin|contato)\b/i.test(normalize(user.name));
 return {enabled:saved?Boolean(saved.enabled):company?.slug==='produtora-mais-tracao',name:saved?String(saved.name||''):generic?'':String(user.name||'').trim()};
}
export function saveMessageSignature(companyId,userId,input){
 const name=typeof input.name==='string'?input.name.trim():'';
 if(typeof input.enabled!=='boolean'||name.length>100||/[\r\n<>]/.test(name)||(input.enabled&&name.length<2))throw Object.assign(new Error('Informe seu nome de atendente, com 2 a 100 caracteres.'),{statusCode:400});
 run(`INSERT INTO settings(key,value,updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`,[`message-signature:${companyId}:${userId}`,JSON.stringify({enabled:input.enabled,name}),now()]);
 return messageSignature(companyId,userId);
}
export function appendHumanSignature(companyId,userId,content){
 const text=String(content||'').trim();
 const {enabled,name}=messageSignature(companyId,userId);
 if(!enabled||!name)return text.slice(0,4000);
 const displayName=name.replace(/\*/g,'').replace(/:+$/,'').trim();
 if(!displayName)return text.slice(0,4000);
 const prefix=`*${displayName}:*\n\n`;
 if(text.startsWith(prefix))return text.slice(0,4000);
 const oldSignature=`\n\n— ${name}`;
 const body=text.endsWith(oldSignature)?text.slice(0,-oldSignature.length).trimEnd():text;
 return `${prefix}${body.slice(0,Math.max(0,4000-prefix.length))}`;
}
