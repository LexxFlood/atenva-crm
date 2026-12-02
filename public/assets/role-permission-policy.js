export const permissionGroups=[
 {id:'account',name:'Configurações da conta',actions:[['view','Ver configurações da conta'],['users.manage','Gerenciar a equipe da empresa'],['invite','Convidar usuários para a empresa'],['intelligence.manage','Configurar a inteligência da plataforma']]},
 {id:'agent',name:'Agente Atenva',actions:[['access','Acessar e configurar o Agente Atenva']]},
 {id:'knowledge',name:'Conhecimento',actions:[['access','Acessar e gerenciar o Conhecimento']]},
 {id:'contact_types',name:'Tipos de contato',actions:[['create','Criar tipo de contato'],['edit','Editar tipo de contato'],['delete','Excluir tipo de contato'],['reorder','Reordenar tipos de contato']]},
 {id:'deals',name:'Negócios',actions:[['create','Criar negócio'],['edit','Editar, mover e encerrar negócio'],['delete','Excluir negócio']]},
 {id:'pipelines',name:'Funis',actions:[['create','Criar funil'],['edit','Editar funil, etapas e regras de avanço'],['override','Movimentar fora das regras com justificativa']]},
 {id:'tasks',name:'Tarefas',actions:[['create','Criar tarefa'],['edit','Editar e concluir tarefa'],['delete','Excluir tarefa']]},
 {id:'conversations',name:'Conversas',actions:[['create','Criar conversa manualmente'],['edit','Alterar atendimento e responsável'],['delete','Ocultar ou limpar conversa']]},
 {id:'menu',name:'Menu lateral',actions:[['organize','Organizar itens do menu']]},
 {id:'loss_reasons',name:'Motivos de perda',actions:[['create','Criar motivo'],['edit','Editar nome do motivo'],['delete','Excluir motivo'],['reorder','Reordenar motivos']]},
 {id:'lead_sources',name:'Origens',actions:[['create','Criar origem'],['edit','Editar origem'],['delete','Excluir origem'],['reorder','Reordenar origens']]},
 {id:'tracking',name:'Rastreamento de origem',actions:[['manage','Gerenciar links e instalação no site']]},
 {id:'revenue',name:'Inteligência de receita',actions:[['view','Ver atribuição e receita'],['record','Registrar e corrigir vendas'],['correct','Corrigir origem com auditoria'],['manage','Configurar destinos e reprocessar conversões'],['privacy','Gerenciar consentimento e dados do titular']]},
 {id:'task_types',name:'Tipos de tarefa',actions:[['create','Criar tipo'],['edit','Editar nome, ícone e cor'],['delete','Excluir tipo'],['reorder','Reordenar tipos']]}
];
export const permissionKeys=permissionGroups.flatMap(group=>group.actions.map(([action])=>`${group.id}.${action}`));
export const configurableRoles=['manager','agent'];
export const accountWritePermissions=['account.users.manage','account.invite','account.intelligence.manage'];
export const contactTypePermissionKeys=['contact_types.create','contact_types.edit','contact_types.delete','contact_types.reorder'];
export const isDelegatedWorkspacePermission=key=>['agent.access','knowledge.access',...contactTypePermissionKeys].includes(key);
export function defaultRolePermissions(role){
 return Object.fromEntries(permissionKeys.map(key=>{
  const allowed=key.startsWith('contact_types.')?false:['agent.access','knowledge.access'].includes(key)?role==='manager':key!=='account.intelligence.manage'&&(role==='manager'||(role==='agent'&&!key.startsWith('account.')&&!['deals.delete','pipelines.create','pipelines.edit','pipelines.override'].includes(key)&&!key.startsWith('loss_reasons.')&&!key.startsWith('task_types.')&&!key.startsWith('lead_sources.')&&!key.startsWith('tracking.')&&!key.startsWith('revenue.')));
  return [key,allowed];
 }));
}
export function canUse(user,key){
 if(!user||!permissionKeys.includes(key))return false;
 const role=user.companyRole??user.role;
 if(isDelegatedWorkspacePermission(key)){
  // A selected tenant membership outranks cached global flags for delegated
  // workspaces. The server resolves this membership and its grants afresh.
  if(['owner','admin'].includes(role)||user.companyRole==null&&user.isMaster)return true;
  if(!configurableRoles.includes(role))return false;
  return Object.hasOwn(user.permissions||{},key)?user.permissions[key]===true:defaultRolePermissions(role)[key]===true;
 }
 if(user.isMaster||user.role==='admin'||['owner','admin'].includes(user.companyRole))return true;
 if(user.role==='agent'&&accountWritePermissions.includes(key))return false;
 return Object.hasOwn(user.permissions||{},key)?user.permissions[key]===true:defaultRolePermissions(user.role)[key]===true;
}
export const canConfigureContactTypes=user=>contactTypePermissionKeys.some(key=>canUse(user,key));
