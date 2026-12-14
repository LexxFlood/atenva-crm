# Atenva: implantação VPS com SQLite persistente

Este pacote prepara a implantação do mesmo aplicativo Node.js 24 no VPS. Não
provisiona nem paga um servidor, não altera DNS e não migra dados automaticamente.
Ainda é necessário validar o servidor de destino antes da troca de produção.

## Arquitetura

- Uma instância do servidor Node, escutando apenas em `127.0.0.1:3210`.
- SQLite em `/var/lib/atenva/production.sqlite`, no disco persistente do VPS.
- Caddy recebe HTTPS e encaminha ao aplicativo, preservando o domínio e cookies.
- O entrypoint `start.mjs` verifica integridade, perfis, usuários e administrador
  antes de importar o aplicativo; recusa iniciar sem a base de produção.
- A sincronização remota de snapshots é desabilitada somente neste entrypoint.
  Vercel e a cópia existente no Supabase não são alterados.

Não usar múltiplas réplicas, PM2 cluster ou armazenamento temporário para essa
implantação. Não configurar dois bancos de produção recebendo escritas distintas.

## Preparação antes de ativar

O script `ubuntu-bootstrap.sh` prepara Ubuntu 24.04 com Node.js 24 (pacote
oficial com SHA-256 conferido), Caddy e usuário de serviço. Não instala a base,
não inicia o Atenva e não altera DNS. Em máquinas sem swap, reserva 1 GB do disco
existente para picos de memória.

Para uma VM de 1 GB, instalar `atenva-micro.conf` como drop-in de systemd em
`/etc/systemd/system/atenva.service.d/micro.conf`. Reservar heap de 384 MB e limitar
o serviço a 768 MB. Garantir que `NODE_OPTIONS` no arquivo de ambiente não
substitua esse limite. A capacidade precisa ser medida na VM com o aplicativo,
incluindo acessos simultâneos; o perfil não é uma garantia de desempenho.

1. Disponibilizar o servidor e acesso administrativo autorizado. Instalar
   Node.js 24 LTS em `/usr/bin/node` e Caddy a partir das fontes oficiais.
2. Publicar uma revisão exata do repositório privado em `/opt/atenva/releases/`
   e apontar `/opt/atenva/current` para ela. Executar `npm ci --omit=dev` nessa
   revisão. Não copiar `.env`, bancos ou backups para o diretório público.
3. Criar o usuário de sistema `atenva` e o diretório `/var/lib/atenva`, modo 0700,
   propriedade desse usuário. Código do aplicativo deve permanecer somente leitura.
4. Exportar uma cópia consistente e atualizada do snapshot de produção, registrando
   versão, tamanho e SHA-256. Importar o arquivo **completo**, incluindo todos os
   clientes, usuários, sessões, mensagens e credenciais cifradas. Não usar a base
   de demonstração local nem criar contas para substituir as existentes.
5. Copiar a configuração de produção privadamente para `/etc/atenva/atenva.env`,
   propriedade de root, modo 0600. Preservar SESSION_SECRET, chaves de criptografia,
   credenciais de integrações, configuração administrativa e CRON_SECRET.
   Não redefinir senhas. Não gerar novas chaves sobre credenciais já cifradas.
6. Instalar `atenva.service`, `atenva-job@.service`, os serviços de backup e timers
   em `/etc/systemd/system`. Instalar o Caddyfile após inventariar também os
   subdomínios/domínios existentes. Liberar somente SSH, HTTP e HTTPS no firewall.
7. Validar com `systemd-analyze verify` e `caddy validate`, recarregar systemd e
   iniciar apenas `atenva.service` no ambiente de revisão.

## Critérios de troca

- Banco íntegro e contagens por empresa conferidas na origem e no destino.
- Login de perfis existentes e isolamento entre empresas comprovados.
- Mensagens recebidas/enviadas e status de entrega em teste autorizado.
- Agenda, e-mail e demais integrações conferidas; manter callbacks e domínio.
- Tarefas, filtros, contatos e navegação testados, incluindo acessos simultâneos.
- Backup restaurado e capacidade do VPS medida. Testes locais não comprovam
  latência, disponibilidade ou desempenho do servidor contratado.
- Definir a cópia autoritativa e interromper escritas na origem antes da cópia
  final. Atualizar DNS somente depois dos testes. Não ativar automações duplicadas
  na Vercel e no VPS durante a transição.

Os timers preservam os horários definidos na Vercel: mensagens a cada cinco
minutos e Google Ads às 12:15 UTC. Habilitá-los somente após desativar os executores
antigos e concluir a troca. Cada chamada cron autentica com o segredo existente.

O proxy padrão assume DNS direto para o VPS. Se houver CDN/proxy intermediário,
configurar e validar explicitamente as faixas confiáveis antes de ativá-lo,
evitando IPs falsificados e limitação de todos os usuários pelo mesmo IP.

## Backup e recuperação

`backup.mjs` usa a API de backup do SQLite, incluindo dados confirmados em WAL.
Verifica integridade, salva o arquivo com modo 0600 e gera um manifesto SHA-256
sem expor conteúdo de contatos ou credenciais. Não sobrescreve backups anteriores.

O timer gera cópia **local** diariamente. Antes da produção, configurar cópias
cifradas em um destino externo autorizado, retenção e alertas de falha. Um backup
no mesmo disco não protege contra perda do VPS. Nenhum upload externo é automático.

Para restaurar: parar aplicativo e timers; preservar a base atual e arquivos WAL;
validar SHA-256 e integridade do backup selecionado; restaurar uma cópia no caminho
persistente com as permissões corretas; manter as mesmas chaves; iniciar e repetir
os testes. Não simplesmente reativar o snapshot antigo do Supabase depois que o
VPS recebeu novas mensagens: isso perderia as alterações feitas após a migração.

## Monitoramento

O serviço reinicia após falhas e limita a frequência de reinícios. Configurar
monitoramento externo de disponibilidade, alarmes de RAM/disco e coleta de erros.
A unidade contém restrições de acesso ao sistema e não expõe o banco pela rede.
O plano não inclui operação humana 24h nem disponibilidade sem interrupções.
