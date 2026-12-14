import test,{after} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {createServer} from 'node:http';
const folder=mkdtempSync(join(tmpdir(),'inbox-tags-http-'));process.env.DATABASE_PATH=join(folder,'test.db');process.env.NODE_ENV='test';process.env.VERCEL='1';process.env.SESSION_SECRET='inbox-tags-http-test';process.env.ADMIN_EMAIL='tag-admin@example.test';process.env.ADMIN_PASSWORD='TagFixture!123';
const {default:handler}=await import('../server.js');const {db,run,get}=await import('../src/db.js');const {login}=await import('../src/auth.js');
const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Tag HTTP','tag-http','active')").lastInsertRowid),contact=Number(run("INSERT INTO contacts(company_id,phone,name) VALUES (?,'+5561999998811','Teste HTTP')",[company]).lastInsertRowid);
const session=login({email:process.env.ADMIN_EMAIL,password:process.env.ADMIN_PASSWORD,companySlug:'tag-http',ip:'tag-test',userAgent:'test'}),cookie=session.cookie.split(';')[0];
const server=createServer(handler);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}`;
async function request(method,url,body={},headers={}){const response=await fetch(base+url,{method,headers:{'content-type':'application/json',...headers},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});return {statusCode:response.status,body:await response.json()};}

test('atribuição automática e exclusão de tag leem JSON pelo HTTP com sessão e CSRF',async()=>{
 const auth={cookie,'x-csrf-token':session.csrfToken,origin:base},path=`/api/contacts/${contact}/tags`;
 assert.equal((await request('PATCH',path,{tag:'Campanha',enabled:true})).statusCode,401);assert.equal((await request('PATCH',path,{tag:'Campanha',enabled:true},{cookie})).statusCode,403);
 assert.equal((await request('PATCH',path,{tag:'Campanha',enabled:true},auth)).statusCode,200);assert.ok(get('SELECT tag FROM contact_tags WHERE contact_id=? AND tag=?',[contact,'Campanha']));
 assert.equal((await request('DELETE','/api/inbox/tags',{name:'Campanha'},{cookie})).statusCode,403);assert.equal((await request('DELETE','/api/inbox/tags',{name:'Campanha'},auth)).statusCode,200);assert.equal(get('SELECT tag FROM contact_tags WHERE contact_id=? AND tag=?',[contact,'Campanha']),undefined);
});
after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));db.close();rmSync(folder,{recursive:true,force:true});});
