import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';

const directory=mkdtempSync(join(tmpdir(),'workspace-bootstrap-'));
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY'])delete process.env[key];
Object.assign(process.env,{DATABASE_PATH:join(directory,'db'),NODE_ENV:'test',VERCEL:'1',WHATSAPP_SIMULATE:'true'});
const originalFetch=globalThis.fetch;let fetches=0;
globalThis.fetch=async()=>{fetches++;throw Error('Providers are forbidden in workspace bootstrap');};
const {db,run,get,closeDatabase}=await import('../src/db.js');
const prepare=db.prepare;let mutations=[],fault=false;
db.prepare=function(sql){const statement=prepare.call(this,sql);return new Proxy(statement,{get(target,key){const value=Reflect.get(target,key,target);return typeof value==='function'?function(...args){if(fault&&sql==='SELECT * FROM company_agent_config WHERE company_id=?')throw Object.assign(Error('Fixture config unavailable'),{statusCode:503});if(['run','get','all'].includes(key)&&/^\s*(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(sql))mutations.push(sql);return value.apply(target,args);}:value;}});};
const {seed}=await import('../src/seed.js');seed();
const {ensureCompanyAgentConfig}=await import('../src/agent.js');
const {routeApi}=await import('../src/api.js');
const {default:handler}=await import('../server.js');
const paths=['/api/companies','/api/agent/config','/api/user/preferences/sidebar-order','/api/notifications/summary'];
function company(name,slug){return Number(run("INSERT INTO company_profiles(name,slug,status) VALUES (?,?,'active')",[name,slug]).lastInsertRowid);}
function actor(companyId,slug,email,role='agent'){
 const id=Number(run('INSERT INTO users(name,email,role,is_active,is_master,active_company_id) VALUES (?,?,?,1,0,?)',[email.split('@')[0],email,role,companyId]).lastInsertRowid);
 run('INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (?,?,?,1)',[companyId,id,role==='admin'?'owner':role]);
 return {user:{id,email,role,companyId,companySlug:slug,companyRole:role==='admin'?'owner':role,isMaster:false}};
}
const own=company('Bootstrap Own','bootstrap-own'),foreign=company('Foreign Company Sentinel','bootstrap-foreign'),privateId=company('Private Company Sentinel','padock-camiseteria');
const admin=actor(own,'bootstrap-own','admin@bootstrap.test','admin'),manager=actor(own,'bootstrap-own','manager@bootstrap.test','manager'),agent=actor(own,'bootstrap-own','agent@bootstrap.test'),other=actor(foreign,'bootstrap-foreign','other@bootstrap.test','manager'),privateOwner=actor(privateId,'padock-camiseteria','daniel10fernandess@gmail.com','admin');
for(const id of [own,foreign,privateId])ensureCompanyAgentConfig(id);
run("UPDATE company_agent_config SET name='Own Agent Sentinel' WHERE company_id=?",[own]);
run("UPDATE company_agent_config SET name='Foreign Agent Sentinel' WHERE company_id=?",[foreign]);
const contact=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES (?,'Own Contact','+5511999901111')",[own]).lastInsertRowid);
const conversation=Number(run('INSERT INTO conversations(contact_id,unread_count) VALUES (?,2)',[contact]).lastInsertRowid);
run("INSERT INTO tasks(company_id,title,due_at,status,created_by) VALUES (?,'Own task','2000-01-01T00:00:00Z','pending','human')",[own]);
run("INSERT INTO tasks(company_id,title,due_at,status,created_by) VALUES (?,'Foreign task sentinel','2000-01-01T00:00:00Z','pending','human')",[foreign]);
run('INSERT INTO settings(key,value) VALUES(?,?)',[`inbox:${own}:${admin.user.id}:${conversation}`,JSON.stringify({archived:true})]);
run('INSERT INTO settings(key,value) VALUES(?,?)',[`user-sidebar-order:${admin.user.id}`,JSON.stringify({main:['tasks','overview'],intelligence:['knowledge','agent']})]);
run('INSERT INTO settings(key,value) VALUES(?,?)',[`user-sidebar-order:${agent.user.id}`,JSON.stringify({main:['contacts','inbox'],intelligence:['agent','knowledge']})]);
const request={method:'GET',headers:{host:'workspace.test','x-forwarded-proto':'https'}},api=(path,context=admin,body={})=>routeApi(request,null,new URL('https://workspace.test'+path),body,context);
const slot=(response,path)=>response.reads.find(item=>item.path===path);
after(()=>{globalThis.fetch=originalFetch;db.prepare=prepare;closeDatabase();rmSync(directory,{recursive:true,force:true});});

test('fixed workspace read slots equal the standalone endpoints and use no writes or provider requests',async()=>{
 const expected=await Promise.all(paths.map(path=>api(path)));
 const before=get('SELECT total_changes() n').n;mutations=[];
 db.exec('PRAGMA query_only=ON');let result;
 try{result=await api('/api/workspace/bootstrap');}finally{db.exec('PRAGMA query_only=OFF');}
 assert.deepEqual(Object.keys(result).sort(),['company_id','reads','schema','user_id']);
 assert.equal(result.schema,1);assert.equal(result.company_id,own);assert.equal(result.user_id,admin.user.id);
 assert.deepEqual(result.reads.map(item=>item.path),paths);
 assert.deepEqual(result.reads,paths.map((path,index)=>({path,status:200,data:expected[index]})));
 assert.equal(get('SELECT total_changes() n').n,before);assert.deepEqual(mutations,[]);assert.equal(fetches,0);
});
test('tenant memberships, user preferences and notifications keep the standalone scope',async()=>{
 const a=await api('/api/workspace/bootstrap',admin),b=await api('/api/workspace/bootstrap',agent),c=await api('/api/workspace/bootstrap',other);
 assert.deepEqual(slot(a,'/api/companies').data.map(item=>item.id),[own]);assert.deepEqual(slot(c,'/api/companies').data.map(item=>item.id),[foreign]);
 assert.equal(slot(a,'/api/agent/config').data.name,'Own Agent Sentinel');assert.equal(slot(c,'/api/agent/config').data.name,'Foreign Agent Sentinel');
 assert.equal(slot(b,'/api/agent/config').status,403);assert.equal(Object.hasOwn(slot(b,'/api/agent/config'),'data'),false);assert.doesNotMatch(JSON.stringify(b),/Own Agent Sentinel|Foreign Agent Sentinel/);
 assert.equal(slot(a,'/api/user/preferences/sidebar-order').data.order.main[0],'tasks');assert.equal(slot(b,'/api/user/preferences/sidebar-order').data.order.main[0],'contacts');
 assert.equal(slot(a,'/api/notifications/summary').data.inbox.total,0);assert.equal(slot(b,'/api/notifications/summary').data.inbox.total,1);
 assert.equal(slot(a,'/api/notifications/summary').data.agenda.items[0].title,'Own task');
 assert.doesNotMatch(JSON.stringify(a),/Foreign Company Sentinel|Foreign Agent Sentinel|Foreign task sentinel|Private Company Sentinel/);
 assert.equal(c.company_id,foreign);assert.equal(c.user_id,other.user.id);assert.equal(fetches,0);
});
test('batch preserves private workspace guards and each role receives only its standalone reads',async()=>{
 const denied={user:{...admin.user,companyId:privateId,companySlug:'padock-camiseteria',isMaster:true}};
 await assert.rejects(()=>api('/api/workspace/bootstrap',denied),error=>error.statusCode===403);
 const allowed=await api('/api/workspace/bootstrap',privateOwner);assert.equal(allowed.company_id,privateId);assert.ok(allowed.reads.every(item=>item.status===200));
 for(const context of [agent,manager,admin,{user:{...admin.user,isMaster:true}}]){
  const result=await api('/api/workspace/bootstrap',context);
  for(const path of paths){if(context===agent&&path==='/api/agent/config'){assert.equal(slot(result,path).status,403);assert.equal(Object.hasOwn(slot(result,path),'data'),false);await assert.rejects(()=>api(path,context),{statusCode:403});}else{assert.equal(slot(result,path).status,200);assert.deepEqual(slot(result,path).data,await api(path,context));}}
 }
 assert.doesNotMatch(JSON.stringify(await api('/api/workspace/bootstrap',{user:{...admin.user,isMaster:true}})),/Private Company Sentinel/);
});
test('one failing read is isolated and arbitrary requested paths or forged identities cannot expand the four slots',async()=>{
 fault=true;let result;
 try{result=await api('/api/workspace/bootstrap?paths=/api/platform/users&company_id='+foreign,admin,{user_id:other.user.id,company_id:foreign,paths:['/api/meta/sync']});}finally{fault=false;}
 assert.equal(result.company_id,own);assert.equal(result.user_id,admin.user.id);assert.equal(result.reads.length,4);
 assert.deepEqual(slot(result,'/api/agent/config'),{path:'/api/agent/config',status:503,error:'Fixture config unavailable'});
 assert.ok(result.reads.filter(item=>item.path!=='/api/agent/config').every(item=>item.status===200));assert.equal(fetches,0);
 assert.ok((await api('/api/workspace/bootstrap')).reads.every(item=>item.status===200));
});
test('legacy missing agent config retains standalone lazy initialization and defaults',async()=>{
 const id=company('Legacy Bootstrap','legacy-bootstrap'),context=actor(id,'legacy-bootstrap','legacy@bootstrap.test','admin');
 assert.equal(get('SELECT company_id FROM company_agent_config WHERE company_id=?',[id]),undefined);
 mutations=[];const result=await api('/api/workspace/bootstrap',context),config=slot(result,'/api/agent/config');
 assert.equal(config.status,200);assert.equal(config.data.company_id,id);assert.equal(config.data.company_name,'Legacy Bootstrap');
 assert.deepEqual(config.data,await api('/api/agent/config',context));assert.equal(mutations.filter(sql=>/INSERT OR IGNORE INTO company_agent_config/i.test(sql)).length,1);
 mutations=[];await api('/api/workspace/bootstrap',context);assert.deepEqual(mutations,[]);assert.equal(fetches,0);
});
test('missing authentication is refused by both the API function and real HTTP handler',async()=>{
 await assert.rejects(()=>api('/api/workspace/bootstrap',null),error=>error.statusCode===401);
 const req=Readable.from([]);Object.assign(req,{method:'GET',url:'/api/workspace/bootstrap',headers:{host:'workspace.test'},socket:{remoteAddress:'bootstrap-fixture'}});
 let status,body,sent=false;const response={get headersSent(){return sent;},writeHead(value){status=value;sent=true;},end(value){body=JSON.parse(value);}};
 await handler(req,response);assert.equal(status,401);assert.equal(body.reads,undefined);assert.equal(fetches,0);
});
