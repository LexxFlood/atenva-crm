import {canUse} from './role-permission-policy.js';
const controls={
 'deals.create':['#new-deal'], 'deals.edit':['[data-edit-deal]','[data-deal-drop=won]','[data-deal-drop=lost]' ], 'deals.delete':['[data-deal-drop=delete]'],
 'pipelines.create':['#new-pipeline'], 'pipelines.edit':['#edit-pipeline'],
 'tasks.create':['#new-task','#chat-new-task','[data-related-new]'], 'tasks.edit':['[data-task-edit-button]','[data-task-bulk]:not([data-task-bulk=delete]):not([data-task-bulk=clear])','[data-task-drop]:not([data-task-drop=delete])','[data-related-edit]:not(.related-task-title)','[data-related-complete]','[data-complete-task]'], 'tasks.delete':['[data-task-delete-button]','[data-task-bulk=delete]','[data-task-drop=delete]','[data-related-delete]','#delete-task'],
 'menu.organize':['#organize-sidebar'],'conversations.create':['#new-manual-conversation'],'conversations.edit':['#take-over-conversation','#return-to-ai','#conversation-ai-switch','#return-agent'],
};
export function applyPermissionControls(root,user){
 for(const [key,selectors] of Object.entries(controls))for(const node of root.querySelectorAll(selectors.join(','))){const allowed=canUse(user,key);if(!allowed){if(!node.hasAttribute('data-permission-hidden'))node.dataset.permissionHidden=String(node.hidden);node.hidden=true;}else if(node.hasAttribute('data-permission-hidden')){node.hidden=node.dataset.permissionHidden==='true';delete node.dataset.permissionHidden;}}
 for(const [selector,key] of [['[data-task-field],[data-task-complete-button],.related-task-title','tasks.edit'],['[data-deal-owner],[data-deal-stage],[data-deal-contact-type],#contact-commercial-type','deals.edit'],['#task-form input,#task-form select,#task-form textarea,#task-submit',root.querySelector('#task-form [name=task_id]')?.value?'tasks.edit':'tasks.create'],['#deal-form input,#deal-form select,#deal-form textarea,#deal-form button[type=submit]',root.querySelector('#deal-form [name=deal_id]')?.value?'deals.edit':'deals.create']])for(const node of root.querySelectorAll(selector)){if(!canUse(user,key)){if(!node.hasAttribute('data-permission-disabled'))node.dataset.permissionDisabled=String(node.disabled);node.disabled=true;}else if(node.hasAttribute('data-permission-disabled')){node.disabled=node.dataset.permissionDisabled==='true';delete node.dataset.permissionDisabled;}}
 const taskDelete=root.querySelector('#delete-task');if(taskDelete&&canUse(user,'tasks.delete'))taskDelete.hidden=!root.querySelector('#task-form [name=task_id]')?.value;
 for(const node of root.querySelectorAll('[data-task-drag]'))node.draggable=canUse(user,'tasks.edit');
 for(const node of root.querySelectorAll('.deal-item[data-deal]'))if(node.classList.contains('open'))node.draggable=canUse(user,'deals.edit');
 for(const option of root.querySelectorAll('#deal-bulk-action option[value]')){const capability=option.value==='delete'?'deals.delete':'deals.edit';option.disabled=Boolean(option.value)&&!canUse(user,capability);option.hidden=option.disabled;if(option.selected&&option.disabled)option.closest('select').value='';}
 for(const node of root.querySelectorAll('[data-permission]'))node.hidden=!canUse(user,node.dataset.permission);
}
