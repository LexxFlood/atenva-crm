# Organização da Atenva e dados compartilhados

As alterações se aplicam a todas as empresas e perfis, preservando as permissões de cada conta.

- A criação e gestão de clientes ficam em Administração; o banner foi removido da Visão geral.
- As regras comerciais ficam em **Automações → Avanço automático por etapas**. O início usa regras prontas e seletores; critérios, evidências, SLAs e permissões avançadas continuam disponíveis sob demanda. As exigências de comprovação para etapas críticas permanecem.
- **Origem** substitui “Canal de origem”. **Intenção** substitui a temperatura do lead: Alto/vermelho, Médio/amarelo, Baixo/azul. Os códigos persistidos `lead_source_id` e `lead_temperature` (`hot`, `warm`, `cold`) foram mantidos para compatibilidade com registros e integrações.
- Na lista de Conversas, Origem e a bolinha de Intenção pertencem ao negócio selecionado. O filtro usa a Origem desse mesmo negócio, sem confundir tags do contato com aquisição. Informações do contato permite consultar e editar os mesmos dados. Quando há várias oportunidades, a equipe escolhe qual negócio atualizar; não é escolhido simplesmente o mais recente. Origem excluída preservada no histórico continua selecionável no negócio que já a utiliza.
- As tarefas usam listas independentes de **Status** e **Período**. As combinações se mantêm entre lista e calendário e são salvas por pessoa/empresa. O período considera a data prevista da tarefa, inclusive em tarefas concluídas. Sem período selecionado, tarefas sem data continuam visíveis conforme o status.
- Em Insights, **Personalizar blocos** permite mover, renomear, redimensionar, remover e restaurar cada bloco. Os quatro blocos de receita são opcionais e carregam dados somente ao serem exibidos. Esses blocos identificam seu escopo como toda a empresa e BRL; os demais relatórios continuam respeitando seus filtros próprios. Preferências anteriores de tamanho são migradas.
- Administração → Preferências da empresa → Inteligência de receita usa configurações guiadas de atribuição, etapas e envio opcional de conversões. Credenciais e opções técnicas ficam recolhidas; nenhum envio é ativado por esta reorganização.

## Tempo de resposta

A média considera o tempo entre o início de uma sequência de mensagens do cliente e a primeira resposta humana ou da IA enviada com sucesso. Várias mensagens seguidas, sem resposta entre elas, representam uma espera, e não várias amostras.

Mensagens internas, reações, envios pendentes ou com falha e disparos de sistema não encerram essa espera. Esperas ainda sem resposta não entram na média. O período e o gráfico diário usam a data de início da espera em São Paulo; a resposta pode ocorrer depois do período. Uma espera que começou antes do período não é contada novamente porque o cliente enviou outra mensagem depois.

O tempo é corrido: inclui noites e fins de semana. A métrica de primeira resposta humana por responsável é distinta e identifica a primeira resposta humana bem-sucedida da conversa.

## Carregamento

O cálculo de respostas limita a consulta ao período e aos registros de contexto necessários. Migrações de workflow executam por versão e preservam identidades e histórico; atualizações do snapshot deixam de varrer novamente todos os negócios. Um índice atende a busca de conversas por negócio. A invalidação de cache preserva consultas não relacionadas que ainda estão carregando.

Catálogos de equipe/modelos, configurações avançadas, automações antigas e análises opcionais carregam quando solicitados. A caixa de entrada consulta Origem e Intenção em lote, sem uma requisição por contato. Os controles de concorrência, persistência e separação entre empresas foram mantidos.
