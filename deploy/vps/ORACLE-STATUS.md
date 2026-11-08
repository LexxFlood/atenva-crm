# Oracle: estado da migração do Atenva

## Ligação Vercel–Oracle em preparação

Para manter os segredos das integrações na Vercel, foi preparado o serviço em
`deploy/oracle-snapshots/`. A aplicação continua na Vercel e usa a Oracle para
persistência. Os novos campos são `ORACLE_SNAPSHOT_URL` e `ORACLE_SNAPSHOT_KEY`;
os demais segredos, callbacks e regras por empresa ficam preservados.

O candidato passou em 266 testes locais. O verificador completo em modo Oracle
fez login, edição com CSRF e 60 leituras (20 simultâneas), sem erros, com mediana
de 13 ms e P95 de 28 ms. Reiniciou o serviço de dados e o aplicativo, removendo
a cópia local do worker: sessão e edição continuaram disponíveis. Houve 19
requisições Oracle e zero ao endpoint Supabase de teste. São dados sintéticos
locais; o novo serviço ainda precisa de instalação e validação na VM.

A configuração DNS autoritativa do domínio é externa à Vercel (`dns.br`). Foi
preparado HTTPS por IP com Caddy 2.11.9, obtido da versão oficial e fixado por
hash, para não depender de alterar o domínio existente. Certificado público e
renovação precisam ser efetivamente validados; não usar certificado local ou
desativar a verificação TLS.

O fluxo antigo de login retornou HTTP 400. Abrir `https://cloud.oracle.com/`
reiniciou o acesso e o console voltou a carregar a mesma VM e o mesmo IP.
O Cloud Shell anexou o diretório da conta, com rede Public. O SSH foi validado
novamente e o hash de `/var/lib/atenva/production.sqlite` permanece idêntico.

O pacote candidato do commit `1aca85f34c7794b52c7f06bf60a785bbd0aec1d6` foi
transferido ao Cloud Shell em `~/atenva-oracle-bridge.tar.xz`, com SHA-256
`209a23b5c8bf16d4644d7c9817ea5129b35ade65256201f35b4be52d76e869aa` conferido.
A tentativa seguinte de enviar ao VPS, criar a release, executar testes e
instalar o Caddy fixado não teve confirmação: o controle do navegador retornou
timeout, e a leitura posterior da tela também falhou por timeout.

Antes de repetir comandos, conferir a existência e integridade da release
`/opt/atenva/releases/1aca85f34c7794b52c7f06bf60a785bbd0aec1d6`, os registros
`/var/lib/atenva/review/oracle-bridge-unit-tests.log` e
`/var/lib/atenva/review/oracle-bridge-runtime.json`, e o binário
`/opt/atenva/bin/caddy-2.11.9`. A execução desse lote permanece não confirmada.
Nenhuma variável Oracle foi criada na Vercel, nenhum corte foi feito e o lote
não inicia o serviço de snapshots. A seleção atual de empresa na Vercel foi
conferida como `mais-tracao-production`.

Próximos passos desta opção: instalar e testar o serviço na VM; liberar TCP
80/443 preservando as regras; validar HTTPS e leitura autenticada; conferir a
versão da origem; configurar a credencial própria na Vercel e publicar a versão
testada. Os jobs permanecem na Vercel, sem timers duplicados do aplicativo no VPS.
Ver detalhes em `../oracle-snapshots/README.md`.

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

## Estado atual: instalado, com produção ainda desativada

O controle do navegador voltou. O commit `dfb6f48920d0eb3045e0cf6bd89bed5b972de2f1`
foi instalado em `/opt/atenva/releases/dfb6f48920d0eb3045e0cf6bd89bed5b972de2f1`.
As dependências seguem o lockfile e os 16 ativos públicos foram conferidos
contra os blobs Git. Configurações e fixtures usadas pelos testes também estão
no servidor. O domínio e a origem autoritativa das escritas continuam anteriores.

## Validação na Oracle

- Suíte completa: 261 testes passaram, zero falhas; aproximadamente 31,5 s.
- Fixture sintética isolada: login, edição com CSRF e 60 leituras, com 20 simultâneas.
- Zero erros; mediana 92 ms, percentil 95 de 171 ms; início em aproximadamente 916 ms.
- Maior RSS amostrado: 101 MiB. Sessão e edição sintéticas persistiram após reinício.
- Zero chamadas ao serviço de snapshots durante o teste VPS.
- Após encerrar o teste: aproximadamente 756 MiB de RAM disponível e swap sem uso.

Esses resultados são de uma fixture pequena na VM. Não equivalem a testes das
integrações reais, da navegação completa ou a garantia para qualquer carga.

## Base real importada sem corte

A versão 735 foi exportada de `app_snapshots` no projeto original. Atualização
registrada: `2026-11-06 22:15:49.985821+00`. A leitura de metadados e o export
confirmaram a mesma versão. Tamanho: 712704 bytes. SHA-256:

`5b3640deef63c99412cd53d7562e94e92eb23ff8cb47ff077a99141ba8918b5b`

O arquivo `/var/lib/atenva/production.sqlite` tem o mesmo hash. Integridade
SQLite aprovada; zero violações de chaves estrangeiras. A origem não foi alterada.

| Registro | Contagem |
| --- | ---: |
| Perfis | 3 |
| Usuários | 5 |
| Vínculos | 7 |
| Sessões armazenadas | 12 |
| Contatos | 15 |
| Conversas | 12 |
| Mensagens | 52 |

Contatos por perfil: `mais-tracao` 8; `produtora-mais-tracao` 3; `atenva-testes` 4.
As sessões reais ainda precisam ser verificadas com os segredos originais.

O backup nativo SQLite foi criado e restaurado em cópia isolada, com hash e
contagens conferidos. Relatórios privados em `/var/lib/atenva/imports/v735/`.
Uma cópia compactada da origem está fora da VM em
`~/atenva-recovery-v735/source.sqlite.xz` no Cloud Shell, com hash conferido
após descompactação. É um ponto de recuperação manual; o backup externo
recorrente ainda precisa ser definido antes do uso contínuo.

## Configuração privada do aplicativo completo no VPS

O serviço, o drop-in Micro e os timers estão instalados, sem ativação.
`atenva.service`: `inactive` e `disabled`. Caddy permanece desativado.
As configurações Caddy e systemd passaram na validação. Nenhum callback ou
DNS foi alterado e nenhum job novo de mensagens ou Ads está em execução.

`/etc/atenva/atenva.env` pertence a `root:root`, modo 0600. Recebeu 17 valores
originais recuperáveis, sem variáveis de snapshots. As três variáveis Google
foram normalizadas com o mesmo `trim()` já usado no aplicativo.
`RESET_ADMIN_PASSWORD=false` permanece definido.

A listagem de variáveis da Vercel retornou `decrypted=false` para os tipos
`encrypted`: esses valores são ciphertext e não podem ser usados na aplicação.
Os valores legíveis foram recuperados com `get_project_env` pelos IDs listados,
conferindo `decrypted=true`. Os tipos `sensitive` continuam sem valor recuperável.

Estas 15 entradas permanecem vazias; transferir os valores originais conforme
os recursos configurados na origem:

```text
ADMIN_EMAIL
ADMIN_PASSWORD_B64
AI_GATEWAY_API_KEY
CRON_SECRET
EVOLUTION_API_KEY
EVOLUTION_WEBHOOK_SECRET
INTEGRATION_ENCRYPTION_KEY
META_APP_ID
META_APP_SECRET
META_BUSINESS_LOGIN_CONFIG_ID
META_OAUTH_SCOPES
META_REDIRECT_URI
SESSION_SECRET
YCLOUD_API_KEY
YCLOUD_WEBHOOK_SECRET
```

As chaves de sessão e criptografia são essenciais para manter o acesso e as
integrações. A pendência exige a cópia original dos segredos. Recriar a VM ou
gerar outra chave de criptografia não preserva as conexões existentes.
Não incluir valores secretos no Git, nos relatórios ou no chat.

## Etapas para uma futura execução completa no VPS

1. Preencher os segredos originais no arquivo privado do servidor.
2. Verificar descriptografia, administrador existente e acessos por empresa, sem redefinir senhas.
3. Conferir novamente a versão da origem antes do corte e reimportar se mudou.
4. Validar HTTPS, rede web, navegação e integrações reais; definir backup externo recorrente.
5. Impedir execução duplicada dos jobs na origem antes de ativar os novos timers.
6. Só então iniciar a produção, mudar DNS/origem e verificar os três perfis.

Os dados privados, as chaves e os arquivos de ambiente não foram incluídos no Git.
