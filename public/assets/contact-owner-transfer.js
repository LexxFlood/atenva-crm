const positive=value=>Number.isSafeInteger(Number(value))&&Number(value)>0;
const roles={admin:'Administrador',manager:'Gestor',agent:'Atendente'};
const ownerValue=value=>value===null?null:positive(value)?Number(value):undefined;

// Loading and choosing a destination never changes the contact's owner.
export function createContactOwnerTransfer({root,conversationId,api,isCurrent,canEdit,escapeHtml,icon=()=>'',ownerId=null,onChange=()=>{}}){
 const esc=value=>escapeHtml(String(value??''));
 let destroyed=false,generation=0,owners=[],owner=ownerValue(ownerId)??null,contactId=null,selected='',loaded=false,reading=false,saving=false,error='',uncertain=false,liveRevision=0;
 const current=()=>!destroyed&&root.isConnected!==false&&isCurrent();
 const permitted=()=>current()&&canEdit();
 function parse(data){
  if(!data||Number(data.conversation_id)!==Number(conversationId)||!positive(data.contact_id)||!Array.isArray(data.owners)||ownerValue(data.owner_id)===undefined)throw Error('Não foi possível carregar os responsáveis deste contato.');
  return {contactId:Number(data.contact_id),owner:ownerValue(data.owner_id),owners:data.owners.filter(item=>positive(item?.id)&&typeof item.name==='string'&&Object.hasOwn(roles,item.role)&&item.is_active!==false).map(item=>({id:Number(item.id),name:item.name,role:item.role}))};
 }
 function paint(){
  if(!current())return;
  const enabled=permitted()&&loaded&&!reading&&!saving,currentOwner=owners.find(item=>item.id===owner),changed=positive(selected)&&Number(selected)!==owner;
  root.innerHTML=`<div class="contact-owner-transfer-heading"><h4>Transferir o contato</h4><button type="button" class="link-button" data-owner-refresh aria-label="Atualizar responsáveis" ${reading||saving?'disabled':''}>${icon('refresh')}</button></div><p class="contact-owner-transfer-note" data-current-owner>Responsável atual: <strong>${esc(currentOwner?.name||(owner?'Responsável indisponível':'Sem responsável'))}</strong></p>${!loaded&&reading?'<p class="contact-owner-transfer-note" role="status">Carregando responsáveis…</p>':''}<label class="contact-owner-transfer-label">Novo responsável<select data-contact-owner aria-label="Selecionar usuário para transferir o contato" ${enabled&&owners.length?'':'disabled'}><option value="">— Selecionar usuário —</option>${owners.map(item=>`<option value="${item.id}" ${String(item.id)===selected?'selected':''}>${esc(item.name)} · ${roles[item.role]}</option>`).join('')}</select></label><p class="contact-owner-transfer-note">Transfere as conversas, os negócios em aberto e as tarefas pendentes deste contato nesta empresa.</p>${loaded&&!owners.length?'<p class="contact-owner-transfer-note">Nenhum usuário ativo disponível nesta empresa.</p>':''}${!canEdit()?'<p class="contact-owner-transfer-note">Você não tem permissão para transferir contatos.</p>':''}<p data-owner-error role="alert" ${error?'':'hidden'}>${esc(error)}</p><button type="button" class="soft-button" data-owner-transfer ${enabled&&changed&&!uncertain?'':'disabled'} ${saving?'aria-busy="true"':''}>${saving?'Transferindo…':'Transferir contato'}</button>`;
  root.querySelector('[data-contact-owner]').onchange=event=>{if(!permitted()||reading||saving)return;selected=owners.some(item=>String(item.id)===event.target.value)?event.target.value:'';paint();};
  root.querySelector('[data-owner-refresh]').onclick=()=>load();
  root.querySelector('[data-owner-transfer]').onclick=()=>transfer();
 }
 async function load(){
  if(!current()||reading||saving)return;const ticket=++generation,revision=liveRevision;reading=true;error='';paint();
  try{const data=parse(await api(`/api/conversations/${conversationId}/transfer`,{fresh:true}));if(!current()||ticket!==generation)return;owners=data.owners;contactId=data.contactId;if(revision===liveRevision)owner=data.owner;loaded=true;uncertain=false;if(!owners.some(item=>String(item.id)===selected))selected='';}
  catch(problem){if(current()&&ticket===generation)error=problem.message||'Não foi possível carregar os responsáveis.';}
  finally{if(ticket===generation){reading=false;paint();}}
 }
 async function transfer(){
  const target=Number(selected);if(!permitted()||!loaded||reading||saving||uncertain||target===owner||!owners.some(item=>item.id===target))return;
  const ticket=++generation;saving=true;error='';paint();
  try{const result=await api(`/api/conversations/${conversationId}/transfer`,{method:'POST',body:{owner_id:target},timeoutMs:35000});if(!current()||ticket!==generation)return;
   if(Number(result?.owner_id??result?.transfer?.owner_id)!==target||Number(result?.contact_id??result?.transfer?.contact_id??result?.conversation?.contact_id)!==contactId||result.conversation&&Number(result.conversation.id)!==Number(conversationId))throw Error('Não foi possível confirmar a transferência deste contato.');
   owner=target;selected='';liveRevision++;uncertain=false;try{await onChange(result);}catch{if(current())error='Contato transferido. Atualize a conversa para conferir os dados mais recentes.';}
  }catch(problem){if(current()&&ticket===generation){uncertain=true;error=`${problem.message||'Não foi possível confirmar a transferência.'} Atualize os responsáveis antes de tentar novamente.`;}}
  finally{if(ticket===generation){saving=false;paint();}}
 }
 function sync(value){
  const next=ownerValue(value);if(!current()||next===undefined||owner===next)return;owner=next;liveRevision++;if(!saving)paint();
 }
 function destroy(){destroyed=true;generation++;}
 paint();return {load,refresh:load,sync,destroy};
}
