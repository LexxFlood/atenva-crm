import {whatsappNumberOptionLabel} from './whatsapp-number-label.js';
const phone=value=>value==null||value===''?null:/^\d{1,40}$/.test(String(value))?String(value):null;
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function agentChannelPath(path,phoneNumberId){
 const selected=phone(phoneNumberId);if(!selected)return path;
 const url=new URL(path,'https://atenva.invalid');url.searchParams.set('phone_number_id',selected);
 return url.pathname+url.search+url.hash;
}

export function createAgentChannelSelection({state,scopedPreference,storage=null}){
 const scope=()=>scopedPreference('agent-channel');
 function value(){
  const key=scope();
  if(state.agentChannelState?.scope!==key){let saved=null;try{saved=phone(storage?.getItem(key));}catch{}
   state.agentChannelState={scope:key,selected:saved,revision:0,catalogRevision:0,channels:[],sessions:{},drafts:{},requests:{}};
   state.agentPhoneNumberId=saved;state.agentChannelScope=key;
  }
  return state.agentChannelState;
 }
 function select(next){const current=value(),selected=phone(next);if(current.selected!==selected){current.selected=selected;current.revision++;state.agentCommandSessionId=current.sessions[selected||'legacy']||null;}
  state.agentPhoneNumberId=selected;state.agentChannelScope=current.scope;
  try{if(selected)storage?.setItem(current.scope,selected);else storage?.removeItem(current.scope);}catch{}
  return selected;
 }
 function catalog(result){
  const list=result?.channels||result?.numbers;if(!Array.isArray(list))return value().channels;
  const current=value(),signature=items=>items.map(item=>item.phone_number_id).sort().join(',');
  const channels=[...new Map(list.filter(item=>phone(item.phone_number_id)).map(item=>[String(item.phone_number_id),{...item,phone_number_id:String(item.phone_number_id)}])).values()];
  if(signature(current.channels)!==signature(channels))current.catalogRevision=(current.catalogRevision||0)+1;
  current.channels=channels;
  const owned=new Set(current.channels.map(item=>item.phone_number_id)),server=phone(result.selected_phone_number_id);
  if(!owned.has(current.selected))select(owned.has(server)?server:current.channels[0]?.phone_number_id||null);
  return current.channels;
 }
 return {current:()=>value().selected,scope,select,catalog,channels:()=>value().channels,
  snapshot:()=>{const current=value();return {scope:current.scope,phone:current.selected,revision:current.revision,catalogRevision:current.catalogRevision||0};},
  matches:snapshot=>{const current=value();return Boolean(snapshot)&&current.scope===snapshot.scope&&current.selected===snapshot.phone&&current.revision===snapshot.revision&&(current.catalogRevision||0)===(snapshot.catalogRevision||0);},
  session(id){const current=value(),key=current.selected||'legacy';if(arguments.length){current.sessions[key]=id||null;state.agentCommandSessionId=id||null;}return current.sessions[key]||null;},
  draft(text){const current=value(),key=current.selected||'legacy';if(arguments.length)current.drafts[key]=String(text||'');return current.drafts[key]||'';},
  request(record){const current=value(),key=current.selected||'legacy';if(arguments.length)current.requests[key]=record;return current.requests[key]||null;},
  finishRequest(snapshot,id){const current=value();if(current.scope!==snapshot?.scope)return false;const key=snapshot.phone||'legacy';if(current.requests[key]?.id!==id)return false;delete current.requests[key];return true;}
 };
}

export function agentChannelPicker(channels,selected,{attribute='data-agent-channel',label='Número de WhatsApp'}={}){
 if(!Array.isArray(channels)||channels.length<2)return '';
 return `<label class="agent-channel-picker">${escape(label)}<select ${attribute} aria-label="${escape(label)}">${channels.map(item=>`<option value="${escape(item.phone_number_id)}" ${String(item.phone_number_id)===selected?'selected':''}>${escape(whatsappNumberOptionLabel(item))}</option>`).join('')}</select><small>O agente e o conhecimento são próprios deste número.</small></label>`;
}

export function ensureAgentChannelStyles(document){
 if(!document?.head||document.getElementById?.('agent-channel-style'))return;
 const link=document.createElement('link');link.id='agent-channel-style';link.rel='stylesheet';link.href='/assets/agent-channel-selection.css?v=20261201.1';document.head.append(link);
}
