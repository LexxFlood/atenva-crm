// Apply confirmed rows only when the current board can represent the complete result.
export function mergePipelineMovement(pipeline,updates,filter={}){
 if(!pipeline?.pipeline?.id||!Array.isArray(updates)||!updates.length)return null;
 const known=new Map(pipeline.deals.map(deal=>[Number(deal.id),deal])),seen=new Set();
 for(const row of updates){
  const old=known.get(Number(row?.id));
  if(!old||seen.has(Number(row.id))||!old.workflow_uuid||row.workflow_uuid!==old.workflow_uuid||row.contact_id!==old.contact_id||!Number.isSafeInteger(row.workflow_version)||row.workflow_version<Number(old.workflow_version)||Number(row.pipeline_id)!==Number(pipeline.pipeline.id)||!pipeline.stages.some(stage=>Number(stage.id)===Number(row.stage_id))||!['open','won','lost'].includes(row.status))return null;
  // Classification can remove other businesses of this contact or create a customer record.
  if(row.commercial_excluded||row.commercial_type!==old.commercial_type)return null;
  seen.add(Number(row.id));known.set(Number(row.id),{...old,...row});
 }
 const matches=deal=>{
  if(filter.status&&filter.status!=='all'&&deal.status!==filter.status)return false;
  if(filter.start&&filter.end){const day=String(deal.status==='open'?(deal.admitted_at||deal.created_at||''):(deal.closed_at||'')).slice(0,10);if(day<filter.start||day>filter.end)return false;}
  return true;
 };
 return [...known.values()].filter(matches);
}
