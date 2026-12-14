import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
if(!process.argv[2])throw new Error('Uso: node scripts/measure-role-permissions.mjs /caminho/role-permissions-before.js');
const folder=mkdtempSync(join(tmpdir(),'atenva-role-speed-'));
process.env.DATABASE_PATH=join(folder,'fixture.sqlite');
for(const name of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[name];
const {db,run}=await import('../src/db.js');
const baseline=join(folder,'before.mjs');
writeFileSync(baseline,readFileSync(process.argv[2],'utf8')
 .replace("'./db.js'",JSON.stringify(new URL('../src/db.js',import.meta.url).href))
 .replace("'../public/assets/role-permission-policy.js'",JSON.stringify(new URL('../public/assets/role-permission-policy.js',import.meta.url).href)));
const old=await import(pathToFileURL(baseline).href),next=await import('../src/role-permissions.js');
const {defaultRolePermissions}=await import('../public/assets/role-permission-policy.js');
const cases=[{name:'defaults',company:701,record:null},{name:'partial',company:702,record:{revision:1,roles:{agent:{'deals.create':false}}}},{name:'configured',company:703,record:{revision:2,roles:{manager:defaultRolePermissions('manager'),agent:defaultRolePermissions('agent')}}}];
function median(fn,company){for(let i=0;i<30;i++)fn(company);const values=[];for(let n=0;n<9;n++){const start=performance.now();for(let i=0;i<1000;i++)fn(company);values.push(performance.now()-start);}return +values.sort((a,b)=>a-b)[4].toFixed(2);}
try{
 const measurements=[];
 for(const item of cases){
  if(item.record)run('INSERT INTO settings(key,value) VALUES(?,?)',[`company-role-permissions:${item.company}`,JSON.stringify(item.record)]);
  assert.deepEqual(next.companyRolePermissions(item.company),old.companyRolePermissions(item.company));
  for(const role of ['admin','manager','agent','unknown'])assert.deepEqual(next.effectivePermissions({companyId:item.company,role}),old.effectivePermissions({companyId:item.company,role}));
  measurements.push({case:item.name,beforeMs:median(old.companyRolePermissions,item.company),afterMs:median(next.companyRolePermissions,item.company)});
 }
 // Each lookup must still observe a policy update without stale cross-request caching.
 run('UPDATE settings SET value=? WHERE key=?',[JSON.stringify({revision:3,roles:{agent:{'deals.create':true}}}),'company-role-permissions:702']);
 assert.equal(next.effectivePermissions({companyId:702,role:'agent'})['deals.create'],true);
 assert.equal(next.companyRolePermissions(702).revision,3);
 assert.equal(next.companyRolePermissions(701).revision,0);
 console.log(JSON.stringify({callsPerSample:1000,samples:9,equalResponses:true,measurements}));
}finally{db.close();rmSync(folder,{recursive:true,force:true});}
