import {get,run,transaction,asJson,now} from './db.js';
const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
export function createManualConversation(companyId,userId,input={}){return transaction(()=>{
 let contact;
 if(input?.contact_id){contact=get('SELECT id,phone FROM contacts WHERE id=? AND company_id=?',[Number(input.contact_id),companyId]);if(!contact)throw fail('Contato não encontrado nesta empresa.',404);}
 else{
  const name=String(input?.name||'').trim().replace(/\s+/g,' '),phone=String(input?.phone||'').replace(/\D/g,'');
  if(name.length<2||name.length>120||!/^\d{10,15}$/.test(phone))throw fail('Informe o nome e o WhatsApp com DDI e DDD.');
  contact=get("SELECT id,phone FROM contacts WHERE company_id=? AND phone IN(?,?) LIMIT 1",[companyId,phone,'+'+phone]);
  if(!contact){const id=Number(run("INSERT INTO contacts(company_id,name,phone,source) VALUES(?,?,?,'manual')",[companyId,name,'+'+phone]).lastInsertRowid);contact={id,phone};}
 }
 let conversation=get('SELECT id FROM conversations WHERE contact_id=? ORDER BY id DESC LIMIT 1',[contact.id]);
 if(!conversation){conversation={id:Number(run("INSERT INTO conversations(contact_id,assigned_to,mode) VALUES(?,?,'human')",[contact.id,userId]).lastInsertRowid)};run("INSERT INTO activities(contact_id,conversation_id,actor_type,actor_id,action,description) VALUES(?,?,'human',?,'conversation_created','Conversa iniciada manualmente.')",[contact.id,conversation.id,userId]);}
 const preferenceKey=`inbox:${companyId}:${userId}:${conversation.id}`,record=get('SELECT value FROM settings WHERE key=?',[preferenceKey]);if(record){const preferences=asJson(record.value,{});if(preferences.deleted_before){delete preferences.deleted_before;run('UPDATE settings SET value=?,updated_at=? WHERE key=?',[JSON.stringify(preferences),now(),preferenceKey]);}}
 return {id:conversation.id,contact_id:contact.id};
});}
