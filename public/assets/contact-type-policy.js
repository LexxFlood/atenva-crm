export const contactTypes=[['lead','Lead'],['customer','Cliente'],['staff','Colaborador'],['supplier','Fornecedor'],['partner','Parceiro'],['other','Outro']];
export function contactType(contact){return contact?.commercial_type|| ((contact?.lifecycle==='customer'||contact?.qualification==='customer')?'customer':'lead');}
export function isProspect(contact){return contactType(contact)==='lead';}
