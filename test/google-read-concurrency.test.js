import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const root=mkdtempSync(join(tmpdir(),'atenva-google-read-'));
Object.assign(process.env,{DATABASE_PATH:join(root,'fixture.sqlite'),VERCEL:'1',SESSION_SECRET:'synthetic-google-queue-session-key',
  GOOGLE_CLIENT_ID:'synthetic-client',GOOGLE_CLIENT_SECRET:'synthetic-secret',GOOGLE_REDIRECT_URI:'https://fixture.invalid/callback',
  ADMIN_EMAIL:'google-queue@example.test',ADMIN_PASSWORD_B64:Buffer.from('Synthetic!Password123').toString('base64')});
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const originalFetch=globalThis.fetch;
const {db,get,closeDatabase}=await import('../src/db.js');
const {googleAuthorizationUrl,completeGoogleAuthorization,prepareGoogleRead,executeGoogleRead,finishGoogleRead,googleCalendarView,googleStatus}=await import('../src/google-calendar.js');
const {default:handler}=await import('../server.js');
const server=createServer(handler);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
let gate=null,entered=null,tokenCalls=0,tokenLifetime=10;
const reply=data=>Response.json(data);
globalThis.fetch=async(url,options={})=>{
  const address=String(url);
  if(address.startsWith(base))return originalFetch(url,options);
  assert.ok(address.startsWith('https://oauth2.googleapis.com/')||address.startsWith('https://www.googleapis.com/'));
  if(address.includes('/token')){tokenCalls++;return reply({access_token:'synthetic-access-'+tokenCalls,refresh_token:'synthetic-refresh',expires_in:tokenLifetime,scope:'openid https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly'});}
  entered?.();if(gate)await gate;
  if(address.includes('/calendarList'))return reply({items:[{id:'work',summary:'Work',selected:true,accessRole:'owner'}]});
  if(address.includes('/colors'))return reply({event:{}});
  return reply({items:[]});
};
const companySlug=get('SELECT slug FROM company_profiles WHERE id=1').slug;
const login=await originalFetch(base+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:process.env.ADMIN_EMAIL,password:'Synthetic!Password123',company_slug:companySlug})});
assert.equal(login.status,200);
const session=await login.json();const cookie=login.headers.getSetCookie()[0].split(';')[0];
assert.equal(session.user.companyId,1);assert.equal(session.user.companySlug,companySlug);
const headers={cookie,'x-atenva-company':session.user.companySlug};
const oauthState=new URL(googleAuthorizationUrl(session.user)).searchParams.get('state');
await completeGoogleAuthorization({code:'synthetic',state:oauthState,user:session.user});
tokenLifetime=3600;tokenCalls=0;
after(async()=>{globalThis.fetch=originalFetch;server.closeAllConnections();await new Promise(resolve=>server.close(resolve));closeDatabase();rmSync(root,{recursive:true,force:true});});

test('slow Google reads release the CRM queue and persist one shared token refresh',async()=>{
  let release,notify;gate=new Promise(resolve=>{release=resolve;});const started=new Promise(resolve=>{notify=resolve;});entered=notify;
  const reading=originalFetch(base+'/api/integrations/google/view?start=2026-11-01&end=2026-11-08',{headers});
  try {
    await started;
    const contacts=await Promise.race([originalFetch(base+'/api/contacts',{headers}),new Promise((_,reject)=>setTimeout(()=>reject(new Error('Google blocked the CRM queue')),3000))]);
    assert.equal(contacts.status,200);await contacts.arrayBuffer();
  }finally{gate=null;entered=null;release();}
  const response=await reading;assert.equal(response.status,200);assert.ok((await response.json()).status.connected);
  assert.equal(tokenCalls,1,'parallel calendar/color reads must share token refresh');
  assert.equal(googleStatus(session.user.companyId).connected,true);
  assert.ok(prepareGoogleRead(session.user.companyId).value.expires_at>Date.now()+300000,'refreshed token must be committed to the database');
});

test('detached Google reads use copied state and cannot access another company',async()=>{
  const prepared=prepareGoogleRead(session.user.companyId);const prepare=db.prepare;
  const prototype=Object.getPrototypeOf(db.prepare('SELECT 1'));
  const originalMethods=Object.fromEntries(['get','all','run'].map(name=>[name,prototype[name]]));
  for(const name of Object.keys(originalMethods))prototype[name]=()=>{throw new Error('Compiled SQLite statement used outside the database queue');};
  db.prepare=()=>{throw new Error('SQLite used outside the database queue');};
  try {
    const result=await executeGoogleRead(prepared,()=>googleCalendarView(session.user.companyId,'2026-11-01','2026-11-08'));
    assert.equal(result.calendars[0].id,'work');
    await assert.rejects(executeGoogleRead(prepared,async()=>googleStatus(999)),error=>error.statusCode===403);
  }finally{db.prepare=prepare;for(const [name,method] of Object.entries(originalMethods))prototype[name]=method;}
  finishGoogleRead(prepared);
});

test('disconnecting Google during a slow read cannot resurrect credentials or return old account data',async()=>{
  let release,notify;gate=new Promise(resolve=>{release=resolve;});const started=new Promise(resolve=>{notify=resolve;});entered=notify;
  const reading=originalFetch(base+'/api/integrations/google/view?start=2026-11-01&end=2026-11-08',{headers});
  try {
    await started;
    const disconnected=await originalFetch(base+'/api/integrations/google/disconnect',{method:'POST',headers:{...headers,'x-csrf-token':session.csrfToken,'content-type':'application/json'},body:'{}'});
    assert.equal(disconnected.status,200);await disconnected.arrayBuffer();
  }finally{gate=null;entered=null;release();}
  const response=await reading;assert.equal(response.status,409);await response.arrayBuffer();
  assert.equal(googleStatus(session.user.companyId).connected,false);
  assert.equal(get('SELECT value FROM settings WHERE key=?',[`integration:google-calendar:${session.user.companyId}`]),undefined);
});

test('avisos da agenda não seguram a fila de contatos enquanto o Google está lento',async()=>{
 // Restore an active connection if an earlier test disconnected it.
 const state=new URL(googleAuthorizationUrl(session.user)).searchParams.get('state');await completeGoogleAuthorization({code:'notice-connection',state,user:session.user});
 let release,notify;gate=new Promise(resolve=>{release=resolve;});const started=new Promise(resolve=>{notify=resolve;});entered=notify;
 const reading=originalFetch(base+'/api/notifications/agenda',{headers});
 try{await started;const response=await Promise.race([originalFetch(base+'/api/contacts',{headers}),new Promise((_,reject)=>setTimeout(()=>reject(Error('Agenda bloqueou outras áreas.')),3000))]);assert.equal(response.status,200);await response.arrayBuffer();const saving=await Promise.race([originalFetch(base+'/api/user/preferences/sidebar-order',{method:'PUT',headers:{...headers,'content-type':'application/json','x-csrf-token':session.csrfToken},body:JSON.stringify({order:{main:[],intelligence:[]}})}),new Promise((_,reject)=>setTimeout(()=>reject(Error('Agenda bloqueou a gravação de preferências.')),3000))]);assert.equal(saving.status,200);await saving.arrayBuffer();}finally{gate=null;entered=null;release();}
 const result=await reading;assert.equal(result.status,200);assert.ok(Array.isArray((await result.json()).items));
});
