import test from 'node:test';
import assert from 'node:assert/strict';
import {canAccessAgentKnowledge,isAgentKnowledgeView} from '../public/assets/agent-knowledge-access-policy.js';
import {buildSearchActions} from '../public/assets/global-search-actions.js';

test('Agent and Knowledge require an administrator or manager in the selected account',()=>{
 for(const role of ['owner','admin','manager'])assert.equal(canAccessAgentKnowledge({companyId:7,companyRole:role,role:role==='owner'?'admin':role,permissions:{'account.view':false}}),true,role);
 for(const role of ['agent','attendant','viewer','unknown',''])assert.equal(canAccessAgentKnowledge({companyId:7,companyRole:role,role:'admin',isMaster:true,isPlatformAdmin:true,permissions:{'account.view':true}}),false,role);
 for(const companyId of [null,undefined,0,-1,'invalid'])assert.equal(canAccessAgentKnowledge({companyId,companyRole:'owner',role:'admin'}),false);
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
