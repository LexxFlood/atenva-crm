import {openInboxTagPopover} from './inbox-tags.js?v=20261113.2';
const bound=new WeakSet(),escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function bindInboxActions({list,api,getItems,onChange,onError,scope='',isCurrent=()=>list?.isConnected}){
 if(!list||bound.has(list))return;bound.add(list);
 async function open(event){
  const tagButton=event.target.closest('[data-contact-tags]');if(tagButton){event.preventDefault();event.stopPropagation();const item=getItems().find(c=>c.id===Number(tagButton.dataset.contactTags));if(item)await openInboxTagPopover({anchor:tagButton,api,scope,onError,contact:item,getItems,onChange,isCurrent});return;}
  const trigger=event.target.closest('[data-inbox-menu]'),row=event.target.closest('[data-inbox-row]');if(!row||(!trigger&&event.type!=='contextmenu'))return;event.preventDefault();event.stopPropagation();
  document.querySelector('[data-inbox-popup]')?.remove();const item=getItems().find(c=>c.id===Number(row.dataset.inboxRow));if(!item)return;const p=item.inbox_preferences||{},muted=p.muted_until==='forever'||Date.parse(p.muted_until)>Date.now();
  const menu=document.createElement('div');menu.className='inbox-action-menu';menu.dataset.inboxPopup='';menu.setAttribute('role','menu');const actions=[['archive',p.archived?'Desarquivar conversa':'Arquivar conversa'],['mute',muted?'Reativar notificações':'Silenciar notificações'],['pin',p.pinned?'Desafixar conversa':'Fixar conversa'],['assign','Atribuir conversa'],['read',item.unread_count?'Marcar como lida':'Marcar como não lida'],['favorite',p.favorite?'Remover dos Favoritos':'Adicionar aos Favoritos'],['tags','Editar tags do contato'],['list','Mudar lista'],['block',item.inbox_blocked?'Desbloquear envios no Atenva':'Bloquear envios no Atenva'],['clear','Limpar conversa para mim'],[p.deleted_before?'restore':'delete',p.deleted_before?'Restaurar conversa':'Ocultar conversa para mim']];
  menu.innerHTML=actions.map(([action,label])=>`<button type="button" role="menuitem" data-action="${action}">${escape(label)}</button>`).join('');document.body.append(menu);const rect=(trigger||row).getBoundingClientRect();menu.style.left=`${Math.max(8,Math.min(rect.right-menu.offsetWidth,innerWidth-menu.offsetWidth-8))}px`;menu.style.top=`${Math.max(8,Math.min(rect.bottom,innerHeight-menu.offsetHeight-8))}px`;trigger?.setAttribute('aria-expanded','true');
  const control=new AbortController(),close=()=>{menu.remove();control.abort();trigger?.setAttribute('aria-expanded','false');};document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target)&&e.target!==trigger)close();},{signal:control.signal});document.addEventListener('keydown',e=>{if(e.key==='Escape'){close();trigger?.focus();}if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();const buttons=[...menu.querySelectorAll('button')],index=buttons.indexOf(document.activeElement);buttons[(index+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus();}},{signal:control.signal});menu.querySelector('button').focus();
  const save=async body=>{await api(`/api/conversations/${item.id}/list-actions`,{method:'POST',body});await onChange();};
  const modal=(title,body)=>{const d=document.createElement('dialog');d.className='message-action-dialog inbox-edit-dialog';d.innerHTML=`<header><h3>${escape(title)}</h3><button type="button" data-close aria-label="Fechar">×</button></header>${body}<p role="alert" data-error></p>`;document.body.append(d);d.querySelector('[data-close]').onclick=()=>d.close();d.onclose=()=>d.remove();d.showModal();return d;};
  menu.onclick=async e=>{const action=e.target.closest('[data-action]')?.dataset.action;if(!action)return;close();try{
   if(['archive','pin','favorite'].includes(action))return await save({action,enabled:!p[{archive:'archived',pin:'pinned',favorite:'favorite'}[action]]});
   if(action==='read')return await save({action,unread:!item.unread_count});
   if(action==='restore')return await save({action});
   if(action==='mute'||action==='assign'||action==='list'){
    if(action==='mute'&&muted)return await save({action,hours:0});
    const users=action==='assign'?await api('/api/users?scope=team'):[];
    const options=action==='mute'?[[8,'8 horas'],[168,'1 semana'],[-1,'Sempre']]:action==='assign'?[[0,'Sem responsável'],...users.filter(u=>u.is_active).map(u=>[u.id,u.name])]:[['inbox','Caixa de entrada'],['archive','Arquivadas'],['favorite','Favoritas']];
    const d=modal(action==='assign'?'Atribuir conversa':action==='mute'?'Silenciar notificações':'Mudar lista',`<form><label>Escolha uma opção<select name="choice">${options.map(([v,n])=>`<option value="${escape(v)}" ${action==='assign'&&Number(v)===item.assigned_to?'selected':''}>${escape(n)}</option>`).join('')}</select></label><button type="submit">Salvar</button></form>`);
    d.querySelector('form').onsubmit=async e=>{e.preventDefault();const value=new FormData(e.target).get('choice');try{if(action==='list'){await save({action:'archive',enabled:value==='archive'});await save({action:'favorite',enabled:value==='favorite'});}else await save(action==='mute'?{action,hours:Number(value)}:{action,user_id:Number(value)||null});d.close();}catch(error){d.querySelector('[data-error]').textContent=error.message;}};return;
   }
   if(action==='tags'){await openInboxTagPopover({anchor:trigger||row,api,scope,onError,contact:item,getItems,onChange,isCurrent});return;}
   if(action==='block'){if(!item.inbox_blocked&&!confirm('Bloquear envios e desativar automações para este contato no Atenva? O bloqueio não altera o aplicativo WhatsApp do celular.'))return;return await save({action,enabled:!item.inbox_blocked});}
   if(['clear','delete'].includes(action)){if(!confirm('Esta ação vale para sua visualização no Atenva. O histórico da equipe e do WhatsApp será preservado. Continuar?'))return;await save({action,confirm:true});}
  }catch(error){onError(error.message);}};
 }
 list.addEventListener('click',open);list.addEventListener('contextmenu',open);
}
