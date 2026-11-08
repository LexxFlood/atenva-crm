# Validação da migração — 8 de novembro de 2026 (UTC)

O aplicativo completo está instalado na Oracle, sem produção ativa. Uma ponte
Vercel–Oracle também foi preparada para manter os segredos na Vercel. Detalhamento
e retomada em `ORACLE-STATUS.md` e `../oracle-snapshots/README.md`.

- Candidato com a ponte: 266 testes locais aprovados, zero falhas.
- Execução local da ponte com aplicativo real e dados sintéticos: 60 leituras,
  concorrência 20, zero erros; mediana 13 ms, P95 28 ms. Login e edição com CSRF
  funcionaram; sessão e edição sobreviveram ao reinício do serviço de dados e ao
  reinício do aplicativo sem a cópia local do worker. Zero chamadas Supabase.
- O modo VPS local também passou com os dois provedores configurados como
  armadilhas: zero chamadas remotas, mediana 8 ms e P95 17 ms.
- O serviço da ponte, seu HTTPS e o corte da Vercel ainda não foram validados
  no destino. A sessão Oracle expirou antes dessa instalação.

Registro anterior do aplicativo completo em modo VPS:

| Verificação | Local | Oracle Micro |
| --- | --- | --- |
| Suíte completa | 261 aprovados | 261 aprovados |
| Leituras sintéticas | 60, concorrência 20, zero erros | 60, concorrência 20, zero erros |
| Mediana / P95 | 9 / 16 ms | 92 / 171 ms |
| Maior RSS amostrado | Não disponível | 101 MiB |
| Sessão e edição sintéticas após reinício | Preservadas | Preservadas |
| Chamadas ao serviço de snapshots | Zero | Zero |
| Node.js | 24.22.1 | 24.22.2 |

A suíte na VM durou aproximadamente 31,5 segundos. O teste de execução incluiu
login e alteração de contato com CSRF em fixture privada, sem usar a base real.
Os tempos não incluem navegação completa, integrações ou latência do usuário.

A base real versão 735 (712704 bytes) foi importada com SHA-256 idêntico ao da
origem, integridade aprovada e zero violações de chaves estrangeiras. Preservados
3 perfis, 5 usuários, 7 vínculos, 12 sessões armazenadas, 15 contatos, 12 conversas
e 52 mensagens. Nenhuma senha ou chave foi redefinida.

Backup nativo e restauração isolada verificados por hash e contagens. Uma cópia
compactada da origem também está no Cloud Shell, fora da VM, com hash conferido.
O backup externo recorrente ainda está pendente.

O serviço e o limite Micro de memória estão instalados. Caddy e systemd passaram
na validação; aplicação e timers permanecem inativos e desabilitados.
O arquivo privado de ambiente recebeu as configurações recuperáveis e mantém
15 entradas Secret vazias. Não houve alteração em DNS ou callbacks.

Faltam: preencher os segredos originais; validar descriptografia, acessos reais,
HTTPS, rede web e integrações; conferir a versão da origem no corte; definir
backup externo recorrente; impedir jobs duplicados; iniciar e validar produção.

Os testes aprovados não garantem disponibilidade ou desempenho ilimitados da VM.
