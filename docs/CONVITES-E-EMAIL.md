# Convites por e-mail e acesso a outros perfis

O administrador informa e-mail, perfil/empresa e permissão. A pessoa recebe um link individual e cria a própria senha ao aceitar. Um login existente usa a senha atual para aceitar outro perfil; o processo preserva nome, senha e permissões das empresas anteriores. A senha antiga não precisa satisfazer regras criadas posteriormente para contas novas.

Na administração global, “Convidar para outro perfil” permite selecionar outra empresa e o nível de acesso nela. O vínculo só é ativado no aceite. Os perfis já vinculados aparecem na lista de usuários. Administradores de uma empresa continuam restritos à própria empresa; acessos globais e o perfil privado mantêm suas proteções.

## Envio

A integração existente usa Resend, com `RESEND_API_KEY` e `EMAIL_FROM` no servidor. O remetente padrão é `Atenva <convites@atenva.com.br>` e seu domínio precisa estar verificado no Resend. A integração pode ser conectada pela Vercel: https://vercel.com/integrations/resend . Nunca inserir chaves no chat ou no código.

A revisão encontrou a produção sem `RESEND_API_KEY` e sem instalação Resend na equipe Vercel. A instalação via CLI também exigiu autenticação interativa, indisponível para o agente. Portanto, envio real permanece pendente da conexão do provedor e verificação do domínio. A aplicação mostra essa pendência e desabilita os botões de envio enquanto faltar a configuração. Configurar a integração exige autenticação do proprietário no serviço; adicionar o código não configura uma conta externa automaticamente.

Antes de chamar o provedor, a aplicação persiste o convite para que o link exista mesmo se a entrega ou a resposta HTTP falhar. O provedor tem prazo de resposta de oito segundos, chave de idempotência por tentativa, versões HTML/texto e precisa confirmar um identificador de mensagem. “Enviado” significa aceito pelo serviço de e-mail, sem afirmar entrega na caixa de entrada. Falhas e ausência de configuração são registradas separadamente no histórico.

Reenviar reutiliza o mesmo link enquanto válido; links são guardados criptografados com AES-GCM e chave da integração/sessão, sem expor o token no histórico. Convites expirados ou antigos sem URL recuperável são substituídos por novo convite e o anterior é revogado. Convites aceitos/revogados não são reenviados. A configuração sem chave criptográfica não guarda URLs recuperáveis. Dados de entrega ficam em `invitation_email_delivery`; somente administradores autorizados consultam o histórico do seu escopo.

## Verificação

- Testes de envio ausente, envio confirmado por transporte de demonstração, falha do provedor, reenvio, armazenamento criptografado, criação de senha pelo convidado, aceite com senha existente, preservação dos vínculos e isolamento de empresas.
- Navegador com servidor e banco locais: criar convite, reenviar, abrir o link, criar a própria senha, entrar no perfil convidado, adicionar login existente a outro perfil com a senha anterior e consultar os dois perfis. Falha de e-mail exibida sem alegar envio.
- Interface revisada em 320, 390 e 430 px. Nenhum e-mail de produção foi enviado nos testes. Transporte simulado serve apenas à validação local; não é usado em produção.
