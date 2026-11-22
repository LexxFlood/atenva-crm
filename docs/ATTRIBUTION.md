# ATENVA Attribution — inteligência de receita no WhatsApp

O módulo relaciona origem, conversa, etapas comerciais, venda e exportação de conversões. Ele compartilha a autenticação, os funis, as integrações oficiais e a persistência da Atenva. Todo dado e toda credencial pertencem à empresa selecionada; o novo módulo também está disponível para empresas futuras, com envios desativados inicialmente.

## Onde configurar e consultar

- **Administração → Preferências da empresa → Canais de origem**: catálogo editável de canais.
- **Insights → Rastreamento de origem**: canais, campanhas, evidências e negócios do período e responsável selecionados (America/Sao_Paulo). **Gerenciar links de rastreamento** mantém links, slug, número, mensagem e domínio autorizado para o SDK, conforme a permissão `tracking.manage`. O cadastro de canais continua em Preferências da empresa.
- **Administração → Preferências da empresa → Inteligência de receita**: retenção, base legal/finalidade, modelo da venda, associação das etapas, credenciais e webhooks externos.
- **Insights → Inteligência de receita → Abrir relatórios**: visão geral, aquisição, comercial, rastreabilidade e conversões. O workspace possui seu próprio filtro de data e moeda.

Os relatórios usam America/Sao_Paulo. Conversas são contadas por início, vendas por data do evento e moeda escolhida. Conversão de conversas usa o grupo iniciado no período com venda até a data final. Não soma moedas distintas. Campanhas sem dados disponíveis aparecem como não identificadas.

Etapas e motivos de perda continuam sendo administrados nos locais existentes. O mapeamento de receita apenas associa essas etapas a eventos de jornada. Mudanças de etapa por atendentes, regras, integrações e agente passam pelo mesmo registro durável. A política existente de confiança e autorização do agente continua aplicável.

## Fluxo de atribuição

1. O SDK autorizado registra uma sessão antecipadamente; links orgânicos também funcionam diretamente, sem instalar o SDK.
2. O link insere um código opaco `[ATV:…]` na mensagem e redireciona para `wa.me`.
3. A associação ao telefone e à conversa acontece somente quando a mensagem é recebida pelo webhook oficial. Abrir o WhatsApp sem enviar a mensagem não comprova uma conversa.
4. O token válido tem prioridade sobre o referral. Sem token, o referral/`ctwa_clid` oficial e formulários nativos integrados também registram evidências.
5. A origem fica registrada em histórico. Sem evidência suficiente, a origem é `UNTRACKED`, com confiança zero e `NO_TRACKABLE_IDENTIFIER`.

O detalhe do negócio mostra o mesmo canal de origem, a primeira evidência vinculada àquele negócio, campanha, método e data. Cada nova oportunidade pode ter sua própria origem; ajustes manuais do canal são preservados. Negócios antigos com evidência registrada e canal automático são reconciliados na atualização.

Os links amigáveis usam o domínio já publicado: `https://atenva.com.br/r/{slug-da-empresa}/{slug-do-link}`. O endereço técnico `/api/public/lead-tracking/{token}` continua compatível. Um domínio adicional `go.atenva.ai` não foi provisionado.

UTMs, `gclid`, `wbraid`, `gbraid`, `fbclid`, `msclkid`, `ctwa_clid`, IDs de campanha/conjunto/anúncio, referrer, página inicial e página do clique podem acompanhar a sessão. Apenas parâmetros permitidos são guardados; o módulo não copia o conteúdo integral das mensagens. O enriquecimento Meta consulta somente ativos da BM vinculada, em segundo plano, e registra auditoria quando confirma campanha e conjunto.

Primeiro toque, último toque, último não direto, origem da primeira conversa e origem da venda são distintos. A origem da conversa é preservada no seu evento inicial. A venda registra um snapshot do toque escolhido; editar o canal posteriormente não reescreve uma venda anterior. Correções manuais criam uma nova versão com responsável e justificativa, inclusive ao remover um canal.

## Instalar o SDK e fornecer consentimento

Cadastre o domínio do site no link e use o código exibido em **Instalar no site**:

```html
<script src="https://atenva.com.br/assets/lead-tracker.js"
        data-atenva-link="TOKEN_DO_LINK"
        data-atenva-phone="5511999999999" defer></script>
```

O SDK modifica somente os botões que apontam para o número configurado. Antes de autorização não usa armazenamento do dispositivo nem cria a sessão antecipada. O redirecionamento operacional do botão continua funcionando.

Conecte o gerenciador de consentimento do site ao evento abaixo. Só informe `granted` quando a pessoa tiver autorizado cada finalidade:

```js
window.dispatchEvent(new CustomEvent('atenva:consent', {
  detail: {
    tracking: 'granted',
    ad_user_data: 'granted',
    ad_personalization: 'granted'
  }
}));
```

Se o consentimento já estiver disponível antes do script, defina `window.atenvaConsent` com o mesmo objeto. Para revogar, dispare o evento com os três campos como `denied`. A revogação remove o armazenamento local e bloqueia novos envios associados à sessão. Reutilizar uma mensagem com um token antigo não concede novamente autorização revogada no contato.

Depois da autorização, o SDK utiliza cookie first-party, localStorage/sessionStorage e token opaco nos links internos. O backend recebe os identificadores desde a criação da sessão; o fluxo não depende exclusivamente dos cookies. Não há fingerprinting. URLs armazenadas de página/referrer descartam query string e fragmento. `_fbc`/`_fbp` só são lidos após autorização.

O domínio autorizado também valida CORS nas APIs públicas. Em sites com CSP, permita `https://atenva.com.br` em `script-src` e `connect-src`. Os números de telefone de exemplo devem ser substituídos pelos do cliente.

## Jornada, venda e correções

Eventos: `conversation_started`, `qualified_lead`, `schedule`, `proposal`, `stage_changed`, `sale`, `lost`. Registros manuais, integrações assinadas, movimentações de negócio e reuniões vinculadas alimentam a mesma jornada. Uma outbox gravada na transação do CRM protege eventos de falhas entre a atualização do negócio e o processamento.

Venda exige valor inteiro em centavos, moeda ISO e ID de transação. Uma transação é única dentro da empresa. Os IDs enviados aos provedores recebem prefixo de empresa para impedir colisões entre clientes que usem números de pedido iguais. Repeti-la com dados diferentes retorna conflito e exige correção explícita. Negócios ganhos usam `atenva-{empresa}-deal-{negocio}`. Corrigir o valor ou cancelar a venda registra o valor anterior e a justificativa.

Antes do envio, uma correção substitui o evento pendente por uma revisão com o mesmo identificador estável. Correções Google aguardam a confirmação da revisão anterior. Requests em andamento não são tratados como se pudessem ser desfeitos localmente.

- **Google**: a mesma transação pode atualizar o valor. Cancelamento no CRM pode enviar valor zero. A Data Manager API não remove a contagem de conversão já aceita; zero valor não equivale a retratação.
- **Meta**: eventos já enviados ou cujo envio possa ter sido aceito são sinalizados para revisão na plataforma. Uma nova compra não é enviada para simular o cancelamento.

## Meta Conversions API

Começa desativada. São necessários BM vinculada na integração existente, WABA da empresa, dataset associado, token autorizado e mapa de eventos. A versão da Graph API é configurável. O executor confirma a propriedade da WABA pela BM e seu dataset antes de enviar, sem ampliar o escopo das integrações existentes.

Payload: `action_source=business_messaging`, `messaging_channel=whatsapp`, telefone/e-mail normalizados com SHA-256, `external_id` estável; `ctwa_clid`, `fbc` e `fbp` permanecem sem hash. A venda inclui valor, moeda e pedido. Exige identificador Meta adequado, consentimento documentado e evento dentro da janela de sete dias.

O teste requer `test_event_code` do Events Manager. Um teste Meta é uma requisição real ao ambiente de eventos de teste do provedor; não é simulação local. Testes não habilitam produção automaticamente.

## Google Data Manager

Novas conversões usam `POST https://datamanager.googleapis.com/v1/events:ingest`, com `validateOnly` para validação e consulta assíncrona por `GET /v1/requestStatus:retrieve?requestId=…`. O status recebido não é confundido com confirmação. Falhas assíncronas também ficam visíveis.

É necessário OAuth com `https://www.googleapis.com/auth/datamanager`, API habilitada no projeto Google e destinos autorizados. A conexão Google Ads existente não concede esse escopo por si só. A conta de destino precisa ser a mesma selecionada na integração Google Ads da empresa.

Variáveis do projeto Vercel:

```text
GOOGLE_REVENUE_CLIENT_ID
GOOGLE_REVENUE_CLIENT_SECRET
GOOGLE_REVENUE_REDIRECT_URI=https://atenva.com.br/api/integrations/google/callback
```

Há fallback para as credenciais Google Ads/Google já configuradas. Cadastre o redirect no OAuth Client correspondente e autorize pelo botão da preferência. O callback valida empresa, usuário, permissão, nonce de uso único e expiração. O refresh token fica cifrado. A autorização não habilita envio de produção.

Informe a conta Google Ads, opcionalmente a conta administradora, o ID da ação de conversão de venda e os IDs das ações para os demais eventos. O payload envia IDs de clique disponíveis, E.164 com `+` antes do hash, valor/moeda e `transactionId` estável.

## Fila e diagnóstico

O executor é chamado pelo cron autenticado que a Atenva já utiliza. A chamada externa ocorre fora do bloqueio de escrita do banco. A reserva é persistida e recuperável após falha. Revisões do mesmo evento/destino são ordenadas; deduplicação usa ID estável de evento ou transação.

Erros transitórios usam retentativas com backoff, até seis falhas consecutivas. Confirmações Google são consultadas separadamente e têm limite de 24 horas antes de exigir revisão. Estados terminais permanecem na fila de falhas (`dead`), disponível para diagnóstico e reprocessamento. Reprocessar um pedido Google recebido e ainda sem confirmação consulta o request original. Após rejeição assíncrona confirmada, o reprocessamento envia novo pedido com a mesma transação, aplicando a configuração corrigida.

O painel mostra desconexão do WhatsApp, rastreabilidade baixa ou com queda, atraso do provedor, fila represada, falhas de autorização e conversões rejeitadas. O histórico técnico registra latência de recebimento, duplicatas, tokens ausentes, sessões e correspondências. Alertas são internos ao painel; este módulo não manda notificações a terceiros.

Investimento e ROAS só são exibidos quando há sincronização válida da conta vinculada, período e moeda compatíveis. A falta de investimento não vira zero nem ROAS fictício. CAC é identificado como custo por venda atribuída, não como prova de aquisição de um cliente inédito. Tempos e conversões entre etapas usam transições efetivamente registradas após a ativação; não se inventa histórico de permanência anterior.

## APIs e integrações externas

Todas as rotas autenticadas usam a empresa do contexto, CSRF e as permissões `revenue.view`, `revenue.record`, `revenue.correct`, `revenue.manage` e `revenue.privacy`. Os níveis e suas atribuições continuam configuráveis pelo Administrador Geral.

| Rota | Finalidade |
| --- | --- |
| `GET/PUT /api/revenue/config` | Preferências por empresa |
| `GET /api/revenue/analytics?start=YYYY-MM-DD&end=YYYY-MM-DD&currency=BRL` | Relatórios |
| `GET /api/revenue/csv` | Exportação com os mesmos filtros |
| `POST /api/revenue/journey-events` | Evento comercial |
| `POST /api/revenue/conversions` | Venda |
| `PATCH /api/revenue/sales/{id}` | Correção/cancelamento auditado |
| `GET/POST /api/revenue/contacts/{id}/attribution` | Histórico/correção de origem |
| `PUT /api/revenue/contacts/{id}/consent` | Consentimento com evidência |
| `POST/DELETE /api/revenue/contacts/{id}/privacy` | Exportar dados do módulo/excluir contato e vínculos |
| `GET /api/revenue/exports` | Fila e diagnóstico |
| `GET /api/revenue/exports/{id}/preview` | Validação local, sem expor payload identificável |
| `POST /api/revenue/exports/{id}/retry` | Reprocessar |
| `POST /api/revenue/events/{id}/validate` | Testar destino configurado |
| `POST /api/revenue/events/{id}/export` | Enfileirar destino explicitamente |

POSTs de eventos, vendas, correções, chaves e reprocessamento exigem `Idempotency-Key` UUID; reutilização com outro corpo retorna 409. O resultado idempotente é cifrado em repouso. Configuração usa controle de revisão para evitar sobrescrita concorrente.

Crie uma chave em **Inteligência de receita → Integrações externas** para receber eventos em `POST /api/revenue/inbound/{id-da-chave}`. O remetente envia:

```text
Authorization: Bearer CHAVE
Idempotency-Key: UUID
X-Atenva-Timestamp: SEGUNDOS_UNIX
X-Atenva-Signature: sha256=HMAC_SHA256(CHAVE, TIMESTAMP + "." + CORPO_JSON_EXATO)
```

Assinatura expira em cinco minutos. A chave só aparece na criação e pode ser revogada. Contatos, negócios, conversas e etapas precisam pertencer à empresa da chave. Exemplo de corpo:

```json
{"contact_id":123,"event_name":"sale","value_cents":350000,"currency":"BRL","transaction_id":"pedido-98765"}
```

## Proteção de dados e operação

Os identificadores brutos, credenciais e respostas idempotentes usam AES-256-GCM com contexto de empresa e finalidade. Configure `INTEGRATION_ENCRYPTION_KEY` ou preserve o `SESSION_SECRET` existente. Nunca troque essa chave sem migrar os dados cifrados: perder a chave torna os valores irrecuperáveis. Rotação de tokens de provedores é feita pela preferência/OAuth; a chave externa pode ser revogada e recriada.

Telefones são mascarados nas telas de receita. O acesso administrativo de titular exporta contato, sessões, atribuições e jornada; não representa exportação de todos os arquivos/mídias do CRM. Excluir o titular requer também as permissões de exclusão de negócios, conversas e tarefas e remove os vínculos por cascata. O processamento externo já ocorrido não é apagado por excluir o contato localmente.

O cron aplica retenção configurável de 7 a 730 dias a sessões, cliques, identificadores, recibos e resultados idempotentes. A evidência comercial agregável e auditorias permanecem sem os identificadores expirados. Conteúdo de mensagens, backups e dados antigos das integrações seguem as políticas próprias já existentes do CRM; o módulo não converte silenciosamente toda a base ou backups anteriores para outro formato de criptografia. A operação deve aplicar armazenamento e backups cifrados, TLS, controle e retenção correspondentes na infraestrutura utilizada.

## Validação da entrega

Testes automatizados cobrem isolamento por empresa, RBAC, SDK consentido, preservação de IDs, deduplicação, transação financeira, correções, reservas, retentativas, status assíncrono, assinatura/replay, retenção e exclusão. O navegador verifica SDK → sessão → mensagem simulada → contato → venda → relatórios, preferências, CSV e layout móvel. Os provedores são simulados nos testes automatizados; nenhuma campanha, evento de produção ou mensagem a cliente é criada para validar a entrega.

A homologação externa exige credenciais, ativos, consentimento e eventos de teste do próprio cliente. Confirme o cron, receba uma mensagem real autorizada e use validação/test events antes de habilitar produção.

Referências oficiais: [Google Data Manager events:ingest](https://developers.google.com/data-manager/api/reference/rest/v1/events/ingest), [status assíncrono](https://developers.google.com/data-manager/api/reference/rest/v1/requestStatus/retrieve), [Meta Conversions API for Business Messaging](https://developers.facebook.com/docs/marketing-api/conversions-api/business-messaging/), [WhatsApp Cloud API webhooks](https://developers.facebook.com/docs/whatsapp/cloud-api/webhooks).
