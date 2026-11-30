import {workflowMoveFields,workflowMoveGuard} from './workflow-move.js';
import {openLossReasonPrompt} from './loss-reason-input.js';
export const lossFields=(api,isCurrent)=>openLossReasonPrompt({api,isCurrent});
export async function prepareInboxStageChange({api,deal,stages,stageId,payload,isCurrent=()=>true,requestLoss=lossFields}){
 if(!isCurrent())return null;
 let guarded=workflowMoveGuard(deal,payload),detail;
 // The open editor already owns the selected business version. The mutation
 // validates it atomically; another read cannot make that version safer.
 if(guarded)detail={deal,etag:guarded.workflow_expected_version,stages};
 else{
  detail=await api(`/api/deals/${deal.id}/workflow`,{fresh:true});if(!isCurrent())return null;
  if(Number(detail.deal?.id)!==Number(deal.id)||deal.workflow_uuid&&detail.deal.workflow_uuid!==deal.workflow_uuid)throw new Error('O negócio mudou. Reabra os dados antes de alterar a etapa.');
  guarded=workflowMoveGuard(detail.deal,payload);
  if(!guarded||detail.etag!==guarded.workflow_expected_version)throw new Error('O negócio mudou. Reabra os dados antes de alterar a etapa.');
 }
 const values=Array.isArray(detail.stages)?workflowMoveFields({detail:{...detail,stages:detail.stages.map(stage=>({...stage,type:stage.type||stage.stage_type}))},toStageId:stageId,isCurrent}):null;
 if(values?.status==='lost'){const loss=await requestLoss(api,isCurrent);if(!loss||!isCurrent())return null;Object.assign(values,loss);}
 return isCurrent()?{...guarded,...(values||{})}:null;
}
