# WhatsApp oficial no Atenva

## Conexão disponível sem aprovação do aplicativo Atenva

1. O administrador do cliente abre **Integrações → WhatsApp → Conectar com uma chave**.
2. Cria uma conta YCloud com o e-mail da própria empresa.
3. No painel YCloud, escolhe **Create Channel** e conclui o assistente pelo Facebook. Um número novo usa Business Platform; números elegíveis do aplicativo WhatsApp Business podem usar **Business APP Coexistence**. A posse do número precisa ser confirmada pelo responsável.
4. Em **Developers → API key**, copia a chave e cola no formulário Atenva.
5. O Atenva valida os números na API do provedor, impede associação a outra empresa, protege a chave no servidor e configura o webhook assinado. A IA continua pausada até ativação explícita.
6. Envie uma mensagem de outro celular para o número conectado. Confira a entrada na aba Conversas e responda por ela. Só esse teste confirma o atendimento real daquele número.

Essa opção não exige criar um aplicativo Meta nem copiar App Secret, WABA ID, Phone Number ID ou token da Meta. A conta, o número e as cobranças seguem as condições da YCloud/Meta. Não autoriza assinatura de serviços pagos.

## Cadastro sem chave por cliente

O Partner Direct Link (TP Lite) da YCloud permite abrir o cadastro pelo Facebook diretamente do Atenva. A YCloud precisa habilitar essa capacidade na conta central Atenva. O retorno da janela não confirma a conexão: somente a notificação assinada do provedor associa a empresa e os números.

Em 06/11/2026 a conta central e o webhook foram criados, e o pedido de parceria foi enviado. A API de links retornou **403 FORBIDDEN: Only Tech Provider partners can create onboarding links**. A solicitação específica de ativação foi registrada no suporte sob **#2352**. Não há aprovação confirmada nem prazo garantido. O plano Free é anunciado com até 20 canais; a elegibilidade do TP Lite nesse plano foi pedida expressamente ao suporte.

Após a ativação, o Master pode usar **Verificar liberação do provedor**. Uma resposta válida da API libera o fluxo nos clientes; o sistema não trata a presença de credenciais como aprovação.

## Social Technologies MCP

Os MCPs oficiais `devtools` e `whatsapp_business_tools` foram adicionados ao Codex e autenticados por Daniel. Eles ajudam a configurar e diagnosticar apps/WhatsApp. Não concedem aprovação empresarial ou comercial. A sessão precisa carregar as novas ferramentas para utilizá-las.

## Fotos e mensagens

A Cloud API padrão não fornece fotos pessoais dos contatos. O Atenva mostra uma imagem autorizada cadastrada no contato e usa iniciais quando a imagem não existe ou falha. Mensagens fora da janela de atendimento exigem modelo aprovado; contatos que revogaram consentimento não recebem envios.

## Fontes oficiais

- [YCloud TP Lite](https://docs.ycloud.com/en/partner-center/technical-development-partners/partner-direct-link-tp-lite)
- [Programa YCloud](https://www.ycloud.com/tech-partner)
- [MCPs oficiais Meta](https://github.com/meta/agentic-tools)
- [Cadastro pelo WhatsApp Business no Kommo](https://support.kommo.com/docs/whatsapp-business-app-connect)
