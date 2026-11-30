import {canUse} from './role-permission-policy.js';
import {canOpenAccountSettings,isPlatformOperator,hasActiveCompany} from './account-access-policy.js';

const aliases={
 overview:'visão geral inicio dashboard painel indicadores resumo',inbox:'conversas whatsapp mensagens atendimento caixa de entrada chat contatos',
 pipeline:'funil funis etapas colunas negócios oportunidades vendas kanban lista intenção origem',qualification:'relatório relatórios insights métricas análises gráficos conversão receita',
 contacts:'contato contatos pessoa pessoas empresa empresas telefone número whatsapp cliente lead prospect parceiro colaborador',
 tasks:'tarefas agenda calendário atividade atividades lembretes compromisso',email:'email e-mail correio mensagens caixa de entrada',
 automations:'automação automações relacionamentos cadências sequências disparos campanhas distribuição leads chatbots',
 forms:'formulário formulários pesquisas respostas modelos captação leads',knowledge:'conhecimento playbook fontes documentos atendimento arquivos materiais',
 agent:'agente atenva inteligência artificial IA autonomia copiloto atendimento',meta:'integrações conectar contas whatsapp facebook instagram meta google agenda anúncios',
 'meta-ads':'canais aquisição tráfego meta ads google ads anúncios campanhas investimento',administration:'configurações da conta empresa preferências inteligência resumo origem canal avanço automático qualificação MQL SQL acessos convites usuários permissões whatsapp fluxo número',
 'platform-administration':'administração atenva plataforma empresas organizações contas clientes acessos globais',support:'contato suporte ajuda erro problema solicitação chamado atendimento prints',
 'content-approval':'aprovação conteúdo publicações campanhas revisão',
 'padock-orders':'pedidos encomendas produção','padock-quotes':'orçamentos propostas','padock-clients':'clientes empresas','padock-finance':'financeiro pagamentos recebimentos','padock-fiscal':'notas fiscais nfe','padock-print':'ordens produção impressão'
};

// These entries only open existing screens or forms. Selecting a search result
// never submits a form, sends a message or changes a business automatically.
export function buildSearchActions(user,visibleViews=[]){
 const visible=new Map(visibleViews.filter(item=>item?.view&&item?.label).map(item=>[item.view,item]));
 const admin=Boolean(isPlatformOperator(user)||user?.role==='admin'||['owner','admin'].includes(user?.companyRole));
 const platform=isPlatformOperator(user),settings=canOpenAccountSettings(user),readOnly=!platform&&(user?.companyRole||user?.role)==='agent';
 if(hasActiveCompany(user))visible.set('support',{view:'support',label:'Contato com suporte'});else visible.delete('support');
 if(!settings)visible.delete('administration');else if(visible.has('administration'))visible.set('administration',{...visible.get('administration'),label:'Configurações da Conta'});
 if(!platform)visible.delete('platform-administration');
 const actions=[...visible.values()].map(item=>({id:`view:${item.view}`,view:item.view,label:item.label,keywords:aliases[item.view]||item.label,description:'Abrir menu',action:'view'}));
 const add=(view,id,label,keywords,extra={})=>{if(visible.has(view))actions.push({id,view,label,keywords,description:`${visible.get(view).label} · abrir opção`,...extra});};
 add('contacts','contacts:people','Pessoas','pessoas contatos cadastro nome telefone número whatsapp',{action:'people'});
 add('contacts','contacts:companies','Empresas','empresas organizações cadastros razão social nome fantasia',{action:'companies'});
 if(canUse(user,'conversations.create'))add('inbox','inbox:new','Nova conversa','iniciar criar contato pessoa número whatsapp nova conversa',{action:'newConversation'});
 if(canUse(user,'deals.create'))add('pipeline','pipeline:new-deal','Novo negócio','criar cadastrar negócio oportunidade venda',{action:'newDeal'});
 if(canUse(user,'pipelines.create'))add('pipeline','pipeline:new','Criar funil','novo criar adicionar funil etapas colunas',{action:'newPipeline'});
 if(canUse(user,'pipelines.edit'))add('pipeline','pipeline:edit','Editar funil e etapas','editar configurar funil etapas colunas nomes ordem regras',{action:'editPipeline'});
 add('pipeline','pipeline:kanban','Visualização em funil','kanban cartões colunas funil visualização',{action:'pipelineMode',mode:'kanban'});
 add('pipeline','pipeline:list','Visualização em lista dos negócios','tabela lista negócios oportunidades visualização',{action:'pipelineMode',mode:'list'});
 if(canUse(user,'tasks.create'))add('tasks','tasks:new','Criar tarefa','nova tarefa agendar atividade lembrete compromisso',{action:'newTask'});
 add('tasks','tasks:calendar','Calendário de tarefas','agenda calendário dia semana mês atividades',{action:'taskMode',mode:'calendar'});
 add('tasks','tasks:list','Lista de tarefas','tarefas atividades lista pendentes vencidas concluídas',{action:'taskMode',mode:'list'});
 if(canUse(user,'deals.create')&&(admin||user?.role==='manager'||user?.companyRole==='manager'))add('contacts','contacts:import','Importar contatos','importação contatos pessoas planilha csv xlsx excel',{action:'selector',selector:'#import-contacts'});
 add('contacts','contacts:export','Exportar contatos','exportação contatos planilha csv xlsx excel campos formato',{action:'selector',selector:'#export-contacts'});
 add('overview','overview:customize','Personalizar visão geral','editar adicionar remover mover redimensionar blocos painel dashboard personalizar',{action:'selector',selector:'#customize-dashboard'});
 add('qualification','reports:customize','Personalizar Relatórios','editar adicionar remover mover redimensionar blocos gráficos tabelas relatórios personalizar',{action:'selector',selector:'.funnel-head-actions > button[aria-pressed]'});
 add('forms','forms:new','Criar formulário','novo formulário pesquisa perguntas captação respostas',{action:'selector',selector:'[data-new]'});
 add('knowledge','knowledge:new','Adicionar conhecimento','nova fonte documento conhecimento playbook',{action:'selector',selector:'[data-add-knowledge]'});
 add('administration','knowledge:playbook','Critérios de Qualificação','critérios regras classificação MQL SQL qualificação pontuação score fit',{action:'intelligence',intelligence:'qualification'});
 add('administration','administration:intelligence','Configurações de Inteligência','inteligência da plataforma funções automáticas configurações IA',{action:'section',selector:'#admin-intelligence-settings'});
 add('administration','administration:summary','Resumo do Atenva','resumo contexto próximo passo informações contato',{action:'intelligence',intelligence:'conversation_summary'});
 add('administration','administration:channel-intelligence','Inteligência de atribuição de canal','origem canal inteligência histórico atribuição lead',{action:'intelligence',intelligence:'channel_attribution'});
 add('automations','automations:relationships','Relacionamentos e cadências','relacionamento base clientes cadências sequências mensagens follow up',{action:'automationTab',tab:'relationships'});
 add('automations','automations:campaigns','Disparos e campanhas','disparo disparos campanhas mensagens modelos whatsapp envio em massa',{action:'automationTab',tab:'campaigns'});
 if(canUse(user,'pipelines.edit'))add('automations','automations:distribution','Distribuição de leads','rodízio distribuição leads atendentes ativos responsáveis plantão',{action:'automationTab',tab:'distribution'});
 add('administration','automations:pipelines','Avanço Automático','automação regras funil avanço etapas critérios gatilhos',{action:'intelligence',intelligence:'automatic_advancement'});
 add('automations','automations:outcomes','Automações de ganho e perda','ganho perda automações pós venda recuperação clientes',{action:'automationTab',tab:'outcomes'});
 add('automations','automations:chatbots','Chatbots','chatbot robô fluxo automático bot WhatsApp construtor menus opções',{action:'automationTab',tab:'chatbots'});
 for(const [id,label,keywords,expanded] of [
  ['whatsapp','Conectar WhatsApp','whatsapp conectar número telefone conta meta facebook','whatsapp'],
  ['meta','Conectar Meta e Instagram','facebook instagram meta aplicativo contas páginas anúncios','meta'],
  ['agenda','Conectar Google Agenda','google agenda calendário compromissos integração','agenda'],
  ['google-ads','Conectar Google Ads','google ads anúncios campanhas integração','google-ads']
 ])add('meta',`integrations:${id}`,label,keywords,{action:'integration',expanded});
 if(settings){
  for(const [id,label,keywords,selector] of [
   ['whatsapp','Configuração de Fluxo por Número','whatsapp números múltiplos roteamento funil etapa destino entrada conectar conta','#admin-whatsapp-numbers'],
   ['customization','Personalização da empresa','empresa nome marca logo cores tema personalização','#admin-customization'],
   ['preferences','Preferências da empresa','configurações preferências cadastros equipe','#admin-company-preferences']
  ])add('administration',`admin:${id}`,label,keywords,{action:'section',selector});
  if(canUse(user,'account.users.manage'))add('administration','admin:users','Acessos e usuários','usuários acessos ativos equipe atendentes responsáveis',{action:'section',selector:'#admin-users'});
  if(canUse(user,'account.invite')){
   add('administration','admin:invites','Convidar usuário','convites usuário email acesso equipe',{action:'section',selector:'#admin-invites'});
   add('administration','admin:invite-history','Histórico de convites','convites histórico validade reenviar acessos',{action:'section',selector:'#admin-invitation-history'});
  }
  for(const [id,label,keywords,selector] of [
   ['sources','Canais de Origens','origem origens canais aquisição símbolos cores nomes','#company-lead-sources'],
   ['loss-reasons','Motivos de perda','motivos perda perdas razões nomes','#company-loss-reasons'],
   ['task-types','Tipos de tarefa','tipos tarefa atividades símbolos cores categorias','#company-task-types']
  ])add('administration',`admin:${id}`,label,keywords,{action:'selector',selector,section:'#admin-company-preferences'});
  if(!readOnly&&canUse(user,'deals.create'))add('administration','admin:business-import','Importar negócios','negócios oportunidades planilha importar csv xlsx excel funil etapa',{action:'selector',selector:'#admin-business-import'});
  if(!readOnly&&canUse(user,'revenue.manage'))add('administration','admin:revenue','Inteligência de receita','receita atribuição vendas conversões meta google consentimento',{action:'selector',selector:'#company-revenue-preferences',section:'#admin-company-preferences'});
  if(admin&&!readOnly)add('administration','admin:permissions','Permissões por nível','permissão permissões níveis gestores atendentes atribuições segurança',{action:'selector',selector:'#company-role-permissions',section:'#admin-company-preferences'});
 }
 if(platform){
  for(const [id,label,keywords,selector] of [
   ['organizations','Organizações e ambientes','clientes empresas organizações planos ambientes','#platform-tab-organizations'],
   ['access','Acessos das organizações','usuários contas acessos clientes empresas administradores gestores atendentes','#platform-tab-access'],
   ['staff','Equipe Atenva','equipe atenva plataforma administradores globais suporte','#platform-tab-staff'],
   ['system','Operação da plataforma','sistema plataforma email transacional suporte configuração global','#platform-tab-system'],
   ['support','Suporte das organizações','chamados solicitações suporte problemas prints atendimento concluído','#platform-tab-support'],
   ['new-company','Nova organização','criar cadastrar cliente empresa organização ambiente','[data-platform-create-company]']
  ])add('platform-administration',`platform:${id}`,label,keywords,{action:'selector',selector});
 }
 actions.push({id:'preferences:reading',label:'Configurações de leitura',keywords:'leitura fonte tamanho texto letras acessibilidade zoom',description:'Ajustar tamanho do texto',action:'reading'});
 return actions;
}
