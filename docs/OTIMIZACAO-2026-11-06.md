# Revisão de desempenho e pendências — 6 de novembro de 2026

Escopo: aplicação compartilhada por todos os clientes atuais e futuros. As contas, permissões, filtros e integrações continuam isolados por empresa.

## Implementado nesta revisão

- Google Ads recolhido por padrão, com cabeçalho e seta acessíveis; o atalho do provedor abre a seção.
- Removidos os seletores de cor principal e destaque da personalização. Nome, logotipo, tema e cores de eventos do Google Agenda permanecem disponíveis.
- Gmail e relacionamento carregam seus módulos apenas quando abertos; falhas permitem nova tentativa.
- Pré-carregamento paralelo dos módulos essenciais.
- A agenda não constrói mais a lista oculta em dia/semana/mês, reaproveita formatadores de data e calcula os limites dos eventos uma vez por renderização.
- Tarefas locais aparecem antes de uma resposta lenta do Google; uma resposta tardia de outra empresa não substitui a tela atual.
- Consultas de agendas e ativos Meta executadas em paralelo nas integrações.
- Sincronização do Google Agenda usa uma única consulta à lista de agendas por ciclo.
- Fotos carregam conforme se aproximam da área visível, com decodificação assíncrona e fallback compatível com a política de segurança.
- Animações breves por transformação/opacidade em calendário, abas, seções e notificações. Respeitam a preferência do dispositivo por movimento reduzido.

## Evidência e limites

193 testes anteriores mais 2 testes de regressão: 195 aprovados. Os novos casos cobrem a exibição local antes da resposta Google, rejeição de resposta de outra empresa e limites de eventos/mudanças de data.

Benchmark local, 500 eventos, mediana de 12 renderizações: antes dia 12,93 ms / semana 45,48 ms / mês 40,01 ms; após a alteração dia 2,58 ms / semana 4,26 ms / mês 11,80 ms. Esses números medem geração de HTML, não o tempo total de rede ou uma garantia para todos os dispositivos. Reproduzir com `node scripts/benchmark-calendar.mjs`.

## Pendências externas ou de produto

- O vídeo de demonstração para verificação Google não foi enviado. A prévia existente não substitui uma gravação completa dos fluxos reais. Não há aprovação pública do aplicativo confirmada.
- O código atual identifica contas comerciais Instagram vinculadas às páginas. Não implementa recebimento/envio de Direct; isso não deve ser anunciado como funcional. São necessários implementação do canal e permissões/aprovação Meta adequadas.
- Cada empresa precisa autorizar suas contas e escolher sua conta de anúncios; autorização OAuth não comprova métricas sincronizadas para todos os clientes.
- Fotos de terceiros dependem dos dados disponibilizados pelo provedor. As iniciais continuam sendo a alternativa quando não existe foto acessível.
- Não é possível garantir ausência absoluta de espera: APIs externas, conexão do usuário e partidas a frio continuam influenciando os tempos.

## Segunda revisão

- Contatos monta até 50 linhas por página; pesquisa e filtros continuam operando sobre todos os contatos carregados da empresa. Seleções são preservadas entre páginas e o seletor geral afeta apenas a página exibida. O contador explicita o total selecionado.
- Evitada a primeira montagem duplicada da tabela; nomes e empresas são preparados uma vez para pesquisa. A limpeza das seleções inválidas usa conjunto de IDs em vez de busca quadrática.
- Formatadores monetários e de tempo relativo são compartilhados em todas as telas, sem criar uma instância para cada linha/cartão.
- Atualizações de Conversas preservam os nós da lista quando o conteúdo renderizado não mudou. A pesquisa respeita simultaneamente o filtro de não lidas/humano.
- Mais microanimações em cabeçalhos, logos e paginação, respeitando movimento reduzido.
- Cinco testes adicionais cobrem paginação completa, estado de seleção, preservação de DOM, combinação de filtros e reutilização de formatadores.

Validação da segunda revisão: 200 testes aprovados. Em cenário sintético com 5.001 contatos, o HTML de uma página usa cerca de 26 KB em vez de montar aproximadamente 2,7 MB de linhas de uma vez. Isso mede a geração das linhas, não a transferência dos dados da API nem a latência total.
