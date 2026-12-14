# Visão geral: tempo de resposta e carregamento

Revisão de 15 de novembro de 2026, compartilhada por todos os perfis.

O indicador é a média aritmética por mensagem recebida até a primeira resposta enviada com status `sent`, `delivered` ou `read` na mesma conversa. Inclui IA e pessoas, em tempo corrido, sem calendário comercial. Mensagens consecutivas do contato contam separadamente. Reações, mensagens internas e tentativas sem envio confirmado não são respostas. Mensagens ainda sem resposta não entram na média. A amostra é selecionada pela data UTC de recebimento; uma resposta posterior ao fim do período ainda pode completar a amostra. O gráfico mostra o número de mensagens respondidas.

Respostas no mesmo instante são ordenadas pelo id da mensagem, permitindo tempos de zero segundos. O card e o gráfico agora compartilham o mesmo cálculo; a média global pondera as médias diárias pelo número de amostras. Valores menores que um minuto aparecem em segundos e ausência de amostras aparece como “Sem respostas”. O card usa a mesma precisão do gráfico (uma casa decimal em minutos).

A consulta usa uma janela por conversa para localizar as próximas respostas, evitando subconsultas repetidas por mensagem, especialmente em históricos com muitas mensagens sem resposta. Os índices cronológicos existentes são reutilizados. Dados e preferências chegam juntos em uma requisição inicial; pré-carregamento ao focar ou passar sobre a aba reutiliza o cache curto já existente, identificado por usuário/empresa e invalidado em mutações. Respostas atrasadas não substituem outro período ou empresa.

## Validação

- Testes com respostas no mesmo segundo, formatos de data mistos, zero segundos, IA/humano, reações, mensagens internas, falhas, fila, status `received` sem confirmação de envio, múltiplas mensagens recebidas, dias vazios, resposta no dia seguinte e isolamento entre empresas/usuários.
- Comparação independente da média com pareamento cronológico de mensagens de demonstração.
- Chromium com servidor e SQLite locais: uma requisição para a Visão geral, nenhuma requisição separada de preferências, valor e amostras compatíveis com o gráfico; sem transbordamento do documento em 320, 390 e 430 px.
- Ensaio local com 10 mil mensagens em dez conversas, com 700 mensagens finais sem resposta por conversa: cálculo anterior de aproximadamente 480 ms e consulta nova de 14 ms, com mesma média nas 2.250 mensagens respondidas. Esses números medem apenas a consulta em uma base de demonstração, não a latência de produção.

A imagem do card, isoladamente, não permite confirmar a média de 32 minutos: essa verificação exige as mensagens e o período do perfil correspondente. A revisão cobre a fórmula e casos conhecidos, sem extrair mensagens de produção.
