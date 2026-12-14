# Recebimento de WhatsApp — 9 de dezembro de 2026

## Escopo e evidências

Relato: mensagens recebidas de clientes ausentes, inclusive após recarregar, em todos os números/organizações. Base GitHub: `53ce6f4337e12125295043b317c3fbe9e5d23ec9`. Os ciclos 01 e 02 continuam em PRs separados, sem inclusão neste hotfix.

Consulta somente de leitura na produção Vercel encontrou `WEBHOOK_QUEUE_TIMEOUT` com HTTP 503 às 16h09–16h10 de Brasília, além de `SNAPSHOT_BUSY` em tarefas de inteligência. Entre 15h00 e 16h20, o endpoint global teve 70 respostas HTTP 200 e 3 respostas 503. Esses números incluem eventos de status e não comprovam, sozinhos, a entrega de mensagens recebidas. Os dois domínios consultados apontavam para a mesma publicação.

Logs agregados do serviço Supabase entre 15h00 e 16h15 mostraram 1.641 aquisições bem-sucedidas e 241 respostas de reserva ocupada (423). Não houve evidência de indisponibilidade geral do armazenamento. As consultas SQL do conector falharam; não foi possível verificar diretamente os registros persistidos. Não foram lidos conteúdos de mensagens ou modificados dados de produção.

## Causa confirmada e correção

O escritor reiniciava o orçamento ao passar da fila local à aquisição remota. Uma reidratação tardia também podia iniciar o callback depois do prazo original. O lote de webhooks não transmitia seu orçamento restante e o intervalo de retentativa podia atingir seis segundos, perdendo janelas curtas entre gravações concorrentes.

- Um prazo monotônico passa a cobrir fila local, aquisição e reidratação antes da mutação.
- O lote transmite somente o prazo restante; pedidos posteriores mantêm seus próprios prazos e pedidos expirados não são executados.
- Apenas os webhooks usam retentativas com intervalo máximo de 500 ms; os demais escritores preservam a sequência padrão.
- Reserva conhecida obtida tardiamente é liberada normalmente, com o mesmo token. Não há remoção forçada de reservas.
- Depois de iniciado o callback, persistência e liberação terminam sem interrupção pelo prazo de admissão. HTTP 200 continua condicionado à persistência.

Arquivos: `server.js`, `src/remote-snapshot.js`, `src/whatsapp-webhook-batch.js`, `test/whatsapp-webhook-batch.test.js`, `test/snapshot-inbound-admission.test.js`.

## Validação controlada

- Regressão do lote: três falhas reproduzidas antes; 14 testes aprovados depois.
- Admissão: 11 testes aprovados, incluindo prazo combinado, reserva tardia, reidratação expirada, orçamento curto, callback já iniciado e persistência única.
- Suíte compartilhada de ingresso/persistência/roteamento: 110 testes aprovados antes da adição dos três últimos cenários de janela livre; estes passaram separadamente na suíte final de 11 testes.
- Revisão independente e regressões sobre concorrência, sincronização e lotes: 39 testes aprovados.
- Gate de performance definido no workflow do repositório: 127 testes aprovados localmente.
- Build local concluído. Rede externa bloqueada nas regressões; armazenamento, clientes e respostas do provedor eram sintéticos.

Uma janela sintética de reserva livre entre 1.350 e 1.500 ms reproduziu o problema: a sequência padrão não a alcançou; a opção de 500 ms a alcançou em 1.350 ms e executou uma única mutação, um upload simulado e uma liberação normal. Esses tempos são de relógio simulado, não medições de ganho em produção.

## Limites e riscos residuais

As falhas confirmadas explicam recebimentos recusados, mas não demonstram que toda mensagem reportada ausente teve a mesma causa. Uma reserva realmente longa ou indisponibilidade do provedor ainda pode produzir HTTP 503 para permitir a retentativa da Meta. O intervalo menor aumenta consultas de aquisição sob contenção, limitado ao lote existente e ao prazo original; não estabelece prioridade distribuída.

Não foram enviados testes a clientes, alteradas credenciais, assinaturas, números, permissões, regras de negócio, interface, Padock ou Atenva Gestão. Nenhuma migração foi necessária.

Homologação real requer publicação bem-sucedida e observação de uma nova mensagem externa no ambiente e conversa corretos, sem duplicação. Testes simulados e ausência de erros nos logs não substituem essa confirmação. Situação de publicação deve ser consultada no PR e no relatório final da execução.
