# Aplicação Vercel com persistência na Oracle

Esta opção mantém os segredos de sessão e das integrações na Vercel. A Oracle
recebe os snapshots SQLite já usados pela aplicação, em um serviço autenticado.
Os perfis e as permissões continuam dentro do mesmo banco. Não é necessário
redescobrir ou substituir as chaves de Google, Meta, WhatsApp ou criptografia.

## Contrato e consistência

`src/remote-snapshot.js` seleciona Oracle quando `ORACLE_SNAPSHOT_URL` ou
`ORACLE_SNAPSHOT_KEY` estiver presente. Exige os dois valores, chave com pelo
menos 32 caracteres e HTTPS. HTTP só é permitido em loopback para testes.
Configuração Oracle incompleta falha sem usar silenciosamente a origem antiga.
As variáveis Supabase existentes permanecem intactas para recuperação controlada.

O novo serviço conserva o contrato GET/PUT/acquire/release e as reservas de cinco
minutos. Snapshot, versão e reserva são gravados na mesma transação SQLite.
Gravações antigas ou sem reserva são recusadas. Reenvio dos mesmos bytes é
idempotente. Cada gravação valida a integridade do banco; arquivos incompletos
não substituem os dados confirmados. Leituras verificam reserva antes de cache
ou 304, e o cache gzip é privado ao serviço autenticado.

O processo escuta apenas em `127.0.0.1:3211`. O proxy HTTPS expõe `/snapshot` e
`/healthz`; o banco exige `x-atenva-sync-key` e a chave de empresa configurada.
A credencial e os arquivos persistentes não devem entrar em logs ou no Git.

## Implantação

1. Exportar uma versão consistente da origem e registrar hash, tamanho e contagens.
2. Inicializar explicitamente o armazenamento com o comando abaixo. O comando
   recusa substituir arquivo existente e exige o hash esperado da origem.
3. Criar `/etc/atenva/snapshots.env`, root:root 0600, com `SNAPSHOT_STORE_PATH`,
   `SNAPSHOT_COMPANY` e uma credencial exclusiva `SNAPSHOT_ACCESS_KEY`.
4. Instalar o serviço `atenva-snapshots.service`, validá-lo e testar em loopback.
5. Configurar HTTPS com certificado público. O Caddy 2.11.9 fixado pelo script
   suporta o perfil ACME usado para IP público; a versão antiga do apt permanece
   intacta. Criar `/etc/atenva/caddy.env` com `ATENVA_SNAPSHOT_PUBLIC_IP` e instalar
   o Caddyfile. O proxy renova os certificados automaticamente. Não desabilitar
   a verificação TLS no cliente.
6. Liberar somente TCP 80/443 na rede/host, preservando as regras existentes.
   Conferir resposta de saúde, recusa sem credencial e hash do GET autenticado
   com validação TLS normal, antes de alterar a Vercel.
7. Conferir novamente a versão original antes do corte. Se mudou, atualizar a
   cópia Oracle de forma consistente. Somente então adicionar à produção Vercel
   `ORACLE_SNAPSHOT_URL` (endpoint HTTPS com `/snapshot`) e `ORACLE_SNAPSHOT_KEY`
   (o mesmo valor do servidor). Não alterar os demais segredos ou callbacks.
8. Publicar o código correspondente e validar login, dados dos três perfis,
   alteração persistente e integrações. Manter os jobs na Vercel; os timers do
   aplicativo completo no VPS ficam desabilitados, evitando envios duplicados.

```sh
node deploy/oracle-snapshots/manage.mjs init STORE SOURCE COMPANY VERSION SHA256
node deploy/oracle-snapshots/manage.mjs verify STORE COMPANY
node deploy/oracle-snapshots/manage.mjs backup STORE COMPANY BACKUP_DIRECTORY
node deploy/oracle-snapshots/manage.mjs export STORE COMPANY NEW_SQLITE_PATH
```

Depois do corte, `snapshot-store.sqlite` é a origem autoritativa. A cópia original
`production.sqlite` não acompanha novas gravações. Antes de mudar para o
aplicativo completo no VPS ou retornar à origem antiga, exportar o snapshot
atual e sincronizar os dados; não apontar para uma cópia antiga depois de receber
novas escritas.

## Recuperação e verificação

O backup usa a API nativa SQLite, inclui os dados confirmados no WAL e verifica
o snapshot contido. O serviço diário envia o arquivo ao bucket privado por OCI
SDK 2.190.0, instalado em /opt/atenva/backup-sdk a partir de backup-requirements.txt.
O arquivo root:root 0600 /etc/atenva/backup.env contém BACKUP_OCI_REGION,
BACKUP_OCI_NAMESPACE e BACKUP_OCI_BUCKET. A autenticação usa a identidade da VM,
com permissão apenas OBJECT_CREATE no bucket/prefixo escolhido, sem chave pessoal.
O upload exige checksum remoto, nome exclusivo e If-None-Match: *.

Após upload confirmado, conserva sete cópias locais. Configurar no bucket privado
a expiração de snapshots/ após 90 dias, autorizando somente as permissões de
inspeção/leitura de bucket e inspeção/exclusão de objetos ao serviço regional de
lifecycle. O tamanho máximo de backup é 64 MB, considerando páginas livres do
wrapper; a janela diária de 90 dias fica abaixo da franquia Standard verificada.
Restaurar uma cópia baixada do bucket em caminho novo com Node 24 e manage.mjs;
o SQLite antigo de alguns Cloud Shells não suporta o esquema STRICT.

```sh
node --test --test-concurrency=1
ATENVA_VERIFY_MODE=oracle node scripts/verify-vps-runtime.mjs
```

O verificador usa apenas dados sintéticos e ambiente explícito. Remove a cópia
do worker e reinicia tanto o serviço de dados como o aplicativo, comprovando
que sessão e edição vêm da persistência remota. Também exige zero chamadas ao
endpoint Supabase de teste. Não mede as integrações reais ou disponibilidade
ilimitada da VM gratuita.
