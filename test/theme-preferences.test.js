import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readThemePreference,writeThemePreference,preferredTheme} from '../public/assets/theme-preference.js';
const root=mkdtempSync(join(tmpdir(),'atenva-theme-'));
process.env.DATABASE_PATH=join(root,'fixture.sqlite');
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {closeDatabase,run}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');
const {hashPassword,login,authenticate}=await import('../src/auth.js');
const {routeApi}=await import('../src/api.js');
seed();
const request=(id,method,body={})=>routeApi({method},null,new URL('http://fixture/api/user/preferences/theme'),body,{user:{id,companyId:1,role:'agent'}});
test.after(()=>{closeDatabase();rmSync(root,{recursive:true,force:true});});
test('theme is saved for the authenticated person independently of company defaults and other people',async()=>{
 assert.deepEqual(await request(1,'GET'),{theme:null});
 assert.deepEqual(await request(1,'PUT',{theme:'dark',user_id:1}),{theme:'dark'});
 assert.deepEqual(await request(1,'GET'),{theme:'dark'});
 assert.deepEqual(await request(2,'GET'),{theme:null});
 await request(2,'PUT',{theme:'light',user_id:2});
 await assert.rejects(request(1,'PUT',{theme:'light',user_id:2}),e=>e.statusCode===403);
 await assert.rejects(request(1,'PUT',{theme:'system'}),e=>e.statusCode===400);
 assert.deepEqual(await request(1,'GET'),{theme:'dark'});
});
test('server choice wins across devices; an unsynchronized newer local choice stays visible',()=>{
 const data=new Map(),storage={getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value)};
 writeThemePreference(storage,1,'dark',false,'first');
 assert.equal(preferredTheme({themePreference:'light',companyThemeMode:'dark'},readThemePreference(storage,1)),'light');
 writeThemePreference(storage,1,'dark',true,'newer');
 assert.equal(preferredTheme({themePreference:'light'},readThemePreference(storage,1)),'dark');
 assert.equal(readThemePreference(storage,1).revision,'newer');
 assert.equal(readThemePreference(storage,2),null);
 assert.equal(preferredTheme({companyThemeMode:'dark'},null),'dark');
 assert.equal(preferredTheme({companyThemeMode:'system'},null,true),'dark');
 const blocked={getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}};
 assert.equal(readThemePreference(blocked,1),null);assert.doesNotThrow(()=>writeThemePreference(blocked,1,'dark'));
});

test('new sign-ins and refreshed sessions restore the saved theme from the account',async()=>{
 run("INSERT INTO users(id,name,email,password_hash,role,is_master,active_company_id) VALUES(900,'Theme fixture','theme-fixture@example.test',?,'admin',1,1)",[hashPassword('ThemeFixture123!')]);
 await request(900,'PUT',{theme:'dark',user_id:900});
 const credentials={email:'theme-fixture@example.test',password:'ThemeFixture123!',ip:'127.0.0.1',userAgent:'fixture'};
 const session=login(credentials);assert.equal(session.user.themePreference,'dark');
 await request(900,'PUT',{theme:'light',user_id:900});
 assert.equal(authenticate({headers:{cookie:session.cookie.split(';')[0]}}).user.themePreference,'light');
 assert.equal(login(credentials).user.themePreference,'light');
});
