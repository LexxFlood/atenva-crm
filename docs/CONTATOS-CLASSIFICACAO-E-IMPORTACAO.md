# Contatos, classificação e transferência de dados

O tipo de contato pertence ao contato e vale para todos os seus negócios e conversas na mesma empresa. As opções são Lead, Prospect, Cliente, Colaborador, Parceiro e Outros. Os valores antigos de fornecedor e colaborador continuam legíveis, com apresentação normalizada.

## Presença nos funis e nos relatórios

- Lead pode receber uma oportunidade automaticamente pelas entradas comerciais existentes.
- Prospect representa a base fria de outbound. Importar um Prospect não cria uma oportunidade nem aumenta o indicador de novos leads. Um negócio criado explicitamente pode participar dos funis comerciais.
- Cliente possui um único registro ativo no funil de clientes. A mudança de tipo retira os negócios comerciais anteriores da visualização normal sem apagar seus dados, etapas, resultados ou histórico. O registro de atendimento criado automaticamente tem valor zero.
- Colaborador, Parceiro e Outros permanecem disponíveis para atendimento nas conversas e para a administração do cadastro. Não aparecem nos funis nem alimentam indicadores comerciais ou de atendimento.

Vendas já ganhas continuam nos relatórios financeiros após a reclassificação, conforme confirmação do usuário. Um registro posterior de atendimento ao cliente não se transforma em uma segunda receita. As marcações de elegibilidade comercial e financeira são persistidas; uma leitura ou reinicialização não deve reinterpretar resultados anteriores.

As regras se aplicam à criação manual, aos recebimentos de mensagens, às importações, ao agente e às automações. Destinos antigos de automação incompatíveis com o tipo de contato não justificam recriar um negócio proibido. As conversas, tarefas e evidências anteriores são preservadas. As gravações continuam sujeitas ao escopo e às permissões da empresa.

## Importação e exportação

Contatos oferece Importar contatos e Exportar contatos. Pessoas e Empresas são acessadas por um único seletor no cabeçalho. Os controles de visualizações salvas e o antigo botão CSV/XLS foram retirados dessa tela.

As importações aceitam CSV UTF-8 e XLSX, até 2 MiB e 500 linhas de dados por arquivo. O fluxo permite mapear colunas, ignorar campos, revisar erros e conferir uma prévia antes de confirmar. O tipo padrão da importação de contatos é Prospect; pode ser alterado. Contatos existentes são preservados, incluindo seu tipo, em vez de serem reclassificados pelo padrão da importação. A seleção explícita de Cliente para um novo contato segue a mesma regra de registro único no funil de clientes.

Administração contém Importar negócios. O usuário escolhe o funil e uma etapa aberta e visível antes de revisar a planilha. A confirmação valida novamente a classificação, o destino e as identidades dos contatos. Duplicidades e referências de outra empresa não são aceitas como novos negócios. O lote com erro não é parcialmente gravado. Repetir a mesma confirmação após uma falha de conexão reutiliza o resultado da tentativa já concluída.

A exportação permite escolher apenas os campos desejados e exportar os contatos selecionados, filtrados ou de toda a empresa, até 10.000 registros. CSV protege valores que poderiam ser interpretados como fórmulas. XLSX é um arquivo OOXML real, com valores numéricos e textos literais. Campos de negócio ficam vazios quando não há negócio elegível; um negócio válido com valor zero continua representado como zero.

## Informações do contato nas conversas

O botão usa o símbolo de uma ficha de contato. O painel oferece Agendar mensagem, Ver tarefas do contato e Criar tarefa, com o mesmo vínculo utilizado no menu Tarefas. Assumir conversa e Devolver para Atenva continuam respeitando o modo e as permissões do atendimento.

Na lista de conversas, Origem (marcador quadrado), Intenção (bolinha) e Tipo de contato ficam lado a lado. Clicar em qualquer um abre o mesmo painel, que salva os três campos em uma única transação. A origem e a intenção pertencem ao negócio escolhido; o tipo vale para o contato. Contatos sem negócio elegível continuam com o tipo editável, sem expor campos de negócios antigos excluídos. A mudança para Cliente herda os dados do negócio explicitamente escolhido e editar um Cliente não cria outro registro no funil de clientes.

O resumo exibido usa mensagens efetivamente recebidas ou enviadas, o negócio elegível da conversa e as tarefas pendentes do contato. Mensagens internas, reações e envios que falharam ou ainda estão na fila não são evidência de uma ação realizada. A recomendação do resumo não sobrescreve o estado operacional de falha ou transferência da conversa. Atualizar o resumo preserva o rascunho, a posição de rolagem e a conversa aberta.

Os fluxos de importação e a abertura dos painéis não enviam mensagens. Um envio agendado depende da confirmação explícita do agendamento e das regras de entrega já existentes.
