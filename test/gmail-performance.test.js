import test,{after} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {createCipheriv,createHash,randomBytes} from 'node:crypto';
const dir=mkdtempSync(join(tmpdir(),'atenva-gmail-performance-'));Object.assign(process.env,{DATABASE_PATH:join(dir,'test.db'),SESSION_SECRET:'fixture-gmail-performance',INTEGRATION_ENCRYPTION_KEY:'fixture-gmail-cache-key'});for(const name of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[name];
const {db,run}=await import('../src/db.js');const {gmailInbox,markGmailRead}=await import('../src/google-calendar.js');const {routeApi}=await import('../src/api.js');
run("INSERT OR IGNORE INTO company_profiles(id,name,slug) VALUES (2,'Second fixture','second-fixture')");
function authorize(id,revoked=false){const data={access_token:'access-'+id,refresh_token:'refresh-'+id,email:'tenant-'+id+'@fixture.test',expires_at:Date.now()+3600000,connected_at:'2026-11-01',scope:'https://www.googleapis.com/auth/gmail.modify https://www.googleapis.com/auth/calendar.calendarlist.readonly',revoked_at:revoked?'2026-11-10':null};const iv=randomBytes(12),key=createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY).digest(),cipher=createCipheriv('aes-256-gcm',key,iv),bytes=Buffer.concat([cipher.update(JSON.stringify(data)),cipher.final()]);const encrypted=['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),bytes.toString('base64url')].join('.');run('INSERT INTO settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[`integration:google-calendar:${id}`,encrypted]);}
authorize(1);authorize(2);const originalFetch=globalThis.fetch;let listCalls=0,metadataCalls=0,active=0,peak=0,unauthorized=false;const read=new Set();
globalThis.fetch=async(address,options={})=>{const url=new URL(String(address));assert.equal(url.host,'gmail.googleapis.com');if(unauthorized)return Response.json({error:{message:'expired fixture token'}},{status:401});const id=options.headers.Authorization.slice(-1);if(url.pathname.endsWith('/modify')){read.add(url.pathname.split('/').at(-2));return Response.json({});}if(url.pathname.endsWith('/messages')){listCalls++;return Response.json({messages:Array.from({length:30},(_,i)=>({id:'m'+i})),resultSizeEstimate:90});}metadataCalls++;active++;peak=Math.max(peak,active);await new Promise(resolve=>setTimeout(resolve,3));active--;const messageId=url.pathname.split('/').at(-1);return Response.json({id:messageId,labelIds:read.has(messageId)?[]:['UNREAD'],snippet:'Fixture',payload:{headers:[{name:'From',value:`tenant-${id}@fixture.test`},{name:'Subject',value:messageId}]}});};
test('Gmail fetches one shared page with bounded parallel metadata, then reuses recent reads',async()=>{const [a,b]=await Promise.all([gmailInbox(1),gmailInbox(1)]);assert.equal(a.messages.length,30);assert.equal(a,b);assert.equal(listCalls,1);assert.equal(metadataCalls,30);assert.equal(peak,6);await gmailInbox(1);assert.equal(listCalls,1);await gmailInbox(1,{folder:'spam'});assert.equal(listCalls,2);assert.equal(metadataCalls,30);});
test('refresh and read updates invalidate relevant caches while keeping other metadata reusable',async()=>{const count=metadataCalls;await markGmailRead(1,'m0');const fresh=await gmailInbox(1);assert.equal(fresh.messages[0].unread,false);assert.equal(metadataCalls,count+1);await gmailInbox(1,{force:true});assert.equal(metadataCalls,count+31);});
test('cached mail never crosses tenant or revoked account boundaries',async()=>{const b=await gmailInbox(2);assert.equal(b.messages[0].from,'tenant-2@fixture.test');authorize(1,true);await assert.rejects(()=>gmailInbox(1),e=>e.statusCode===401);});
test('integration summaries read only local tenant status with no provider calls or tokens',async()=>{const before=listCalls+metadataCalls;const result=await routeApi({method:'GET',headers:{host:'fixture.test'}},null,new URL('https://fixture.test/api/integrations/status'),{},{user:{id:20,companyId:2,isMaster:false}});assert.equal(result.google.email,'tenant-2@fixture.test');assert.equal(result.google.connected,true);assert.equal(before,listCalls+metadataCalls);assert.ok(!JSON.stringify(result).includes('refresh-2'));assert.ok(!JSON.stringify(result).includes('access-2'));assert.ok(result.meta);assert.ok(result.google_ads);});
test('a Google 401 invalidates previously cached mail until reconnection',async()=>{unauthorized=true;await assert.rejects(()=>gmailInbox(2,{force:true}),e=>e.statusCode===401);unauthorized=false;await assert.rejects(()=>gmailInbox(2),e=>e.statusCode===401);});
test('Gmail requests only list and preview fields and preserves the page when an ID has been removed', async () => {
  authorize(2);
  const fetch = globalThis.fetch;
  const metadata = [];
  globalThis.fetch = async (address, options) => {
    const url = new URL(String(address));
    assert.equal(url.searchParams.get('pageToken'), url.pathname.endsWith('/messages') ? 'page-in' : null);
    if (url.pathname.endsWith('/messages')) {
      assert.equal(url.searchParams.get('fields'), 'messages/id,nextPageToken,resultSizeEstimate');
      return Response.json({ messages: [{ id: 'present-a' }, { id: 'removed' }, { id: 'present-b' }], nextPageToken: 'page-out', resultSizeEstimate: 5 });
    }
    const id = url.pathname.split('/').at(-1);
    metadata.push(id);
    assert.equal(url.searchParams.get('format'), 'metadata');
    assert.equal(url.searchParams.get('fields'), 'id,threadId,labelIds,snippet,internalDate,payload(headers)');
    assert.deepEqual(url.searchParams.getAll('metadataHeaders'), ['From', 'To', 'Subject', 'Date', 'Message-ID', 'Reply-To']);
    if (id === 'removed') return Response.json({ error: { message: 'Not found' } }, { status: 404 });
    return Response.json({ id, threadId: 'thread', snippet: 'Preview', labelIds: ['UNREAD'], payload: { headers: [{ name: 'Subject', value: id }] } });
  };
  try {
    const page = await gmailInbox(2, { pageToken: 'page-in', force: true });
    assert.deepEqual(metadata.sort(), ['present-a', 'present-b', 'removed']);
    assert.deepEqual(page.messages.map(message => [message.id, message.snippet, message.thread_id, message.unread]), [
      ['present-a', 'Preview', 'thread', true], ['present-b', 'Preview', 'thread', true]
    ]);
    assert.equal(page.next_page_token, 'page-out');
    assert.equal(page.result_size, 5);
  } finally {
    globalThis.fetch = fetch;
  }
});

after(()=>{globalThis.fetch=originalFetch;db.close();rmSync(dir,{recursive:true,force:true});});
