# Oracle: estado da migração do Atenva

Atualizado em 8 de novembro de 2026 (UTC), após publicação e validação do acesso.

## Arquitetura e estado

A aplicação e os segredos originais de sessão/integrações permanecem na Vercel.
A persistência usa o serviço autenticado de snapshots SQLite na Oracle.
O serviço está ativo, com HTTPS público validado. ORACLE_SNAPSHOT_URL e
ORACLE_SNAPSHOT_KEY estão ativas exclusivamente na produção Vercel.
Publicado em atenva.com.br pelo merge e48a1cf, deployment
dpl_49kE6g6pUgyupAZsZkfhH3vsxeAZ, READY, região gru1.
Configurações Supabase preservadas; o runtime usa a Oracle.

- Conta atenvacrm, região São Paulo, VM atenva-production, IP 129.148.17.196.
- Ubuntu 24.04, VM.Standard.E2.1.Micro: aproximadamente 1 GB de RAM, CPU compartilhada.
- Node 24.22.2; Caddy oficial 2.11.9, binário e download conferidos por SHA-256.
- Nenhum upgrade de plano, volume extra, DNS ou callback alterado.
- TCP 80/443 liberados na OCI e no host, preservando SSH e regras anteriores.
- Gateway em 127.0.0.1:3211; somente /snapshot e /healthz expostos pelo proxy.
- Health HTTPS 200, acesso sem credencial 403, leitura autenticada com hash da origem.
- Reserva, gravação idempotente e liberação validadas sem alterar os dados de clientes.

A aplicação completa atenva.service e seus timers de mensagens/Ads permanecem
desabilitados. Os jobs existentes continuam na Vercel, sem duplicação na VM.
O código recente de desempenho/IA do commit 797e77c foi incorporado à versão.

O navegador retomou a sessão existente de Teste e carregou o dashboard com os
quatro contatos do perfil. Login e reutilização de sessão também retornaram
200 no teste HTTP. Os endereços dos três perfis retornaram 200. A tentativa
controlada de usar a conta de teste nas outras duas empresas retornou 403,
confirmando o isolamento. Os dois registros de erro vistos no período eram
essas recusas intencionais, sem erro de infraestrutura observado na janela.

O primeiro backup após escrita em produção foi confirmado na versão 736:
snapshot SHA-256 6e174d1b0718e1bad104caf32bfd8ec210a333aefdadcf01602b34ceab4f888c.
Gateway e proxy ativos, sem reinícios por falha; memória do gateway na leitura:
28528640 bytes. Esses números são uma observação, não uma garantia de carga.

## Origem e consistência

Origem: projeto qfguirtqbnrsjijcehaz, app_snapshots, empresa mais-tracao-production.
Versão 735, 712704 bytes, atualizada em 2026-11-06 22:15:49.985821+00.
Metadados conferidos novamente antes do corte, sem alterações na origem.
SHA-256: 5b3640deef63c99412cd53d7562e94e92eb23ff8cb47ff077a99141ba8918b5b.

| Registro | Contagem importada |
| --- | ---: |
| Perfis | 3 |
| Usuários | 5 |
| Vínculos | 7 |
| Sessões armazenadas | 12 |
| Contatos | 15 |
| Conversas | 12 |
| Mensagens | 52 |

Perfis: mais-tracao (8 contatos), produtora-mais-tracao (3), atenva-testes (4).
Integridade SQLite aprovada e nenhuma violação de chave estrangeira.

## Backup e recuperação

Backup nativo diário às 03:15 UTC, com atraso aleatório de até cinco minutos.
O timer atenva-snapshot-backup.timer está ativo. O upload usa OCI SDK 2.190.0
e identidade da própria VM; ela pode apenas criar objetos no prefixo de backups
do bucket privado atenva-snapshot-backups, sem leitura, substituição ou exclusão.
Nenhuma chave pessoal OCI foi instalada no servidor.

Primeiro upload confirmado por checksum. O objeto foi baixado do Object Storage
e restaurado em diretório isolado com Node 24, hash e contagens idênticos à origem.
O SQLite antigo do Cloud Shell não entende tabelas STRICT; usar Node 24 para
restaurar o armazenamento, conforme manage.mjs, sem converter o banco.

Retenção: sete backups locais após upload confirmado e 90 dias no bucket privado.
A política de expiração foi confirmada na OCI. O limite por backup é 64 MB,
considerando páginas livres do wrapper SQLite. Não incluir dados ou chaves no Git.
Relatório privado: /var/lib/atenva/review/external-backup-restore-verified.json.

## Dados autoritativos e reversão

/var/lib/atenva/snapshot-store.sqlite é a origem autoritativa. A importação
production.sqlite e a versão 735 original
não acompanham novas escritas. Não retornar a elas por rollback de código.
Antes de mudar o provedor, exportar o snapshot atual com manage.mjs e sincronizar
os dados confirmados. Os arquivos de ambiente e a credencial ficam fora do Git.

A VM gratuita é um único servidor com CPU compartilhada. Testes aprovados e
backups não constituem garantia de disponibilidade ou capacidade ilimitadas.
