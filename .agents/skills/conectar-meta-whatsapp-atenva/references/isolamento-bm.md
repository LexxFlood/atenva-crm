# Isolar a BM escolhida e seus ativos

Aplicar em todo onboarding e reconexão. Usar IDs confirmados do caso atual, sem copiar IDs de clientes anteriores. Esta referência orienta a conexão; não autoriza consultar dados reais de empresas externas para testar bloqueios.

## Definir o contrato de acesso

1. Identificar empresa/slug no Atenva e a BM escolhida por nome e Business/Portfolio ID. Não confundir Business ID com WABA ID, App ID ou Ad Account ID.
2. Persistir a BM escolhida no contexto autenticado da empresa, por exemplo `selectedBusinessId`. Não confiar em Business ID enviado livremente pelo navegador como autorização.
3. Separar três conjuntos: ativos próprios dessa BM, ativos acessíveis à credencial e ativos escolhidos pelo usuário. Autorizar a interseção. Se não houver escolha mais restrita, usar apenas os ativos próprios da BM acessíveis à credencial.
4. Distinguir propriedade de acesso de parceiro/agência. Não incluir automaticamente `client_ad_accounts`, páginas compartilhadas, WABAs de clientes da agência ou contas pessoais. Se um ativo necessário pertencer a outra BM, informar a divergência; não transferir propriedade nem ampliar o escopo por conta própria.
5. Preservar o acesso da pessoa às outras empresas na própria Meta. Restringir o ambiente do Atenva sem desconectar ou revogar integrações de outros clientes.

## Consultar dentro do escopo

Verificar nomes, campos e permissões na versão Graph API efetivamente utilizada. Usar os guias oficiais vinculados em `diagnostico-e-fontes.md`; diante de divergência entre referência gerada e guia, confirmar o comportamento de leitura na versão usada sem executar operações de criação ou transferência.

| Recurso | Consulta e validação |
| --- | --- |
| BM conectada | Consultar o ID vinculado; após a escolha inicial, devolver apenas essa BM ao cliente |
| Contas de anúncios | Consultar `GET /{BUSINESS_ID}/owned_ad_accounts`, paginar e conferir a relação de propriedade retornada; normalizar IDs `act_...` sem aceitar contas externas |
| Páginas | Consultar `GET /{BUSINESS_ID}/owned_pages` e cruzar com páginas autorizadas quando necessário; não devolver páginas externas de uma descoberta global |
| WABA | Conferir as WABAs próprias da BM, inclusive `owned_whatsapp_business_accounts` quando suportado; validar o vínculo antes de cadastrar |
| Número | Conferir `/{WABA_ID}/phone_numbers` e o Phone Number ID escolhido; não aceitar um número só porque o token o acessa |
| Campanhas e relatórios | Validar primeiro a conta contra a lista permitida; confirmar depois que a campanha pertence àquela conta |
| Leads, mídias e webhook | Resolver o cliente pelo vínculo confirmado de página/WABA/número; verificar sessão, empresa e origem antes de retornar ou gravar dados |

Não usar `/me/adaccounts`, `/me/accounts` ou `/me/businesses` como lista final do cliente. Se a descoberta inicial precisar de uma lista global, mantê-la no fluxo administrativo e filtrar antes de serializar a resposta da integração conectada. Nunca devolver nomes/IDs externos escondidos no JSON para depois ocultá-los na interface.

## Impor o isolamento no servidor

- Revalidar o vínculo na leitura e escrita; rejeitar conta, campanha, página, WABA ou número fora do escopo, inclusive por URL ou chamada direta. Não depender do filtro visual nem da extensão do token.
- Distinguir lista vazia válida de erro de permissão/timeout. Em ambos os casos, não ampliar para outras BMs. Solicitar somente a correção necessária ao ativo escolhido.
- Ao fixar/trocar BM ou credencial, invalidar listas, seleção de conta/campanha e relatórios antigos não comprovadamente vinculados ao novo escopo. Não apagar o histórico comercial nem desconectar o WhatsApp existente como limpeza genérica.
- Particionar cache por empresa, contexto de autorização, BM, identidade da credencial e parâmetros do relatório (conta, campanha e período). Não colocar o token em texto claro nas chaves/logs. Descartar respostas pendentes se o contexto mudar; revalidar antes de responder.
- Proteger também snapshots, exportações, sincronizações agendadas e vínculos de páginas para leads. Não tratar dados antigos de listagens globais como prova de propriedade.
- Uma reconexão não pode trocar a BM fixada silenciosamente. Quando o usuário autorizar uma troca, apresentar o destino, revalidar os vínculos e respeitar as confirmações aplicáveis a novas permissões; não criar um bloqueio definitivo que impeça uma troca legítima.

## Conferir antes de concluir

- Confirmar no ambiente conectado: somente uma BM; apenas suas contas/páginas permitidas; WABA e número corretos; nenhum ativo externo nas respostas da integração.
- Validar uma conta/campanha permitida. Em ambiente de teste com fixtures, adulterar IDs de conta, campanha e empresa e confirmar bloqueio antes de consultar o provedor. Validar também tentativas de reutilizar cache de outra BM e respostas atrasadas após troca de contexto.
- Se houver anúncios conectados, conferir métricas pelo objetivo, otimização e destino reais, com moeda/período corretos e aviso para objetivos mistos ou dados ausentes. Não substituir ausência de informação por um resultado inventado.
- Registrar evidência de conexão e evidência de isolamento separadamente. Sem acesso ao backend ou a esses testes, informar “BM selecionada na interface; isolamento do servidor ainda não verificado”.
