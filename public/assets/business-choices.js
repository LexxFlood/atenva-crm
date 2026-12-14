const positive=value=>Number.isSafeInteger(Number(value))&&Number(value)>0;
const uuid=record=>typeof record.workflow_uuid==='string'?record.workflow_uuid.trim():'';
const time=value=>{const instant=String(value||'').replace(' ','T');return Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/i.test(instant)?instant:instant+'Z')||0;};
function newer(left,right){
 if(Boolean(uuid(left))!==Boolean(uuid(right)))return uuid(right)?right:left;
 const difference=(Number(right.workflow_version)||0)-(Number(left.workflow_version)||0);
 if(difference)return difference>0?right:left;
 return time(right.updated_at)>time(left.updated_at)?right:left;
}
// A name is never an identity: two legitimate opportunities may share a title.
// Collapse repeated projections only when the database identity agrees. Reused
// IDs or conflicting UUIDs are ambiguous and cannot safely be offered for edit.
export function uniqueBusinessChoices(records,{contactId=null,companyId=null}={}){
 const candidates=(Array.isArray(records)?records:[]).filter(record=>record&&positive(record.id)
  &&(record.status===undefined||record.status==='open')
  &&!record.commercial_excluded&&(record.admission_status===undefined||record.admission_status==='approved')
  &&!record.pipeline_archived_at&&!record.archived_at
  &&record.is_visible!==0&&record.is_visible!==false&&record.stage_visible!==0&&record.stage_visible!==false
  &&(contactId===null||record.contact_id===undefined||Number(record.contact_id)===Number(contactId))
  &&(companyId===null||record.company_id===undefined||Number(record.company_id)===Number(companyId)));
 const byId=new Map(),byUuid=new Map(),blockedIds=new Set(),blockedUuids=new Set();
 for(const record of candidates){
  const id=Number(record.id),identity=uuid(record),existing=byId.get(id),other=identity&&byUuid.get(identity);
  if(existing&&identity&&uuid(existing)&&identity!==uuid(existing)){blockedIds.add(id);blockedUuids.add(identity);blockedUuids.add(uuid(existing));}
  if(other&&Number(other.id)!==id){blockedIds.add(id);blockedIds.add(Number(other.id));blockedUuids.add(identity);}
  byId.set(id,existing?newer(existing,record):record);if(identity)byUuid.set(identity,record);
 }
 return [...byId.values()].filter(record=>!blockedIds.has(Number(record.id))&&!blockedUuids.has(uuid(record)));
}
