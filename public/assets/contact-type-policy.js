export const contactTypes=[['lead','Lead'],['prospect','Prospect'],['customer','Cliente'],['staff','Colaborador'],['partner','Parceiro'],['other','Outros']];
export function contactType(contact){const value=contact?.commercial_type;if(['supplier','other'].includes(value))return 'other';if(['employee','collaborator','staff'].includes(value))return 'staff';return contactTypes.some(([type])=>type===value)?value:((contact?.lifecycle==='customer'||contact?.qualification==='customer')?'customer':'lead');}
export function isProspect(contact){return ['lead','prospect'].includes(contactType(contact));}
export function isInboundLead(contact){return contactType(contact)==='lead';}
export function contactAllowsPipeline(contact,kind){const type=contactType(contact);return type==='customer'?kind==='customers':['lead','prospect'].includes(type)&&kind!=='customers';}
