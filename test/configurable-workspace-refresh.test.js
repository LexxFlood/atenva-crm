import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {permissionKeys} from '../public/assets/role-permission-policy.js';
import {canOpenAccountSettings} from '../public/assets/account-access-policy.js';
import {canAccessAgentKnowledge,isAgentKnowledgeView} from '../public/assets/agent-knowledge-access-policy.js';

const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const start=app.indexOf('let permissionRefreshPending=false;');
const source=app.slice(start,app.indexOf("window.addEventListener('focus',()=>void refreshLevelPermissions()",start));
const grants=(...allowed)=>Object.fromEntries(permissionKeys.map(key=>[key,allowed.includes(key)]));
function fixture({before=grants(),after=grants(),view='overview',pending}={}){
 const user={id:4,companyId:1,role:'agent',companyRole:'agent',permissions:before};
 const buttons=['agent','knowledge','administration'].map(view=>({dataset:{view},hidden:true}));
 const events={reads:[],navigation:[],invalidations:0,closes:0,controls:0,clears:0};
 const context={state:{user,view},csrfToken:'session-one',document:{hidden:false,querySelectorAll:selector=>selector==='.nav-item'?buttons:selector==='.account-settings-only'?[buttons[2]]:[]},
  api:async(path,options)=>{events.reads.push({path,options});return pending?await pending:{permissions:after};},
  recentViews:{clear(){events.clears++;}},applyPermissionControls(){events.controls++;},
  canAccessAgentKnowledge,isAgentKnowledgeView,canOpenAccountSettings,
  invalidateAgentChannelVisit(){events.invalidations++;},closeModals(){events.closes++;},
  async navigate(view,payload,options){events.navigation.push({view,payload,force:options?.force});}
 };
 const {refreshLevelPermissions}=runInNewContext(source+';({refreshLevelPermissions})',context);
 return {context,events,buttons,user,refresh:refreshLevelPermissions};
}
test('fresh grants update independent Agent, Knowledge and contact-type navigation without another login',async()=>{
 const f=fixture({after:grants('knowledge.access','contact_types.create')});
 await f.refresh();
 assert.deepEqual(f.buttons.map(node=>[node.dataset.view,node.hidden]),[['agent',true],['knowledge',false],['administration',false]]);
 assert.equal(f.events.navigation.length,0);
 assert.equal(f.events.controls,1);
 assert.deepEqual(f.events.reads.map(read=>read.path),['/api/user/permissions']);
});
test('revoked current workspace closes its modal and redirects before any protected-data read',async()=>{
 for(const view of ['agent','knowledge','administration']){
  const f=fixture({before:grants(view==='administration'?'contact_types.edit':`${view}.access`),after:grants(),view});
  await f.refresh();
  assert.deepEqual(f.events.navigation,[{view:'overview',payload:undefined,force:true}]);
  assert.equal(f.events.closes,1);
  assert.equal(f.events.invalidations,1);
  assert.deepEqual(f.events.reads.map(read=>read.path),['/api/user/permissions']);
 }
});
test('allowed current configuration gets fresh handlers after the permission snapshot changes',async()=>{
 const f=fixture({before:grants('knowledge.access'),after:grants('knowledge.access','contact_types.edit'),view:'knowledge'});
 await f.refresh();
 assert.deepEqual(f.events.navigation,[{view:'knowledge',payload:undefined,force:true}]);
 assert.equal(f.events.invalidations,1);
 assert.equal(f.events.closes,0);
});
test('unchanged or stale permission responses cannot repaint navigation or invalidate a newer session',async()=>{
 const same=grants('knowledge.access'),unchanged=fixture({before:same,after:{...same}});
 await unchanged.refresh();assert.equal(unchanged.events.controls,0);assert.equal(unchanged.events.invalidations,0);
 for(const change of ['user','session']){
  let release;const pending=new Promise(resolve=>{release=resolve;}),f=fixture({pending});
  const running=f.refresh();await f.refresh();assert.equal(f.events.reads.length,1);
  if(change==='user')f.context.state.user={...f.user,companyId:2,permissions:grants()};else f.context.csrfToken='session-two';
  release({permissions:grants('agent.access','knowledge.access','contact_types.create')});await running;
  assert.equal(f.events.controls,0);assert.equal(f.events.invalidations,0);assert.equal(f.events.navigation.length,0);
  assert.ok(f.buttons.every(node=>node.hidden));
 }
});
test('management keeps its own navigation after refreshed platform permissions',async()=>{
 const f=fixture({after:grants(...permissionKeys),view:'tasks'});
 f.context.state.managementWorkspace=true;
 f.user.role='admin';delete f.user.companyRole;f.user.isMaster=true;
 await f.refresh();
 assert.ok(f.buttons.every(node=>node.hidden));
 assert.equal(f.events.navigation.length,0);
});
