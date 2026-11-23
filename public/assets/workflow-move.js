// Manual moves carry concurrency metadata without requesting confirmation.
export function workflowMoveFields({detail,toStageId=null,status,isCurrent=()=>true}){
 if(!isCurrent())return null;
 if(!detail?.deal||!detail.etag)throw new Error('Atualize os dados do negócio antes de mover.');
 const stages=detail.stages||[],selected=Number(toStageId)||null;
 const target=selected?stages.find(stage=>Number(stage.id)===selected):stages.find(stage=>stage.type===(status==='won'?'WON':status==='lost'?'LOST':''))||stages.find(stage=>Number(stage.id)===Number(detail.deal.stage_id));
 if(!target||target.is_visible===false||target.is_visible===0)throw new Error('Esta etapa não está disponível no funil do negócio.');
 const outcome=target.type==='WON'?'won':['LOST','ARCHIVED'].includes(target.type)?'lost':null;
 const targetStatus=selected&&outcome?outcome:status||outcome||'open';
 return {workflow_expected_version:detail.etag,status:targetStatus,reopen:detail.deal.status!=='open'&&targetStatus==='open'};
}
