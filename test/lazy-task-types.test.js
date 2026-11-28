import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const action=source.slice(source.indexOf('async function manageCompanyTaskTypes('),source.indexOf('\nasync function ensureTaskTypes()'));
assert.ok(action.startsWith('async function manageCompanyTaskTypes('),'extract the complete current editor action, including its read-only options');
function fixture(){
 let resolve,reject;const lazy=new Promise((done,fail)=>{resolve=done;reject=fail;}),opens=[],reads=[],paint=[],notices=[];
 const context={state:{user:{id:1,companyId:1},view:'tasks'},navigationToken:1,csrfToken:'captured-csrf',scope:'company1:user1',
  scopedPreference:()=>context.scope,companyRequestHeaders:()=>({'X-Atenva-Company':context.scope}),loadTaskTypesEditor:()=>lazy,
  canUse:(_user,key)=>key!=='task_types.delete',api:async(path,options)=>{reads.push({path,options});return {};},taskCatalog:{at:123},taskFilters:{type:'old-type'},ensureTaskTypes:async()=>[],paintTasks:()=>paint.push(true),toast:(...args)=>notices.push(args)};
 const open=runInNewContext('('+action+')',context);
 return {context,opens,reads,paint,notices,open,ready:()=>resolve({openTaskTypes:async options=>{opens.push(options);}}),fail:()=>reject(new Error('Chunk unavailable'))};
}
test('the task-type catalog editor is a lazy action while normal task metadata stays eager',()=>{
 assert.match(source,/const loadTaskTypesEditor=\(\)=>import\('\.\/assets\/task-types-ui\.js'\)/);
 assert.doesNotMatch(source,/import\s*\{\s*openTaskTypes\s*\}\s*from/);
 assert.match(source,/import \{defaultTaskTypes,taskDefinition,taskIcon,/);
});
test('the actual lazy editor preserves permissions, captured tenant headers and catalog refresh',async()=>{
 const f=fixture(),pending=f.open();assert.equal(f.opens.length,0);assert.equal(f.reads.length,0);f.ready();await pending;
 assert.equal(f.opens.length,1);const options=f.opens[0];assert.equal(options.permissions.create,true);assert.equal(options.permissions.delete,false);
 await options.api('/api/task-types',{method:'POST',body:{name:'Call'}});assert.equal(f.reads[0].options.headers['X-Atenva-Company'],'company1:user1');assert.equal(f.reads[0].options.headers['X-CSRF-Token'],'captured-csrf');
 await options.onChange([{id:'call'}]);assert.equal(f.context.taskFilters.type,'all');assert.equal(f.context.taskCatalog.at,0);assert.equal(f.paint.length,1);
 f.context.scope='company2:user1';assert.equal(options.isCurrent(),false);
});
test('an explicitly read-only account opens the actual lazy editor without forwarding write permissions',async()=>{
 const f=fixture(),pending=f.open({readOnly:true});f.ready();await pending;assert.equal(f.opens.length,1);const options=f.opens[0];assert.ok(Object.values(options.permissions).every(value=>value===false));assert.equal(options.isCurrent(),true);assert.equal(f.reads.length,0);
});
test('a late editor import cannot open after switching company, account or navigation',async()=>{
 for(const invalidate of [context=>context.scope='company2:user1',context=>context.scope='company1:user2',context=>context.navigationToken++]){
  const f=fixture(),pending=f.open();invalidate(f.context);f.ready();await pending;assert.equal(f.opens.length,0);assert.equal(f.reads.length,0);
 }
});
test('a failed editor download explains the failure only in the initiating workspace',async()=>{
 for(const stale of [false,true]){const f=fixture(),pending=f.open();if(stale)f.context.scope='company2:user2';f.fail();await pending;assert.equal(f.opens.length,0);assert.equal(f.notices.length,stale?0:1);if(!stale)assert.equal(f.notices[0][2],'error');}
});
