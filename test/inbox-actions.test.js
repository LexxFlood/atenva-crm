import test,{after} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'inbox-actions-'));process.env.DATABASE_PATH=join(dir,'test.db');process.env.WHATSAPP_SIMULATE='true';
const {run,get,db}=await import('../src/db.js');const {seed}=await import('../src/seed.js');seed();const {routeApi}=await import('../src/api.js');const {inboxBlocked}=await import('../src/inbox-actions.js');const {sendWhatsAppText}=await import('../src/whatsapp.js');const {filterInboxConversations}=await import('../public/assets/inbox-filters.js');
const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Inbox A','inbox-a','active')").lastInsertRowid),foreign=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Inbox B','inbox-b','active')").lastInsertRowid);
function create(company,phone,time,priority='normal'){const contact=Number(run('INSERT INTO contacts(company_id,name,phone,whatsapp_id) VALUES (?,?,?,?)',[company,'Contato',`+${phone}`,phone]).lastInsertRowid);const id=Number(run('INSERT INTO conversations(contact_id,last_message_at,priority) VALUES (?,?,?)',[contact,time,priority]).lastInsertRowid);run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,status,created_at) VALUES (?,'inbound','contact','text',?,'received',?)",[id,time,time]);return {id,contact,phone};}
const old=create(company,'5511999911001','2026-11-10 10:00:00','urgent'),recent=create(company,'5511999911002','2026-11-12T10:00:00.000Z'),other=create(foreign,'5511999911003','2026-11-12 10:00:00');
const ctx={user:{id:1,companyId:company,role:'admin'}},api=(method,path,body={},context=ctx)=>routeApi({method},null,new URL('http://local'+path),body,context),act=(c,body)=>api('POST',`/api/conversations/${c.id}/list-actions`,body),list=()=>api('GET','/api/conversations');
after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
test('a data prevalece sobre urgência, com fixação explícita privada por usuário',async()=>{
 assert.deepEqual((await list()).map(c=>c.id),[recent.id,old.id]);await act(old,{action:'pin',enabled:true});const pinned=await list();assert.equal(pinned[0].id,recent.id);assert.equal(pinned.find(row=>row.id===old.id).inbox_preferences.pinned,true);
 const another=await api('GET','/api/conversations',{}, {user:{id:2,companyId:company,role:'admin'}});assert.equal(another[0].id,recent.id);await act(old,{action:'pin',enabled:false});
});
test('ações, equipe e tags são isoladas por empresa',async()=>{
 await assert.rejects(()=>act(other,{action:'archive',enabled:true}),e=>e.statusCode===404);
 await assert.rejects(()=>act(recent,{action:'assign',user_id:99999}),e=>e.statusCode===400);
 await assert.rejects(()=>api('PUT',`/api/contacts/${other.contact}/tags`,{tags:['Teste']}),e=>e.statusCode===404);
 await assert.rejects(()=>api('POST',`/api/contacts/${other.contact}/tags`,{tag:'Teste'}),e=>e.statusCode===404);
});
test('tags podem ser criadas atribuídas renomeadas filtradas e excluídas sem afetar outra empresa',async()=>{
 await api('POST','/api/inbox/tags',{name:'Google: Ads'});await api('PUT',`/api/contacts/${recent.contact}/tags`,{tags:['Google: Ads']});run('INSERT INTO contact_tags(contact_id,tag) VALUES (?,?)',[other.contact,'Google: Ads']);
 assert.equal(filterInboxConversations(await list(),{tag:'tag:Google: Ads'}).length,1);
 await api('PATCH','/api/inbox/tags',{name:'Google: Ads',new_name:'Anúncios'});assert.deepEqual((await list()).find(c=>c.id===recent.id).tags,['Anúncios']);assert.ok(get('SELECT tag FROM contact_tags WHERE contact_id=? AND tag=?',[other.contact,'Google: Ads']));
 await api('DELETE','/api/inbox/tags',{name:'Anúncios'});assert.deepEqual((await list()).find(c=>c.id===recent.id).tags,[]);
});
test('arquivo favoritos não lidas e exclusão da visualização são reversíveis e preservam histórico',async()=>{
 await act(recent,{action:'archive',enabled:true});assert.equal(filterInboxConversations(await list()).length,1);assert.equal(filterInboxConversations(await list(),{folder:'archived'})[0].id,recent.id);await act(recent,{action:'archive',enabled:false});
 await act(recent,{action:'favorite',enabled:true});assert.equal(filterInboxConversations(await list(),{folder:'favorites'})[0].id,recent.id);
 await act(recent,{action:'read',unread:true});assert.equal(filterInboxConversations(await list(),{unread:true})[0].id,recent.id);await act(recent,{action:'read',unread:false});
 await act(recent,{action:'read',unread:true});assert.equal((await api('GET','/api/inbox/notifications')).total,1);await act(recent,{action:'mute',hours:8});assert.equal((await api('GET','/api/inbox/notifications')).total,0);assert.ok(Date.parse((await list()).find(c=>c.id===recent.id).inbox_preferences.muted_until)>Date.now());
 await assert.rejects(()=>act(recent,{action:'clear'}),e=>e.statusCode===400);await act(recent,{action:'delete',confirm:true});assert.equal(filterInboxConversations(await list(),{folder:'hidden'})[0].id,recent.id);assert.ok(get('SELECT id FROM messages WHERE conversation_id=?',[recent.id]));await act(recent,{action:'restore'});assert.equal(filterInboxConversations(await list()).length,2);
});
test('bloqueio local impede envio sem modificar consentimento nem o histórico',async()=>{
 await act(recent,{action:'block',enabled:true});assert.ok(inboxBlocked(company,recent.contact));await assert.rejects(()=>sendWhatsAppText(recent.phone,'Teste',company),e=>e.statusCode===409);assert.equal(get('SELECT consent_status FROM contacts WHERE id=?',[recent.contact]).consent_status,'unknown');await act(recent,{action:'block',enabled:false});assert.equal(inboxBlocked(company,recent.contact),false);
});
test('atribuição pontual preserva tags existentes, é idempotente e respeita empresa e limite',async()=>{
 const path=`/api/contacts/${recent.contact}/tags`;
 await api('PATCH',path,{tag:'Tag A',enabled:true});await api('PATCH',path,{tag:'Tag B',enabled:true});await api('PATCH',path,{tag:'Tag A',enabled:true});
 assert.deepEqual((await api('PATCH',path,{tag:'Tag A',enabled:false})).tags,['Tag B']);
 await assert.rejects(()=>api('PATCH',`/api/contacts/${other.contact}/tags`,{tag:'Fora',enabled:true}),e=>e.statusCode===404);
 await assert.rejects(()=>api('PATCH',path,{tag:'Falha',enabled:'true'}),e=>e.statusCode===400);
 await assert.rejects(()=>api('PATCH',path,{tag:' ',enabled:true}),e=>e.statusCode===400);
 await api('PUT',path,{tags:Array.from({length:30},(_,n)=>`Tag ${n}`)});await assert.rejects(()=>api('PATCH',path,{tag:'Outra',enabled:true}),e=>e.statusCode===400);
 assert.equal((await api('PATCH',path,{tag:'Tag 0',enabled:true})).tags.length,30);
});
test('filtros combinam múltiplas tags com busca, leitura e etapa sem perder seleções',()=>{
 const items=[{id:1,name:'Ana',tags:['A'],unread_count:1,stage_id:10},{id:2,name:'Ana',tags:['B'],unread_count:1,stage_id:10},{id:3,name:'Bia',tags:['A'],unread_count:0,stage_id:11}];
 assert.deepEqual(filterInboxConversations(items,{tags:['A','B'],query:'Ana',unread:true,tag:'stage:10'}).map(c=>c.id),[1,2]);assert.deepEqual(filterInboxConversations(items,{tags:['B']}).map(c=>c.id),[2]);
});

test('abrir conversa confirma leitura até a mensagem exibida e preserva mensagens novas',async()=>{
 const first=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,content,status) VALUES (?,'inbound','contact','Primeira','received')",[old.id]).lastInsertRowid);
 const next=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,content,status) VALUES (?,'inbound','contact','Chegou depois','received')",[old.id]).lastInsertRowid);
 run('UPDATE conversations SET unread_count=2 WHERE id=?',[old.id]);await act(old,{action:'read',unread:true});
 const result=await act(old,{action:'read',unread:false,through_message_id:first});assert.equal(result.unread_count,1);assert.equal(result.preferences.manual_unread,false);
 assert.equal((await list()).find(row=>row.id===old.id).unread_count,1);
 await assert.rejects(()=>act(old,{action:'read',unread:false,through_message_id:get('SELECT id FROM messages WHERE conversation_id=?',[other.id]).id}),e=>e.statusCode===400);
 assert.equal(get('SELECT unread_count FROM conversations WHERE id=?',[old.id]).unread_count,1);
 await act(old,{action:'read',unread:false,through_message_id:next});assert.equal((await list()).find(row=>row.id===old.id).unread_count,0);
 await assert.rejects(()=>act(other,{action:'read',unread:false,through_message_id:next}),e=>e.statusCode===404);
});

test('inbox bootstrap returns list and first history in one tenant-scoped read',async()=>{
 const bootstrap=await api('GET','/api/inbox/bootstrap?open_first=1');assert.ok(bootstrap.conversations.length);assert.equal(bootstrap.conversation.id,bootstrap.conversations[0].id);assert.ok(Array.isArray(bootstrap.conversation.messages));assert.ok(bootstrap.conversation.message_page);
 const mobile=await api('GET','/api/inbox/bootstrap?open_first=0');assert.equal(mobile.conversation,null);
 await assert.rejects(()=>api('GET',`/api/inbox/bootstrap?conversation_id=${other.id}`),error=>error.statusCode===404);
});

test('batch tag assignment is atomic, preserves teammate tags and can create and assign in one write',async()=>{
 const path=`/api/contacts/${old.contact}/tags`;await api('PUT',path,{tags:['Da equipe']});
 const result=await api('PATCH',path,{changes:[{tag:'Origem rápida',enabled:true,create:true},{tag:'Prioridade',enabled:true}]});assert.deepEqual(result.tags,['Da equipe','Origem rápida','Prioridade']);assert.ok(result.catalog.includes('Origem rápida'));
 await assert.rejects(()=>api('PATCH',path,{changes:[{tag:'Não salvar',enabled:true},{tag:'',enabled:true}]}),error=>error.statusCode===400);assert.ok(!get('SELECT tag FROM contact_tags WHERE contact_id=? AND tag=?',[old.contact,'Não salvar']));
 await api('PATCH',path,{changes:[{tag:'Origem rápida',enabled:false},{tag:'Prioridade',enabled:false}]});assert.deepEqual((await list()).find(row=>row.id===old.id).tags,['Da equipe']);
 await assert.rejects(()=>api('PATCH',`/api/contacts/${other.contact}/tags`,{changes:[{tag:'Inválida',enabled:true}]}),error=>error.statusCode===404);
});

test('cores das tags persistem por empresa, acompanham renomeação e são validadas antes de alterar contatos',async()=>{
 await api('POST','/api/inbox/tags',{name:'Cor personalizada',color:'#F03A70'});
 await api('PATCH',`/api/contacts/${old.contact}/tags`,{tag:'Cor personalizada',enabled:true});
 let details=await api('GET','/api/inbox/tags?details=1');assert.equal(details.colors['Cor personalizada'],'#f03a70');
 assert.equal((await api('GET','/api/inbox/tags?details=1',{}, {user:{id:1,companyId:foreign,role:'admin'}})).colors['Cor personalizada'],undefined);
 await assert.rejects(()=>api('PATCH','/api/inbox/tags',{name:'Cor personalizada',new_name:'Não deve renomear',color:'red;display:none'}),/cor válida/);
 assert.ok((await api('GET','/api/inbox/tags')).includes('Cor personalizada'));
 await api('PATCH','/api/inbox/tags',{name:'Cor personalizada',new_name:'Cor renomeada'});
 details=await api('GET','/api/inbox/tags?details=1');assert.equal(details.colors['Cor renomeada'],'#f03a70');assert.equal(details.colors['Cor personalizada'],undefined);
 await api('PATCH','/api/inbox/tags',{name:'Cor renomeada',color:'#123456'});assert.equal((await api('GET','/api/inbox/tags?details=1')).colors['Cor renomeada'],'#123456');
 await api('PATCH','/api/inbox/tags',{name:'Cor renomeada',new_name:'__proto__'});assert.equal((await api('GET','/api/inbox/tags?details=1')).colors['__proto__'],'#123456');await api('PATCH','/api/inbox/tags',{name:'__proto__',new_name:'Cor renomeada'});
 await api('DELETE','/api/inbox/tags',{name:'Cor renomeada'});assert.equal((await api('GET','/api/inbox/tags?details=1')).colors['Cor renomeada'],undefined);
});
