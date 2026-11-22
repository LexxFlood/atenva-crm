export const permissionGroups=[
 {id:'deals',name:'Negócios',actions:[['create','Criar negócio'],['edit','Editar, mover e encerrar negócio'],['delete','Excluir negócio']]},
 {id:'pipelines',name:'Funis',actions:[['create','Criar funil'],['edit','Editar funil, etapas e regras de avanço'],['override','Movimentar fora das regras com justificativa']]},
 {id:'tasks',name:'Tarefas',actions:[['create','Criar tarefa'],['edit','Editar e concluir tarefa'],['delete','Excluir tarefa']]},
 {id:'conversations',name:'Conversas',actions:[['create','Criar conversa manualmente'],['edit','Alterar atendimento e responsável'],['delete','Ocultar ou limpar conversa']]},
 {id:'menu',name:'Menu lateral',actions:[['organize','Organizar itens do menu']]},
 {id:'loss_reasons',name:'Motivos de perda',actions:[['create','Criar motivo'],['edit','Editar nome, ícone e cor'],['delete','Excluir motivo'],['reorder','Reordenar motivos']]},
 {id:'lead_sources',name:'Canais de origem',actions:[['create','Criar canal'],['edit','Editar canal'],['delete','Excluir canal'],['reorder','Reordenar canais']]},
 {id:'tracking',name:'Rastreamento de origem',actions:[['manage','Gerenciar links e instalação no site']]},
 {id:'revenue',name:'Inteligência de receita',actions:[['view','Ver atribuição e receita'],['record','Registrar e corrigir vendas'],['correct','Corrigir origem com auditoria'],['manage','Configurar destinos e reprocessar conversões'],['privacy','Gerenciar consentimento e dados do titular']]},
 {id:'task_types',name:'Tipos de tarefa',actions:[['create','Criar tipo'],['edit','Editar nome, ícone e cor'],['delete','Excluir tipo'],['reorder','Reordenar tipos']]}
];
export const permissionKeys=permissionGroups.flatMap(group=>group.actions.map(([action])=>`${group.id}.${action}`));
export const configurableRoles=['manager','agent'];
export function defaultRolePermissions(role){return Object.fromEntries(permissionKeys.map(key=>[key,role==='manager'||(role==='agent'&&!['deals.delete','pipelines.create','pipelines.edit','pipelines.override'].includes(key)&&!key.startsWith('loss_reasons.')&&!key.startsWith('task_types.')&&!key.startsWith('lead_sources.')&&!key.startsWith('tracking.')&&!key.startsWith('revenue.'))]));}
export function canUse(user,key){if(!user||!permissionKeys.includes(key))return false;if(user.isMaster||user.role==='admin'||['owner','admin'].includes(user.companyRole))return true;return Object.hasOwn(user.permissions||{},key)?user.permissions[key]===true:defaultRolePermissions(user.role)[key]===true;}
