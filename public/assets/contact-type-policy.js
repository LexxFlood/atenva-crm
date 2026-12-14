export const defaultContactTypes=Object.freeze([['lead','Lead'],['prospect','Prospect'],['customer','Cliente'],['staff','Colaborador'],['partner','Parceiro'],['other','Outros']].map(entry=>Object.freeze(entry)));
// Keep this array's identity: every existing selector imports the same catalog.
export const contactTypes=defaultContactTypes.map(entry=>[...entry]);
const contactTypeLabels=new Map(defaultContactTypes);
export function setContactTypes(items){
 const known=Array.isArray(items)?items.map(item=>Array.isArray(item)?{key:item[0],label:item[1],is_active:true}:item).filter(item=>typeof item?.key==='string'&&item.key&&typeof item.label==='string'&&item.label.trim()):[],next=known.filter(item=>item.is_active!==false&&item.is_active!==0&&!item.retired);
 if(!next.some(item=>item.key==='lead')||!next.some(item=>item.key==='customer'))throw new TypeError('Catálogo de tipos de contato inválido.');
 contactTypeLabels.clear();for(const item of known)contactTypeLabels.set(item.key,item.label);contactTypes.splice(0,contactTypes.length,...next.map(item=>[item.key,item.label]));return contactTypes;
}
export function resetContactTypes(){contactTypeLabels.clear();for(const [key,label]of defaultContactTypes)contactTypeLabels.set(key,label);contactTypes.splice(0,contactTypes.length,...defaultContactTypes.map(entry=>[...entry]));return contactTypes;}
export function canonicalContactType(value){value=typeof value==='string'?value.trim():value;if(['supplier','other'].includes(value))return 'other';if(['employee','collaborator','staff'].includes(value))return 'staff';if(['client','cliente'].includes(value))return 'customer';return typeof value==='string'&&value.trim()?value.trim():null;}
export function contactType(contact){return canonicalContactType(contact?.commercial_type)||((contact?.lifecycle==='customer'||contact?.qualification==='customer')?'customer':'lead');}
export function contactTypeLabel(contact){const key=contactType(contact);return contactTypeLabels.get(key)||key;}
// A contact can arrive through live updates before this browser's catalog is
// refreshed. Keep its selected identity visible without changing the catalog.
export function contactTypeOptions(contact){if(!contact)return contactTypes;const key=contactType(contact);return contactTypes.some(([value])=>value===key)?contactTypes:[...contactTypes,[key,contactTypeLabel(contact)]];}
export function isProspect(contact){return contactType(contact)==='lead';}
export function isInboundLead(contact){return contactType(contact)==='lead';}
export function contactAllowsPipeline(contact,kind){return contactType(contact)==='lead';}
