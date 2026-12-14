import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const folder=mkdtempSync(join(tmpdir(),'atenva-agent-behavior-api-'));
Object.assign(process.env,{DATABASE_PATH:join(folder,'fixture.db'),NODE_ENV:'test',WHATSAPP_SIMULATE:'true'});
for(const key of Object.keys(process.env))if(key.startsWith('ORACLE_')||key.startsWith('SUPABASE_')||key.startsWith('SNAPSHOT_')||key.startsWith('AI_')||key==='ATENVA_SNAPSHOT_PROVIDER'||key==='VERCEL_OIDC_TOKEN')delete process.env[key];
const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Agent behavior API tests must not access external services');};
const {db,run,get,all}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {ensureCompanyAgentConfig}=await import('../src/agent.js');
const {routeApi,finishConversationTextDelivery,finishConversationAttachmentDelivery}=await import('../src/api.js');
after(()=>{globalThis.fetch=originalFetch;db.close();rmSync(folder,{recursive:true,force:true});});
let serial=0;
function fixture(){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Agent behavior API',?,'active')",['agent-behavior-api-'+(++serial)]).lastInsertRowid);ensureCompanyAgentConfig(company);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,1,'owner',1)",[company]);
 const context={user:{id:1,role:'admin',companyRole:'owner',companyId:company,isMaster:true}},api=(method,path,body={})=>routeApi({method},null,new URL('http://fixture'+path),body,context);
 return {company,context,api};
}
const config=company=>get('SELECT * FROM company_agent_config WHERE company_id=?',[company]);
const behavior=company=>get('SELECT value FROM settings WHERE key=?',['agent-behavior:'+company]);
const marker=(company,conversation)=>get('SELECT value FROM settings WHERE key=?',[`agent-human-pause:${company}:${conversation}`]);
function conversation(scope,mode='autopilot'){
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(?,'Synthetic human takeover',?,'lead')",[scope.company,'agent-behavior-person-'+(++serial)]).lastInsertRowid);
 return Number(run('INSERT INTO conversations(contact_id,mode) VALUES(?,?)',[contact,mode]).lastInsertRowid);
}
const humanInput=(scope,id)=>({companyId:scope.company,conversationId:id,userId:1,senderAvatar:null,content:'Resposta humana sintética.',reply:null});
const accepted=()=>({id:'wamid.behavior-api-'+(++serial),status:'sent',simulated:true});

test('the real config API exposes structured defaults and persists partial behavior only inside its own organization',async()=>{
 const a=fixture(),b=fixture(),initial=await a.api('GET','/api/agent/config');
 assert.equal(initial.behavior.version,1);assert.equal(initial.behavior.tone,'welcoming');assert.equal(initial.behavior.human_intervention.auto_pause,true);assert.equal(initial.behavior.audio,'off');
 const saved=await a.api('PUT','/api/agent/config',{name:'Agente consultivo A',behavior:{tone:'consultative',grouping_seconds:4,response_time:{mode:'fixed',fixed_seconds:9}}});
 assert.equal(saved.name,'Agente consultivo A');assert.equal(saved.behavior.tone,'consultative');assert.equal(saved.behavior.grouping_seconds,4);assert.equal(saved.behavior.response_time.fixed_seconds,9);assert.equal(saved.behavior.questions,'one');
 assert.equal((await a.api('GET','/api/agent/config')).behavior.tone,'consultative');assert.equal((await b.api('GET','/api/agent/config')).behavior.tone,'welcoming');assert.equal(behavior(b.company),undefined);
 await b.api('PUT','/api/agent/config',{behavior:{tone:'relaxed',emojis:'frequent'}});assert.equal((await a.api('GET','/api/agent/config')).behavior.tone,'consultative');
});

test('an invalid mixed behavior/name save commits neither configuration nor behavior settings',async()=>{
 const f=fixture();await f.api('PUT','/api/agent/config',{behavior:{tone:'formal'}});const before=config(f.company),beforeBehavior=behavior(f.company),changes=get('SELECT total_changes() AS n').n;
 for(const invalid of [{grouping_seconds:-1},{tone:'undefined-tone'},{response_time:{mode:'variable',min_seconds:20,max_seconds:2}},{human_intervention:{pause_minutes:10081}},{operating_hours:{intervals:[{start:'18:00',end:'09:00'}]}}]){
  await assert.rejects(()=>f.api('PUT','/api/agent/config',{name:'Must not commit',behavior:invalid}),error=>error.statusCode===400);
  assert.deepEqual(config(f.company),before);assert.deepEqual(behavior(f.company),beforeBehavior);
 }
 assert.equal(get('SELECT total_changes() AS n').n,changes,'Rejected validation never writes a preliminary name or settings record');
});

test('a rejected first activation never creates a preliminary legacy row for a fresh organization',async()=>{
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Fresh behavior config',?,'active')",['fresh-behavior-'+(++serial)]).lastInsertRowid),context={user:{id:1,role:'admin',companyRole:'owner',companyId:company,isMaster:true}};
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,1,'owner',1)",[company]);
 assert.equal(config(company),undefined);const changes=get('SELECT total_changes() AS n').n;
 await assert.rejects(()=>routeApi({method:'PUT'},null,new URL('http://fixture/api/agent/config'),{enabled:true,name:'',behavior:{tone:'formal'}},context),error=>error.statusCode===400);
 assert.equal(config(company),undefined);assert.equal(behavior(company),undefined);assert.equal(get('SELECT total_changes() AS n').n,changes);
});

test('partial behavior edits preserve hidden legacy settings until explicit activation repairs disabled autonomy',async()=>{
 const f=fixture(),followups=JSON.stringify({enabled:true,delays_hours:[12,48],max_attempts:4}),handoffs=JSON.stringify(['pedido_humano','reclamacao']),hours=JSON.stringify({timezone:'America/Sao_Paulo',weekdays:[1,3],start:'10:00',end:'16:00'});
 run('UPDATE company_agent_config SET enabled=0,autonomy_level=0,confidence_threshold=.63,max_tool_steps=3,followup_rules=?,handoff_rules=?,business_hours=? WHERE company_id=?',[followups,handoffs,hours,f.company]);
 await f.api('PUT','/api/agent/config',{name:'Configured while disabled',behavior:{tone:'formal',humanization:'objective',message_length:'short'}});
 const saved=config(f.company);for(const [key,value]of Object.entries({enabled:0,autonomy_level:0,confidence_threshold:.63,max_tool_steps:3,followup_rules:followups,handoff_rules:handoffs,business_hours:hours}))assert.equal(saved[key],value,key);
 const activated=await f.api('PUT','/api/agent/config',{enabled:true});assert.equal(activated.enabled,1);assert.equal(activated.autonomy_level,2);assert.equal(activated.behavior.tone,'formal');assert.equal(config(f.company).confidence_threshold,.63);assert.equal(config(f.company).followup_rules,followups);
 await f.api('PUT','/api/agent/config',{enabled:false});assert.equal(config(f.company).enabled,0);assert.equal(config(f.company).autonomy_level,2);
});

test('accepted human text and attachments persist the previous agent mode before switching to human',async()=>{
 const f=fixture();await f.api('PUT','/api/agent/config',{behavior:{human_intervention:{auto_pause:true,pause_minutes:7,reactivation:'after_pause'}}});
 for(const [kind,mode]of [['text','autopilot'],['attachment','copilot']]){
  const id=conversation(f,mode),input=humanInput(f,id),before=Date.now();let result;
  if(kind==='text')result=finishConversationTextDelivery(input,accepted());
  else result=finishConversationAttachmentDelivery({...input,media:{type:'document',mime:'application/pdf',filename:'synthetic.pdf',caption:'Anexo humano',base64:Buffer.from('%PDF-1.4 synthetic fixture').toString('base64')}},accepted());
  assert.equal(result.status,'sent');assert.equal(get('SELECT mode FROM conversations WHERE id=?',[id]).mode,'human');assert.equal(result.message.sender_type,'human');
  const saved=JSON.parse(marker(f.company,id).value);assert.equal(saved.previous_mode,mode);assert.equal(Date.parse(saved.until)-Date.parse(saved.started_at),7*60000);assert.ok(Date.parse(saved.started_at)>=before);assert.equal(get('SELECT COUNT(*) AS n FROM messages WHERE conversation_id=?',[id]).n,1);
 }
});

test('explicit mode PATCH saves takeover before overwrite and resuming autopilot/copilot clears only that conversation marker',async()=>{
 const f=fixture(),foreign=fixture();await f.api('PUT','/api/agent/config',{behavior:{human_intervention:{auto_pause:true,pause_minutes:5,reactivation:'manual'}}});
 const id=conversation(f,'autopilot'),other=conversation(f,'copilot');await f.api('PATCH',`/api/conversations/${other}`,{mode:'human'});const otherMarker=marker(f.company,other);
 await f.api('PATCH',`/api/conversations/${id}`,{mode:'human'});assert.equal(get('SELECT mode FROM conversations WHERE id=?',[id]).mode,'human');assert.equal(JSON.parse(marker(f.company,id).value).previous_mode,'autopilot');
 await f.api('PATCH',`/api/conversations/${id}`,{mode:'copilot'});assert.equal(get('SELECT mode FROM conversations WHERE id=?',[id]).mode,'copilot');assert.equal(marker(f.company,id),undefined);assert.deepEqual(marker(f.company,other),otherMarker);
 await f.api('PATCH',`/api/conversations/${id}`,{mode:'human'});assert.equal(JSON.parse(marker(f.company,id).value).previous_mode,'copilot');await f.api('PATCH',`/api/conversations/${id}`,{mode:'autopilot'});assert.equal(marker(f.company,id),undefined);
 await assert.rejects(()=>foreign.api('PATCH',`/api/conversations/${other}`,{mode:'human'}),error=>error.statusCode===404);assert.deepEqual(marker(f.company,other),otherMarker);assert.equal(marker(foreign.company,other),undefined);
});

test('disabled automatic pause leaves accepted human sends in the selected mode while explicit human takeover still pauses',async()=>{
 const f=fixture();await f.api('PUT','/api/agent/config',{behavior:{human_intervention:{auto_pause:false,pause_minutes:2,reactivation:'manual'}}});const id=conversation(f,'copilot');
 finishConversationTextDelivery(humanInput(f,id),accepted());assert.equal(get('SELECT mode FROM conversations WHERE id=?',[id]).mode,'copilot');assert.equal(marker(f.company,id),undefined);
 finishConversationAttachmentDelivery({...humanInput(f,id),media:{type:'document',mime:'application/pdf',filename:'synthetic.pdf',caption:'Synthetic',base64:Buffer.from('%PDF fixture').toString('base64')}},accepted());assert.equal(get('SELECT mode FROM conversations WHERE id=?',[id]).mode,'copilot');assert.equal(marker(f.company,id),undefined);
 await f.api('PATCH',`/api/conversations/${id}`,{mode:'human'});assert.equal(get('SELECT mode FROM conversations WHERE id=?',[id]).mode,'human');assert.equal(JSON.parse(marker(f.company,id).value).previous_mode,'copilot');
});
