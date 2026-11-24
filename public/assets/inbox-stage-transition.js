import {workflowMoveFields,workflowMoveGuard} from './workflow-move.js';
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export async function lossFields(api,isCurrent){
 const reasons=await api('/api/loss-reasons');if(!isCurrent())return null;
 const dialog=document.createElement('dialog');dialog.className='inbox-business-dialog';dialog.setAttribute('aria-label','Confirmar perda do negócio');
 dialog.innerHTML=`<header><h2>Qual foi o motivo da perda?</h2><button type="button" data-cancel aria-label="Cancelar perda">×</button></header><form><label>Motivo<select name="lost_reason_id" required><option value="">- Selecione -</option>${reasons.map(reason=>`<option value="${Number(reason.id)}">${escape(reason.name)}</option>`).join('')}</select></label><label>Próximo tratamento<select name="recovery_strategy" required><option value="">- Selecione -</option><option value="arquivar">Arquivar</option><option value="retomada">Retomada</option><option value="remarketing">Remarketing</option></select></label>${reasons.length?'':'<p role="alert">Cadastre um motivo de perda nas Preferências da empresa para continuar.</p>'}<div class="modal-actions"><button type="button" class="ghost-button" data-cancel>Cancelar</button><button type="submit" class="primary-button" ${reasons.length?'':'disabled'}>Confirmar perda</button></div></form>`;
 document.body.append(dialog);dialog.showModal();
 return new Promise(resolve=>{let result=null;const timer=setInterval(()=>{if(!dialog.isConnected||!isCurrent()){clearInterval(timer);dialog.close();}},300);dialog.querySelectorAll('[data-cancel]').forEach(button=>button.onclick=()=>dialog.close());dialog.querySelector('form').onsubmit=event=>{event.preventDefault();if(!isCurrent())return dialog.close();const data=Object.fromEntries(new FormData(event.currentTarget));result={lost_reason_id:Number(data.lost_reason_id),recovery_strategy:data.recovery_strategy};dialog.close();};dialog.addEventListener('close',()=>{clearInterval(timer);dialog.remove();resolve(result);},{once:true});});
}
export async function prepareInboxStageChange({api,deal,stages,stageId,payload,isCurrent=()=>true}){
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
 const values=Array.isArray(detail.stages)?workflowMoveFields({detail,toStageId:stageId,isCurrent}):null;
 return isCurrent()?{...guarded,...(values||{})}:null;
}
