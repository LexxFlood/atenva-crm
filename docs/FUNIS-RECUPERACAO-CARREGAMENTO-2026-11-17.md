# Funis: recuperação do carregamento

O erro informado era “Esta área não pôde ser aberta / A conexão demorou demais” ao abrir Funis. O cliente encerrava leituras em 12 segundos, enquanto o transporte da persistência admite 15 segundos para responder. Essa diferença podia interromper uma abertura válida antes de a persistência concluir.

A abertura de Funis agora usa `GET /api/pipeline?...&include=workspace`, trazendo quadro, lista de funis e equipe da empresa em uma única requisição. Os endpoints anteriores continuam compatíveis, e a equipe usa as mesmas regras de permissão do endpoint `scope=team`. A antecipação pelo menu usa o mesmo caminho combinado.

Leituras conhecidas de tela usam 20 segundos na tentativa inicial e, apenas em falhas transitórias, uma segunda tentativa com limite de 30 segundos. A recuperação respeita `Retry-After` de até três segundos; intervalos maiores são devolvidos ao usuário em vez de gerar repetição antecipada. Falhas de autenticação, permissão e validação não são repetidas. Gravações, envios de mensagem, polling ao vivo, caminhos desconhecidos e chamadas com orçamento explícito mantêm seu comportamento anterior. Trocar empresa cancela a recuperação pendente pelo sinal do pool e impede aproveitar dados do contexto anterior.

“Tentar novamente” força uma nova abertura e o estado de erro não pode ser reutilizado como tela carregada. Funis também descarta respostas antigas ao trocar filtros ou sair da aba.

## Validação

- 564 testes aprovados, incluindo resposta combinada, equivalência com os endpoints anteriores, status de negócios, escopo de empresa/equipe, tentativas limitadas, permissões, limites explícitos e cancelamento por troca de empresa.
- Chromium local com servidor real e falhas de transporte simuladas: Funis abriu com atraso de 13 segundos (superior ao limite antigo de 12); uma falha 503 se recuperou automaticamente; duas falhas encerraram as tentativas; o botão manual fez uma nova requisição e abriu o quadro em 390 px.
- Uma resposta lenta do filtro anterior não substituiu o filtro mais recente. A abertura inicial não buscou separadamente `/api/pipelines` ou `/api/users`.

Os registros de produção consultados também contêm indisponibilidade temporária da persistência em processamento de webhook. Esta alteração trata a recuperação das leituras da tela e não declara corrigidos todos os incidentes do provedor ou os trabalhos de webhook. Não remove reservas nem contorna a sincronização do banco. A simulação local não usa mensagens reais nem dispara ações em contas de clientes.
