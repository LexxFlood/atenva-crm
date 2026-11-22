const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export async function lossFields(api,isCurrent){
 const reasons=await api('/api/loss-reasons');if(!isCurrent())return null;
 const dialog=document.createElement('dialog');dialog.className='inbox-business-dialog';dialog.setAttribute('aria-label','Confirmar perda do negócio');
 dialog.innerHTML=`<header><h2>Qual foi o motivo da perda?</h2><button type="button" data-cancel aria-label="Cancelar perda">×</button></header><form><label>Motivo<select name="lost_reason_id" required><option value="">- Selecione -</option>${reasons.map(reason=>`<option value="${Number(reason.id)}">${escape(reason.name)}</option>`).join('')}</select></label><label>Próximo tratamento<select name="recovery_strategy" required><option value="">- Selecione -</option><option value="arquivar">Arquivar</option><option value="retomada">Retomada</option><option value="remarketing">Remarketing</option></select></label>${reasons.length?'':'<p role="alert">Cadastre um motivo de perda nas Preferências da empresa para continuar.</p>'}<div class="modal-actions"><button type="button" class="ghost-button" data-cancel>Cancelar</button><button type="submit" class="primary-button" ${reasons.length?'':'disabled'}>Confirmar perda</button></div></form>`;
 document.body.append(dialog);dialog.showModal();
 return new Promise(resolve=>{let result=null;const timer=setInterval(()=>{if(!dialog.isConnected||!isCurrent()){clearInterval(timer);dialog.close();}},300);dialog.querySelectorAll('[data-cancel]').forEach(button=>button.onclick=()=>dialog.close());dialog.querySelector('form').onsubmit=event=>{event.preventDefault();if(!isCurrent())return dialog.close();const data=Object.fromEntries(new FormData(event.currentTarget));result={lost_reason_id:Number(data.lost_reason_id),recovery_strategy:data.recovery_strategy};dialog.close();};dialog.addEventListener('close',()=>{clearInterval(timer);dialog.remove();resolve(result);},{once:true});});
}
export async function prepareInboxStageChange({api,deal,stageId,payload,isCurrent=()=>true,canOverride=false}){
 const detail=await api(`/api/deals/${deal.id}/workflow`,{fresh:true});if(!isCurrent())return null;
 if(detail.deal.workflow_uuid!==deal.workflow_uuid||detail.etag!==`${deal.workflow_uuid}:${deal.workflow_version}`)throw new Error('O negócio mudou. Reabra os dados antes de alterar a etapa.');
 const target=detail.stages.find(stage=>stage.id===stageId);if(!target)throw new Error('Esta etapa não está disponível no funil do negócio.');
 let result={...payload};
 if(detail.enabled){const {workflowMovePrompt}=await import('./pipeline-workflow.js');const values=await workflowMovePrompt({detail,toStageId:stageId,canOverride,isCurrent});if(!values||!isCurrent())return null;result={...result,...values};}
 else if(target.type==='WON'&&!window.confirm(`Confirmar o ganho do negócio “${deal.title}”?`))return null;
 if(['LOST','ARCHIVED'].includes(target.type)){const values=await lossFields(api,isCurrent);if(!values)return null;result={...result,...values};}
 return isCurrent()?result:null;
}
