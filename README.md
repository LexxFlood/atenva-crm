# Verde CRM

MVP funcional de um CRM WhatsApp-first com agente comercial autónomo, caixa de entrada compartilhada, pipeline, contactos, base de conhecimento e supervisão humana.

## Executar

Requisito: Node.js 24.x. Instale as dependências com `npm ci`.

No Windows, abra `INICIAR.cmd`. Alternativamente:

```powershell
node server.js
```

Depois acesse [http://localhost:3210](http://localhost:3210). O banco e os dados de demonstração são criados automaticamente.

Credenciais locais de demonstração:

```text
E-mail: ana@verdecrm.local
Senha:  VerdeDemo!2026
```

Esta senha é aceita somente como padrão de desenvolvimento. Em produção, o servidor exige `ADMIN_PASSWORD` e `SESSION_SECRET` exclusivos.

## Recuperação de senha

Na tela de login, **Esqueci minha senha** solicita uma senha temporária por e-mail.
Ela expira em 30 minutos e serve apenas para definir uma nova senha; não abre uma
sessão no CRM. A senha atual permanece válida até a conclusão. Depois da troca,
as sessões anteriores e as demais senhas temporárias são revogadas.

O envio exige `RESEND_API_KEY`, um `EMAIL_FROM` autorizado no Resend e `PUBLIC_URL`
com a origem HTTPS da Atenva. Configure os valores diretamente no ambiente de
produção da Vercel. A persistência do banco também precisa aceitar gravações:
nenhuma senha temporária é enviada antes de o pedido estar salvo. Sem provedor
configurado, a tela informa indisponibilidade e não simula envio.

Só acessos ativos e com vínculo válido com a empresa podem recuperar a senha.
As permissões de administradores globais e do ambiente privado são preservadas.
A resposta pública não revela se o e-mail está cadastrado; os limites são de
cinco pedidos por IP em 15 minutos e três por usuário por hora. O banco armazena
apenas o hash da senha temporária, nunca seu texto.

## Persistência de produção no Supabase

`ATENVA_SNAPSHOT_PROVIDER=supabase-delta` seleciona a persistência por blocos,
com prioridade sobre a configuração Oracle. O estado atual fica nas tabelas
privadas `atenva_snapshot.heads` e `atenva_snapshot.blocks`; `app_snapshots`
pertence ao adaptador anterior e não representa a versão atual do banco.

Configure `SUPABASE_DELTA_URL`, `SNAPSHOT_COMPANY`, `SNAPSHOT_SYNC_KEY` e
`SUPABASE_ANON_KEY` no servidor. A integração aceita até 128.000.000 bytes por
banco, em blocos de 512 KiB. A leitura negocia transporte binário e conserva a
compatibilidade JSON, sempre verificando tamanho e SHA-256. As bases opcionais
de leitura e o adaptador Oracle mantêm seus limites próprios de 50 MB.

Publique nesta ordem: SQL de `deploy/supabase/snapshot-delta.sql`, função
`supabase/functions/database-snapshot-delta/index.ts` com seus módulos
`baseline-worker.ts` e `garbage-collection.js`, e aplicação na Vercel.
A função valida a chave de sincronização por namespace antes de acessar os
blocos. Confirme a versão do manifesto e o fluxo completo após a publicação.
Os namespaces `snapshot-test-<12 caracteres hexadecimais>` permitem testar o
protocolo com dados sintéticos, sem alterar o banco dos clientes.

A aquisição aceita um UUID de proprietário e devolve a mesma reserva, sem
renovar seu vencimento, se a resposta anterior foi interrompida. A aplicação
só repete essa recuperação quando a função confirma o suporte pelo cabeçalho
`x-atenva-snapshot-lease-owner: v1`; versões antigas continuam compatíveis.

Para atualizar uma instalação existente, `deploy/supabase/snapshot-delta-write-admission.sql`
substitui apenas a RPC de gravação. Disputas da linha de controle retornam 423
imediatamente; operações Delta que já possuem a reserva repetem esse conflito
dentro do prazo original de 15 segundos. A confirmação de uma versão já salva
e a recusa de uma versão desatualizada acontecem antes de processar os blocos.
A limpeza automática dos blocos permanece adiada. O ajuste isolado em
`deploy/supabase/snapshot-delta-pause-gc.sql` substitui somente a função existente,
sem alterar tabelas, permissões ou parâmetros do banco. A coleta automática
devolve zero antes de consultar ou reservar a linha de controle, e as gravações
continuam confirmando os novos dados. Blocos antigos são retidos; acompanhe o
crescimento do armazenamento durante esse período.
Depois de verificar os recursos do banco, uma operação privada autorizada pode
solicitar até um bloco de manutenção por chamada com
`SELECT public.atenva_snapshot_delta('<namespace autorizado>', 'gc', NULL, '{"maintenance":"enabled"}'::jsonb);`.
Essa RPC continua restrita ao `service_role`; a ação não é exposta pela Edge.
Sem esse pedido explícito, inclusive após liberar uma reserva, nenhuma coleta é
executada. A manutenção preserva os blocos atuais, recentes e os usados por
preparos ativos, e recusa a coleta enquanto existir uma reserva de gravação ativa.

O login verifica a senha em uma leitura atualizada antes de reservar a gravação.
Na finalização, revalida credenciais e acesso e confirma a persistência da sessão
antes de enviar o cookie. Falhas de senha também persistem os contadores de
bloqueio. O cliente mantém uma única tentativa por até 45 segundos, sem repetir
credenciais automaticamente.

A restauração lê um lote por vez e guarda progresso verificado somente na
memória da instância, separado por destino e credencial. Uma nova tentativa
consulta o manifesto atual e só substitui o SQLite após conferir o SHA integral.
Nas solicitações normais, as chamadas da função ao Supabase compartilham um prazo de 10 segundos,
incluindo a leitura do corpo; desconexão e cancelamento encerram o trabalho
pendente. Isso não altera o prazo das consultas SQL nem confirma gravações
que ainda não foram concluídas.

A cópia privada de leitura pode ser preparada por uma única tarefa por empresa,
com reserva independente da gravação dos dados. Uma cópia anterior reutilizável
permite iniciar imediatamente: os blocos coincidentes são verificados e os
alterados são buscados contra o manifesto atual, com conferência do SHA integral
antes de abrir o SQLite. A idade da cópia não autoriza usar dados antigos nem
impede o reaproveitamento de bytes imutáveis. Na Vercel, o pedido de atualização
é mantido em segundo plano pelo ciclo de vida da requisição; respostas de preparo
202/423 não interrompem essa restauração. Sem uma cópia reutilizável, o preparo
pode responder 503 com nova tentativa em 10 segundos. Instâncias que já carregaram
os dados continuam consultando o manifesto atual. A preparação usa blocos verificados e checkpoints privados,
publicando o ponteiro somente depois da confirmação do Storage e do SHA integral.
O manifesto dos dados e sua versão nunca são alterados por essa tarefa.

Essa preparação aceita arquivos de até 50 MB. A tarefa dura no máximo 300
segundos, com leituras individuais de manutenção limitadas a 60 segundos;
as consultas normais mantêm os 8 segundos. Uma tarefa interrompida pode retomar
seus checkpoints após expirar a reserva. Objetos de cache antigos só entram na
limpeza após duas horas e não podem ser publicados novamente. O arquivo Oracle
legado e a cópia apontada atualmente são preservados.

Se a recarga do catálogo PostgREST falhar com `PGRST002` e `57014`, confira os
limites por role antes de repetir a publicação. O script
`deploy/supabase/postgrest-runtime.sql` reserva até 120 segundos para o login de
infraestrutura carregar o catálogo e preserva os limites explícitos das roles
de API. Quando elas herdavam o prazo de 8 segundos da infraestrutura, esse
prazo passa a ser explícito. Sessões já abertas precisam ser renovadas para
adotar a configuração; não interrompa transações de clientes em andamento.
As três RPCs de snapshot também fixam 8 segundos na função. Após a recarga do
esquema, o PostgREST aplica esse prazo antes da consulta, independentemente do
cache de limites por role, mantendo-o separado dos 120 segundos do catálogo.

O recebimento do WhatsApp confirma cada lote somente depois da persistência.
Sobrecarga responde 503 para permitir a reentrega pelo provedor. Falha de
confirmação de um anexo já aceito pelo WhatsApp oferece **Ver histórico**,
preservando a distinção entre envio ao provedor e gravação no CRM.

## O que já funciona

- Dashboard personalizável por período, com indicadores, gráficos de conversas e funil.
- Caixa de entrada com mensagens, prioridades, filtros e troca entre IA e humano.
- Múltiplos pipelines Kanban, ganhos, perdas com motivo e transferência automática para Clientes.
- Contactos, pontuação comercial, tags e contexto completo.
- Agenda de tarefas por responsável e criação de tarefas diretamente no chat.
- Deduplicação de contatos por telefone/WhatsApp ID.
- Resumo de IA por contato e automação de etapas do lead.
- Qualificação configurável de Lead, MQL e SQL por pontuação, dados obrigatórios e etapa do Kanban.
- Base de conhecimento pesquisável usada pelo agente.
- Níveis de autonomia: desligado, copiloto, autonomia segura e elevada.
- Classificação de intenção, resposta, qualificação, tarefas e handoff.
- Histórico de execuções e ferramentas utilizadas pela IA.
- Webhook oficial da WhatsApp Cloud API com validação de assinatura.
- Envio real pela Graph API quando as credenciais estão configuradas.
- Área WhatsApp & Meta com status da conexão, webhook e relatório de entrega/leitura/custos.
- Tutorial guiado dentro do CRM, com capítulos e links oficiais para concluir a conexão da Meta.
- Simulação completa sem WhatsApp ou modelo externo.
- Login, sessões seguras, permissões, CSRF, rate limiting e auditoria.

## Ligar ao WhatsApp oficial

1. Configure uma vez o aplicativo central da Atenva em [Meta for Developers](https://developers.facebook.com/) com WhatsApp, Facebook Login for Business e Embedded Signup.
2. Defina `META_APP_ID`, `META_APP_SECRET`, `META_MARKETING_LOGIN_CONFIG_ID` e `META_WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID` na Vercel. As configurações de Marketing e WhatsApp precisam ser diferentes.
3. Configure o webhook do aplicativo como `https://seu-dominio/api/webhooks/whatsapp` e use o `WHATSAPP_VERIFY_TOKEN` do servidor.
4. Cada cliente abre **Integrações → WhatsApp oficial** e clica em **Entrar com Facebook**.
5. O cliente escolhe a empresa, a WABA e o número. A Atenva troca o código temporário, valida o vínculo, registra o número, ativa a verificação em duas etapas e assina o webhook automaticamente.

O formulário manual continua disponível em **Configuração avançada manual** apenas para suporte e migrações.

Variáveis necessárias:

```text
WHATSAPP_VERIFY_TOKEN=
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_BUSINESS_ACCOUNT_ID=
WHATSAPP_APP_SECRET=
WHATSAPP_API_VERSION=v23.0
META_APP_ID=
META_APP_SECRET=
META_MARKETING_LOGIN_CONFIG_ID=
META_WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID=
```

Sem uma conexão validada, os envios são bloqueados. Para testes locais, ative explicitamente `WHATSAPP_SIMULATE=true`: as mensagens aparecem como **Simulação**, sem entrega real. Essa opção não funciona em produção. O arquivo `.env` é carregado automaticamente quando o servidor inicia.
As credenciais salvas pela interface são cifradas antes de serem gravadas no banco. Em produção, defina também `INTEGRATION_ENCRYPTION_KEY` com um segredo exclusivo.

## Canais e rastreamento de origem

Em **Administração → Preferências da empresa**, configure **Canais de origem** (nomes, ícones, cores e ordem). Consulte o rastreamento em **Insights → Rastreamento de origem**, com a origem e a campanha de cada negócio; o botão **Gerenciar links de rastreamento** permite configurar os links e o SDK. Cada empresa mantém seu próprio catálogo, links e histórico. Os negócios permitem escolher o canal e a temperatura diretamente no card ou no formulário de edição; a correção manual do canal é preservada.

Crie um link informando o canal e o WhatsApp de destino com DDI/DDD. Use **Copiar link** em campanhas ou **Instalar no site** para obter o script dos botões de WhatsApp. O script só modifica botões para o número configurado. Após o consentimento fornecido pelo site, preserva UTMs e identificadores em uma sessão no backend, com cookie e armazenamento first-party opcionais. Sites com CSP precisam permitir o domínio da Atenva em `script-src` e `connect-src`.

A associação ao contato acontece quando ele envia a mensagem com o código `[ATV:…]`. Remover esse código impede a associação daquele clique. Referências de anúncios recebidas no webhook oficial do WhatsApp também identificam a origem; formulários integrados do Google/Meta continuam registrando suas campanhas. A jornada do contato mantém as evidências e campanhas, e o Insights usa o canal configurado no negócio. Sem referência ou link rastreado, não é possível descobrir retroativamente a origem de uma mensagem comum.

Novos negócios e conversas ficam sem atendente escolhido. A seleção no card ou em **Assinatura do atendente** usa apenas integrantes ativos da empresa. A assinatura configurada em uma conversa não define o atendente de outras conversas.

## Inteligência de receita no WhatsApp

O workspace **Insights → Inteligência de receita → Abrir relatórios** reúne atribuição, jornada comercial, vendas, relatórios de aquisição e diagnóstico das conversões. Configure retenção, consentimento, etapas e destinos em **Administração → Preferências da empresa → Inteligência de receita**. Meta CAPI e Google Data Manager começam desativados e exigem autorização e configuração próprias de cada empresa.

Consulte o [guia técnico e operacional de atribuição](docs/ATTRIBUTION.md), incluindo instalação do SDK, APIs assinadas, correções de venda e limites das plataformas.

## Ligar a um modelo de IA

Consulte [operação de WhatsApp e qualificação](docs/WHATSAPP-IA-OPERACAO.md) para configurar os critérios comerciais, acompanhamentos, executor e roteiro de homologação.

Em produção na Vercel, o agente usa o AI Gateway com o token OIDC injetado automaticamente e o modelo definido em `AI_GATEWAY_MODEL` (padrão: `openai/gpt-5.4-mini`). Fora da Vercel, configure uma chave do Gateway:

```text
AI_GATEWAY_API_KEY=
AI_GATEWAY_MODEL=openai/gpt-5.4-mini
```

Como alternativa, também é possível usar um endpoint compatível com Chat Completions:

```text
AI_API_URL=
AI_API_KEY=
AI_MODEL=
```

O modelo só recebe o resumo do CRM, as mensagens recentes e os trechos aprovados da base de conhecimento. As ações comerciais continuam controladas pelo servidor.
Se o provedor estiver indisponível, o motor local de contingência responde sem indicar falsamente que regras evolutivas foram aplicadas.

## Como a autonomia é controlada

O agente nunca recebe acesso irrestrito ao banco. Cada decisão chama ferramentas limitadas e auditáveis:

1. classificar a intenção;
2. consultar conhecimento aprovado;
3. criar ou atualizar a oportunidade;
4. atualizar a pontuação do lead;
5. criar tarefa de acompanhamento;
6. responder ou transferir para humano.

Pedidos de atendente, reclamações, descontos e baixa confiança provocam handoff. No modo copiloto, a resposta é guardada como sugestão interna e não é enviada ao cliente.

## Estrutura

```text
public/              dashboard web
src/schema.sql       modelo completo do banco
src/db.js            acesso ao SQLite
src/agent.js         motor do agente e ferramentas
src/api.js           API do CRM e ingestão de mensagens
src/whatsapp.js      Cloud API, assinatura e normalização
src/seed.js          dados de demonstração
server.js            servidor HTTP e arquivos da dashboard
test/                testes automatizados
```

## Testes

```powershell
npm test
```

## Antes de produção

Para os primeiros pilotos, use uma instância isolada por cliente. Antes de transformar o produto em SaaS compartilhado, implemente isolamento por organização, PostgreSQL, fila persistente, MFA, cofre de segredos, backups testados, retenção e exclusão de dados, monitorização, limites de custo e revisão de LGPD.

Consulte:

- [`docs/SECURITY.md`](docs/SECURITY.md) — vulnerabilidades, correções e riscos residuais.
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — instalação profissional por cliente.
- [`docs/CLIENT-HANDOFF.md`](docs/CLIENT-HANDOFF.md) — checklist de onboarding e go-live.
