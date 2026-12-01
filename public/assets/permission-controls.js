import {canUse} from './role-permission-policy.js';
const controls={
 'deals.create':['#new-deal'], 'deals.edit':['[data-edit-deal]','[data-deal-drop=won]','[data-deal-drop=lost]' ], 'deals.delete':['[data-deal-drop=delete]'],
 'pipelines.create':['#new-pipeline'], 'pipelines.edit':['#edit-pipeline'],
 'tasks.create':['#new-task','#chat-new-task','[data-related-new]'], 'tasks.edit':['[data-task-edit-button]','[data-task-bulk]:not([data-task-bulk=delete]):not([data-task-bulk=clear])','[data-task-drop]:not([data-task-drop=delete])','[data-related-edit]:not(.related-task-title)','[data-related-complete]','[data-complete-task]'], 'tasks.delete':['[data-task-delete-button]','[data-task-bulk=delete]','[data-task-drop=delete]','[data-related-delete]','#delete-task'],
 'menu.organize':['#organize-sidebar'],'conversations.create':['#new-manual-conversation'],'conversations.edit':['#take-over-conversation','#return-to-ai','#conversation-ai-switch','#return-agent'],
};
const visibilityRules = Object.entries(controls).map(([key,selectors])=>[selectors.join(','),key]);
const taskFields = '#task-form input,#task-form select,#task-form textarea,#task-submit';
const dealFields = '#deal-form input,#deal-form select,#deal-form textarea,#deal-form button[type=submit]';
const permissionSelectors = [
 ...visibilityRules.map(([selector])=>selector),
 '[data-task-field],[data-task-complete-button],.related-task-title',
 '[data-deal-owner],[data-deal-stage],[data-deal-source],[data-deal-temperature],[data-deal-contact-type],#contact-commercial-type',
 taskFields, dealFields, '[data-task-drag]', '.deal-item[data-deal].open',
 '#deal-bulk-action option[value]', '[data-permission]', '#manage-task-types'
].join(',');

export function applyPermissionControls(root,user){
 const permissions=new Map();
 const allowed=key=>{if(!permissions.has(key))permissions.set(key,canUse(user,key));return permissions.get(key);};
 const apply=(node,key,property,marker)=>{
  if(!allowed(key)){
   if(!Object.hasOwn(node.dataset,marker))node.dataset[marker]=String(node[property]);
   node[property]=true;
  }else if(Object.hasOwn(node.dataset,marker)){
   node[property]=node.dataset[marker]==='true';delete node.dataset[marker];
  }
 };
 const update=node=>{
  for(const [selector,key] of visibilityRules)if(node.matches(selector))apply(node,key,'hidden','permissionHidden');
  if(node.matches('[data-task-field],[data-task-complete-button],.related-task-title'))apply(node,'tasks.edit','disabled','permissionDisabled');
  if(node.matches('[data-deal-owner],[data-deal-stage],[data-deal-source],[data-deal-temperature],[data-deal-contact-type],#contact-commercial-type'))apply(node,'deals.edit','disabled','permissionDisabled');
  if(node.matches(taskFields))apply(node,node.closest('#task-form')?.elements.namedItem('task_id')?.value?'tasks.edit':'tasks.create','disabled','permissionDisabled');
  if(node.matches(dealFields))apply(node,node.closest('#deal-form')?.elements.namedItem('deal_id')?.value?'deals.edit':'deals.create','disabled','permissionDisabled');
  if(node.id==='delete-task'&&allowed('tasks.delete'))node.hidden=!node.closest('#task-form')?.elements.namedItem('task_id')?.value;
  if(node.hasAttribute('data-task-drag'))node.draggable=allowed('tasks.edit');
  if(node.matches('.deal-item[data-deal].open'))node.draggable=allowed('deals.edit');
  if(node.matches('#deal-bulk-action option[value]')){
   node.disabled=Boolean(node.value)&&!allowed(node.value==='delete'?'deals.delete':'deals.edit');
   node.hidden=node.disabled;if(node.selected&&node.disabled)node.closest('select').value='';
  }
  if(node.hasAttribute('data-permission'))node.hidden=!allowed(node.dataset.permission);
  if(node.id==='manage-task-types')node.hidden=!['create','edit','delete','reorder'].some(action=>allowed(`task_types.${action}`));
 };
 if(root.matches?.(permissionSelectors))update(root);
 for(const node of root.querySelectorAll(permissionSelectors))update(node);
}

export function observePermissionControls(root,getUser){
 const observer=new MutationObserver(records=>{
  const user=getUser();
  if(!user)return;
  const branches=new Set();
  for(const record of records)for(const node of record.addedNodes){
   if(node.nodeType!==1||!root.contains(node))continue;
   branches.add(node.closest('#task-form,#deal-form')||node);
  }
  for(const branch of branches){
   let parent=branch.parentElement;
   while(parent&&!branches.has(parent))parent=parent.parentElement;
   if(!parent)applyPermissionControls(branch,user);
  }
 });
 observer.observe(root,{childList:true,subtree:true});
 return observer;
}
