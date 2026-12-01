import {get} from './db.js';
import {configuredPrivateOwnerEmail,privateOwnerUserId,privateOwnerCurrentEmail} from './platform-identity.js';

// Explicit exception requested by the owner: global platform roles do not
// grant access to this workspace. No credentials are stored in this policy.
export const privateOwnerEmail=configuredPrivateOwnerEmail;
export const privateCompanySlug='padock-camiseteria';
export const isPrivateCompany=slug=>slug===privateCompanySlug;
export const isPrivateOwner=user=>Boolean(privateOwnerUserId()&&Number(user?.user_id??user?.id)===privateOwnerUserId());
export function privateCompanyAllowed(companyId,user){
 return !isPrivateCompany(get('SELECT slug FROM company_profiles WHERE id=?',[companyId])?.slug)||isPrivateOwner(user);
}
const deny=()=>{throw Object.assign(new Error('Este ambiente é exclusivo do seu proprietário.'),{statusCode:403});};
export function guardPrivateRoute(method,path,body,context,{platformStaffOnly=false,platformStaffManagement=false}={}){
 const actor=context?.user;
 // The caller enables this only after a fresh platform-owner check. It grants
 // no tenant membership and does not relax destination-company restrictions.
 const staffPath=path.match(/^\/api\/(?:platform\/)?users\/(\d+)$/),staffTarget=platformStaffManagement&&['PATCH','DELETE'].includes(method)&&staffPath?get('SELECT id,email,is_master FROM users WHERE id=?',[Number(staffPath[1])]):null;
 const managingStaff=Boolean(staffTarget&&(staffTarget.is_master||isPrivateOwner(staffTarget)&&get("SELECT 1 FROM settings WHERE key=? AND value='1'",[`platform-staff-disabled:${staffTarget.id}`])||get("SELECT 1 FROM settings WHERE key=? AND value='1'",[`platform-staff-removed:${staffTarget.id}`])));
 const globalStaff=platformStaffOnly&&method==='POST'&&/^\/api\/platform\/staff(?:\/\d+\/promote)?$/.test(path)||managingStaff;
 const privateContext=isPrivateCompany(actor?.companySlug);
 if(privateContext&&!isPrivateOwner(actor))deny();
 // Even the owner cannot accidentally create additional logins or invitations.
 if(privateContext&&method==='POST'&&['/api/users','/api/invitations'].includes(path))deny();
 const companyPath=path.match(/^\/api\/companies\/(\d+)(?:\/(?:activate|restore))?$/);
 if(companyPath&&!privateCompanyAllowed(Number(companyPath[1]),actor))deny();
 for(const item of [body,...(Array.isArray(body?.users)?body.users:[])]){
  const id=item?.company_id||item?.team_company_id;
  if(id&&!privateCompanyAllowed(Number(id),actor))deny();
  if(!globalStaff&&method!=='GET'&&privateOwnerCurrentEmail()&&String(item?.email||item?.admin_email||'').trim().toLowerCase()===privateOwnerCurrentEmail()&&!isPrivateOwner(actor))deny();
 }
 const userPath=path.match(/^\/api\/(?:platform\/)?users\/(\d+)$/);
 if(userPath&&method!=='GET'){
  const target=get('SELECT id,email FROM users WHERE id=?',[Number(userPath[1])]);
  if(isPrivateOwner(target)&&!isPrivateOwner(actor)&&!managingStaff)deny();
 }
}
