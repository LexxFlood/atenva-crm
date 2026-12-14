const positive=value=>Number.isSafeInteger(Number(value))&&Number(value)>0;
const enabled=value=>value===true||value===1||typeof value==='string'&&['1','true'].includes(value.trim().toLowerCase());
const inactive=value=>value===false||value===0||typeof value==='string'&&['0','false'].includes(value.trim().toLowerCase());
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export const organizationOwnerRoles={admin:'Administrador',manager:'Gestor',agent:'Atendente'};
// The server decides the exceptional operational membership, within its tenant.
// A global staff role or a visited company never grants assignment by itself.
export function activeOrganizationOwners(users=[]){
 const owners=new Map();
 for(const user of Array.isArray(users)?users:[]){
  const rawRole=user?.company_role||user?.role,normalized=typeof rawRole==='string'?rawRole.trim().toLowerCase():'',role=normalized==='owner'?'admin':normalized;
  const staff=[user?.is_master,user?.isMaster,user?.is_platform_staff,user?.isPlatformStaff,user?.isPlatformAdmin].some(enabled)||typeof user?.platform_role==='string'&&Boolean(user.platform_role.trim())||String(user?.role||'').trim().toLowerCase()==='master';
  const exception=enabled(user?.operational_assignment_exception)&&enabled(user?.owner_assignment_allowed);
  if(!positive(user?.id)||typeof user.name!=='string'||!user.name.trim()||!Object.hasOwn(organizationOwnerRoles,role)||inactive(user.is_active)||inactive(user.membership_active)||inactive(user.membership_is_active)||inactive(user.owner_assignment_allowed)||['inactive','deleted','disabled','suspended'].includes(String(user.status||'').trim().toLowerCase())||staff&&!exception)continue;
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
