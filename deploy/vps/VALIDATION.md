# Registro de validação — 7 de novembro de 2026

Preparação de VPS sobre a estrutura Node.js 24 e SQLite do Atenva. Ainda não
representa migração concluída, infraestrutura contratada ou validação na OVHcloud.

- Suíte local: 259 testes passaram, nenhum falhou.
- Inclui cinco novos testes de ambiente, recusa de banco ausente/incompleto,
  conferência de perfis, backup com WAL/restauração e autenticação dos cron jobs.
- Teste de execução em cópia isolada do código, com dados sintéticos: login;
  alteração autenticada de contato com CSRF; dashboard, contatos e conversas.
- 60 requisições de leitura em três grupos de 20 simultâneas: zero erros.
- Neste teste local, mediana de 9 ms e percentil 95 de 15 ms. Não são tempos de
  navegação no navegador nem representam a latência ou capacidade do VPS remoto.
- A sessão existente continuou válida e a alteração do contato persistiu após
  encerrar e iniciar o processo novamente.
- Zero chamadas ao endpoint de snapshots, mesmo com uma URL legada configurada
  antes de executar o entrypoint VPS.
- Expressões de calendário dos três timers conferidas com systemd-analyze.

Pendências para produção: contratação/acesso do VPS, importação da cópia real
atualizada, transferência privada das configurações e chaves existentes,
validação no servidor de destino, backup externo autorizado, testes das integrações
e troca de DNS. A origem permanece preservada até esses critérios serem cumpridos.
