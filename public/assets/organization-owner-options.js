const positive=value=>Number.isSafeInteger(Number(value))&&Number(value)>0;
const inactive=value=>value===false||value===0||value==='0';
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export const organizationOwnerRoles={admin:'Administrador',manager:'Gestor',agent:'Atendente'};
// The server supplies only explicit memberships of the selected organization.
// A platform flag does not remove a person who also belongs to that organization.
export function activeOrganizationOwners(users=[]){
 const owners=new Map();
 for(const user of Array.isArray(users)?users:[]){
  const rawRole=user?.company_role||user?.role,role=rawRole==='owner'?'admin':rawRole;
  if(!positive(user?.id)||typeof user.name!=='string'||!user.name.trim()||!Object.hasOwn(organizationOwnerRoles,role)||inactive(user.is_active)||inactive(user.membership_active)||inactive(user.membership_is_active)||['inactive','deleted','disabled'].includes(user.status))continue;
  owners.set(Number(user.id),{...user,id:Number(user.id),role});
 }
 return [...owners.values()];
}
export function organizationOwnerOptions(users,selectedId=null,{emptyLabel='Sem responsável',currentName='',includeRole=false}={}){
 const owners=activeOrganizationOwners(users),selected=positive(selectedId)?Number(selectedId):null;
 return `<option value="" ${selected===null?'selected':''}>${escape(emptyLabel)}</option>`+
  (selected!==null&&!owners.some(user=>user.id===selected)?`<option value="${selected}" selected disabled>${escape(currentName||'Responsável anterior')} (indisponível)</option>`:'')+
  owners.map(user=>`<option value="${user.id}" ${user.id===selected?'selected':''}>${escape(user.name)}${includeRole?' · '+organizationOwnerRoles[user.role]:''}</option>`).join('');
}
