// One fresh, authenticated response supplies the shared navigation chrome.
// This object lives only for a single showApp invocation; it is not a cache.
const paths=new Set(['/api/companies','/api/agent/config','/api/user/preferences/sidebar-order','/api/notifications/summary']);
const stale=()=>Object.assign(new Error('O ambiente foi alterado.'),{staleRequest:true});
export function createWorkspaceBootstrapReads({load,isCurrent,userId,companyId}){
 let pending;
 return {read(path){
  if(!paths.has(path))return Promise.reject(new Error('Consulta de inicialização inválida.'));
  if(!isCurrent())return Promise.reject(stale());
  pending??=Promise.resolve().then(()=>{if(!isCurrent())throw stale();return load();});
  return pending.then(payload=>{
   if(!isCurrent())throw stale();
   if(payload?.schema!==1||Number(payload.user_id)!==Number(userId)||Number(payload.company_id)!==Number(companyId)||!Array.isArray(payload.reads))throw stale();
   const slot=payload.reads.find(item=>item.path===path);
   if(!slot)throw new Error('Não foi possível carregar esta parte do ambiente.');
   if(slot.status!==200)throw Object.assign(new Error(slot.error||'Não foi possível carregar esta parte do ambiente.'),{status:slot.status});
   return structuredClone(slot.data);
  },error=>{if(!isCurrent())throw stale();throw error;});
 }};
}
