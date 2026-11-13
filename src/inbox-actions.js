import {all,get,run,asJson,now,transaction} from './db.js';
const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const key=(company,user,id)=>`inbox:${company}:${user}:${id}`;
export function inboxPreference(company,user,id){return asJson(get('SELECT value FROM settings WHERE key=?',[key(company,user,id)])?.value,{});}
export function inboxBlocked(company,contact){return get('SELECT value FROM settings WHERE key=?',[`inbox-block:${company}:${contact}`])?.value==='true';}
export function decorateInbox(company,user,rows){
 const blocked=new Set(all("SELECT substr(key,?) AS id FROM settings WHERE key GLOB ? AND value='true'",[`inbox-block:${company}:`.length+1,`inbox-block:${company}:*`]).map(row=>Number(row.id)));
 const prefix=`inbox:${company}:${user}:`,prefs=new Map(all('SELECT key,value FROM settings WHERE key LIKE ?',[prefix+'%']).map(r=>[Number(r.key.slice(prefix.length)),asJson(r.value,{})]));
 return rows.map(row=>{const p=prefs.get(row.id)||{};return {...row,tags:asJson(row.tag_names,[]),inbox_preferences:p,unread_count:p.manual_unread?Math.max(1,row.unread_count):row.unread_count,inbox_blocked:blocked.has(row.contact_id)};}).sort((a,b)=>Number(Boolean(b.inbox_preferences.pinned))-Number(Boolean(a.inbox_preferences.pinned))||(Date.parse(b.last_message_at+'Z')||Date.parse(b.last_message_at)||0)-(Date.parse(a.last_message_at+'Z')||Date.parse(a.last_message_at)||0)||b.id-a.id);
}
export function conversationListAction(company,user,id,body){
 const c=get('SELECT c.*,ct.company_id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?',[id,company]);if(!c)throw fail('Conversa não encontrada.',404);
 const p=inboxPreference(company,user,id),action=body?.action;
 if(['archive','pin','favorite'].includes(action)){if(typeof body.enabled!=='boolean')throw fail('Informe o estado da opção.');p[{archive:'archived',pin:'pinned',favorite:'favorite'}[action]]=body.enabled;}
 else if(action==='mute'){if(![0,8,168,-1].includes(body.hours))throw fail('Duração inválida.');p.muted_until=body.hours===-1?'forever':body.hours?new Date(Date.now()+body.hours*3600000).toISOString():null;}
 else if(action==='read'){
  if(typeof body.unread!=='boolean')throw fail('Informe o estado de leitura.');
  p.manual_unread=body.unread;
  if(!body.unread){
   let remaining=0;
   if(body.through_message_id!==undefined){
    const through=Number(body.through_message_id);
    if(!Number.isSafeInteger(through)||through<0||(through>0&&!get('SELECT id FROM messages WHERE id=? AND conversation_id=?',[through,id])))throw fail('Mensagem de leitura inválida.');
    remaining=Math.min(c.unread_count,Number(get("SELECT COUNT(*) AS count FROM messages WHERE conversation_id=? AND direction='inbound' AND id>?",[id,through]).count));
   }
   run('UPDATE conversations SET unread_count=? WHERE id=?',[remaining,id]);
  }
 }
 else if(action==='assign'){const assigned=body.user_id===null?null:Number(body.user_id);if(assigned!==null&&!get("SELECT u.id FROM users u JOIN user_company_memberships cm ON cm.user_id=u.id WHERE u.id=? AND cm.company_id=? AND cm.is_active=1 AND u.is_active=1",[assigned,company]))throw fail('Selecione uma pessoa ativa desta empresa.');run('UPDATE conversations SET assigned_to=?,updated_at=? WHERE id=?',[assigned,now(),id]);}
 else if(action==='block'){if(typeof body.enabled!=='boolean')throw fail('Informe o estado do bloqueio.');run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[`inbox-block:${company}:${c.contact_id}`,String(body.enabled),now()]);if(body.enabled){run("UPDATE conversations SET mode='human',updated_at=? WHERE contact_id=?",[now(),c.contact_id]);run("UPDATE scheduled_messages SET status='cancelled' WHERE conversation_id IN (SELECT id FROM conversations WHERE contact_id=?) AND status='scheduled' AND claimed_at IS NULL",[c.contact_id]);}}
 else if(action==='clear'||action==='delete'){if(body.confirm!==true)throw fail('Confirme a ação.');const last=get('SELECT MAX(id) AS id FROM messages WHERE conversation_id=?',[id])?.id||0;p.clear_before=last;if(action==='delete')p.deleted_before=last||-1;}
 else if(action==='restore'){delete p.deleted_before;p.clear_before=0;}
 else throw fail('Ação inválida.');
 run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[key(company,user,id),JSON.stringify(p),now()]);return {preferences:p,unread_count:get('SELECT unread_count FROM conversations WHERE id=?',[id]).unread_count};
}
const catalogKey=company=>`inbox-tags:${company}`;
const colorsKey=company=>`inbox-tag-colors:${company}`;
export function inboxTagColors(company){return asJson(get('SELECT value FROM settings WHERE key=?',[colorsKey(company)])?.value,{});}
const validColor=value=>{if(typeof value!=='string'||!/^#[0-9a-f]{6}$/i.test(value))throw fail('Selecione uma cor válida.');return value.toLowerCase();};

const clean=value=>{const name=String(value||'').trim();if(!name||name.length>40||/[\x00-\x1f]/.test(name))throw fail('Use uma tag de 1 a 40 caracteres.');return name;};
export function inboxTags(company){return [...new Set([...asJson(get('SELECT value FROM settings WHERE key=?',[catalogKey(company)])?.value,[]),...all('SELECT DISTINCT t.tag FROM contact_tags t JOIN contacts c ON c.id=t.contact_id WHERE c.company_id=?',[company]).map(r=>r.tag)])].sort((a,b)=>a.localeCompare(b,'pt-BR'));}
export function editInboxTags(company,method,body){return transaction(()=>{
 const name=clean(body?.name),names=inboxTags(company),colors=inboxTagColors(company),color=body?.color===undefined?undefined:validColor(body.color);let next=names;
 if(method==='POST'){next=[...new Set([...names,name])];}
 else if(method==='PATCH'){const replacement=body?.new_name===undefined?name:clean(body.new_name);if(!names.includes(name))throw fail('Tag não encontrada.',404);if(replacement!==name){run('INSERT OR IGNORE INTO contact_tags(contact_id,tag) SELECT t.contact_id,? FROM contact_tags t JOIN contacts c ON c.id=t.contact_id WHERE c.company_id=? AND t.tag=?',[replacement,company,name]);run('DELETE FROM contact_tags WHERE tag=? AND contact_id IN (SELECT id FROM contacts WHERE company_id=?)',[name,company]);}next=[...new Set(names.map(n=>n===name?replacement:n))];if(replacement!==name){if(Object.hasOwn(colors,name)&&!Object.hasOwn(colors,replacement))Object.defineProperty(colors,replacement,{value:colors[name],enumerable:true,writable:true,configurable:true});delete colors[name];}}
 else if(method==='DELETE'){run('DELETE FROM contact_tags WHERE tag=? AND contact_id IN (SELECT id FROM contacts WHERE company_id=?)',[name,company]);next=names.filter(n=>n!==name);}
 if(method==='DELETE')delete colors[name];else if(color!==undefined)Object.defineProperty(colors,method==='PATCH'?(body.new_name===undefined?name:clean(body.new_name)):name,{value:color,enumerable:true,writable:true,configurable:true});
 run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[colorsKey(company),JSON.stringify(colors),now()]);
 run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[catalogKey(company),JSON.stringify(next),now()]);return inboxTags(company);
 });}
export function setInboxContactTags(company,contact,tags){if(!get('SELECT id FROM contacts WHERE id=? AND company_id=?',[contact,company]))throw fail('Contato não encontrado.',404);if(!Array.isArray(tags)||tags.length>30)throw fail('Selecione até 30 tags.');const names=[...new Set(tags.map(clean))];return transaction(()=>{run('DELETE FROM contact_tags WHERE contact_id=?',[contact]);for(const name of names)run('INSERT INTO contact_tags(contact_id,tag) VALUES(?,?)',[contact,name]);return names;});}
// Change one assignment without replacing tags added by another attendant.
export function toggleInboxContactTag(company,contact,body){
 if(!get('SELECT id FROM contacts WHERE id=? AND company_id=?',[contact,company]))throw fail('Contato não encontrado.',404);
 const input=Object.hasOwn(body||{},'changes')?body.changes:[body];
 if(!Array.isArray(input)||!input.length||input.length>60)throw fail('Envie de 1 a 60 alterações de tags.');
 const changes=input.map(item=>{
  const tag=clean(item?.tag);if(typeof item?.enabled!=='boolean')throw fail('Informe se a tag deve ser atribuída.');
  if(item.create!==undefined&&typeof item.create!=='boolean')throw fail('Informe se a tag deve ser criada.');
  return {tag,enabled:item.enabled,create:item.create===true};
 });
 return transaction(()=>{
  const selected=new Set(all('SELECT tag FROM contact_tags WHERE contact_id=?',[contact]).map(row=>row.tag));
  for(const change of changes)change.enabled?selected.add(change.tag):selected.delete(change.tag);
  if(selected.size>30)throw fail('O contato pode ter até 30 tags.');
  for(const change of changes){
   if(change.enabled)run('INSERT OR IGNORE INTO contact_tags(contact_id,tag) VALUES(?,?)',[contact,change.tag]);
   else run('DELETE FROM contact_tags WHERE contact_id=? AND tag=?',[contact,change.tag]);
  }
  const created=changes.filter(change=>change.create&&change.enabled);
  if(created.length){const names=[...new Set([...inboxTags(company),...created.map(change=>change.tag)])];run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[catalogKey(company),JSON.stringify(names),now()]);}
  return {tags:all('SELECT tag FROM contact_tags WHERE contact_id=? ORDER BY tag',[contact]).map(row=>row.tag),...(created.length?{catalog:inboxTags(company)}:{})};
 });
}
