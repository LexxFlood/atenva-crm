# Validação da migração — 8 de novembro de 2026 (UTC)

## Código combinado e serviço real

A versão integra as melhorias recentes de desempenho/IA do main e a persistência
Oracle, mantendo os segredos originais na Vercel e o isolamento entre empresas.

| Verificação | Local | Oracle Micro |
| --- | --- | --- |
| Suíte completa combinada | 274 aprovados | 274 aprovados |
| Leituras sintéticas | 60, concorrência 20, zero erros | 60, concorrência 20, zero erros |
| Mediana / P95 | 10 / 28 ms | 104 / 287 ms |
| Maior RSS amostrado | Não disponível | 128 MiB |
| Sessão e edição após reinício de serviço e worker | Preservadas | Preservadas |
| Chamadas ao endpoint Supabase de teste | Zero | Zero |
| Node.js | 24.22.1 | 24.22.2 |

O teste do caminho current reproduziu e corrigiu o encerramento sem início do
servidor via symlink. O teste adicional sem configuração Supabase reproduziu
uma leitura desatualizada após escrita de outro worker; a condição antiga em
reloadDatabaseFromSnapshot foi removida. A revisão final passou nos 274 testes
e no verificador, incluindo leitura de escrita independente, também na Oracle.

## Destino e dados reais

- Serviço habilitado, processo restrito a loopback e proxy Caddy 2.11.9 ativo.
- HTTPS público por IP: certificado validado normalmente, health 200.
- Sem credencial: 403. Com credencial: hash idêntico à origem, 712704 bytes.
- Reserva e gravação idempotente reais preservaram a versão 735 e os dados.
- Base importada: 3 perfis, 5 usuários, 7 vínculos, 12 sessões, 15 contatos,
  12 conversas e 52 mensagens. Integridade e chaves estrangeiras aprovadas.
- Primeiro backup externo: upload com checksum e restauração isolada conferidos.
- Timer diário ativo; bucket privado com expiração de backups após 90 dias.
- Chaves, senhas, callbacks e DNS originais preservados. Nenhum job duplicado na VM.

Produção Vercel publicada em atenva.com.br, deployment
dpl_49kE6g6pUgyupAZsZkfhH3vsxeAZ, commit e48a1cf, READY em gru1.
Sessão existente retomada no navegador; dashboard e quatro contatos do perfil
de teste carregados. Login e reutilização de sessão HTTP 200. Os três endereços
de perfil retornaram 200; acesso da conta de teste aos outros tenants recusado
com 403. As duas entradas de erro na janela eram essas recusas intencionais.
Primeira escrita Oracle persistiu na versão 736 e recebeu backup externo
confirmado por checksum. Nenhuma senha foi alterada.

Os testes não constituem validação ponta a ponta das APIs externas Google,
Meta ou WhatsApp nem confirmação de aprovação dos aplicativos nessas empresas.

Os tempos sintéticos não incluem a navegação do usuário e não garantem SLA.
