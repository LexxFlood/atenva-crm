# Revisão agendada de desempenho

Revisão sobre `f0f7e3e`, preservando as melhorias recentes de tarefas, contato e antecipação de navegação. Alterações na aplicação compartilhada para todos os perfis; sem consultas a mensagens ou credenciais de produção nos ensaios.

## Automações

O resumo de relacionamento obtém o maior horário de mensagem de cada conversa por busca no índice existente `(conversation_id, created_at)` e agrega esses resultados por contato. A consulta anterior juntava todas as mensagens antes da agregação. A CTE de contatos também deixou de materializar notas e campos que não são usados no resumo.

A regra de interação, totais, segmentos, filtros, ordenação e paginação foi preservada. A comparação verifica igualdade da resposta completa com a implementação anterior. Casos adicionais cobrem várias conversas do mesmo contato, históricos vazios e formatos legados de data, mantendo exatamente a semântica do `MAX(created_at)` anterior.

Base sintética: 1.500 contatos, 3.000 conversas, 300.000 mensagens; SQLite/Node 24. Mediana de sete execuções após aquecimento:

| Consulta | Antes | Depois |
| --- | ---: | ---: |
| Resumo paginado de relacionamento | 80,62 ms | 19,57 ms |

## Formulários

A interface e sua antecipação de navegação agora pedem `GET /api/forms?summary=1`. Essa resposta contém os metadados dos cartões, quantidade de perguntas, layout, respostas e endereço público publicado, sem imagens e campos completos. O endpoint original sem parâmetro continua disponível e preserva sua resposta completa.

Editar um formulário ou usar um modelo busca a configuração completa por ID antes de abrir o editor. Assim, salvar preserva a imagem e todas as perguntas. A busca fica limitada ao formulário escolhido, desabilita cliques duplicados e descarta a abertura se o usuário sair da tela. O endpoint de detalhe mantém a verificação de empresa. Copiar link continua usando a configuração publicada mesmo quando o rascunho tem outro endereço.

Base sintética: oito formulários publicados com 600 mil caracteres de imagem base64 cada. Medição inclui consulta e serialização JSON, mediana de sete execuções:

| Medida | Lista completa | Lista compacta |
| --- | ---: | ---: |
| JSON sem compressão | 9.614.385 bytes | 2.801 bytes |
| Processamento local | 47,47 ms | 2,66 ms |

As imagens sintéticas são dados de volume para medição; o ensaio visual usa PNG válido. Esses números não medem latência da hospedagem, provedores ou rede e não representam garantia de carregamento instantâneo em produção.

## Validação

- 544 testes aprovados. Novos casos cobrem equivalência do histórico agregado, listas compactas, metadados e link publicado, preservação de imagem/campos ao salvar e isolamento de empresas.
- Chromium local: lista compacta, edição completa, uso de modelo com imagem, salvamento sem perda de imagem/perguntas e descarte de abertura atrasada ao sair da tela.
- Editor em 320, 390 e 430 px. As 14 abas foram abertas em 390 e 1440 px, incluindo Visão geral, Conversas, Automações, Canais, Formulários, Contatos e Tarefas, sem erros de página ou transbordamento do documento.
- Testes locais não enviaram mensagens a contatos nem acionaram conexões de Meta ou Google em produção.
