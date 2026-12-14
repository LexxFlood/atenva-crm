import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createCipheriv,createHash,createHmac,randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const directory=mkdtempSync(join(tmpdir(),'atenva-distribution-http-'));
for(const key of Object.keys(process.env))if(/^(ORACLE_|SUPABASE_|META_|WHATSAPP_|AI_)/.test(key))delete process.env[key];
Object.assign(process.env,{DATABASE_PATH:join(directory,'fixture.sqlite'),NODE_ENV:'test',VERCEL:'1',SESSION_SECRET:'synthetic-distribution-session',INTEGRATION_ENCRYPTION_KEY:'synthetic-distribution-encryption',ADMIN_EMAIL:'primary@distribution-http.test',ADMIN_PASSWORD:'SyntheticDistribution!2026',PLATFORM_PRIMARY_ADMIN_EMAIL:'primary@distribution-http.test',BOOTSTRAP_MASTER_EMAILS:'',ATENVA_SNAPSHOT_PROVIDER:'',SNAPSHOT_SYNC_KEY:'',WHATSAPP_SIMULATE:'true',TRUST_PROXY:'true'});
const nativeFetch=globalThis.fetch;let externalCalls=0;
globalThis.fetch=async()=>{externalCalls++;throw Error('Real external services are forbidden in this distribution fixture');};
const {run,get,all,ensureCompanyPipelines,closeDatabase}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {hashPassword,login}=await import('../src/auth.js');
const {ensureCompanyAgentConfig}=await import('../src/agent.js');
const {default:handler}=await import('../server.js');
const pending=new Set(),server=createServer((request,response)=>{const task=Promise.resolve(handler(request,response));pending.add(task);task.finally(()=>pending.delete(task)).catch(()=>{});});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;let serial=0,requestId=0;
function person(company,role,name){const email=`person-${++serial}@distribution-http.test`,id=Number(run('INSERT INTO users(name,email,password_hash,role,is_active,active_company_id) VALUES(?,?,?,?,1,?)',[name,email,hashPassword('SyntheticDistribution!2026'),role,company.id]).lastInsertRowid);run('INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,?,1)',[company.id,id,role]);return{id,email,name};}
function fixture(){
 const number=++serial,company={id:Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",[`HTTP distribution ${number}`,`distribution-http-${number}`]).lastInsertRowid),slug:`distribution-http-${number}`};ensureCompanyPipelines(company.id);ensureCompanyAgentConfig(company.id);run('UPDATE company_agent_config SET enabled=0,autonomy_level=0 WHERE company_id=?',[company.id]);
 const owner=person(company,'admin','Administrator'),a=person(company,'agent','Alice'),b=person(company,'agent','Bruno'),phones=[String(85100000+number*2),String(85100001+number*2)],waba=String(86100000+number),secret=`synthetic-app-secret-${number}`;
 const numbers=phones.map(phoneNumberId=>({phoneNumberId,businessAccountId:waba,accessToken:'synthetic-provider-token',appSecret:secret})),value={...numbers[0],numbers},iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY).digest(),iv),encrypted=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);
 run('INSERT INTO settings(key,value) VALUES(?,?)',[`integration:meta-whatsapp:${company.id}`,['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),encrypted.toString('base64url')].join('.')]);
 const auth=login({email:owner.email,password:'SyntheticDistribution!2026',companySlug:company.slug});return{...company,owner,a,b,phones,waba,secret,auth};
}
async function request(scope,path,{method='GET',body,signed=false,signature}={}){
 const text=body===undefined?undefined:JSON.stringify(body),response=await nativeFetch(base+path,{method,headers:{origin:base,'content-type':'application/json','x-forwarded-for':`192.0.2.${++requestId%240+1}`,...(signed?{'x-hub-signature-256':signature||`sha256=${createHmac('sha256',scope.secret).update(text).digest('hex')}`}:{cookie:scope.auth.cookie.split(';')[0],'x-atenva-company':scope.slug,'x-csrf-token':scope.auth.csrfToken})},...(text===undefined?{}:{body:text})});
 const result={status:response.status,data:await response.json()};await Promise.allSettled([...pending]);return result;
}
const configure=(scope,extra={})=>request(scope,'/api/sales-automation',{method:'PUT',body:{distribution_enabled:true,seller_ids:[scope.a.id,scope.b.id],...extra}});
function arrival(scope,{phone,providerId,number=scope.phones[0]}={}){const from=phone||`551191${String(++serial).padStart(7,'0')}`,id=providerId||`distribution-http-${++serial}`;return{from,id,body:{object:'whatsapp_business_account',entry:[{id:scope.waba,changes:[{field:'messages',value:{metadata:{phone_number_id:number},contacts:[{wa_id:from,profile:{name:'HTTP inbound lead'}}],messages:[{id,from,timestamp:String(Math.floor(Date.now()/1000)),type:'text',text:{body:'Olá, gostaria de informações'}}]}}]}]}};}
async function receive(scope,options={}){const event=arrival(scope,options),result=await request(scope,'/api/webhooks/whatsapp',{method:'POST',body:event.body,signed:true});assert.equal(result.status,200,result.data.error);return{...event,result};}
const owners=events=>events.map(event=>({...get('SELECT d.owner_id,c.assigned_to FROM messages m JOIN conversations c ON c.id=m.conversation_id JOIN deals d ON d.contact_id=c.contact_id WHERE m.whatsapp_message_id=? ORDER BY d.id LIMIT 1',[event.id])}));
const cursor=scope=>get('SELECT value FROM settings WHERE key=?',[`sales-round-robin:${scope.id}`])?.value;
after(async()=>{server.closeAllConnections();await Promise.allSettled([...pending]);await new Promise(resolve=>server.close(resolve));globalThis.fetch=nativeFetch;closeDatabase();rmSync(directory,{recursive:true,force:true});assert.equal(externalCalls,0);});

test('signed production webhook HTTP distributes four arrivals A B A B across both numbers, rejecting bad signatures and replay turns',async()=>{
 const scope=fixture(),foreign=fixture();assert.equal((await configure(scope)).status,200);assert.equal((await configure(foreign)).status,200);
 const rejected=arrival(scope),invalid=await request(scope,'/api/webhooks/whatsapp',{method:'POST',body:rejected.body,signed:true,signature:'sha256='+'0'.repeat(64)});assert.equal(invalid.status,401);assert.equal(cursor(scope),undefined);
 const events=[];for(let index=0;index<4;index++)events.push(await receive(scope,{number:scope.phones[index%2]}));
 assert.deepEqual(owners(events),[scope.a.id,scope.b.id,scope.a.id,scope.b.id].map(id=>({owner_id:id,assigned_to:id})));
 const before=cursor(scope);assert.equal((await request(scope,'/api/webhooks/whatsapp',{method:'POST',body:events[0].body,signed:true})).status,200);await receive(scope,{phone:events[0].from});assert.equal(cursor(scope),before);
 assert.equal(get("SELECT COUNT(*) n FROM activities a JOIN contacts ct ON ct.id=a.contact_id WHERE ct.company_id=? AND a.action='lead_distributed'",[scope.id]).n,4);
 const other=await receive(foreign);assert.equal(owners([other])[0].owner_id,foreign.a.id);assert.equal(cursor(scope),before,'An unrelated organization cannot consume the next turn');
});

test('HTTP save, pause and resume preserve the cursor, while simultaneous arrivals each claim one distinct turn',async()=>{
 const scope=fixture();assert.equal((await configure(scope)).status,200);assert.equal(owners([await receive(scope)])[0].owner_id,scope.a.id);
 assert.equal((await configure(scope,{seller_ids:[scope.b.id,scope.a.id]})).status,200);assert.equal(owners([await receive(scope)])[0].owner_id,scope.b.id,'Saving the same selected team does not restart at Alice');
 assert.equal((await configure(scope,{distribution_enabled:false})).status,200);const before=cursor(scope),paused=await receive(scope);assert.deepEqual(owners([paused])[0],{owner_id:null,assigned_to:null});assert.equal(cursor(scope),before);
 assert.equal((await configure(scope)).status,200);const concurrent=await Promise.all(Array.from({length:4},(_,index)=>receive(scope,{number:scope.phones[index%2]})));
 const assigned=owners(concurrent);assert.equal(assigned.filter(row=>row.owner_id===scope.a.id).length,2);assert.equal(assigned.filter(row=>row.owner_id===scope.b.id).length,2);assert.ok(assigned.every(row=>row.owner_id===row.assigned_to));
 const claims=all("SELECT json_extract(a.result,'$.owner_id') owner_id FROM workflow_action_runs a WHERE a.company_id=? AND a.action_key='sales:distribution:created' ORDER BY a.id",[scope.id]);assert.deepEqual(claims.map(row=>row.owner_id),[scope.a.id,scope.b.id,scope.a.id,scope.b.id,scope.a.id,scope.b.id]);assert.deepEqual(owners([paused])[0],{owner_id:null,assigned_to:null},'Pausing never reassigns an older lead after resume');
});
