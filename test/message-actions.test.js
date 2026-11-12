import test,{after} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';
const folder=mkdtempSync(join(tmpdir(),'atenva-actions-'));process.env.DATABASE_PATH=join(folder,'test.db');process.env.WHATSAPP_SIMULATE='true';
const {run,get,db}=await import('../src/db.js');const {seed}=await import('../src/seed.js');const {ensureAdminCredentials}=await import('../src/auth.js');seed();ensureAdminCredentials();
const {routeApi,processWebhook}=await import('../src/api.js');
const companyA=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Ações A','acoes-a','active')").lastInsertRowid),companyB=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Ações B','acoes-b','active')").lastInsertRowid);
function conversation(company,phone){const contact=Number(run('INSERT INTO contacts(company_id,name,phone,whatsapp_id) VALUES (?,?,?,?)',[company,'Cliente',`+${phone}`,phone]).lastInsertRowid);return Number(run("INSERT INTO conversations(contact_id,mode,customer_window_until) VALUES (?,'human',?)",[contact,new Date(Date.now()+3600000).toISOString()]).lastInsertRowid);}
const a=conversation(companyA,'5511987654321'),a2=conversation(companyA,'5511987654322'),b=conversation(companyB,'5511987654323');
function message(id,external,content='Mensagem para testar'){return Number(run("INSERT INTO messages(conversation_id,whatsapp_message_id,direction,sender_type,type,content,status) VALUES (?,?,'inbound','contact','text',?,'received')",[id,external,content]).lastInsertRowid);}
const source=message(a,'wamid.action.source'),foreign=message(b,'wamid.action.foreign');
const context={user:{id:1,companyId:companyA,role:'admin'}};
const api=(method,path,body={},ctx=context)=>routeApi({method},null,new URL('http://local'+path),body,ctx);
const action=(id,body)=>api('POST',`/api/conversations/${a}/messages/${id}/actions`,body);
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
test('ações e respostas nunca acessam mensagens ou destinos de outra empresa',async()=>{
 await assert.rejects(()=>action(foreign,{action:'favorite',enabled:true}),e=>e.statusCode===404);
 await assert.rejects(()=>api('GET',`/api/conversations/${b}/messages/${foreign}/actions`),e=>e.statusCode===404);
 await assert.rejects(()=>api('POST',`/api/conversations/${a}/messages`,{content:'Resposta',reply_to_id:foreign}),e=>e.statusCode===404);
 await assert.rejects(()=>action(source,{action:'forward',target_conversation_id:b}),e=>e.statusCode===404);
 await assert.rejects(()=>api('GET',`/api/conversations/${b}/message-tools?filter=search`),e=>e.statusCode===404);
});
test('favoritos, fixadas e ocultas são privados por usuário; notas preservam o original',async()=>{
 for(const kind of ['favorite','pin','hide'])await action(source,{action:kind,enabled:true});
 const c=await api('GET',`/api/conversations/${a}?message_limit=50`);assert.deepEqual(c.message_preferences,{favorites:[source],pinned:[source],hidden:[source]});
 const other=await api('GET',`/api/conversations/${a}?message_limit=50`,{}, {user:{id:2,companyId:companyA,role:'admin'}});assert.deepEqual(other.message_preferences,{favorites:[],pinned:[],hidden:[]});
 const filtered=await api('GET',`/api/conversations/${a}/message-tools?filter=favorites`);assert.equal(filtered.messages[0].id,source);
 await action(source,{action:'restore'});assert.equal((await api('GET',`/api/conversations/${a}/message-tools?filter=hidden`)).messages.length,0);
 const note=await action(source,{action:'note'});assert.equal(get('SELECT description FROM activities WHERE id=?',[note.note_id]).description,'Mensagem para testar');assert.equal(get('SELECT content FROM messages WHERE id=?',[source]).content,'Mensagem para testar');
});
test('resposta vinculada, reação e encaminhamento persistem somente após aceite do provedor',async()=>{
 const reply=await api('POST',`/api/conversations/${a}/messages`,{content:'Respondendo',reply_to_id:source});assert.equal(reply.message.metadata.reply.message_id,'wamid.action.source');assert.equal(reply.message.metadata.reply.local_id,source);
 const reaction=await action(source,{action:'reaction',emoji:'👍'});assert.equal(reaction.reaction,'👍');
 const sent=await action(source,{action:'forward',target_conversation_id:a2});assert.equal(get('SELECT content FROM messages WHERE id=?',[sent.id]).content,'Mensagem para testar');assert.equal(JSON.parse(get('SELECT metadata FROM messages WHERE id=?',[sent.id]).metadata).forwarded,true);
 await assert.rejects(()=>action(source,{action:'edit',content:'Alterar'}),e=>e.statusCode===409);
});
test('encaminhar mensagem de voz preserva seu tipo e o áudio original',async()=>{
 const data=readFileSync(new URL('./fixtures/voice.ogg',import.meta.url)).toString('base64');
 const recorded=await api('POST',`/api/conversations/${a}/audio`,{data_base64:data,mime_type:'audio/ogg',voice_note:true});
 const forwarded=await action(recorded.id,{action:'forward',target_conversation_id:a2});
 const metadata=JSON.parse(get('SELECT metadata FROM messages WHERE id=?',[forwarded.id]).metadata);assert.equal(metadata.voice_note,true);assert.equal(metadata.audio_data,'data:audio/ogg;base64,'+data);
});
test('evento played de voz mantém leitura e registra o horário informado pelo WhatsApp',async()=>{
 const outgoing=get("SELECT id,whatsapp_message_id FROM messages WHERE conversation_id=? AND direction='outbound' ORDER BY id DESC LIMIT 1",[a]);
 const timestamp=String(Math.floor(Date.now()/1000));
 const payload={object:'whatsapp_business_account',entry:[{id:'x',changes:[{field:'messages',value:{metadata:{phone_number_id:'number'},statuses:[{id:outgoing.whatsapp_message_id,status:'played',timestamp}]}}]}]};
 await processWebhook(payload,{resolveCompany:()=>companyA});
 const message=get('SELECT status,metadata FROM messages WHERE id=?',[outgoing.id]);assert.equal(message.status,'read');assert.equal(JSON.parse(message.metadata).delivery_times.played,new Date(Number(timestamp)*1000).toISOString());
});
test('controle da IA é independente por conversa e rejeita modos inválidos',async()=>{
 await api('PATCH',`/api/conversations/${a}?compact=1`,{mode:'autopilot'});assert.equal(get('SELECT mode FROM conversations WHERE id=?',[a]).mode,'autopilot');assert.equal(get('SELECT mode FROM conversations WHERE id=?',[a2]).mode,'human');
 const automatic=Number(run("INSERT INTO scheduled_messages(conversation_id,send_at,payload) VALUES (?,datetime('now','+1 day'),?)",[a,JSON.stringify({automatic:true,content:'IA'})]).lastInsertRowid);
 const manual=Number(run("INSERT INTO scheduled_messages(conversation_id,send_at,payload) VALUES (?,datetime('now','+1 day'),?)",[a,JSON.stringify({content:'Atendente'})]).lastInsertRowid);
 await api('PATCH',`/api/conversations/${a}?compact=1`,{mode:'human'});assert.equal(get('SELECT status FROM scheduled_messages WHERE id=?',[automatic]).status,'cancelled');assert.equal(get('SELECT status FROM scheduled_messages WHERE id=?',[manual]).status,'scheduled');assert.equal(get('SELECT mode FROM conversations WHERE id=?',[a]).mode,'human');
 await assert.rejects(()=>api('PATCH',`/api/conversations/${a}?compact=1`,{mode:'invalid'}),e=>e.statusCode===400);
});
test('reação recebida atualiza a mensagem, sem criar resposta ou job de IA',async()=>{
 const before=get('SELECT COUNT(*) AS n FROM messages').n;
 const payload={object:'whatsapp_business_account',entry:[{id:'x',changes:[{field:'messages',value:{metadata:{phone_number_id:'number'},messages:[{from:'5511987654321',id:'wamid.reaction',type:'reaction',reaction:{message_id:'wamid.action.source',emoji:'❤️'},timestamp:String(Math.floor(Date.now()/1000))}]}}]}]};
 const result=await processWebhook(payload,{resolveCompany:()=>companyA});assert.equal(result[0].kind,'reaction');assert.equal(get('SELECT COUNT(*) AS n FROM messages').n,before);assert.equal(JSON.parse(get('SELECT metadata FROM messages WHERE id=?',[source]).metadata).reaction_received,'❤️');
});
