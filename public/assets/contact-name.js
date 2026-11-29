const clean=value=>String(value??'').trim();
const usable=value=>/[\p{L}\p{N}]/u.test(clean(value));
function customFields(record){try{const value=typeof record?.custom_fields==='string'?JSON.parse(record.custom_fields):record?.custom_fields;return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}catch{return {};}}
export function hasManualContactName(record={}){return record.contact_name_manual===true||record.contact_name_manual===1||customFields(record).contact_name_manual===true;}
// A CRM edit changes the person's display identity, while the original provider
// profile and an independently named commercial opportunity remain intact.
export function contactName(record={}){
 const canonical=record.contact_name??record.name;
 const candidates=[record.contact_display_name,record.display_name,...(record.channel==='instagram'||hasManualContactName(record)?[canonical,record.whatsapp_profile_name]:[record.whatsapp_profile_name,canonical]),record.phone];
 return candidates.map(clean).find(usable)||'';
}
