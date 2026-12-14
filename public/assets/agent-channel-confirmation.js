import {whatsappNumberOptionLabel} from './whatsapp-number-label.js';
import {createAgentChannelSelection,ensureAgentChannelStyles} from './agent-channel-selection.js';

const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const protectedViews=new Set(['agent','knowledge']);

// A saved phone is a suggestion. Only a confirmation made during this visit
// authorizes loading a multi-number workspace.
export function createAgentChannelConfirmation({state,scopedPreference,storage=null,document}){
 const selection=createAgentChannelSelection({state,scopedPreference,storage});
 let sequence=0,active=null,pending=null;
 const clearData=()=>{
  state.agentConfig=null;state.agentRuns=[];state.agentLearning=[];state.agentCommandSessions=[];state.agentCommandSessionId=null;state.knowledge=[];
  for(const view of protectedViews){const host=document?.querySelector?.(`#view-${view}`);if(host)host.innerHTML='';}
  document?.querySelectorAll?.('.agent-settings-dialog,.conversation-learning-dialog').forEach(dialog=>dialog.close?.());
  const knowledgeModal=document?.querySelector?.('#knowledge-modal');if(knowledgeModal)knowledgeModal.hidden=true;
  document?.querySelector?.('#knowledge-form')?.reset?.();
 };
 function invalidate(){
  sequence++;active=null;state.agentChannelConfirmation=null;clearData();
  if(pending){const old=pending;pending=null;old.resolve(null);}
 }
 function matches(authorization){return Boolean(authorization)&&active===authorization&&protectedViews.has(authorization.view)&&authorization.sequence===sequence&&authorization.isCurrent()&&selection.matches(authorization.snapshot);}
 function context(view){return active?.view===view&&matches(active)?active:null;}
 async function enter({view,visitKey,api,isCurrent,host,onCancel,preferredPhone=null}){
  if(!protectedViews.has(view))return null;
  if(active?.view===view&&active.visitKey===visitKey&&matches(active))return active;
  invalidate();
  const ticket=sequence,scope=selection.scope(),initial=selection.snapshot();
  const current=()=>ticket===sequence&&scope===selection.scope()&&isCurrent()&&host?.isConnected!==false;
  const unchanged=()=>current()&&selection.matches(initial);
  if(!current())return null;
  const loading=()=>{host.innerHTML='<section class="agent-channel-confirmation" role="status"><p>Carregando os números de WhatsApp…</p></section>';host.classList?.remove('is-loading');};
  ensureAgentChannelStyles(document);loading();
  let catalog;
  for(;;){
   try{catalog=await api('/api/agent/channels',{fresh:true});if(!Array.isArray(catalog?.channels)&&!Array.isArray(catalog?.numbers))throw new Error('Não foi possível confirmar os números desta empresa.');break;}
   catch(error){
    if(!unchanged())return null;
    host.innerHTML=`<section class="agent-channel-confirmation"><div class="agent-channel-confirmation-card"><h2>Não foi possível confirmar os números</h2><p role="alert">${escape(error.message||'Tente novamente.')}</p><div class="agent-channel-confirmation-actions"><button type="button" class="ghost-button" data-agent-channel-confirm-cancel>Cancelar</button><button type="button" class="primary-button" data-agent-channel-confirm-retry>Tentar novamente</button></div></div></section>`;
    const retry=await new Promise(resolve=>{
     pending={resolve,ticket};const finish=result=>{if(pending?.ticket===ticket)pending=null;resolve(result);};
     host.querySelector('[data-agent-channel-confirm-retry]')?.addEventListener('click',()=>finish(unchanged()));
     host.querySelector('[data-agent-channel-confirm-cancel]')?.addEventListener('click',()=>{if(!unchanged()){finish(null);return;}invalidate();host.innerHTML='';finish(null);onCancel?.();});
    });
    if(!retry||!unchanged())return null;loading();
   }
  }
  if(!unchanged())return null;
  selection.catalog(catalog);
  const channels=selection.channels(),suggested=channels.some(item=>item.phone_number_id===String(preferredPhone))?String(preferredPhone):selection.current();
  let snapshot=selection.snapshot();
  const gateCurrent=()=>current()&&selection.matches(snapshot);
  const authorize=selected=>{
   if(!gateCurrent()||channels.length&& !channels.some(item=>item.phone_number_id===selected))return null;
   selection.select(selected);snapshot=selection.snapshot();state.agentCommandSessionId=selection.session();
   active={view,visitKey,sequence:ticket,snapshot,phoneNumberId:snapshot.phone,isCurrent};state.agentChannelConfirmation=active;
   return active;
  };
  if(channels.length<2)return authorize(selection.current());
  const title=view==='agent'?'Agente Atenva':'Conhecimento';
  host.innerHTML=`<section class="agent-channel-confirmation" aria-labelledby="agent-channel-confirm-title"><div class="agent-channel-confirmation-card"><span class="agent-channel-confirmation-eyebrow">${escape(title)}</span><h2 id="agent-channel-confirm-title">Qual número de WhatsApp você quer configurar?</h2><p>Confirme o número para abrir o agente e o conhecimento específicos dele.</p><form data-agent-channel-confirm-form><label>Número de WhatsApp<select data-agent-channel-confirm-select aria-label="Número de WhatsApp" required>${channels.map(item=>`<option value="${escape(item.phone_number_id)}"${item.phone_number_id===suggested?' selected':''}>${escape(whatsappNumberOptionLabel(item))}</option>`).join('')}</select></label><p class="agent-channel-confirmation-note">As alterações serão aplicadas somente ao número confirmado. Ao entrar novamente neste menu, confirme o número outra vez.</p><div class="agent-channel-confirmation-actions"><button type="button" class="ghost-button" data-agent-channel-confirm-cancel>Cancelar</button><button type="submit" class="primary-button">Confirmar número</button></div></form></div></section>`;
  return new Promise(resolve=>{
   pending={resolve,ticket};
   const finish=result=>{if(pending?.ticket===ticket)pending=null;resolve(result);};
   host.querySelector('[data-agent-channel-confirm-form]')?.addEventListener('submit',event=>{
    event.preventDefault();if(!gateCurrent()){finish(null);return;}
    const selected=host.querySelector('[data-agent-channel-confirm-select]')?.value,authorization=authorize(selected);
    if(authorization)finish(authorization);
   });
   host.querySelector('[data-agent-channel-confirm-cancel]')?.addEventListener('click',()=>{
    if(!gateCurrent()){finish(null);return;}
    invalidate();host.innerHTML='';finish(null);onCancel?.();
   });
   host.querySelector('[data-agent-channel-confirm-select]')?.focus?.();
  });
 }
 return {enter,context,matches,invalidate};
}
