import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const directory = mkdtempSync(join(tmpdir(),'atenva-content-'));
process.env.DATABASE_PATH = join(directory,'fixture.sqlite');
for (const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL']) delete process.env[key];
const { db, get, run } = await import('../src/db.js');
const { contentApprovalApi, publicContentApproval } = await import('../src/content-approval.js');
const { processApprovedContent } = await import('../src/content-publishing.js');
const root = '/api/content-approval';
const company = name => Number(run("INSERT INTO company_profiles(name,slug,status) VALUES (?,?,'active')",[name,name]).lastInsertRowid);
const admin = { companyId:company('mais-tracao'), role:'admin' };
const other = { companyId:company('approval-other'), role:'admin' };
const agent = { ...admin, role:'agent' };
const media = [{type:'image',url:'https://media.invalid/slide.jpg'}];
const draft = {name:'Campanha teste',pieces:[
  {title:'Post',kind:'post',caption:'Legenda pronta',scheduled_at:'2040-01-01T12:00',media},
  {title:'Story',kind:'story',scheduled_at:'2040-01-01T12:00',media}
]};

test.after(()=>{db.close();rmSync(directory,{recursive:true,force:true});});

test('public decisions persist, cannot cross campaigns, and prevent stale edits',async ()=>{
  let campaign = await contentApprovalApi('POST',root,draft,admin);
  const route = root+'/'+campaign.id;
  for (const user of [other,{...other,isMaster:true}]) {
    await assert.rejects(contentApprovalApi('GET',root,null,user),{statusCode:404});
    await assert.rejects(contentApprovalApi('GET',route,null,user),{statusCode:404});
    await assert.rejects(contentApprovalApi('POST',root,draft,user),{statusCode:404});
  }
  await assert.rejects(contentApprovalApi('PUT',route,campaign,agent),{statusCode:403});
  campaign = await contentApprovalApi('POST',route+'/share',{enabled:true,revision:campaign.revision},admin);
  assert.equal((await contentApprovalApi('GET',route,null,agent)).share_token,undefined);
  assert.equal(publicContentApproval(campaign.share_token).pieces.length,2);
  assert.throws(()=>publicContentApproval(campaign.share_token,{id:'wrong',status:'approved',reviewer:'Cliente',revision:campaign.revision}),{statusCode:404});
  assert.throws(()=>publicContentApproval(campaign.share_token,{id:campaign.pieces[0].id,status:'changes',reviewer:'Cliente',revision:campaign.revision}),{statusCode:400});
  publicContentApproval(campaign.share_token,{id:campaign.pieces[0].id,status:'changes',reviewer:'Cliente',feedback:'Trocar o título',revision:campaign.revision});
  await assert.rejects(contentApprovalApi('PUT',route,campaign,admin),{statusCode:409});
  const updated = await contentApprovalApi('GET',route,null,admin);
  assert.equal(updated.pieces[0].feedback,'Trocar o título');
  assert.equal(updated.pieces[0].reviewer,'Cliente');
  assert.equal(publicContentApproval(updated.share_token).pieces[0].reviewer,undefined);
  run('UPDATE content_campaigns SET company_id=? WHERE id=?',[other.companyId,campaign.id]);
  assert.throws(()=>publicContentApproval(updated.share_token),{statusCode:404});
  assert.throws(()=>publicContentApproval(updated.share_token,{id:campaign.pieces[0].id,status:'approved',reviewer:'Cliente',revision:updated.revision}),{statusCode:404});
  run('UPDATE content_campaigns SET company_id=? WHERE id=?',[admin.companyId,campaign.id]);
  await contentApprovalApi('POST',route+'/share',{enabled:false,revision:updated.revision},admin);
  assert.throws(()=>publicContentApproval(updated.share_token),{statusCode:404});
});

test('cron publishes only approved due pieces, and never resends an ambiguous publication',async ()=>{
  let campaign = await contentApprovalApi('POST',root,draft,admin);
  const route = root+'/'+campaign.id;
  campaign = await contentApprovalApi('POST',route+'/share',{enabled:true,revision:campaign.revision},admin);
  const id = campaign.pieces[0].id;
  const review = (piece, revision) => publicContentApproval(campaign.share_token,{id:piece,status:'approved',reviewer:'Cliente',revision});
  let view = review(id,campaign.revision);
  run("INSERT INTO instagram_connections(company_id,instagram_id,page_id,username,token_cipher,connected_at) VALUES(?,'123','456','fixture','stub',CURRENT_TIMESTAMP)",[admin.companyId]);
  run("UPDATE content_campaigns SET publish_account='123' WHERE id=?",[campaign.id]);
  const calls=[];
  let failure = false;
  const graphClient = (companyId,accountId) => {
    assert.equal(companyId,admin.companyId);assert.equal(accountId,'123');
    return async (path,body) => {
      calls.push({path,body});
      if (path.endsWith('/media_publish') && failure) throw new Error('network');
      return path.includes('status_code') ? {status_code:'FINISHED'} : {id:'123456'};
    };
  };
  const execute = date => processApprovedContent({read:async fn=>fn(),write:async fn=>fn(),clock:()=>Date.parse(date),deadline:Date.now()+90_000,graphClient});
  assert.deepEqual(await execute('2040-01-01T14:59:59Z'),{processed:0});
  assert.equal(calls.length,0);
  run("UPDATE company_profiles SET slug='approval-disabled' WHERE id=?",[admin.companyId]);
  assert.deepEqual(await execute('2040-01-01T15:00:00Z'),{processed:0});
  assert.equal(calls.length,0);
  run("UPDATE company_profiles SET slug='mais-tracao' WHERE id=?",[admin.companyId]);
  assert.equal((await execute('2040-01-01T15:00:00Z')).published,1);
  assert.equal(calls[0].body.caption,'Legenda pronta');
  assert.equal(get('SELECT published_id FROM content_pieces WHERE id=?',[id]).published_id,'123456');
  assert.deepEqual(await execute('2040-01-01T15:00:01Z'),{processed:0});
  view = review(campaign.pieces[1].id,view.revision);
  failure = true;
  assert.equal((await execute('2040-01-01T15:01:00Z')).published,0);
  assert.equal(get('SELECT publish_state FROM content_pieces WHERE id=?',[campaign.pieces[1].id]).publish_state,'verify');
  assert.deepEqual(await execute('2040-01-01T15:01:01Z'),{processed:0});
  assert.equal(calls.filter(call=>call.path.endsWith('/media_publish')).length,2);
});

test('publication control preserves the public review link',async ()=>{
  let campaign = await contentApprovalApi('POST',root,draft,admin);
  const route = root+'/'+campaign.id;
  campaign = await contentApprovalApi('POST',route+'/share',{enabled:true,revision:campaign.revision},admin);
  const token = campaign.share_token;
  const saved = await contentApprovalApi('POST',route+'/publish',{enabled:false,revision:campaign.revision},admin);
  assert.equal(saved.share_token,token);
  assert.equal(saved.publish_account,null);
  assert.equal(publicContentApproval(token).revision,saved.revision);
});

test('folder planning groups naturally ordered slides, captions, video, stories and dates',async ()=>{
  const {planContentFolder} = await import('../public/assets/content-folder-import.js');
  const file = (path,size=10) => ({name:path.split('/').at(-1),webkitRelativePath:path,size});
  const planned = planContentFolder([file('artes/01 Carrossel 2026-12-01 18h30/10.jpg'),
    file('artes/01 Carrossel 2026-12-01 18h30/2.png'),file('artes/01 Carrossel 2026-12-01 18h30/legenda.txt'),
    file('artes/02 Agenda.mp4'),file('artes/Story-Evento/01.jpg'),file('artes/.ignore/logo.jpg')],5);
  assert.deepEqual(planned.map(p=>p.kind),['carousel','reel','story']);
  assert.equal(planned[0].scheduled_at,'2026-12-01T18:30');
  assert.deepEqual(planned[0].files.map(f=>f.name),['2.png','10.jpg']);
  assert.equal(planned[0].captionFile.name,'legenda.txt');
  assert.throws(()=>planContentFolder([file('artes/1.jpg',12_000_001)],5),/limite/);
});

test('private assets are scoped to the company and previews expire',async ()=>{
  const {authorizeContentUpload,verifyContentPreview} = await import('../src/content-media.js');
  const before = [process.env.BLOB_STORE_ID,process.env.SESSION_SECRET];
  process.env.BLOB_STORE_ID='store_fixture';
  process.env.SESSION_SECRET='fixture-only-content-signing-secret';
  try {
    const pathname = `approval/${admin.companyId}/01234567-1234-1234-1234-123456789abc.jpg`;
    authorizeContentUpload(admin,{pathname,size:100});
    assert.throws(()=>authorizeContentUpload(other,{pathname,size:100}),{statusCode:404});
    assert.throws(()=>authorizeContentUpload(agent,{pathname,size:100}),{statusCode:403});
    const input = structuredClone(draft);
    input.pieces[0].media = [{type:'image',asset:pathname}];
    const saved = await contentApprovalApi('POST', root,input,admin);
    const preview = new URL(saved.pieces[0].media[0].url,'https://local.test');
    const expires = preview.searchParams.get('expires'), key = preview.searchParams.get('key');
    assert.ok(verifyContentPreview(pathname,expires,key));
    assert.equal(verifyContentPreview(pathname.replace('.jpg','.png'),expires,key),false);
    assert.equal(verifyContentPreview(pathname,Date.now()-1,key),false);
    const invalid = structuredClone(input);
    invalid.pieces[0].media[0].asset = pathname.replace(`/${admin.companyId}/`,`/${other.companyId}/`);
    await assert.rejects(contentApprovalApi('POST',root,invalid,admin),{statusCode:400});
    assert.deepEqual(JSON.parse(get('SELECT media FROM content_pieces WHERE id=?',[saved.pieces[0].id]).media),[{type:'image',asset:pathname}]);
  } finally {
    for (const [i,name] of ['BLOB_STORE_ID','SESSION_SECRET'].entries()) {
      if (before[i]===undefined) delete process.env[name]; else process.env[name]=before[i];
    }
  }
});
