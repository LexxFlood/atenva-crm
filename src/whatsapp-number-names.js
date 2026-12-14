import {get,asJson} from './db.js';

const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
export const whatsappNumberNamesKey=companyId=>`whatsapp-number-names:${Number(companyId)}`;
export function whatsappNumberNames(companyId){
 const company=Number(companyId);if(!Number.isSafeInteger(company)||company<1)return {};
 const stored=asJson(get('SELECT value FROM settings WHERE key=?',[whatsappNumberNamesKey(company)])?.value,null);
 if(!object(stored)||stored.version!==1||!object(stored.names))return {};
 return Object.fromEntries(Object.entries(stored.names).filter(([phone,name])=>/^\d{1,40}$/.test(phone)&&typeof name==='string'&&name.length<=80&&!/[\u0000-\u001f\u007f]/.test(name)).map(([phone,name])=>[phone,name.trim()]));
}
export function withWhatsAppNumberNames(companyId,numbers){
 const names=whatsappNumberNames(companyId);
 return (Array.isArray(numbers)?numbers:[]).map(number=>({...number,friendly_name:names[String(number.phone_number_id??number.phoneNumberId)]||null}));
}
