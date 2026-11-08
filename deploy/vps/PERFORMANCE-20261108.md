# Otimização do Atenva — 8 de novembro de 2026

Aplicação compartilhada: vale para todos os perfis e novos clientes.
Sem novo plano, dependência, chave, migração de banco ou alteração no gateway.

## Mudanças

- Dashboard agrega os totais de mensagens por dia em uma passagem, preservando
  dias vazios e o filtro por empresa. Busca somente cinco conversas para a prévia.
- Listas recebem até 300 caracteres da última mensagem; ao abrir a conversa,
  o histórico mantém o conteúdo completo. O detalhe filtra o ID já no SQL.
- Usuários, funis e preferências selecionadas têm cache de memória de 15 segundos,
  limitado a 32 entradas. Escritas limpam o cache; troca de sessão/perfil também
  aborta leituras antigas. Conversas, autenticação e mensagens ficam fora dele.
- Agenda conserva os compromissos locais durante a leitura do Google e evita
  múltiplas pinturas do resultado ao alternar dia/semana/mês. Atualizações em
  segundo plano preservam a rolagem; um handler atende os horários, sem criar
  centenas de listeners por pintura. Apenas rótulos estáticos de 14 dias são
  reaproveitados; nenhum evento de cliente é guardado nesse cache estático.
- Agenda e Gmail aguardam o Google fora da fila SQLite. Estado da conexão é
  copiado antes da rede; sessão, perfil e conexão são revalidados ao terminar.
  Tokens renovados são salvos sob reserva. Desconexão concorrente não pode ser
  desfeita por resposta antiga. Renovação paralela de token é compartilhada.
- Pré-carregamento dos módulos principais. Inicialização do tema em script
  externo permitido pela CSP, evitando os scripts inline bloqueados.

## Medição reproduzível

Executar `node scripts/benchmark-navigation.mjs`. Fixture descartável com
180 conversas adicionais e 5.400 mensagens sintéticas, sem dados de produção.

| Medição local | Antes | Depois |
| --- | ---: | ---: |
| Dashboard, mediana | 31,54 ms | 5,92 ms |
| Resposta do dashboard | 38.040 bytes | 14.640 bytes |
| Lista de conversas | 2.304.992 bytes | 198.992 bytes |
| Abrir detalhe de conversa | 3,84 ms | 0,84 ms |

Contagens do gráfico e IDs das conversas permaneceram iguais. Os números são
uma amostra sintética local; não são tempos garantidos de navegação do cliente.

## Verificação

283 testes aprovados. Incluem isolamento de empresa, histórico integral,
totais em limite de data/ano bissexto, expiração/limite/invalidação do cache,
agenda com Google lento e trocas de visão, e desconexão durante leitura Google.
O teste de rede confirma que nenhuma consulta SQLite, inclusive statement já
compilado, é usada fora da fila. As requisições independentes do CRM completam
enquanto o Google ainda aguarda uma resposta controlada.

Verificador Oracle sintético: 60 leituras, concorrência 20, zero erros;
sessão/edição após reinício e recarga de escrita de outro worker aprovadas.
Não dispara jobs, não envia e-mails/mensagens nem altera agendas reais.
