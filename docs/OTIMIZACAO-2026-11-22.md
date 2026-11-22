# Carregamento das áreas do Atenva

As otimizações são compartilhadas por todas as empresas. Consultas continuam
respeitando o usuário, as permissões e a empresa ativa; gravações invalidam as
leituras correspondentes. Não foi aumentado o prazo dos caches de dados.

## Principais mudanças

- Funis, Conversas e a lista de Tarefas montam os registros em lotes. Os totais
  e os filtros usam a coleção completa; os próximos itens ficam acessíveis
  pela rolagem ou por “Carregar mais”, conforme a área.
- A seleção de uma conversa preserva os elementos da lista. Atualizações sem
  alterações mantêm a lista e atualizam somente os horários relativos.
- A página do negócio carrega suas anotações separadamente e verifica a conta
  de e-mail ao abrir a composição. Essas respostas não substituem rascunhos.
- Administração consulta os históricos quando suas seções são abertas.
  Conhecimento mostra os documentos sem esperar pelas regras de qualificação.
  Tarefas mostra os registros locais sem esperar pela equipe ou pelo Google.
- Leituras equivalentes compartilham o trabalho em andamento, preservando
  cabeçalhos, sessão, empresa, permissões e políticas de erro. O aquecimento de
  código é limitado; trabalho ainda pendente é cancelado quando a navegação muda.
- Qualificação usa configuração e referências de etapas por lote, em uma
  transação, e grava apenas classificações alteradas. A edição das regras e o
  recálculo são atômicos. Consultas de contatos, receita e histórico evitam
  varreduras e materializações desnecessárias.

## Verificação de desempenho

Medições locais usam bases sintéticas isoladas, sem mensagens ou credenciais
de produção. Elas não representam uma garantia de latência de rede.

| Operação | Antes | Depois | Base de comparação |
| --- | ---: | ---: | --- |
| Recálculo de qualificação | 4,3–6,2 s | 18–37 ms | 806 contatos; mesmos totais |
| Relatórios, consulta | 541 ms | 322 ms | 2.000 contatos, 60.000 mensagens |
| Receita, consulta | 1.856 ms | 353 ms | Mesma base e resultados normalizados |
| Contatos, página | 6,5 ms | 1,1 ms | Mediana de CPU; 3.606 contatos |

`node scripts/benchmark-navigation.mjs` usa uma base descartável para medir
consultas. A opção `--browser` mede abertura e retorno às 14 áreas principais,
com Playwright instalado externamente, um servidor local e uma conta sintética.
As variáveis de execução estão documentadas no início de
`scripts/benchmark-navigation-browser.mjs`. O script recusa destinos remotos.
