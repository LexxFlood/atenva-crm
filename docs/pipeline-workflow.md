# Avanço automático por etapas

Disponível em todas as empresas, com dados, configurações, credenciais e permissões isolados por empresa. O administrador configura e habilita cada funil em **Automações → Avanço Automático → Configurar etapas**. O editor de funil permanece dedicado às colunas e aos sinais da conversa.

## Configuração e operação

1. Escolha o funil em **Automações → Avanço Automático** e abra **Configurar etapas**. Comece por uma regra pronta (qualificação, reunião, proposta ou pagamento) ou clique em **Nova regra**.
2. Confira quando a regra acontece, como avançar, a etapa atual e o destino. Critérios adicionais, saltos, reaberturas e exceções à pausa ficam em **Condições e opções avançadas** e precisam de autorização explícita. As permissões da IA, responsáveis e prazos ficam em uma área opcional por etapa.
3. Configure, quando necessário, responsável fixo ou distribuição, equipe/squad, motivo da espera, próxima ação, SLA e escalonamento. As ações de entrada podem criar tarefas, avisos, resumo factual, score, atribuição ou mensagens com modelo aprovado.
4. Habilite o avanço por eventos e salve. O padrão de confiança é: abaixo de 70%, ignorar; de 70% a 84%, sugerir; a partir de 85%, permitir somente transições intermediárias autorizadas. Os limites são configuráveis por etapa.

Tipos de etapa: entrada, em andamento, aguardando, atendimento humano, qualificado, proposta, ganho, perdido e arquivado. Ganho encerra como `won`; perdido e arquivado encerram como `lost`, com motivo obrigatório. Arquivamento permite definir o tratamento posterior, com arquivo como padrão. As demais etapas reabrem como `open` apenas em uma operação explícita de reabertura. Nenhum salto implícito é criado pela posição visual das colunas.

Em **Histórico e automação do negócio**, a equipe pode consultar evidências, aprovar ou recusar sugestões, registrar confirmações humanas, movimentar com justificativa, reabrir e pausar a automação. A pausa pode ser temporária, permanente ou permitir somente eventos confirmados. Uma exceção aos critérios exige a atribuição **Funis → Movimentar fora das regras com justificativa**, configurável pelo Administrador Geral nas preferências da empresa.

O editor de regras inclui critérios de dados simples. Exemplos: `profile.need` preenchido; `deal.score >= 70`; `evidence.calendar_event_id` preenchido; `evidence.value_cents >= deal.value_cents` (campo comparado). Critérios usam valores tipados, sem executar código. As sugestões são revalidadas ao serem aprovadas.

## Contato, conversa e negócio

Cada negócio tem identidade própria (`workflow_uuid`), versão e histórico. O contato pode ter vários negócios, inclusive ganhos e abertos em paralelo. Em **Informações do contato → Negócio desta conversa**, selecione qual oportunidade recebe os próximos eventos da conversa. Um único negócio aberto elegível pode ser vinculado automaticamente; quando há ambiguidade, o sistema não escolhe o negócio mais recente. Eventos sem vínculo são explicados no registro, sem movimentar oportunidades.

Tarefas e reuniões com `deal_id` afetam somente esse negócio. Eventos Google mantêm seus identificadores de calendário; criar ou editar um compromisso pela API com `deal_id` e/ou `conversation_id` valida essas relações antes de chamar o provedor. Reuniões importadas sem vínculo não são associadas por suposição a um negócio.

A atribuição de responsável de um negócio só atualiza conversas vinculadas a ele (ou a conversa de um contato com uma única oportunidade aberta). O resultado de uma oportunidade não fecha as outras.

## Automação entre funis

**Automações** reúne **Ativações da Base**, **Disparos**, **Avanço Automático** e **Automação entre Funis**. Na última opção, escolha o funil de origem e um funil e uma etapa de destino para cada resultado: ganho, perdido ou excluído. Um campo de destino vazio desativa aquele encaminhamento. A exclusão começa desativada; regras anteriores de ganho e perda continuam disponíveis.

O resultado original, o contato e seu histórico são preservados. Um negócio excluído fica no arquivo de exclusões. Perdas e exclusões de Lead ou Prospect podem criar um acompanhamento comercial aberto, com o mesmo responsável, valor, Origem e Intenção. Clientes, colaboradores, parceiros e outros contatos não retornam à prospecção por essas regras.

Uma venda ganha permanece no funil e etapa originais como fato financeiro, fora da carteira comercial atual. O contato passa a Cliente, com um único atendimento no funil de clientes e valor inicial zero. O destino configurável para ganho é uma etapa do funil de clientes. Destinos antigos incompatíveis continuam legíveis para revisão e são ignorados com auditoria, sem impedir o fechamento. A preferência de responsável, Origem e Intenção vem do negócio efetivamente ganho, mesmo quando há outra oportunidade mais recente. A evidência conserva a data e a atribuição originais, sem registrar uma nova aquisição.

Classificar pelo card ou pelos detalhes usa aquele negócio como origem do atendimento. Uma classificação pelo cadastro do contato, sem negócio selecionado, aproveita o atendimento já existente ou o registro anterior mais recente. As alterações de classificação invalidam versões antigas da automação; leituras, reinicializações e repetições da mesma classificação não reativam a prospecção.

Cada resultado da identidade original do negócio só gera um acompanhamento, mesmo em uma repetição, reabertura ou após excluir o destino. Regras que voltam a um funil anterior são recusadas; a validação também acompanha a cadeia histórica e os movimentos automáticos legados. Exclusão, arquivo e criação do acompanhamento são atômicos, inclusive em ações em lote: uma falha preserva todos os negócios originais.

## IA e fatos comerciais

A IA precisa citar um trecho literal de uma mensagem recebida na conversa correta. Mudanças no negócio, na conversa, no atendimento ou nas permissões durante a geração invalidam resultados antigos. Atendimento humano interrompe respostas; uma etapa pode permitir apenas análise silenciosa. A desativação geral do agente prevalece sobre as permissões das etapas.

Confiança alta não comprova pagamento, assinatura, aceitação final ou perda. Esses marcos exigem confirmação humana ou evidência factual de integração autenticada. A IA também não confirma reuniões realizadas, propostas enviadas ou outros atos externos apenas por uma interpretação: nesses casos, oferece revisão. Frases como “vamos fechar” nunca confirmam uma venda.

Mensagens automáticas exigem agente permitido, conversa em atendimento automático, consentimento e modelo oficial aprovado. A execução revalida a etapa e cancela mensagens antigas quando o negócio muda. A automação não reassume uma conversa que foi entregue a uma pessoa.

## Eventos externos e assinatura

No editor, **Conectar eventos externos** gera uma credencial por integração, com lista dos tipos de evento autorizados. A chave fica protegida no armazenamento e só é exibida na confirmação de criação. Revogá-la interrompe novas confirmações. Não são criadas contas em provedores de pagamento, assinatura ou contratos: o provedor real precisa ser conectado com essa credencial.

Endpoint: `POST /api/pipeline-events/inbound/{id}`.

Cabeçalhos:

- `Authorization: Bearer {chave}`
- `Idempotency-Key: {UUID}`
- `X-Atenva-Timestamp: {segundos Unix}`
- `X-Atenva-Signature: {HMAC SHA-256 hexadecimal}`

A assinatura usa a chave como segredo e a sequência **timestamp + "." + corpo JSON original**. Há tolerância de cinco minutos. O remetente não escolhe a empresa: ela é determinada pela credencial.

Exemplo de corpo:

```json
{
  "deal_id": 123,
  "event_type": "PAYMENT_CONFIRMED",
  "event_id": "provider-payment-123",
  "occurred_at": "2026-11-21T18:00:00Z",
  "evidence": {
    "transaction_id": "transaction-123",
    "value_cents": 250000,
    "currency": "BRL"
  }
}
```

Pagamento precisa de transação, valor inteiro em centavos e moeda. Um pagamento parcial ou em moeda diferente não fecha automaticamente um negócio de valor superior. Quando o negócio ainda tem valor zero, a confirmação integral define seu valor. Contrato assinado exige `document_id` e `signed_at`; proposta aceita exige `proposal_id` e `accepted_at`. Evidência incompleta gera revisão e não confirma o marco. Ainda é necessária uma transição autorizada para o evento; a credencial sozinha não cria regras.

Confirmação de pagamento tem precedência sobre contrato, outras integrações, decisão humana, fatos estruturados e IA. Cada evento é vinculado à identidade e versão do negócio no recebimento. Eventos concorrentes antigos não desfazem o estado atual.

## APIs e concorrência

- `GET/PUT /api/pipelines/{id}/workflow`: configuração, revisão e versões do funil.
- `GET /api/deals/{id}/workflow`: estado, controle humano, histórico, sugestões, alertas e ações.
- `GET/POST /api/deals/{id}/events`: eventos e confirmação humana auditada.
- `POST /api/deals/{id}/move` e `/reopen`: movimento ou reabertura com justificativa.
- `PATCH /api/deals/{id}/workflow`: pausa ou liberação humana.
- `POST /api/pipeline-workflow/suggestions/{id}`: aprovação ou recusa com justificativa.
- `GET/PUT /api/conversations/{id}/business-context`: vínculo da conversa.
- `GET /api/pipeline-workflow/analytics` e `/alerts`: métricas e avisos.

Operações do motor usam `Idempotency-Key` UUID. Operações sobre o negócio usam `If-Match: {workflow_uuid}:{workflow_version}`, retornado em `etag`. Conteúdo diferente com a mesma chave, versão antiga, alteração da regra ou sugestão desatualizada retornam conflito. Movimentos em lote validam a versão individual de cada negócio e são atômicos. O PATCH legado de negócios também exige esses controles quando o avanço por eventos está habilitado; a interface já os envia.

Eventos e tarefas são persistidos junto à operação comercial. O executor existente da Vercel drena a fila, verifica SLAs e retoma falhas com espera progressiva. Após cinco falhas técnicas, o evento aguarda revisão. Ações de entrada têm chave por visita à etapa; falha de uma ação não apaga a movimentação, e seu reprocessamento usa a configuração histórica. Ações antigas não executam depois que o negócio deixa a etapa.

## Histórico, Insights e retenção

Histórico guarda nomes das etapas, versão estrutural, regra, evento, confiança, origem, responsável, observação, evidências e horário. Edição ou remoção posterior de uma etapa não reescreve esse histórico. A migração registra o estado observado com indicação explícita de que não inferiu movimentações passadas. A identidade do negócio impede confundir registros após reutilização de um ID numérico.

**Insights → Evolução automática do funil** reúne movimentos humanos/automáticos, sugestões, prazos excedidos e permanência nas etapas, com filtros de período e responsável. Os relatórios de origem, vendas e motivos de perda permanecem integrados à jornada existente. Aprovação de sugestões é um indicador de revisão humana; não é apresentada como precisão da IA nem como previsão de receita.

Quando o avanço por eventos está desativado na empresa, as mensagens não são duplicadas em uma segunda fila de eventos. Eventos descartados e comprovantes de idempotência sem dependência no histórico seguem a retenção configurada da empresa. Evidências ligadas às movimentações e revisões são preservadas; exclusão do contato por privacidade remove seus dados relacionados pelas relações do banco. Nenhuma credencial, pixel ou integração de uma empresa é reutilizada em outra.
