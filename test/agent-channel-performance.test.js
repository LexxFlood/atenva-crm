import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCipheriv,createHash,randomBytes} from 'node:crypto';

 const folder=mkdtempSync(join(tmpdir(),'agent-channel-batch-performance-'));
 for(const key of Object.keys(process.env))if(/^(?:ORACLE_|SUPABASE_|SNAPSHOT_|WHATSAPP_|META_|AI_)/.test(key)||key==='ATENVA_SNAPSHOT_PROVIDER')delete process.env[key];
 Object.assign(process.env,{DATABASE_PATH:join(folder,'db'),INTEGRATION_ENCRYPTION_KEY:'synthetic-batch-channel-key',WHATSAPP_SIMULATE:'true',NODE_ENV:'test'});
 let reads=0,writes=0;
 const originalPrepare=DatabaseSync.prototype.prepare;
 DatabaseSync.prototype.prepare=function(sql){
  const statement=Reflect.apply(originalPrepare,this,[sql]);
  return new Proxy(statement,{get(target,key){
   const value=Reflect.get(target,key,target);
   if(typeof value!=='function')return value;
   return(...args)=>{if(key==='get'||key==='all')reads++;if(key==='run')writes++;return Reflect.apply(value,target,args);};
  }});
 };
 const {db,run,get,transaction}=await import('../src/db.js');
 const {seed}=await import('../src/seed.js');seed();
 const {conversationAgentFieldMap,conversationAgentChannel,readChannelAgentConfig,ensureAgentChannels,writeChannelAgentConfig}=await import('../src/agent-channel-scope.js');
 const priorFetch=globalThis.fetch;globalThis.fetch=async()=>assert.fail('A channel read cannot contact a provider.');
 after(()=>{globalThis.fetch=priorFetch;db.close();DatabaseSync.prototype.prepare=originalPrepare;rmSync(folder,{recursive:true,force:true});});
 let serial=0;
 function registry(f,phones=[f.a,f.b],active=f.b){
  const numbers=phones.map(phoneNumberId=>({phoneNumberId,accessToken:'synthetic-token',appSecret:'synthetic-app',verifyToken:'synthetic-verify'})),payload={...numbers.find(n=>n.phoneNumberId===active),numbers,activePhoneNumberId:active};
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY).digest(),iv),bytes=Buffer.concat([cipher.update(JSON.stringify(payload)),cipher.final()]);
  run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[`integration:meta-whatsapp:${f.company}`,['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),bytes.toString('base64url')].join('.')]);
 }
 function tenant(){
  const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Batch channel',?,'active')",['batch-channel-'+ ++serial]).lastInsertRowid),f={company,a:String(600000+company*10+1),b:String(600000+company*10+2),rows:[]};
  run("INSERT INTO company_agent_config(company_id,name,enabled,autonomy_level) VALUES(?,?,1,2)",[company,`Legacy ${company}`]);
  registry(f,[f.a,f.b],f.a);ensureAgentChannels(company);writeChannelAgentConfig(company,f.a,{name:`Phone A ${company}`,enabled:1,autonomy_level:2});writeChannelAgentConfig(company,f.b,{name:`Phone B ${company}`,enabled:1,autonomy_level:2});registry(f);return f;
 }
 function makeConversation(f,{kind=0,pinned=f.a}={}){
  const contact=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(?,'Synthetic contact',?)",[f.company,`batch:${f.company}:${f.rows.length}`]).lastInsertRowid),id=Number(run('INSERT INTO conversations(contact_id,phone_number_id) VALUES(?,?)',[contact,pinned]).lastInsertRowid);
  const row={id,kind};f.rows.push(row);return row;
 }
 function message(row,metadata,minute,{inbound=true,time=null}={}){
  run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,status,metadata,created_at) VALUES(?,?,?,'text','Synthetic fixture message',?,?,?)",[row.id,inbound?'inbound':'outbound',inbound?'contact':'human',inbound?'received':'sent',typeof metadata==='string'?metadata:JSON.stringify(metadata),time||new Date(Date.UTC(2026,11,1,10,minute)).toISOString()]);
 }
 function populate(f,count){transaction(()=>{
  for(let i=0;i<count;i++){
   const kind=i%100,pinned=kind<70?(i%2?f.b:f.a):kind===95?f.a:kind===96?'999999999':'',row=makeConversation(f,{kind,pinned});
   if(kind===97)run("INSERT INTO instagram_bindings(conversation_id,company_id,instagram_id,sender_id,last_inbound_at) VALUES(?,?,'synthetic-ig',?,CURRENT_TIMESTAMP)",[row.id,f.company,`synthetic:${row.id}`]);
   if(kind>=70&&kind<80)continue;
   for(let j=0;j<20;j++){
    const inbound=j%3!==2,phone=kind<70?(i%2?f.b:f.a):kind<90?f.b:kind<95?(j<10?f.a:f.b):kind===95?f.b:kind===96?'999999999':kind===97?(j%2?f.a:f.b):kind===98?(j===0?f.a:null):j===0?f.b:null;
    const metadata=kind===98&&j===19?'{malformed':inbound&&phone?{phone_number_id:phone}:{};
    message(row,metadata,j,{inbound,time:kind===99&&j===0?'invalid-timestamp':null});
   }
  }
 });}
 const unavailable=()=>({agent_available:false,agent_name:'Atenva',agent_phone_number_id:null});
 function priorFields(companyId,ids){
  const profiles=new Map();return new Map(ids.map(id=>{
   try{
    const phone=conversationAgentChannel(companyId,id);
    if(!profiles.has(phone))profiles.set(phone,readChannelAgentConfig(companyId,phone)||{enabled:0,autonomy_level:0,name:'Atenva'});
    const config=profiles.get(phone);return[id,{agent_available:config.enabled!==0&&Number(config.autonomy_level)>0,agent_name:config.name||'Atenva',agent_phone_number_id:phone}];
   }catch{return[id,unavailable()];}
  }));
 }
 function measure(action){reads=0;writes=0;const start=performance.now(),value=action();return{value,reads,writes,ms:performance.now()-start};}
 for(const count of [150,1000])test(`channel badges for ${count} conversations match sending provenance with bounded reads and no writes`,t=>{
  const f=tenant();populate(f,count);const ids=f.rows.map(r=>r.id),beforeChanges=get('SELECT total_changes() count').count;
  const previous=measure(()=>priorFields(f.company,ids)),current=measure(()=>conversationAgentFieldMap(f.company,ids));
  assert.deepEqual([...current.value],[...previous.value]);
  assert.equal(current.writes,0);assert.equal(get('SELECT total_changes() count').count,beforeChanges);
  assert.ok(current.reads<=4+2*Math.ceil(count/250),`Batch used ${current.reads} reads for ${count} conversations.`);
  assert.ok(previous.reads>count*5,`Reference must exercise the former per-conversation lookup (${previous.reads}).`);
  const ofKind=kind=>current.value.get(f.rows.find(r=>r.kind===kind).id);
  assert.equal(ofKind(0).agent_phone_number_id,f.a);assert.equal(ofKind(1).agent_phone_number_id,f.b);
  assert.deepEqual(ofKind(90),unavailable());assert.deepEqual(ofKind(95),unavailable());assert.deepEqual(ofKind(96),unavailable());
  assert.deepEqual(ofKind(97),{agent_available:true,agent_name:`Legacy ${f.company}`,agent_phone_number_id:null});
  assert.equal(ofKind(98).agent_phone_number_id,f.a);assert.equal(ofKind(99).agent_phone_number_id,f.a);
  t.diagnostic(JSON.stringify({conversations:count,before_reads:previous.reads,after_reads:current.reads,before_ms:Math.round(previous.ms*100)/100,after_ms:Math.round(current.ms*100)/100,writes:current.writes}));
 });
 test('each batch reloads number ownership and profile state, preserving removed-number and tenant boundaries',()=>{
  const f=tenant(),foreign=tenant(),a=makeConversation(f,{pinned:f.a}),b=makeConversation(f,{pinned:f.b}),other=makeConversation(foreign,{pinned:foreign.a});
  message(a,{phone_number_id:f.a},0);message(b,{phone_number_id:f.b},0);message(other,{phone_number_id:foreign.a},0);
  const ids=[a.id,b.id,other.id],first=conversationAgentFieldMap(f.company,ids);assert.equal(first.get(a.id).agent_available,true);assert.deepEqual(first.get(other.id),unavailable());
  const profile=JSON.parse(get('SELECT config_json FROM agent_channel_configs WHERE company_id=? AND phone_number_id=?',[f.company,f.b]).config_json);run('UPDATE agent_channel_configs SET config_json=? WHERE company_id=? AND phone_number_id=?',[JSON.stringify({...profile,name:'Changed B',enabled:0}),f.company,f.b]);
  registry(f,[f.b],f.b);
  const next=conversationAgentFieldMap(f.company,ids);assert.deepEqual(next.get(a.id),unavailable());assert.equal(next.get(b.id).agent_name,'Changed B');assert.equal(next.get(b.id).agent_available,false);
  registry(f,[f.a,f.b],f.b);assert.equal(conversationAgentFieldMap(f.company,ids).get(a.id).agent_phone_number_id,f.a);
  const empty=makeConversation(f,{pinned:''});message(empty,{phone_number_id:''},1);message(empty,{phone_number_id:f.a},2);assert.deepEqual(conversationAgentFieldMap(f.company,[empty.id]).get(empty.id),unavailable(),'Explicit empty and real phone evidence remains conservatively mixed.');
  assert.deepEqual([...conversationAgentFieldMap(f.company,[])],[]);
 });
 test('fresh organizations and legacy conversations remain unavailable without read-time initialization',()=>{
  const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Fresh legacy','fresh-batch-legacy','active')").lastInsertRowid),contact=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(?,'Fresh contact','fresh-batch-phone')",[company]).lastInsertRowid),id=Number(run('INSERT INTO conversations(contact_id) VALUES(?)',[contact]).lastInsertRowid),changes=get('SELECT total_changes() count').count;
  assert.deepEqual(conversationAgentFieldMap(company,[id]).get(id),unavailable());assert.equal(get('SELECT total_changes() count').count,changes);assert.equal(get('SELECT * FROM company_agent_config WHERE company_id=?',[company]),undefined);
 });

