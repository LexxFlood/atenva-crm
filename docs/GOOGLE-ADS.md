# Google Ads no Atenva

A integração é compartilhada por todos os perfis. Autorizações, contas selecionadas, relatórios, chaves de formulário e leads pertencem a uma única empresa.

## Conectar métricas

1. Habilite a Google Ads API no projeto Google Cloud usado pelo OAuth da Atenva e autorize o escopo `https://www.googleapis.com/auth/adwords`. A publicação e a verificação do aplicativo podem ser necessárias conforme a configuração do Google.
2. Na página Google Ads API Overview do Google Cloud, solicite acesso Explorer ou superior para consultar contas reais. O acesso de teste, concedido ao habilitar a API, só atende contas de teste. Developer Tokens foram aposentados em 9 de setembro de 2026; o Atenva não exige nem envia esse cabeçalho. O projeto relevante é o proprietário do OAuth Client ID usado pela aplicação.
3. O OAuth reutiliza `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` e `GOOGLE_REDIRECT_URI`, já usados pelo Google Agenda. A URL de retorno é `/api/integrations/google/callback`. Para um aplicativo separado, use `GOOGLE_ADS_CLIENT_ID`, `GOOGLE_ADS_CLIENT_SECRET` e `GOOGLE_ADS_REDIRECT_URI`.
4. Em Integrações → Google Ads, autorize o Google e escolha a conta de anúncios. A aplicação consulta relatórios; não cria nem modifica campanhas.
5. A primeira sincronização consulta os últimos 30 dias. É possível escolher o período e sincronizar novamente. O cron `/api/cron/google-ads`, protegido por `CRON_SECRET`, atualiza diariamente às 12:15 UTC.

Versão padrão da API: `v26`, substituível por `GOOGLE_ADS_API_VERSION`.

## Receber leads dos formulários nativos

Em Integrações → Google Ads → Receber leads, gere a configuração. Cadastre a URL e a chave Google na entrega por webhook de cada formulário nativo do Google Ads. Essa recepção é independente da autorização OAuth usada para relatórios.

A chave é exclusiva da empresa, armazenada criptografada e nunca registrada no payload dos eventos. O receptor valida a chave, identifica o envio por `lead_id`, ignora duplicações e mantém contato, oportunidade, tarefa e atribuição na mesma transação. Envios com `is_test: true` validam a conexão sem criar contatos reais. Não são criadas conversas nem disparos de WhatsApp por essa importação. O consentimento para mensagens fica como desconhecido.

Formulários em landing pages e sites precisam enviar os dados pela integração do próprio site; autorizar o Google Ads não fornece a identidade de todas as pessoas que clicaram nos anúncios. Conversões do relatório são os eventos configurados na conta Google e podem incluir ações diferentes de leads.

## Referências

- https://developers.google.com/google-ads/api/rest/auth
- https://developers.google.com/google-ads/api/docs/release-notes
- https://developers.google.com/google-ads/webhook/docs/implementation
- https://developers.google.com/google-ads/webhook/docs/testing

- https://developers.google.com/google-ads/api/docs/api-policy/developer-token

## Leads recebidos no WhatsApp

Quando a campanha leva ao WhatsApp, conecte o número no perfil correto em Integrações → WhatsApp oficial. A entrada de mensagens cria contato, conversa e a primeira oportunidade comercial, independentemente da SDR estar habilitada. Mensagens repetidas não duplicam a oportunidade. O número oficial identifica a empresa de destino; uma WABA compartilhada nunca substitui a identificação do número.

A conexão Google Ads fornece métricas de campanha. A entrada de contatos acontece pelo WhatsApp nesse fluxo; não é necessário criar um formulário nativo do Google para receber essas conversas. O login Google permite escolher a própria conta e não exige o e-mail do administrador da Atenva. A aprovação do aplicativo nas plataformas continua necessária para atendimento público.

## Callback OAuth compartilhado

Gmail e Agenda usam exatamente `GOOGLE_REDIRECT_URI`; o domínio de entrada e o slug da empresa não substituem o endereço registrado. Google Ads também usa esse callback, a menos que `GOOGLE_ADS_REDIRECT_URI` seja explicitamente configurado. O valor precisa constar, idêntico, nos URIs autorizados do cliente OAuth no Google Cloud. Espaços e quebras de linha nas configurações são removidos antes de montar a autorização.
