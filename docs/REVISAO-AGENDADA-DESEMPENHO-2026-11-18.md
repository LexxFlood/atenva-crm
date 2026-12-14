# Revisão agendada: leitura das permissões

Base: `a2e97c1`. Preservadas as alterações recentes de atribuições por empresa,
conversas manuais, navegação das preferências e ampliação negociada do snapshot.
Alteração compartilhada por todos os perfis, sem migração ou novos índices.

## Evidência e mudança

`companyRolePermissions` consulta as regras da empresa em cada chamada, incluindo
a autenticação das requisições de gestores e atendentes. Quando uma permissão não
tem valor salvo, o código reconstruía a matriz completa de padrões para cada
uma das vinte permissões de cada um dos dois perfis configuráveis: até quarenta
construções por leitura. Agora calcula cada matriz somente no primeiro padrão
necessário e a reutiliza dentro daquela chamada, no máximo duas construções.
Perfis com todas as regras salvas não calculam padrões.

Não há cache entre requisições nem entre empresas. Revogações, permissões
explícitas falsas, revisões, níveis administrativos e consulta ao banco mantêm o
mesmo comportamento. A alteração não grava dados e não aumenta o snapshot.

## Medições comparáveis

Node 24/SQLite local, banco temporário, nove amostras de mil leituras cada.
Mediana em milissegundos, com respostas completas comparadas entre as versões:

| Configuração | Antes | Depois |
| --- | ---: | ---: |
| Padrões, sem personalização salva | 59,40 | 8,29 |
| Personalização parcial | 60,64 | 9,49 |
| Todas as regras explicitamente salvas | 8,60 | 8,43 |

O ganho de cerca de 7 vezes no primeiro caso é do cálculo local; equivale a
aproximadamente 0,05 ms por leitura nessa máquina. Não mede rede, leitura do
snapshot remoto nem tempo total de abertura de uma tela. O último caso não
apresenta diferença material. Não houve medição com dados de clientes.

Reprodução:

```sh
git show a2e97c1:src/role-permissions.js > /tmp/role-permissions-before.js
node scripts/measure-role-permissions.mjs /tmp/role-permissions-before.js
```

O ensaio também confere as respostas de administrador, gestor, atendente e nível
não reconhecido, atualização de regras entre chamadas e empresas independentes.

## Validação

- Build e 595 testes aprovados, incluindo concessão/revogação em sessões
  existentes, isolamento entre empresas, exclusões em cascata e reservas de
  gravação do snapshot.
- Chromium contra servidor e banco locais descartáveis: Visão geral, Conversas,
  E-mail, Funis, Insights, Contatos, Formulários, Automações, Tarefas, Agente,
  Conhecimento, Canais, Integrações e Administração, em 390 e 1440 px, sem erros
  de página ou transbordamento horizontal.
- Jornada em 320 e 430 px; primeira abertura reconstrói só o contato escolhido,
  reabertura não grava outro evento. Foco e Escape com diálogo nativo sobre
  modal conferidos. Nenhuma integração real ou envio a contatos foi acionado.

## Pendência operacional

Na consulta dos logs de produção, os webhooks continuam falhando com
`SNAPSHOT_TOO_LARGE`, status 507 e snapshot de 15.001.600 bytes, após compactação.
A ampliação negociada está no código, mas a aplicação continua aguardando a
atualização do serviço e do proxy na Oracle. Não há SSH administrativo nem
ferramenta de controle de navegador disponível nesta execução.

Publicar esta otimização não amplia o servidor Oracle. Saúde HTTP 200 confirma
leitura, não gravação; não considerar o incidente de armazenamento resolvido
sem aplicar a ampliação e verificar persistência. Procedimento no README de
`deploy/oracle-snapshots`.
