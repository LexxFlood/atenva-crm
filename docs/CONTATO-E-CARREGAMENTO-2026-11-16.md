# Informações do contato e carregamento

## Correção do painel

A regra `.conversation-reminder-list button` reservava 25 × 25 px para qualquer botão da lista. Ela também atingia os cartões de tarefas adicionados pela integração com Funis, fazendo títulos, descrições e datas transbordarem sobre as seções seguintes.

A regra compacta agora se aplica somente ao controle de cancelar agendamento. As tarefas ocupam a largura disponível, com altura natural, coluna de texto flexível e quebra de palavras longas. As ações respeitam a largura do painel, e a grade de tags pode encolher sem criar rolagem horizontal. Os botões de abrir tarefas, agendar e atualizar resumo têm `type="button"`; somente Adicionar tag envia o formulário de tags.

Conferência no navegador: 320, 390, 1024 e 1440 px, título longo e descrição de aproximadamente 800 caracteres. O cartão passou de 25 px para a largura real da lista (242–288 px nos cenários medidos); texto e datas permanecem dentro dele. Também foram conferidos tema claro/escuro, texto ampliado, edição de tarefa, abertura da lista de atividades e abertura do agendamento sem validar o formulário de tags por engano.

## Consultas de tarefas

As consultas por contato, conversa e negócio agora formam conjuntos de IDs com os índices por empresa, contato, conversa e negócio. A consulta externa usa a chave primária dos IDs encontrados, mantendo o filtro de empresa. O `NOT INDEXED` nessa etapa evita que o SQLite escolha uma varredura pelo índice da empresa inteira; ele continua permitindo busca pelo INTEGER PRIMARY KEY.

O resumo de atividades do funil trabalha somente com negócios visíveis e seus contatos, em três lotes disjuntos. Continua incluindo atividades gerais do contato e lembretes antigos vinculados apenas à conversa. Canceladas e eventos externos do Google seguem as mesmas regras anteriores. As respostas completas foram comparadas com a implementação anterior.

Base local sintética: 1.600 contatos, 25.600 tarefas e 35 negócios visíveis; mediana de 15 execuções após aquecimento, Node 24/SQLite.

| Consulta | Antes | Depois |
| --- | ---: | ---: |
| Tarefas de uma conversa/contato | 4,165 ms | 0,212 ms |
| Indicadores de atividades do funil | 29,826 ms | 2,315 ms |

Para reproduzir a comparação com a versão anterior:

```sh
git show 5a64382:src/task-relations.js > /tmp/task-relations-before.js
node scripts/measure-task-reads.mjs /tmp/task-relations-before.js
```

O script cria e remove uma base temporária e verifica igualdade de todas as linhas e resumos antes de medir. Não usa contas ou integrações de produção.

## Navegação e recursos

- A primeira abertura de Funis consulta a lista de funis, o funil atual e a equipe em paralelo. O editor de tarefa também busca catálogo e equipe em paralelo.
- Passar o ponteiro ou focar um item do menu antecipa os mesmos dados e parâmetros usados pela tela: buscas e filtros de Contatos, Funis, Insights, Agente, Tarefas, Conhecimento, Administração e Integrações. A fila continua limitada a dois ambientes de tela em aquecimento.
- O aquecimento de Integrações usa exatamente as mesmas opções da leitura principal, evitando a duplicação por chaves de cache diferentes.
- Listas internas de tarefas podem reutilizar dados em memória por até dois segundos. Alterações invalidam esses dados. Autenticação, leitura de mensagens e atualizações ao vivo da caixa de entrada continuam frescas. Trocar conta ou sessão descarta leituras e dados pendentes.
- O HTML antecipa os quatro módulos estáticos obrigatórios do programa principal, aproximadamente 12,9 KB sem compressão. Formulários, e-mail, automações e busca permanecem em módulos sob demanda. Nenhum recurso adicional de tela pesada é antecipado pelo HTML.

## Medição de navegação

Navegador local em 1440 px, com atraso artificial de 180 ms por chamada de API. Comparação entre o cliente de `5a64382` e o novo cliente, com 750 ms de foco no item do menu antes do primeiro clique. Os valores incluem execução do navegador e transições; não são latências de produção nem garantia sobre provedores externos.

| Tela | Antes | Depois |
| --- | ---: | ---: |
| Funis | 286 ms | 170 ms |
| Contatos | 250 ms | 94 ms |
| Conhecimento | 271 ms | 101 ms |
| Agente | 247 ms | 92 ms |
| Insights | 278 ms | 247 ms |
| Administração | 322 ms | 150 ms |
| Integrações | 266 ms | 144 ms |
| Tarefas | 252 ms | 116 ms |
| Formulários | 239 ms | 255 ms |
| Automações | 109 ms | 93 ms |

Na primeira abertura sem antecipação, Funis passou de 492 ms para 297 ms no mesmo cenário de rede. As telas que já dependiam de uma única consulta mantêm comportamento próximo ao anterior a frio; o resultado de Formulários não indica melhora nessa amostra. Todas as áreas foram abertas na conferência, incluindo Canais e E-mail, sem erros de JavaScript.

## Validação

542 testes passaram, incluindo equivalência das consultas, isolamento entre empresas, invalidação após alterações, dados ao vivo sem cache e grafo de módulos obrigatórios. Conferências de navegador cobrem o painel, botões, temas, texto ampliado e navegação entre as seções.
