# Responsividade e ampliação de texto

Revisão de 6 de novembro de 2026, aplicada à interface compartilhada de todas as empresas e usuários.

## Correções

- As preferências de leitura agora ampliam a tipografia por unidades relativas (`rem`), respeitando também o tamanho de fonte padrão do navegador. O zoom do `body` foi removido, para preservar a largura real dos layouts e a posição das janelas fixas.
- Opções: padrão, 112%, 122% e 200%. A preferência continua isolada por usuário e empresa; os botões informam sua seleção por `aria-pressed`.
- Conversas e agente calculam o espaço disponível a partir da altura real do cabeçalho, observada com `ResizeObserver`.
- Cabeçalhos, ações, formulários, filtros e cards passam a quebrar linhas; grids usam colunas flexíveis e textos longos podem quebrar sem aumentar a largura da página.
- Tabelas mantêm todas as colunas acessíveis em uma área de rolagem horizontal própria. A agenda mantém a largura mínima dos dias dentro da sua própria área de rolagem.
- Janelas têm altura máxima e rolagem; ações do tutorial permanecem acessíveis. O menu pode rolar também em telas de pouca altura.
- Integrações, dashboard, agente e páginas legais foram ajustados para leitura ampliada.

## Validação

Chromium, servidor local real com banco SQLite de demonstração e perfil de administrador local, sem dados de produção.

| Cobertura | Resultado |
| --- | --- |
| Visão geral, conversas, e-mail, funis, insights, contatos, automações, tarefas, agente, conhecimento, Meta Ads, integrações e administração | 13 áreas |
| Larguras | 320, 390, 768, 820, 1024, 1280 e 1440 px |
| Ampliação | 100%, 112%, 122% e 200% |
| Combinações | 364; nenhuma falha de carregamento e nenhum transbordamento horizontal de conteúdo detectado fora das áreas próprias |
| Preferência real pela interface | Seleção de 200%, estado acessível e restauração após recarregar confirmados |
| Janelas em 320 × 568 px a 200% | Dashboard, nova tarefa e novo negócio dentro do viewport, sem transbordamento horizontal e com ações alcançáveis por rolagem |
| Testes de aplicação | 159 testes aprovados em `npm test`, incluindo isolamento e restauração da preferência de leitura, filtros de Gmail e preservação MIME/HTML |

Na matriz de layout, respostas GET foram obtidas do servidor local e reutilizadas durante a navegação para não acionar o limite de requisições. O teste de restauração de sessão consulta a autenticação novamente. Gráficos têm elementos de tooltip e calendários/tabelas têm rolagem intencional; esses elementos foram avaliados separadamente dos transbordamentos de layout.

## Limites

A validação automatizada cobre Chromium e dados de demonstração. Não substitui testes em aparelhos físicos com Safari/iOS ou Android com configuração de fonte do sistema. Conexões externas com Meta, Google e WhatsApp não foram acionadas. O layout foi corrigido na aplicação comum, sem alterações em permissões, isolamento dos dados ou credenciais das empresas.


## Gmail

A caixa de e-mail recebeu navegação por Caixa de entrada, Com estrela, Enviados, Rascunhos, Spam, Lixeira e Todos os e-mails; pesquisa por texto, datas inicial/final e paginação real da API do Gmail. A data final é inclusiva e chega à API com o dia seguinte como limite exclusivo.

A lista diferencia mensagens lidas, não lidas e selecionadas por fundo, borda, peso do texto e indicação textual. Ao abrir uma mensagem, a lista não é recarregada: há uma busca do conteúdo e marcação de leitura em segundo plano. Conteúdo já aberto fica em cache limitado no navegador, isolado por usuário e empresa. Respostas atrasadas não substituem a seleção atual.

O leitor preserva o HTML original de mensagens MIME, incluindo tabelas e estilos, dentro de um iframe isolado sem execução de scripts. Mensagens sem HTML usam texto simples com suas quebras originais. Imagens externas dependem de permissão na própria mensagem. Ações de resposta continuam usando a conta Google conectada.

Os testes de navegador do Gmail usam respostas de API de demonstração e mensagens HTML/texto controladas: abertura sem recarregar a lista, reutilização de cache, corrida entre cliques, pastas, datas e paginação; layouts entre 320 e 1440 px e leitura até 200%. Nenhum e-mail real foi enviado ou modificado durante a validação. A aparência específica de cada remetente pode variar conforme o HTML recebido e o uso de imagens anexadas por CID.
