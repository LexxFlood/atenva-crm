const value=input=>typeof input==='string'||typeof input==='number'?String(input).trim():'';
const friendly=number=>value(number?.friendly_name??number?.friendlyName);
const phone=number=>value(number?.display_phone_number??number?.displayPhoneNumber)||value(number?.phone_number_id??number?.phoneNumberId);
const verified=number=>value(number?.verified_name??number?.verifiedName);
export function whatsappNumberLabel(number){return friendly(number)||phone(number)||verified(number)||'Número cadastrado';}
export function whatsappNumberSecondary(number){
 const primary=whatsappNumberLabel(number);
 return [...new Set([phone(number),verified(number)].filter(part=>part&&part!==primary))].join(' · ');
}
export function whatsappNumberOptionLabel(number){return [whatsappNumberLabel(number),whatsappNumberSecondary(number)].filter(Boolean).join(' · ');}
