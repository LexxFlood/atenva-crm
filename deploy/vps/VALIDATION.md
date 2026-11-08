# Registro de validação — 8 de novembro de 2026 (UTC)

Preparação de VPS sobre a estrutura Node.js 24 e SQLite do Atenva. A infraestrutura
Oracle está provisionada, mas o aplicativo e os dados reais ainda não foram
migrados. O detalhamento operacional está em `ORACLE-STATUS.md`.

- Suíte sobre a cópia atual do código: 261 testes passaram, nenhum falhou.
- O teste de edição pela lateral da conversa agora cria seu próprio contato com
  telefone válido. Não depende da ordenação dos contatos de outros testes.
- Inclui cinco novos testes de ambiente, recusa de banco ausente/incompleto,
  conferência de perfis, backup com WAL/restauração e autenticação dos cron jobs.
- Teste de execução em cópia isolada do código, com dados sintéticos: login;
  alteração autenticada de contato com CSRF; dashboard, contatos e conversas.
- 60 requisições de leitura em três grupos de 20 simultâneas: zero erros.
- Neste teste local, mediana de 9 ms e percentil 95 de 16 ms. Não são tempos de
  navegação no navegador nem representam a latência ou capacidade do VPS remoto.
- A sessão existente continuou válida e a alteração do contato persistiu após
  encerrar e iniciar o processo novamente.
- Zero chamadas ao endpoint de snapshots, mesmo com uma URL legada configurada
  antes de executar o entrypoint VPS.
- Expressões de calendário dos três timers conferidas com systemd-analyze.
- `ubuntu-bootstrap.sh` passou por `bash -n` e terminou com código zero na VM
  Oracle. Node.js 24.22.2, npm 11.19.1 e Caddy 2.6.2 foram instalados; Caddy segue
  desativado até a aplicação ser validada. O teste local usou Node.js 24.22.1.
- A VM Micro tem cerca de 1 GB de RAM e CPU compartilhada. Aproximadamente 761 MiB
  estavam disponíveis após a preparação, sem o aplicativo em execução. O drop-in
  de limites de memória está preparado, mas ainda não instalado.

Pendências para produção: restabelecer o controle autenticado do navegador para
transferir o pacote ao servidor, instalar a aplicação, importar a cópia real
atualizada, transferir privadamente as configurações e chaves existentes,
validar no servidor de destino, configurar e verificar backup externo, testar as
integrações e fazer a troca de DNS. A origem permanece preservada até esses
critérios serem cumpridos. Os resultados locais não garantem desempenho ou
disponibilidade da VM gratuita.
