# Instagram Direct no Atenva

Implementação compartilhada por todos os clientes, com autorização e conta selecionada por empresa.

## Conexão

Em Integrações → Meta → Instagram Direct, o administrador autoriza pelo login unificado da Meta e escolhe a conta profissional compartilhada. A autorização usa uma configuração com ativo Instagram obrigatório e apenas `instagram_basic` e `instagram_manage_messages`. O código não solicita publicação, comentários ou gestão de anúncios nesse login.

A configuração do aplicativo Atenv CRM é `989440830871939`. Pode ser substituída por `META_INSTAGRAM_LOGIN_CONFIG_ID`. App ID/secret continuam sendo os do aplicativo Meta configurado no servidor. O retorno registrado é `https://atenva.com.br/api/integrations/meta/callback`.

Tokens de Instagram ficam criptografados e separados dos tokens de anúncios/WhatsApp. OAuth vincula usuário e cliente e usa um estado de uso único. O compartilhamento de uma conta profissional não é automaticamente atribuído a outro cliente.

Na primeira conexão de uma conta validada, o servidor configura automaticamente o webhook global com o endereço HTTPS fixo da aplicação. O Onboarding Manager também pode repetir a configuração pelo botão “Configurar recebimento na Meta”. O servidor registra o objeto `instagram` com callback `/api/webhooks/instagram`. A verificação de callback não depende do bloqueio de sincronização do banco. A assinatura SHA-256 do corpo é obrigatória para notificações.

## Atendimento

Mensagens recebidas criam contato, oportunidade e conversa em atendimento humano. A identificação Instagram permanece separada de números do WhatsApp. Respostas de texto usam a conta original, no canal original, dentro das 24 horas da última mensagem recebida. Mensagens duplicadas não criam novos leads e eventos antigos/eco não prolongam a janela. Fotos/nome do perfil são usados quando disponibilizados pela Meta.

Nesta versão, anexos recebidos são indicados por tipo e conservados nos metadados; não há envio de áudio/anexos pelo Direct. A SDR e follow-ups de WhatsApp não são aplicados ao Instagram. São preservados os bloqueios de canal também em cadências e importações de campanhas.

## Aprovação externa

A implementação não equivale à aprovação da Meta. O aplicativo precisa estar publicado, ter o acesso necessário às permissões e receber autorização de uma conta profissional real. Sem isso, a interface mostra autorização/configuração pendente. Contas externas podem depender de análise do app e verificação da empresa. O recebimento real só fica comprovado após uma mensagem chegar pelo webhook.

## Validação

Testes cobrem conexão recusada, token criptografado, conta exclusiva por empresa, assinatura HTTP real, separação de clientes, repetição de mensagens, janela de atendimento, respostas pelo canal correto, falha de envio sem registro fictício, OAuth de uso único e conta sem Página do Facebook. Os testes de transporte usam respostas simuladas da Meta e não comprovam entrega em uma conta real.
