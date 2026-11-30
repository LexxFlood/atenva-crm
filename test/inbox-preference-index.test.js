import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const folder=mkdtempSync(join(tmpdir(),'atenva-inbox-prefix-'));
for(const name of Object.keys(process.env))if(/^(?:ORACLE_|SUPABASE_|SNAPSHOT_)/.test(name)||name==='ATENVA_SNAPSHOT_PROVIDER')delete process.env[name];
Object.assign(process.env,{DATABASE_PATH:join(folder,'crm.sqlite'),NODE_ENV:'test'});
const {db,all,run,transaction}=await import('../src/db.js');
const {decorateInbox}=await import('../src/inbox-actions.js');
const prepare=db.prepare.bind(db),queries=[];
db.prepare=sql=>{if(sql.startsWith('SELECT key,value FROM settings WHERE key '))queries.push(sql);return prepare(sql);};
after(()=>{db.prepare=prepare;db.close();rmSync(folder,{recursive:true,force:true});});

test('inbox preferences read only the exact company and user prefix through the settings index',()=>{
 transaction(()=>{
  for(let n=0;n<10000;n++)run('INSERT INTO settings(key,value) VALUES(?,?)',[`unrelated-settings:${n}`,'{"unchanged":true}']);
  for(const [key,value] of [
   ['inbox:4:8:11',{favorite:true,pinned:true,manual_unread:true}],
   ['inbox:4:8:12',{archived:true}],
   ['inbox:40:8:11',{deleted_before:999,muted_until:'forever'}],
   ['inbox:4:80:11',{archived:true,clear_before:999}],
   ['inbox:4:8:110',{clear_before:999}],
   ['inbox-block:4:101',true],
   ['inbox-block:40:102',true],
  ])run('INSERT INTO settings(key,value) VALUES(?,?)',[key,JSON.stringify(value)]);
 });
 const input=[{id:11,contact_id:101,tag_names:'["Origem A","Prioridade"]',unread_count:0,inbound_sort_ms:2000,last_inbound_id:50},{id:12,contact_id:102,tag_names:'[]',unread_count:2,inbound_sort_ms:3000,last_inbound_id:51}],saved=decorateInbox(4,8,input);
 assert.deepEqual(saved.map(item=>item.id),[12,11]);assert.equal(saved[1].unread_count,1);assert.equal(saved[1].inbox_blocked,true);assert.equal(saved[0].inbox_blocked,false);assert.deepEqual(saved[1].tags,['Origem A','Prioridade']);assert.deepEqual(saved[1].inbox_preferences,{favorite:true,pinned:true,manual_unread:true});assert.deepEqual(saved[0].inbox_preferences,{archived:true});assert.equal(input[0].unread_count,0);
 const sql=queries.find(sql=>sql.includes('GLOB'));assert.ok(sql,'The actual inbox preference query must support an indexed prefix range.');const plan=all('EXPLAIN QUERY PLAN '+sql,['inbox:4:8:*']).map(item=>item.detail).join('\n');assert.match(plan,/SEARCH settings USING INDEX.*key>\? AND key<\?/);assert.doesNotMatch(plan,/SCAN settings/);
 const previous=all('SELECT key,value FROM settings WHERE key LIKE ? ORDER BY key',['inbox:4:8:%']),current=all(sql+' ORDER BY key',['inbox:4:8:*']);assert.deepEqual(current,previous);
});

test('indexed preferences stay fresh across edits, removals and user changes without rewriting unread counts or inbound order',()=>{
 const item={id:11,contact_id:101,tag_names:'[]',unread_count:3,inbound_sort_ms:1234,last_inbound_id:50};run('UPDATE settings SET value=? WHERE key=?',[JSON.stringify({favorite:false,manual_unread:false}),'inbox:4:8:11']);
 const updated=decorateInbox(4,8,[item])[0];assert.deepEqual(updated.inbox_preferences,{favorite:false,manual_unread:false});assert.equal(updated.unread_count,3);assert.equal(updated.inbound_sort_ms,1234);assert.equal(updated.last_inbound_id,50);
 assert.deepEqual(decorateInbox(4,80,[item])[0].inbox_preferences,{archived:true,clear_before:999});assert.deepEqual(decorateInbox(40,8,[item])[0].inbox_preferences,{deleted_before:999,muted_until:'forever'});
 run('DELETE FROM settings WHERE key=?',['inbox:4:8:11']);assert.deepEqual(decorateInbox(4,8,[item])[0].inbox_preferences,{});assert.equal(decorateInbox(4,8,[item])[0].unread_count,3);
});
