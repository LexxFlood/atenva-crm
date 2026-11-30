const positive=value=>Number.isSafeInteger(Number(value))&&Number(value)>0;
const roles={admin:'Administrador',manager:'Gestor',agent:'Atendente'};
const ownerValue=value=>value===null?null:positive(value)?Number(value):undefined;

// Discovery is read-only. An explicit selection saves the new responsible user once.
export function createContactOwnerTransfer({root,conversationId,api,isCurrent,canEdit,escapeHtml,icon=()=>'',ownerId=null,onChange=()=>{}}){
 const esc=value=>escapeHtml(String(value??''));
 let destroyed=false,generation=0,owners=[],owner=ownerValue(ownerId)??null,contactId=null,savingTarget=null,loaded=false,reading=false,saving=false,error='',uncertain=false,liveRevision=0;
 const current=()=>!destroyed&&root.isConnected!==false&&isCurrent();
 const permitted=()=>current()&&canEdit();
 function parse(data){
  if(!data||Number(data.conversation_id)!==Number(conversationId)||!positive(data.contact_id)||!Array.isArray(data.owners)||ownerValue(data.owner_id)===undefined)throw Error('Não foi possível carregar os responsáveis deste contato.');
  return {contactId:Number(data.contact_id),owner:ownerValue(data.owner_id),owners:data.owners.filter(item=>positive(item?.id)&&typeof item.name==='string'&&Object.hasOwn(roles,item.role)&&item.is_active!==false&&item.is_active!==0).map(item=>({id:Number(item.id),name:item.name,role:item.role}))};
 }
 function paint(){
  if(!current())return;
  const enabled=permitted()&&loaded&&!reading&&!saving&&!uncertain,displayedOwner=saving?savingTarget:owner,currentOwner=owners.find(item=>item.id===displayedOwner);
  const ownerOptions=owners.map(item=>`<option value="${item.id}" ${item.id===displayedOwner?'selected':''}>${esc(item.name)} · ${roles[item.role]}</option>`).join('');
  root.innerHTML=`<div class="contact-owner-transfer-heading"><h4>Responsável do negócio</h4><button type="button" class="link-button" data-owner-refresh aria-label="Atualizar responsáveis" ${reading||saving?'disabled':''}>${icon('refresh')}</button></div><label class="contact-owner-transfer-label">Responsável<select data-contact-owner aria-label="Responsável do negócio" ${enabled?'':'disabled'} ${saving?'aria-busy="true"':''}><option value="" ${!displayedOwner?'selected':''}>— Selecionar usuário —</option>${displayedOwner&&!currentOwner?`<option value="${displayedOwner}" selected disabled>Responsável indisponível</option>`:''}${ownerOptions}</select></label><p class="contact-owner-transfer-note">A seleção é salva automaticamente nas conversas, nos negócios em aberto e nas tarefas pendentes deste contato. Selecione a primeira opção para deixar sem responsável.</p><p class="contact-owner-transfer-note" data-owner-status role="status" ${reading||saving?'':'hidden'}>${saving?'Atualizando responsável…':reading?'Carregando responsáveis…':''}</p>${loaded&&!owners.length?'<p class="contact-owner-transfer-note">Nenhum usuário ativo disponível nesta empresa.</p>':''}${!canEdit()?'<p class="contact-owner-transfer-note">Você não tem permissão para alterar o responsável.</p>':''}<p data-owner-error role="alert" ${error?'':'hidden'}>${esc(error)}</p>`;
  root.querySelector('[data-contact-owner]').onchange=event=>{if(!permitted()||reading||saving||uncertain)return;const target=event.target.value===''?null:Number(event.target.value);if(target!==null&&!owners.some(item=>item.id===target)){paint();return;}return transfer(target);};
  root.querySelector('[data-owner-refresh]').onclick=()=>load();
 }
 async function load(){
  if(!current()||reading||saving)return;const ticket=++generation,revision=liveRevision;reading=true;error='';paint();
  try{const data=parse(await api(`/api/conversations/${conversationId}/transfer`,{fresh:true}));if(!current()||ticket!==generation)return;owners=data.owners;contactId=data.contactId;if(revision===liveRevision)owner=data.owner;loaded=true;uncertain=false;}
  catch(problem){if(current()&&ticket===generation)error=problem.message||'Não foi possível carregar os responsáveis.';}
  finally{if(ticket===generation){reading=false;paint();}}
 }
 async function transfer(target){
  if(!permitted()||!loaded||reading||saving||uncertain||target===owner||target!==null&&!owners.some(item=>item.id===target))return;
  const ticket=++generation;saving=true;savingTarget=target;error='';paint();
  try{const result=await api(`/api/conversations/${conversationId}/transfer`,{method:'POST',body:{owner_id:target},timeoutMs:35000});if(!current()||ticket!==generation)return;
   const acknowledgedOwner=Object.hasOwn(result||{},'owner_id')?ownerValue(result.owner_id):Object.hasOwn(result?.transfer||{},'owner_id')?ownerValue(result.transfer.owner_id):undefined;
   if(acknowledgedOwner!==target||Number(result?.contact_id??result?.transfer?.contact_id??result?.conversation?.contact_id)!==contactId||result.conversation&&Number(result.conversation.id)!==Number(conversationId))throw Error('Não foi possível confirmar a transferência deste contato.');
   owner=target;liveRevision++;uncertain=false;try{await onChange(result);}catch{if(current())error='Contato transferido. Atualize a conversa para conferir os dados mais recentes.';}
  }catch(problem){if(current()&&ticket===generation){uncertain=true;error=`${problem.message||'Não foi possível confirmar a transferência.'} Atualize os responsáveis antes de tentar novamente.`;}}
  finally{if(ticket===generation){saving=false;savingTarget=null;paint();}}
 }
 function sync(value){
  const next=ownerValue(value);if(!current()||next===undefined||owner===next)return;owner=next;liveRevision++;if(!saving)paint();
 }
 function destroy(){destroyed=true;generation++;}
 paint();return {load,refresh:load,sync,destroy};
}
