import {recalculateContactQualification} from './qualification.js';
import {get,run,transaction,now} from './db.js';
import {contactTypes,isProspect,contactType} from '../public/assets/contact-type-policy.js';
export {isProspect,contactType};
export function canProspectContact(id,company){const contact=get('SELECT commercial_type,lifecycle,qualification FROM contacts WHERE id=? AND company_id=?',[id,company]);return Boolean(contact&&isProspect(contact));}
export function classifyContact(company,user,id,type){
 if(!contactTypes.some(([value])=>value===type))throw Object.assign(new Error('Selecione um tipo de contato válido.'),{statusCode:400});
 const contact=get('SELECT * FROM contacts WHERE id=? AND company_id=?',[id,company]);if(!contact)throw Object.assign(new Error('Contato não encontrado.'),{statusCode:404});
 return transaction(()=>{run('UPDATE contacts SET commercial_type=?,updated_at=? WHERE id=? AND company_id=?',[type,now(),id,company]);run("INSERT INTO activities(contact_id,actor_type,actor_id,action,description) VALUES(?,'human',?,'contact_classified',?)",[id,user,`Contato classificado como ${contactTypes.find(([value])=>value===type)[1]}.`]);const qualification=recalculateContactQualification(id);return {id,commercial_type:type,qualification};});
}
