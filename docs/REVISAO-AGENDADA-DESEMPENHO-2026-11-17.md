# Revisão agendada: jornada de contatos

Base revisada: `2811025`. Foram preservadas as alterações recentes de convites, permissões, preferências da empresa, motivos de perda, redimensionamento de blocos e recuperação de espaço dos snapshots. A alteração de produção é compartilhada por todos os perfis.

## Gargalo e correção

Em Automações, abrir a jornada de um contato chamava a reconstrução inicial do histórico de toda a empresa. Em uma base legada com dez mil contatos ainda sem atribuição, uma única abertura podia inserir dez mil eventos não solicitados, além de percorrer os contatos em cada abertura posterior.

`ensureAttributionHistory` recebeu um filtro opcional de contato. A jornada valida primeiro o vínculo com a empresa e então solicita a reconstrução apenas daquele contato. O conteúdo do evento segue as regras anteriores: fonte do cadastro, primeiro negócio, destino comercial, data original e metadado de reconstrução. Históricos e atividades já existentes continuam intactos. A chamada sem filtro permanece disponível para manutenção explícita em lote.

Nenhum histórico foi apagado e nenhuma migração em lote foi executada em produção para medir o ganho. O teste usa somente uma base local descartável.

## Medições reproduzíveis

SQLite/Node 24, dez mil contatos sintéticos, mediana de sete execuções. Cada medição da primeira abertura usa savepoint e rollback para restaurar a mesma condição inicial. A resposta completa da jornada selecionada é comparada entre as duas implementações.

| Operação | Antes | Depois |
| --- | ---: | ---: |
| Jornada com histórico legado ainda não reconstruído | 59,25 ms | 0,07 ms |
| Jornada com históricos já reconstruídos | 2,85 ms | 0,03 ms |
| Eventos gerados ao abrir uma única jornada pela primeira vez | 10.000 | 1 |

Esses valores medem o processamento local da função, sem rede, persistência remota ou renderização. Não representam promessa de carregamento instantâneo em produção.

Reprodução:

```sh
git show 2811025:src/relationships.js > /tmp/relationships-before-journey.js
node scripts/measure-contact-journey.mjs /tmp/relationships-before-journey.js
```

## Verificação

- 587 testes aprovados. Novos casos verificam o histórico gerado apenas para o contato selecionado, primeiro negócio e data preservados, repetição sem gravações, atividades e campanhas existentes, rejeição de outra empresa antes de escrever e compatibilidade da manutenção em lote.
- A suíte inicial revelou um fixture antigo de foco que devolvia um modal genérico ao consultar `dialog[open]`. O fixture foi corrigido e passou a verificar a prioridade de diálogos nativos. A lógica de foco de produção foi preservada; o comportamento de Tab/Escape com diálogo nativo sobre modal foi conferido no navegador.
- Chromium com servidor e SQLite locais: a primeira jornada inseriu um único evento e sua reabertura não inseriu outro. As 14 abas foram abertas em 390 e 1440 px; a jornada também foi conferida em 320 e 430 px, sem erros de página ou transbordamento do documento.
- A navegação incluiu Visão geral, Conversas, E-mail, Funis, Insights, Contatos, Formulários, Automações, Tarefas, Agente, Conhecimento, Canais, Integrações e Administração. Não foram enviados e-mails ou mensagens a contatos nem acionadas integrações reais de clientes nos ensaios.
