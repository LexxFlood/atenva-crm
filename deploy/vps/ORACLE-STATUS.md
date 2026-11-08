# Oracle: estado da migração do Atenva

## Infraestrutura confirmada

- Conta: `atenvacrm`; plano Free Trial, sem upgrade para Pay As You Go.
- Região principal: Brazil East (São Paulo), AD-1.
- As tentativas Ampere A1 com 2 OCPUs/6 GB e 1 OCPU/3 GB falharam por falta de capacidade.
- Uma instância `atenva-production` foi criada e está em execução com a shape
  `VM.Standard.E2.1.Micro`, elegível ao Always Free, e Ubuntu 24.04 Minimal x86_64.
- Essa shape tem aproximadamente 1 GB de RAM e CPU compartilhada. Não equivale
  à configuração Ampere de 2 OCPUs/6 GB originalmente preparada.
- IP público atribuído: `129.148.17.196`; IP privado: `10.0.0.5`.
- Volume de inicialização padrão na região principal; nenhum volume adicional.

## O que foi executado no servidor

O script `ubuntu-bootstrap.sh` terminou com código zero, por SSH a partir do
Cloud Shell da mesma conta. Foram instalados Node.js `v24.22.2`, npm `11.19.1`
e Caddy `2.6.2`. O pacote oficial do Node foi validado por SHA-256; o registro
está em `/opt/atenva/records/node.sha256`.

Foram criados o usuário de serviço `atenva`, `/var/lib/atenva` e `/etc/atenva`,
com permissões privadas. A VM recebeu 1 GB de swap no disco existente e limites
de armazenamento de logs. Caddy foi desativado até a aplicação ser validada.
Após essa preparação, `free -m` mostrou 952 MiB de RAM total, aproximadamente
761 MiB disponíveis e swap sem uso. Esses números são do sistema sem o Atenva
em execução e não comprovam capacidade da aplicação.

## Acesso administrativo

A conexão SSH direta do ambiente de trabalho não tem rota de rede. O acesso pelo
Cloud Shell foi validado com `uname` e uma consulta de memória/disco. A chave
autorizada permanece em `~/.ssh/atenva_deploy_ed25519`, modo 0600, no Cloud Shell
da própria conta. Não copiar chaves privadas, tokens ou senhas para o Git.

O cliente SSH do Cloud Shell é antigo. Quando necessário, usar o parâmetro por
conexão `PubkeyAcceptedKeyTypes=+ssh-ed25519`; ele não reconhece o nome mais novo
`PubkeyAcceptedAlgorithms`. O host já foi registrado em `known_hosts` e as
conexões seguintes devem manter `StrictHostKeyChecking=yes`.

## Migração ainda pendente

O Atenva ainda **não** foi instalado nem iniciado nessa VM. A aplicação, os dados
de produção e as configurações de integração ainda não foram transferidos.
O domínio e a produção na Vercel continuam na estrutura anterior. Não há timers
novos de envio/Ads ativos e nenhum callback foi alterado.

O pacote foi preparado a partir do commit `ff137da88c29a0953c86b54a205488953b62b42c`,
com o código principal preservado. Os arquivos do runtime foram conferidos por
SHA de blob Git e os ativos públicos foram obtidos da produção e comparados com
o mesmo manifesto. Os acréscimos desta preparação são o bootstrap Ubuntu, o
perfil de memória Micro e o verificador isolado de execução.

A transferência parou antes de começar: as operações de controle da aba passaram
a retornar `Chat API request failed (HTTP 401)`. A sessão Oracle continuou aberta;
o inventário de abas e o título ainda estavam disponíveis. É necessário
restabelecer a conexão de controle do navegador. Não refazer o cadastro Oracle,
não recriar a VM e não gerar outra chave como solução para essa falha.

## Próximas verificações

1. Transferir o pacote preparado e conferir SHA-256 antes de extrair.
2. Instalar dependências pelo lockfile e conferir todos os ativos públicos.
3. Rodar a suíte e `scripts/verify-vps-runtime.mjs` na VM, com
   `ATENVA_QA_STORAGE_ROOT=/var/lib/atenva/review`. Esse verificador cria dados
   sintéticos em um diretório exclusivo, não lê `.env` nem a base real e limpa
   apenas sua própria cópia de teste.
4. Instalar `atenva-micro.conf` como drop-in antes de iniciar o serviço real.
5. Exportar uma cópia consistente e atualizada da base original, registrar versão,
   tamanho e hash, e conferir integridade e contagens por empresa após importar.
6. Preservar os segredos de sessão/criptografia e todas as integrações, sem
   redefinir senhas ou substituir contas por dados de demonstração.
7. Validar backup/restauração, cópia fora da VM, HTTPS, isolamento por empresa e
   desempenho real antes de mudar DNS ou a origem autoritativa das escritas.
8. Ativar os timers somente após impedir execução duplicada na origem.

Testes locais de fixture, mesmo aprovados, não são medições de desempenho ou de
disponibilidade da Oracle. Não garantir estabilidade ilimitada para uma VM
gratuita; manter as restrições do Always Free e a possibilidade de recuperação.
