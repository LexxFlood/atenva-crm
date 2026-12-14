import test from 'node:test';
import assert from 'node:assert/strict';
import {dealTabsMarkup,bindDealTabs,createDealActivityPanels,dealActivityDate} from '../public/assets/deal-workspace-panels.js';

class Button extends EventTarget{constructor(key){super();this.dataset={dealTab:key};this.attributes={};this.tabIndex=-1;}setAttribute(name,value){this.attributes[name]=value;}focus(){this.focused=true;}}
test('timeline dates preserve civil dates and normalize SQLite UTC timestamps independently of browser timezone',()=>{
 assert.equal(dealActivityDate('2026-11-30'),'30/11/2026');assert.equal(dealActivityDate('2026-11-30 15:00:00'),dealActivityDate('2026-11-30T15:00:00Z'));assert.equal(dealActivityDate('2026-11-30T12:00:00-03:00'),dealActivityDate('2026-11-30T15:00:00Z'));assert.match(dealActivityDate('2026-11-30 15:00:00'),/12:00/);assert.equal(dealActivityDate(null),'Sem prazo');
});
test('central tabs preserve mounted drafts, support keyboard navigation and reject stale/disposed callbacks',()=>{
 const buttons=['notes','tasks','whatsapp','email','history'].map(key=>new Button(key)),panels=buttons.map(button=>({dataset:{dealPanel:button.dataset.dealTab},hidden:false,draft:'Rascunho mantido'})),changes=[];let current=true;
 const root={querySelectorAll:selector=>selector==='[data-deal-tab]'?buttons:panels},binding=bindDealTabs(root,{isCurrent:()=>current,onChange:key=>changes.push(key)});
 buttons[1].dispatchEvent(new Event('click'));assert.equal(binding.selected,'tasks');assert.equal(panels[0].hidden,true);assert.equal(panels[0].draft,'Rascunho mantido');assert.equal(panels[1].hidden,false);
 const right=new Event('keydown',{cancelable:true});Object.defineProperty(right,'key',{value:'ArrowRight'});buttons[1].dispatchEvent(right);assert.equal(binding.selected,'whatsapp');assert.equal(buttons[2].focused,true);assert.equal(right.defaultPrevented,true);
 current=false;buttons[4].dispatchEvent(new Event('click'));assert.equal(binding.selected,'whatsapp');current=true;binding.destroy();buttons[4].dispatchEvent(new Event('click'));assert.equal(binding.selected,'whatsapp');assert.deepEqual(changes,['tasks','whatsapp']);
 assert.doesNotMatch(dealTabsMarkup(41,{canViewTasks:false,canSendEmail:false}),/data-deal-tab="(?:tasks|email)"/);
});

function fixture(api){
 let record={id:41,contact_id:7,workflow_uuid:'business-41'},current=true;const controls=new Map();
 const panes=Object.fromEntries(['tasks','history'].map(key=>[key,{hidden:false,innerHTML:'',querySelector:selector=>{if(!controls.has(selector))controls.set(selector,new EventTarget());return controls.get(selector);},querySelectorAll:()=>[]}]));
 const root={isConnected:true,querySelector:selector=>panes[selector.match(/="(\w+)"/)?.[1]]};const panels=createDealActivityPanels({root,api,isCurrent:()=>current,getRecord:()=>record,taskPermissions:{create:false,edit:false,delete:false},loadTaskTypes:async()=>[]});
 return {panels,panes,setCurrent:value=>current=value,setRecord:value=>record=value};
}
test('task panel loads this exact business inline, hides unauthorized controls and deduplicates escaped titles',async()=>{
 const task={id:3,deal_id:41,title:'Tarefa <privada>',status:'pending',assigned_name:'Ana'},calls=[],f=fixture(async(path,options)=>{calls.push({path,options});return [task,task];});
 await f.panels.refreshTasks();assert.match(calls[0].path,/deal_id=41/);assert.match(calls[0].path,/all_dates=1/);assert.match(calls[0].path,/internal_only=1/);assert.equal(f.panes.tasks.innerHTML.match(/Tarefa &lt;privada&gt;/g).length,1);assert.match(f.panes.tasks.innerHTML,/Tarefa do negócio/);assert.doesNotMatch(f.panes.tasks.innerHTML,/data-deal-task-(?:new|edit|delete|complete)=/);
});
test('late task and history responses cannot populate another business or a disposed workspace',async()=>{
 let resolve;const f=fixture(()=>new Promise(done=>resolve=done)),pending=f.panels.refreshTasks();f.setRecord({id:41,contact_id:7,workflow_uuid:'new-business-same-pk'});resolve([{id:3,deal_id:41,title:'SEGREDO ANTIGO',status:'pending'}]);await pending;assert.doesNotMatch(f.panes.tasks.innerHTML,/SEGREDO ANTIGO/);
 let finish;const h=fixture(()=>new Promise(done=>finish=done)),history=h.panels.refreshHistory();h.panels.close();finish({deal_id:41,deal_uuid:'business-41',entries:[{id:'old',title:'HISTÓRICO ANTIGO'}]});await history;assert.doesNotMatch(h.panes.history.innerHTML,/HISTÓRICO ANTIGO/);
});
test('a malformed or foreign entity response is rejected rather than rendering private facts',async()=>{
 const f=fixture(async()=>[{id:3,deal_id:999,title:'OUTRO NEGÓCIO',status:'pending'}]);await f.panels.refreshTasks();assert.doesNotMatch(f.panes.tasks.innerHTML,/OUTRO NEGÓCIO/);assert.match(f.panes.tasks.innerHTML,/confirmar as tarefas/);
 const contact=fixture(async()=>[{id:4,deal_id:null,title:'TAREFA SEM NEGÓCIO',status:'pending'}]);await contact.panels.refreshTasks();assert.doesNotMatch(contact.panes.tasks.innerHTML,/TAREFA SEM NEGÓCIO/);assert.match(contact.panes.tasks.innerHTML,/confirmar as tarefas/);
 const h=fixture(async()=>({deal_id:41,deal_uuid:'foreign-business',entries:[{id:'foreign',title:'DADO EXTERNO'}]}));await h.panels.refreshHistory();assert.doesNotMatch(h.panes.history.innerHTML,/DADO EXTERNO/);assert.match(h.panes.history.innerHTML,/confirmar o histórico/);
});
