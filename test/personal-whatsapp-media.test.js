import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHmac} from 'node:crypto';
const folder=mkdtempSync(join(tmpdir(),'atenva-rich-media-'));process.env.DATABASE_PATH=join(folder,'test.db');process.env.SESSION_SECRET='fixture';process.env.YCLOUD_ENABLED='true';process.env.YCLOUD_API_KEY='fixture-key';process.env.YCLOUD_WEBHOOK_SECRET='fixture-secret';process.env.WHATSAPP_SIMULATE='false';
const {db,run,get}=await import('../src/db.js');const {ensureAdminCredentials}=await import('../src/auth.js');ensureAdminCredentials();
const {routeApi,prepareConversationMedia}=await import('../src/api.js');const {ycloudRichInboxEnabled}=await import('../src/ycloud.js');
function tenant(personal){const id=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES (?,?,'active')",[personal?'Pessoal':'Outro',personal?'pessoal':'outro']).lastInsertRowid);const phone=personal?'1011397855401124':'99887',waba=personal?'1056424750884361':'66554',number=personal?'+556196830689':'+5561999999999';run('INSERT INTO settings(key,value) VALUES (?,?)',[`integration:ycloud:${id}`,JSON.stringify({wabas:[{id:waba,numbers:[{phoneNumberId:phone,phoneNumber:number,status:'CONNECTED'}]}]})]);run('INSERT INTO company_agent_config(company_id,autonomy_level) VALUES (?,0)',[id]);return{id,phone,waba,number};}
const own=tenant(true),other=tenant(false);const api=(companyId,method,path,body={},extra={})=>routeApi({method,headers:{host:'atenva.test'},...extra},null,new URL(`https://atenva.test${path}`),body,companyId?{user:{id:1,companyId,role:'admin'}}:null);
async function receive(tenant,type,id,details){const event={id:`evt-${id}`,type:'whatsapp.inbound_message.received',whatsappInboundMessage:{id,wamid:id,type,[type]:details,wabaId:tenant.waba,to:tenant.number,from:'+5561888800000',customerProfile:{name:'Pessoa',profile_picture_url:'https://example.test/photo.jpg'},sendTime:new Date().toISOString()}};const rawBody=Buffer.from(JSON.stringify(event)),timestamp=String(Math.floor(Date.now()/1000)),signature=`t=${timestamp},s=${createHmac('sha256',process.env.YCLOUD_WEBHOOK_SECRET).update(`${timestamp}.`).update(rawBody).digest('hex')}`;await api(null,'POST','/api/webhooks/ycloud',event,{rawBody,headers:{'ycloud-signature':signature},deferInboundAgent:true});return get('SELECT id,conversation_id,metadata FROM messages WHERE whatsapp_message_id=?',[id]);}
test('all connected tenants preserve media references/photos with scoped downloads outside preparation',async()=>{
 assert.equal(ycloudRichInboxEnabled(own.id),true);assert.equal(ycloudRichInboxEnabled(other.id),true);
 const media={id:'123',link:'https://api.ycloud.com/v2/whatsapp/media/download/123?sig=fixture',mime_type:'image/jpeg',caption:'Foto'};
 const one=await receive(own,'image','wamid.personal',media),two=await receive(other,'image','wamid.other',media);
 assert.equal(JSON.parse(one.metadata).media.caption,'Foto');assert.equal(JSON.parse(two.metadata).media.caption,'Foto');
 const conversation=await api(own.id,'GET',`/api/conversations/${one.conversation_id}`);assert.equal(conversation.rich_media_enabled,true);assert.equal(conversation.profile_picture_url,'https://example.test/photo.jpg');
 const original=globalThis.fetch;let calls=0;globalThis.fetch=async(url,options)=>{calls++;assert.equal(new URL(url).hostname,'api.ycloud.com');assert.equal(options.headers['X-API-Key'],'fixture-key');assert.equal(options.redirect,'error');return new Response(new Uint8Array([255,216,255]),{headers:{'content-type':'image/jpeg'}});};
 try{const download=prepareConversationMedia(own.id,one.conversation_id,one.id);assert.equal(calls,0);const file=await download();assert.match(file.data,/^data:image\/jpeg;base64,/);assert.equal(calls,1);assert.ok(!JSON.stringify(file).includes('fixture-key'));
  assert.throws(()=>prepareConversationMedia(other.id,one.conversation_id,one.id),error=>error.statusCode===404);
  assert.throws(()=>prepareConversationMedia(own.id,two.conversation_id,two.id),error=>error.statusCode===404);
  const meta=JSON.parse(one.metadata);meta.media.link='https://evil.test/123';run('UPDATE messages SET metadata=? WHERE id=?',[JSON.stringify(meta),one.id]);assert.throws(()=>prepareConversationMedia(own.id,one.conversation_id,one.id),/inválido/);assert.equal(calls,1);
  meta.media.link=media.link;run('UPDATE messages SET metadata=? WHERE id=?',[JSON.stringify(meta),one.id]);globalThis.fetch=async()=>new Response('x',{headers:{'content-type':'image/svg+xml'}});await assert.rejects(()=>prepareConversationMedia(own.id,one.conversation_id,one.id)(),error=>error.statusCode===415);
  globalThis.fetch=async()=>new Response('x',{headers:{'content-type':'image/jpeg','content-length':String(4*1024*1024)}});await assert.rejects(()=>prepareConversationMedia(own.id,one.conversation_id,one.id)(),error=>error.statusCode===413);
 }finally{globalThis.fetch=original;}
});
test('unsupported payload stores the provider reason without manufacturing message content',async()=>{const message=await receive(own,'unsupported','wamid.unsupported',{type:'poll_creation'});assert.equal(JSON.parse(message.metadata).unsupported_type,'poll_creation');assert.equal(get('SELECT content FROM messages WHERE id=?',[message.id]).content,'[unsupported]');});
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});


test('perfil recebido atualiza nome e foto na conta correta sem depender da abertura de mídia',async()=>{
 const row=await receive(other,'text','wamid.profile-update',{body:'Perfil'});
 const c=await api(other.id,'GET',`/api/conversations/${row.conversation_id}`);
 assert.equal(c.whatsapp_profile_name,'Pessoa');assert.equal(c.profile_picture_url,'https://example.test/photo.jpg');
 const contact=get('SELECT id FROM contacts WHERE company_id=? AND whatsapp_id=?',[other.id,'5561888800000']);run('UPDATE contacts SET name=?,whatsapp_profile_name=? WHERE id=?',['Nome do cadastro','Perfil anterior',contact.id]);
 await receive(other,'text','wamid.profile-refresh',{body:'Novo evento'});
 const updated=await api(other.id,'GET',`/api/conversations/${row.conversation_id}`);assert.equal(updated.name,'Nome do cadastro');assert.equal(updated.whatsapp_profile_name,'Pessoa');
 const foreign=await api(own.id,'GET','/api/conversations');assert.ok(foreign.every(item=>item.contact_id!==contact.id));
});
