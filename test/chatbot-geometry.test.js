import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCipheriv,createHash,randomBytes} from 'node:crypto';

const directory=mkdtempSync(join(tmpdir(),'atenva-chatbot-geometry-'));
for(const key of Object.keys(process.env))if(/^(ORACLE_|SUPABASE_|META_|WHATSAPP_)/.test(key))delete process.env[key];
Object.assign(process.env,{DATABASE_PATH:join(directory,'fixture.sqlite'),NODE_ENV:'test',ATENVA_SNAPSHOT_PROVIDER:'',SNAPSHOT_SYNC_KEY:'',WHATSAPP_SIMULATE:'false',INTEGRATION_ENCRYPTION_KEY:'synthetic-geometry-only-key',PLATFORM_PRIMARY_ADMIN_EMAIL:'primary@geometry.test',ADMIN_EMAIL:'primary@geometry.test',ADMIN_PASSWORD:'SyntheticGeometry!2026',BOOTSTRAP_MASTER_EMAILS:''});
const originalFetch=globalThis.fetch;
globalThis.fetch=async()=>assert.fail('geometry tests must not contact a provider');
const database=await import('../src/db.js');
const {run,get,all,ensureCompanyPipelines}=database;
const {seed}=await import('../src/seed.js');seed();
const {validateChatbotGraph,chatbotApi,claimChatbotJob}=await import('../src/chatbots.js');
after(()=>{globalThis.fetch=originalFetch;database.closeDatabase();rmSync(directory,{recursive:true,force:true});});

let serial=0;
function tenant(){
 const number=++serial,company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",[`Geometry ${number}`,`geometry-${number}`]).lastInsertRowid);ensureCompanyPipelines(company);
 const user=Number(run("INSERT INTO users(name,email,role,is_active,active_company_id) VALUES(?,?,'admin',1,?)",[`Geometry owner ${number}`,`owner-${number}@geometry.test`,company]).lastInsertRowid);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'owner',1)",[company,user]);
 const config={phoneNumberId:'111',accessToken:'synthetic-geometry-token',appSecret:'synthetic-geometry-app',verifyToken:'synthetic-geometry-verify',businessAccountId:'222',connectedAt:'2026-11-01T00:00:00Z',webhooksSubscribed:true,apiVersion:'v26.0'},iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY).digest(),iv),encrypted=Buffer.concat([cipher.update(JSON.stringify(config)),cipher.final()]);
 run('INSERT INTO settings(key,value) VALUES(?,?)',[`integration:meta-whatsapp:${company}`,['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),encrypted.toString('base64url')].join('.')]);
 return {company,user,pipeline:get("SELECT id FROM pipelines WHERE company_id=? AND kind='sales' ORDER BY id LIMIT 1",[company]).id,context:{user:{id:user,companyId:company,role:'admin',companyRole:'owner'}}};
}
const node=(id,type,data={},geometry={})=>({id,type,position:{x:20,y:30},data:type==='start'?{phone_number_id:'111',...data}:data,...geometry});
const graph=()=>({version:1,start_node_id:'s',nodes:[node('s','start'),node('t','text',{text:'Mensagem preservada'}),node('d','delay',{seconds:86400}),node('e','end')],edges:[{source:'s',target:'t'},{source:'t',target:'d'},{source:'d',target:'e'}]});
const create=(fixture,flow=graph())=>chatbotApi('POST','/api/chatbots',{name:'Geometry fixture',phone_number_id:'111',pipeline_id:fixture.pipeline,graph:flow},fixture.context);
const read=(fixture,id)=>chatbotApi('GET',`/api/chatbots/${id}`,null,fixture.context);
const patch=(fixture,bot,body)=>chatbotApi('PATCH',`/api/chatbots/${bot.id}`,{revision:bot.revision,...body},fixture.context);
function rejected(callback){assert.throws(callback,error=>error.statusCode===400);}

test('legacy graphs keep implicit sizes while explicit finite dimensions and anchored positions normalize without mutating input',()=>{
 const legacy=graph();delete legacy.nodes[0].data.phone_number_id;const normalized=validateChatbotGraph(legacy,{complete:true});
 assert.deepEqual(normalized,legacy);assert.ok(normalized.nodes.every(item=>!Object.hasOwn(item,'size')));
 const sized=graph();sized.nodes[0].size={width:240,height:160};sized.nodes[1].size={width:1000,height:1600};sized.nodes[1].position={x:-73.25,y:-201.5};sized.nodes[2].size={width:312.75,height:429.5};
 const before=structuredClone(sized),result=validateChatbotGraph(sized,{complete:true});assert.deepEqual(result,before);assert.deepEqual(sized,before);
 result.nodes[1].size.width=500;result.nodes[1].position.x=1;assert.deepEqual(sized,before,'normalized geometry must not alias the client input');
 assert.equal(result.nodes[2].data.seconds,86400,'resizing must not reinterpret the delay duration');
});

test('partial, nonnumeric, nonfinite or out-of-range dimensions are rejected in drafts and complete graphs',()=>{
 const invalid=[null,[],{}, {width:280},{height:220},{width:'280',height:220},{width:280,height:'220'}, {width:true,height:220},{width:280,height:false},
  {width:NaN,height:220},{width:Infinity,height:220},{width:280,height:NaN},{width:280,height:-Infinity},
  {width:239.99,height:220},{width:1000.01,height:220},{width:280,height:159.99},{width:280,height:1600.01}];
 for(const size of invalid)for(const complete of [false,true]){const value=graph();value.nodes[1].size=size;rejected(()=>validateChatbotGraph(value,{complete}));}
 for(const position of [{x:Infinity,y:0},{x:0,y:NaN},{x:100001,y:0},{x:0,y:-100001},{x:'10',y:0}]){const value=graph();value.nodes[1].position=position;rejected(()=>validateChatbotGraph(value));}
});

test('created and edited node dimensions survive DTOs, stored JSON and a fresh authoritative snapshot hydration',async()=>{
 const f=tenant(),flow=graph();flow.nodes[1].size={width:450.5,height:320.25};flow.nodes[1].position={x:-170.5,y:81.25};
 let bot=create(f,flow);assert.deepEqual(bot.graph,flow);assert.deepEqual(read(f,bot.id).graph,flow);
 const edited=structuredClone(bot.graph);edited.nodes[1].size={width:640,height:520};edited.nodes[1].position={x:-360,y:-118.5};edited.nodes[2].size={width:240,height:160};
 bot=patch(f,bot,{graph:edited});assert.deepEqual(bot.graph,edited);assert.deepEqual(JSON.parse(get('SELECT graph FROM chatbots WHERE id=?',[bot.id]).graph),edited);
 database.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();const bytes=readFileSync(database.databasePath),previousFetch=globalThis.fetch;
 Object.assign(process.env,{ORACLE_SNAPSHOT_URL:'http://127.0.0.1:43217/snapshot',ORACLE_SNAPSHOT_KEY:'synthetic-geometry-snapshot-key-at-least-32',SNAPSHOT_COMPANY:'geometry-fixture'});
 globalThis.fetch=async(input,options={})=>{const url=new URL(input);assert.equal(url.origin,'http://127.0.0.1:43217');assert.ok(!options.method||options.method==='GET');return new Response(bytes,{headers:{etag:'"geometry-authoritative-v1"','x-atenva-snapshot-max-bytes':'50000000'}});};
 try{assert.equal(await database.reloadDatabaseFromSnapshot(),true);assert.deepEqual(read(f,bot.id).graph,edited);assert.deepEqual(all('PRAGMA foreign_key_check'),[]);}
 finally{globalThis.fetch=previousFetch;delete process.env.ORACLE_SNAPSHOT_URL;delete process.env.ORACLE_SNAPSHOT_KEY;}
});

test('a bad resize rejects the entire edit without changing the stored graph, title, revision or activation state',()=>{
 const f=tenant(),bot=create(f),before=get('SELECT * FROM chatbots WHERE id=?',[bot.id]),invalid=structuredClone(bot.graph);
 invalid.nodes[1].size={width:400,height:1601};
 rejected(()=>patch(f,bot,{name:'Should not persist',enabled:true,graph:invalid}));
 assert.deepEqual(get('SELECT * FROM chatbots WHERE id=?',[bot.id]),before);assert.deepEqual(read(f,bot.id).graph,bot.graph);
});

test('removing a branch remains a valid draft and activation still rejects missing paths; removing its option and incident edges publishes cleanly',()=>{
 const f=tenant(),flow={version:1,start_node_id:'s',nodes:[node('s','start'),node('o','options',{text:'Escolha',options:[{id:'sales',label:'Vendas'},{id:'support',label:'Suporte'}]}),node('sale','end'),node('help','human')],edges:[{source:'s',target:'o'},{source:'o',sourceHandle:'sales',target:'sale'},{source:'o',sourceHandle:'support',target:'help'}]};
 let bot=create(f,flow);const draft=structuredClone(flow);draft.nodes=draft.nodes.filter(item=>item.id!=='help');draft.edges=draft.edges.filter(item=>item.target!=='help');draft.nodes[1].size={width:360,height:400};
 bot=patch(f,bot,{graph:draft});assert.deepEqual(bot.graph,draft);rejected(()=>patch(f,bot,{enabled:true}));assert.equal(read(f,bot.id).enabled,false);
 draft.nodes[1].data.options=draft.nodes[1].data.options.filter(item=>item.id!=='support');bot=patch(f,bot,{graph:draft,enabled:true});assert.equal(bot.enabled,true);assert.deepEqual(bot.graph.nodes[1].size,{width:360,height:400});
 const dangling=structuredClone(flow);dangling.nodes=dangling.nodes.filter(item=>item.id!=='help');rejected(()=>validateChatbotGraph(dangling));
});

test('resized presentation does not alter runtime messages or the normalized 24-hour delay',()=>{
 const f=tenant(),flow=graph();for(const item of flow.nodes){item.size={width:700,height:550};item.position={x:-500,y:900};}
 let bot=create(f,flow);bot=patch(f,bot,{enabled:true});
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone,whatsapp_id,consent_status) VALUES(?,'Geometry contact','5561999990001','5561999990001','granted')",[f.company]).lastInsertRowid),conversation=Number(run("INSERT INTO conversations(contact_id,mode,customer_window_until) VALUES(?,'human',?)",[contact,new Date(Date.now()+3600000).toISOString()]).lastInsertRowid);
 run("INSERT INTO messages(conversation_id,direction,sender_type,content,status,metadata) VALUES(?,'inbound','contact','Olá','received',?)",[conversation,JSON.stringify({phone_number_id:'111'})]);
 const state=chatbotApi('POST',`/api/conversations/${conversation}/chatbot`,{bot_id:bot.id},f.context),prepared=claimChatbotJob({companyId:f.company,conversationId:conversation});
 assert.equal(prepared.kind,'text');assert.equal(prepared.text,'Mensagem preservada');assert.equal(prepared.phone_number_id,'111');assert.equal(Object.hasOwn(prepared,'size'),false);assert.equal(Object.hasOwn(prepared,'position'),false);
 const saved=JSON.parse(get('SELECT graph FROM chatbot_runs WHERE id=?',[state.run.id]).graph);assert.deepEqual(saved,flow);assert.equal(saved.nodes.find(item=>item.id==='d').data.seconds,86400);
});
