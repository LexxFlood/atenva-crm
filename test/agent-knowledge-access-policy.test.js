import test from 'node:test';
import assert from 'node:assert/strict';
import {canAccessAgentKnowledge,isAgentKnowledgeView} from '../public/assets/agent-knowledge-access-policy.js';
import {buildSearchActions} from '../public/assets/global-search-actions.js';

test('Agent and Knowledge honor selected-account grants and retain administrator access',()=>{
 for(const role of ['owner','admin','manager'])assert.equal(canAccessAgentKnowledge({companyId:7,companyRole:role,role:role==='owner'?'admin':role,permissions:{'account.view':false}}),true,role);
 for(const role of ['agent','attendant','viewer','unknown',''])assert.equal(canAccessAgentKnowledge({companyId:7,companyRole:role,role:'admin',isMaster:true,isPlatformAdmin:true,permissions:{'account.view':true}}),false,role);
 for(const companyId of [null,undefined,0,-1,'invalid'])assert.equal(canAccessAgentKnowledge({companyId,companyRole:'owner',role:'admin'}),false);
 for(const role of ['viewer','unknown',''])for(const view of ['agent','knowledge'])assert.equal(canAccessAgentKnowledge({companyId:7,companyRole:role,role:'admin',isMaster:true,permissions:{'agent.access':true,'knowledge.access':true}},view),false);
 assert.equal(canAccessAgentKnowledge({companyId:7,companyRole:null,role:'admin',isPlatformAdmin:true}),true);
 assert.equal(isAgentKnowledgeView('agent'),true);assert.equal(isAgentKnowledgeView('knowledge'),true);assert.equal(isAgentKnowledgeView('inbox'),false);assert.equal(isAgentKnowledgeView('administration'),false);
});

test('search independently excludes Agent and Knowledge shortcuts even when callers supply their views',()=>{
 const views=['agent','knowledge','inbox','administration'].map(view=>({view,label:view}));
 const denied=buildSearchActions({companyId:7,companyRole:'agent',role:'admin',isMaster:true,permissions:{'account.view':true}},views);
 assert.equal(denied.some(row=>['agent','knowledge'].includes(row.view)),false);
 assert.ok(denied.some(row=>row.id==='view:inbox'));
 assert.ok(denied.some(row=>row.id==='knowledge:playbook'&&row.view==='administration'),'Conversation intelligence/account actions keep their independent access');
 for(const role of ['owner','admin','manager']){
  const allowed=buildSearchActions({companyId:7,companyRole:role,role:role==='owner'?'admin':role,permissions:{'account.view':false}},views);
  for(const view of ['agent','knowledge'])assert.ok(allowed.some(row=>row.id==='view:'+view),role+' '+view);
 }
});


test('workspace grants are independent for attendants and managers and ignore conflicting global flags',()=>{
 for(const role of ['agent','manager']){
  const actor={companyId:7,companyRole:role,role:'admin',isMaster:true,isPlatformAdmin:true,permissions:{'agent.access':true,'knowledge.access':false}};
  assert.equal(canAccessAgentKnowledge(actor,'agent'),true);assert.equal(canAccessAgentKnowledge(actor,'knowledge'),false);
  const onlyKnowledge={...actor,permissions:{'agent.access':false,'knowledge.access':true}};
  assert.equal(canAccessAgentKnowledge(onlyKnowledge,'agent'),false);assert.equal(canAccessAgentKnowledge(onlyKnowledge,'knowledge'),true);
  const views=['agent','knowledge','inbox'].map(view=>({view,label:view}));
  assert.equal(buildSearchActions(actor,views).some(item=>item.view==='agent'),true);assert.equal(buildSearchActions(actor,views).some(item=>item.view==='knowledge'),false);
  assert.equal(buildSearchActions(onlyKnowledge,views).some(item=>item.view==='agent'),false);assert.equal(buildSearchActions(onlyKnowledge,views).some(item=>item.view==='knowledge'),true);
 }
 for(const companyRole of ['owner','admin'])for(const view of ['agent','knowledge'])assert.equal(canAccessAgentKnowledge({companyId:7,companyRole,role:'agent',permissions:{'agent.access':false,'knowledge.access':false}},view),true);
});
