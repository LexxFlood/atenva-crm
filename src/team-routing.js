import {companyTeam} from './platform-administration.js';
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

export const availableAttendants=companyId=>companyTeam(companyId).filter(user=>user.is_active===1).map(({id,name,role})=>({id,name,role}));
function signatureKey(companyId,userId,conversationId){return `message-signature:${companyId}:${userId}${conversationId?':conversation:'+conversationId:''}`;}
export function messageSignature(companyId,userId,conversationId=null){
 const saved=asJson(get('SELECT value FROM settings WHERE key=?',[signatureKey(companyId,userId,conversationId)])?.value,{}),people=availableAttendants(companyId);
 let assigned=null;
 if(conversationId){const conversation=get('SELECT c.assigned_to FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?',[conversationId,companyId]);if(!conversation)throw Object.assign(new Error('Conversa não encontrada nesta empresa.'),{statusCode:404});assigned=conversation.assigned_to;}
 const selected=conversationId?people.find(person=>Number(person.id)===Number(assigned)):people.find(person=>Number(person.id)===Number(saved.attendant_id))||(!saved.attendant_id&&saved.name?people.find(person=>person.name===saved.name):null);
 return {enabled:Boolean(saved.enabled&&selected),name:selected?.name||'',attendant_id:selected?.id||null};
}
export function saveMessageSignature(companyId,userId,input,{syncDeals=true}={}){
 const people=availableAttendants(companyId),selected=input.attendant_id?people.find(p=>p.id===Number(input.attendant_id)):input.name?people.find(p=>p.name===String(input.name).trim()):null;
 if(typeof input.enabled!=='boolean'||(input.enabled&&!selected)||input.attendant_id&&!selected)throw Object.assign(new Error('Selecione um atendente ativo desta empresa.'),{statusCode:400});
 return transaction(()=>{
  let conversation=null;if(input.conversation_id){conversation=get('SELECT c.id,c.contact_id,c.assigned_to FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?',[Number(input.conversation_id),companyId]);if(!conversation)throw Object.assign(new Error('Conversa não encontrada nesta empresa.'),{statusCode:404});}
  run(`INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`,[signatureKey(companyId,userId,conversation?.id),JSON.stringify({enabled:input.enabled,attendant_id:selected?.id||null}),now()]);
  if(conversation){run('UPDATE conversations SET assigned_to=?,updated_at=? WHERE id=?',[selected?.id||null,now(),conversation.id]);if(syncDeals)run("UPDATE deals SET owner_id=?,updated_at=? WHERE contact_id=? AND status='open' AND (owner_id IS NULL OR owner_id=?)",[selected?.id||null,now(),conversation.contact_id,conversation.assigned_to]);}
  return messageSignature(companyId,userId,conversation?.id);
 });
}
export function appendHumanSignature(companyId,userId,content,conversationId=null){
 const text=String(content||'').trim();
 const {enabled,name}=messageSignature(companyId,userId,conversationId);
 if(!enabled||!name)return text.slice(0,4000);
 const displayName=name.replace(/\*/g,'').replace(/:+$/,'').trim();
 if(!displayName)return text.slice(0,4000);
 const prefix=`*${displayName}:*\n\n`;
 if(text.startsWith(prefix))return text.slice(0,4000);
 const oldSignature=`\n\n— ${name}`;
 const body=text.endsWith(oldSignature)?text.slice(0,-oldSignature.length).trimEnd():text;
 return `${prefix}${body.slice(0,Math.max(0,4000-prefix.length))}`;
}
