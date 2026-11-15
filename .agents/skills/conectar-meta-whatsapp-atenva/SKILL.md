---
name: conectar-meta-whatsapp-atenva
description: Criar ou retomar aplicativo próprio de uma empresa na Meta e conectar o WhatsApp correto ao Atenva CRM. Usar para conectar somente a BM/portfólio empresarial escolhida e seus próprios ativos (contas de anúncios, páginas, WABA e número), com usuário de sistema, token, App Secret, webhook e publicação; restringir listagens e consultas ao cliente correto; renovar credenciais; resolver mensagens que não chegam ou saídas do WhatsApp Business que não aparecem. Incluir conferência de identidade da empresa e tratamento seguro de senha, PIN e código de segurança, sem armazenar segredos nesta skill.
---

# Conectar Meta e WhatsApp ao Atenva

Executar o processo até a validação possível, com retomada por etapas e sem duplicar aplicativos ou usuários. Usar como método o onboarding já realizado no Atenva, verificando novamente a interface e os recursos disponíveis. Não interpretar casos anteriores como prova de que toda conta nova dispensa revisão, aprovação ou coexistência.

## 1. Reconhecer destino e estado atual

- Ler as instruções do projeto e consultar integrações disponíveis antes de usar navegador. Para operar a Meta ou o Atenva pelo navegador, ler a skill de controle do navegador e seguir suas regras de autenticação e transferência de credenciais.
- Localizar o ambiente exato no Atenva; conferir nome, slug/ID e acesso atual. Confirmar por nome e Business/Portfolio ID a única BM escolhida pelo usuário; se houver ambiguidade, pedir a escolha antes de atribuir ativos. Não selecionar automaticamente a primeira BM disponível. Não confundir o login da pessoa com a empresa proprietária dos ativos.
- Enumerar as contas de WhatsApp e números da empresa. Se houver vários candidatos, apresentar nome da conta, final do número e estado; pedir somente a escolha que estiver faltando. Validar o número completo e seu Phone Number ID após a escolha.
- Conferir se já existem aplicativo, usuário técnico, credencial cadastrada e assinatura do webhook. Reutilizar o que estiver correto. Após criação lenta ou erro, procurar o recurso criado antes de repetir.
- Registrar apenas os identificadores não secretos do alvo em um checkpoint conforme [references/retomada.md](references/retomada.md). Nunca colocar credenciais no checkpoint.
- Distinguir: Meta/BM conectada, WhatsApp conectado, webhook validado, aplicativo publicado e mensagem real recebida são estados diferentes.

## Regra obrigatória: uma BM escolhida por ambiente

- Vincular o ambiente do cliente a um único Business/Portfolio ID confirmado. Aplicar o isolamento descrito em [references/isolamento-bm.md](references/isolamento-bm.md) antes de cadastrar ou validar os ativos.
- Conectar e exibir somente as contas de anúncios e páginas próprias da BM escolhida e acessíveis à credencial; restringir ainda mais se o usuário escolher um subconjunto. Conferir também que WABA, número e aplicativo próprio correspondem à empresa. Não misturar ativos de outras BMs, da agência ou do login pessoal.
- Permitir a descoberta de BMs apenas na etapa administrativa de escolha inicial. Após vincular, mostrar apenas a BM vinculada nas telas e respostas desse cliente. Uma nova escolha explícita exige o fluxo autorizado de troca, revalidação e invalidação dos dados antigos; nunca ampliar silenciosamente o escopo.
- Diferenciar permissões externas da Meta de isolamento no Atenva: um login pessoal pode continuar acessando outras empresas na Meta, mas não pode expor essas empresas neste ambiente do CRM. Não revogar acessos globais de outras empresas para obter esse isolamento.
- Não considerar o trabalho concluído se a interface apenas esconder outras contas: validar o escopo no servidor em listagens, relatórios, campanhas, páginas, leads, mídias e webhooks, incluindo cache e requisições diretas.
- Se não houver prova do vínculo ou a consulta à BM falhar, manter o escopo bloqueado e informar a pendência. Nunca usar todas as contas do usuário como alternativa.

## 2. Escolher o fluxo compatível com o número

- Para número já habilitado na Cloud API e acessível ao cliente, seguir a configuração do aplicativo próprio e da conta existente.
- Para número usado apenas no WhatsApp Business do celular, verificar a elegibilidade e o fluxo oficial atual de coexistência. Não registrar, migrar, excluir ou desconectar o número como se essas ações fossem equivalentes a conectar um webhook.
- Não prometer coexistência apenas por habilitar `smb_message_echoes`. Verificar onboarding, disponibilidade do evento e suporte no backend.
- Para número de outro provedor ou migração com risco de interrupção, identificar o vínculo atual e apresentar a mudança concreta antes de executá-la. Preservar o serviço em uso até haver autorização para a migração.
- Não apagar conta do aplicativo móvel, histórico, integração anterior ou ativos para contornar uma pendência.
- Conferir requisitos e versões nas fontes oficiais de [references/diagnostico-e-fontes.md](references/diagnostico-e-fontes.md). Tratar nomes de menus como orientações, não como coordenadas fixas.

## 3. Criar ou reutilizar aplicativo próprio

1. Abrir Meta for Developers e conferir o portfólio empresarial proprietário.
2. Procurar aplicativo existente da empresa. Se não houver, preparar `Atenva <nome da empresa>` com contato administrativo legítimo e caso de uso/produto WhatsApp adequado ao painel atual.
3. Revisar nome, empresa e produto antes de criar. Respeitar as autorizações já dadas na sessão. Se uma nova etapa exigir aceite de termos legais ainda não autorizado, pedir confirmação específica indicando os termos; não pedir novamente pelo mesmo aceite já autorizado.
4. Após criar, abrir o aplicativo e conferir App ID e proprietário. Não usar App ID de outra empresa ou do aplicativo central por conveniência.
5. Adicionar/configurar WhatsApp quando necessário. Usar a conta e o número reais escolhidos, sem substituir por número de teste.
6. Preencher política de privacidade, termos, exclusão de dados e demais campos exigidos com URLs reais e adequadas à entidade responsável. Abrir e validar os links; não inventar páginas nem declarar política inexistente.
7. Publicar/ativar o modo de produção quando aplicável e autorizado. Confirmar o estado final na Meta. Não confundir comando enviado com publicação concluída ou publicação com concessão automática de permissões avançadas.

## 4. Tratar senhas e credenciais sem erro

Aplicar a distinção abaixo antes de preencher qualquer formulário:

| Campo | Origem e finalidade | Regra de conferência |
| --- | --- | --- |
| Senha Facebook | Login/reautenticação da pessoa na Meta | Deixar o usuário digitar diretamente na janela; nunca solicitar no chat ou salvar na skill |
| Código 2FA/OTP | Desafio temporário de segurança | Deixar o usuário informar no desafio correto; não guardar nem reutilizar |
| PIN WhatsApp | Verificação em duas etapas do número | Não confundir com OTP ou senha; seguir o fluxo autorizado da conta |
| App ID | Identificador público do aplicativo | Conferir aplicativo e empresa proprietária |
| App Secret | Segredo do aplicativo selecionado | Usar valor real revelado após autenticação, nunca a máscara de pontos/asteriscos |
| Access Token | Credencial de API do usuário técnico/aplicativo | Conferir origem, permissões, validade e ativos acessíveis |
| Verify Token | Valor de verificação do webhook gerado pelo Atenva | Copiar o valor exato do ambiente; não usar App Secret ou Access Token |
| WABA ID | Identificador da conta de mensagens/WhatsApp | Não usar Business/Portfolio ID ou Phone Number ID neste campo |
| Phone Number ID | Identificador do número na API | Não confundir com telefone completo ou ID da conta |

- Nunca salvar senhas, tokens, App Secret, PIN, códigos, cookies ou cabeçalhos de autenticação em instruções, referências, código, checkpoint, screenshot entregue, log ou resposta. Não copiar segredos do histórico para a skill.
- Preferir preenchimento pelo usuário ou transferência direta entre origem autorizada e formulário do Atenva pelos mecanismos permitidos. Não usar extração de sessão, console, armazenamento interno ou área de transferência como atalho para contornar regras da ferramenta.
- Se a transferência segura não estiver disponível, pedir ao usuário que copie diretamente para o campo. Não pedir que cole a credencial no chat.
- Ao pedir intervenção, indicar a janela e o botão corretos, sem mostrar o segredo. Retomar do estado atual depois de “pronto”; não gerar outra credencial automaticamente.
- Não imprimir o conteúdo de variáveis de ambiente nem respostas de API contendo segredos para diagnosticar.
- Usar o armazenamento criptografado por empresa do Atenva. Se não existir ou não puder ser comprovado, tratar como pendência técnica antes de persistir a credencial.
- Renovar/revogar somente a credencial afetada quando necessário e autorizado; não rotacionar chaves de outros clientes.

## 5. Configurar usuário de sistema e token

1. Em Configurações do negócio, localizar ou criar usuário técnico identificável, por exemplo `Atenva WhatsApp <final do número>`, pertencente à empresa correta.
2. Aceitar políticas novas somente conforme autorização aplicável; não transformar tarefas rotineiras já autorizadas em novos pedidos de confirmação.
3. Atribuir o aplicativo e a conta de WhatsApp escolhidos com as permissões suficientes. Conceder o menor acesso disponível que permita a operação, limitado aos ativos escolhidos dessa BM; não atribuir todas as empresas ou todos os ativos do login. Para métricas de anúncios solicitadas, conferir as permissões de leitura exigidas na documentação atual, sem pedir gestão de anúncios por conveniência.
4. Se o resumo indicar “nenhum ativo”, verificar a atribuição na tela do aplicativo e da própria conta de WhatsApp antes de concluir que falta acesso.
5. Gerar o token para o aplicativo correto com `whatsapp_business_management` e `whatsapp_business_messaging`, conforme os recursos atuais. Adicionar outras permissões somente se necessárias ao fluxo verificado; não pedir anúncios/Instagram para uma conexão exclusiva de WhatsApp.
6. Escolher a duração adequada disponível para produção e registrar somente a existência/data de expiração no checkpoint. Não chamar um token de eterno: ele pode expirar ou ser revogado por mudanças de acesso.
7. Confirmar que o token acessa a WABA e o número selecionados dentro da BM fixada, além das contas de anúncios escolhidas quando esse canal fizer parte do pedido. Tratar permissões do token, atribuições do usuário e propriedade dos ativos como verificações separadas.
8. Se houver desafio de senha/código, passar a janela ao usuário e aguardar a conclusão real. Não repetir a geração enquanto o desafio estiver pendente.

## 6. Validar no Atenva e configurar webhook

1. Reabrir as integrações no ambiente selecionado e conferir novamente a empresa antes de salvar.
2. Preencher App ID, App Secret real, WABA ID, Phone Number ID e Access Token nos campos correspondentes. Rejeitar máscaras e campos trocados antes de enviar.
3. Executar a validação da conexão. Inspecionar o erro real com dados redigidos; não interpretar toda falha como demora da Meta.
4. Copiar do próprio Atenva a URL de callback e o Verify Token corretos. Preservar rota e eventual identificação da empresa. Não fabricar callback a partir do nome do cliente.
5. Conferir o limite de tamanho do Verify Token aceito pela API/interface. No Atenva, preservar a geração compatível de até 64 caracteres e a validação dos tokens antigos. Não truncar manualmente um token assinado ou mudar apenas um lado da configuração.
6. Verificar o handshake HTTPS: comparar `hub.verify_token` e devolver `hub.challenge`. Para eventos recebidos, conferir validação da assinatura `X-Hub-Signature-256` com o App Secret correto; não desativá-la para “resolver” uma conexão.
7. Conferir a assinatura do aplicativo para o objeto e campos de WhatsApp; validar `messages` para entrada/status. Quando houver coexistência suportada, conferir `smb_message_echoes` para as saídas feitas no aplicativo. Para sincronização adicional, conferir disponibilidade e implementação de `smb_app_state_sync`, `history` e `account_update` antes de habilitar/solicitar dados.
8. Conferir também o vínculo/assinatura do aplicativo na WABA, inclusive `subscribed_apps` quando aplicável. Handshake aprovado sozinho não comprova entrega de mensagens reais.
9. Antes de sobrescrever webhook existente ou callback de outro serviço, identificar seu uso. Não interromper outra integração sem autorização para a substituição. Preferir o fluxo do Atenva que preserva assinaturas existentes.
10. Confirmar “Conectado”, número correto, webhook ativo e estado do aplicativo na Meta separadamente. Manter IA/autopilot e automações no estado solicitado; configurar conexão não autoriza ativá-los.

## 7. Validar o atendimento real

- Conferir a lista final da BM e dos ativos permitidos e executar as verificações de isolamento de [references/isolamento-bm.md](references/isolamento-bm.md). Se houver Meta Ads, conferir objetivo, otimização e destino reais da campanha ao validar as métricas; não classificar pelo nome da campanha. Não buscar métricas fora das contas permitidas.

- Solicitar mensagem nova de um celular externo para o número conectado. Verificar chegada no ambiente correto, contato, horário e ausência de duplicatas.
- Se o envio de uma resposta de teste tiver sido autorizado, conferir destinatário e conteúdo, enviar pelo Atenva e confirmar entrega. Sem autorização para enviar mensagens, preparar o teste e pedir ao usuário para executá-lo; não usar um cliente real como destinatário implícito.
- Quando coexistência estiver confirmada, testar mensagem nova enviada pelo WhatsApp Business e verificar o eco no CRM como saída humana, sem disparar IA.
- Validar, com arquivos de teste autorizados, foto, figurinha, áudio e vídeo; reprodução, ampliação e transcrição sob demanda. Não ativar respostas automáticas para testar transcrição.
- Não prometer fotos pessoais: exibir imagens fornecidas pela integração ou cadastradas no contato; verificar a capacidade oficial antes de oferecer busca automática.
- Não afirmar recuperação de histórico só por assinar um evento. Verificar suporte, consentimento e janela de sincronização do fluxo atual; não reconectar/desconectar para tentar recuperá-lo sem autorização.
- Se faltar teste real, registrar “configuração concluída; teste real pendente”. Não declarar envio/recebimento validado com base apenas no painel ou no teste sintético da Meta.

## 8. Retomar, diagnosticar e concluir

- Ler o checkpoint não secreto, revalidar as telas e continuar da primeira etapa pendente. Não reutilizar automaticamente a BM/número de um caso anterior.
- Usar [references/diagnostico-e-fontes.md](references/diagnostico-e-fontes.md) para triagem dos erros conhecidos.
- Se houver correção de código, preparar alteração pequena, testar e publicar apenas no projeto/destino autorizado. Distinguir atualização preparada de publicada. Respeitar bloqueio de revisão automática; não contornar nem alegar sucesso.
- Entregar resumo curto com empresa, nome/ID da BM vinculada, contas de anúncios permitidas quando aplicável, final do número, estado do webhook, publicação, IA e resultado do teste real. Distinguir conexão operacional de isolamento verificado e apontar pendências sem afirmar acesso exclusivo ao nível da Meta se isso só foi comprovado no CRM. Informar somente a pendência concreta quando houver.
