# Otimização imediata de desempenho

Alterações compartilhadas por todos os perfis atuais e futuros.

A lista de contatos seleciona primeiro os IDs da página e só então busca os dados completos de até 50 registros. Contagens e filtros usam uma projeção reduzida; consultas sem filtro aproveitam o índice por empresa, atualização e ID. Tags, notas, empresas vinculadas e dados do último negócio continuam presentes na resposta. Os filtros por funil e etapa preservam a regra do último negócio. O índice é criado tanto na inicialização quanto na reabertura de snapshots.

A consulta de conversas busca a última mensagem visível uma única vez para obter texto e remetente. A ordenação cronológica, exclusão de reações, limite dos previews e cursor de leitura por ID foram preservados. Essa consulta é compartilhada pela caixa de entrada, atualizações e dados de conversa usados na Visão geral.

## Medições locais

Base de demonstração, SQLite/Node 24, sem mensagens ou integrações de produção. Comparação com as funções anteriores, conferindo igualdade das respostas completas.

| Operação | Antes | Depois |
| --- | ---: | ---: |
| Primeira página, cerca de 15 mil contatos | 72,2 ms | 1,5 ms |
| Pesquisa de contato | 52,5 ms | 5,5 ms |
| Filtro de aquisição WhatsApp | 63,9 ms | 3,7 ms |
| Filtro de funil | 47,8 ms | 12,1 ms |
| Consulta de 1.200 conversas/72 mil mensagens, mediana de três execuções | 33,5 ms | 19,3 ms |

As medições representam o processamento das consultas em ambiente local, sem latência de rede, inicialização da hospedagem ou renderização. Não equivalem à redução do tempo total de abertura em produção.

Os testes verificam os registros completos, todos os filtros, ordenação com empates, páginas vazias/finais, nomes de organizações, último negócio, escopo de empresa e uso do índice sem ordenação temporária. A consulta de conversas também foi conferida com mensagens fora de ordem, datas em formatos mistos, reações e conversas vazias. Validação de navegador cobre Contatos, Conversas e Visão geral em 320, 390, 430 e 1440 px.
