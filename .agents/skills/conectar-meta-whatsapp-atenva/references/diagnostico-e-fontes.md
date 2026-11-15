# Diagnóstico e fontes

## Falhas observadas no onboarding do Atenva

Usar como hipóteses, não como diagnóstico automático de uma instalação nova.

| Sintoma | Verificação e próxima ação |
| --- | --- |
| Aparecem outras BMs ou contas de anúncios | Conferir Business ID fixado no ambiente, propriedade dos ativos e uso de listagens globais do usuário. Validar bloqueio no servidor e invalidar listas/cache antigos; não resolver apenas escondendo opções na tela |
| Troca de campanha mostra dados de outra empresa | Conferir conta e campanha permitidas, chave de cache por cliente/usuário/BM/conta/período e descarte de respostas atrasadas. Bloquear o relatório até comprovar o vínculo |
| Meta conectada, WhatsApp não conectado | Abrir o fluxo separado de WhatsApp e conferir número, WABA e credenciais |
| App não lista número disponível | Conferir propriedade/compartilhamento da WABA, atribuição ao usuário técnico e número real; não criar outro número |
| Usuário técnico aparece sem ativos | Conferir permissões nas próprias telas do aplicativo e da conta; não depender só do resumo |
| Nenhuma permissão para gerar token | Conferir aplicativo escolhido, produto WhatsApp, usuário técnico e ativos atribuídos |
| Falha/timeout ao conectar | Conferir erro do backend redigido, App Secret real, validade/escopo do token, IDs e rede; não repetir com a máscara da chave |
| Verify Token ultrapassa 64 caracteres | Corrigir a geração e compatibilidade no código, validar e publicar; não cortar o token manualmente |
| Reserva temporária/banco ocupado | Conferir operação anterior, aguardar sua expiração/liberação prevista e tentar uma vez; não apagar lock nem disparar submissões concorrentes |
| Webhook ativo, mensagem real não chega | Conferir empresa/número, modo do aplicativo, permissões, campo messages, assinatura na WABA, endpoint e logs redigidos |
| Recebidas chegam, saídas do celular não | Conferir elegibilidade de coexistência, smb_message_echoes assinado e tratamento/deduplicação no backend; testar mensagem nova |
| Teste sintético funciona, produção não | Não concluir que está validado; conferir assinatura da WABA, ativos e teste com pessoa externa |
| Imagem/áudio/vídeo não abre | Conferir referência do arquivo, token do provedor, autorização da empresa, MIME, tamanho e rota binária/stream; evitar payload base64 gigante |
| Transcrição não aparece com IA desligada | Separar transcrição solicitada pelo atendente de atendimento automático; não ligar autopilot |
| Foto de perfil ausente | Verificar se a integração realmente fornece esse dado; não inventar endpoint de busca de fotos pessoais |
| Mensagens automáticas inesperadas | Conferir IA do cliente/conversa e saudações/ausência no próprio WhatsApp Business; não presumir uma única origem |
| Meta pede senha/código de novo | Deixar a janela correta com o usuário; retomar depois da confirmação sem armazenar senha/OTP |
| Aplicativo parece travado na criação | Conferir lista de aplicativos e eventual diálogo de autenticação antes de criar duplicata |
| Publicação pede documentos/URLs | Preencher somente informações reais; distinguir publicação, verificação empresarial e análise de permissões |
| Revisão automática bloqueia publicação de código | Preservar a correção, informar o motivo e obter autorização exata se necessária; não contornar o bloqueio |

## Requisitos que precisam ser verificados novamente

Confirmar nas fontes oficiais durante cada execução: versão Graph API usada pelo Atenva, layout do painel, nomes de ativos, permissões disponíveis, requisitos de revisão/publicação, validade do token, elegibilidade de coexistência e versões de Embedded Signup. Não converter a conexão manual de um número já habilitado na API em garantia de onboarding de qualquer número do aplicativo móvel.

## Fontes oficiais

- Contas de anúncios próprias da BM (guia de leitura e relação de propriedade): https://developers.facebook.com/docs/business-management-apis/business-asset-management/guides/ad-accounts/
- Páginas próprias da BM: https://developers.facebook.com/docs/business-management-apis/business-asset-management/guides/pages
- WABAs próprias e compartilhadas (coleção oficial Meta): https://www.postman.com/meta/whatsapp-business-platform/request/yr9gqou/owned-and-client-wabas

- Usuários de sistema e tokens: https://developers.facebook.com/docs/business-management-apis/system-users/install-apps-and-generate-tokens/
- Verificação e assinatura de webhooks: https://developers.facebook.com/docs/graph-api/webhooks/getting-started/
- Conta WhatsApp e vínculo subscribed_apps: https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/
- Onboarding/coexistência do WhatsApp Business: https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users
- Eventos de mensagens enviadas pelo aplicativo: https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/smb_message_echoes/

Consultar fontes e código atuais, usando o histórico somente como pista operacional. Se a Meta responder 429, usar outra página oficial acessível ou a interface atual e registrar a limitação, sem inventar uma regra.
