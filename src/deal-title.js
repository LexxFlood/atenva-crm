import {hasManualContactName} from '../public/assets/contact-name.js';
function fields(contact){
 try{const value=typeof contact?.custom_fields==='string'?JSON.parse(contact.custom_fields):contact?.custom_fields;return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}catch{return {};}
}
export function preferredDealTitle(contact){
 const value=fields(contact).preferred_deal_title;
 return typeof value==='string'&&value.trim()&&value.trim().length<=180?value.trim():null;
}
// This is an initial title only. Existing business names remain independent.
export function defaultDealTitle(contact){
 const saved=preferredDealTitle(contact);if(saved)return saved;
 for(const value of [...(hasManualContactName(contact)?[contact?.name,contact?.whatsapp_profile_name]:[contact?.whatsapp_profile_name,contact?.name]),contact?.phone]){
  const name=String(value||'').trim();
  if(/[\p{L}\p{N}]/u.test(name)&&!['Novo contato','Contato sem nome'].includes(name)&&!/^(?:manual|import|instagram|meta-lead|google-lead):/i.test(name))return name.slice(0,180);
 }
 return 'Contato sem nome';
}
