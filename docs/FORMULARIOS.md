# Formulários

A aba **Formulários** está disponível na aplicação compartilhada, para todas as empresas atuais e futuras e todos os seus usuários autenticados. Formulários, modelos e respostas pertencem à empresa selecionada.

1. Clique em **Criar formulário** ou escolha um modelo em **Modelos salvos**.
2. Personalize título, descrição, cores, fonte e sequência: todas as perguntas de uma vez ou uma pergunta por vez.
3. Adicione, remova ou reordene perguntas. Tipos disponíveis: texto curto/longo, e-mail, telefone, número, data, lista, escolha única e aceite.
4. Configure perguntas obrigatórias, opções e associação com nome, e-mail, telefone ou empresa do contato.
5. **Salvar rascunho** preserva as alterações sem mudar a versão pública. **Publicar e gerar link** publica a configuração salva em `/f/<id>`.
6. Compartilhe o link. A pessoa responde sem precisar de conta no Atenva.
7. Consulte **Respostas** no cartão do formulário. As perguntas originais ficam preservadas mesmo se o formulário mudar depois.

**Salvar como novo modelo** cria uma cópia reutilizável dentro da empresa. Modelos não recebem respostas; use **Usar modelo** para começar um novo formulário. Duplicar também cria um novo rascunho sem respostas anteriores.

**Pausar recebimento** desativa o acesso público. Publique novamente para reativar o mesmo link. Empresas suspensas, canceladas, excluídas ou com teste vencido não recebem respostas.

Com **Criar contato no CRM** ativado, uma resposta com e-mail ou telefone associado gera um contato na empresa proprietária do formulário. Contatos existentes são reaproveitados sem sobrescrever dados; aceitar um campo não concede consentimento para disparos automaticamente.

## Persistência e validação

As tabelas SQLite `crm_forms` e `crm_form_responses` fazem parte do schema idempotente da aplicação e seguem a sincronização transacional do snapshot existente. Não é necessária alteração no schema do Supabase remoto. Rascunho e configuração publicada são independentes.

A API autenticada em `/api/forms` usa sessão, CSRF e a empresa do contexto autenticado. A API pública em `/api/public/forms/<id>` expõe somente a configuração publicada, valida respostas no servidor e aceita envios com chave de idempotência, limite por IP e campo antispam. A consulta de respostas exige autenticação e propriedade do formulário.

Validação: `node --test test/forms.test.js` e `npm test`. O fluxo de navegador inclui publicação, envio anônimo, consulta de respostas, reutilização de modelo e layout móvel.

## Personalização avançada

O editor permite digitar cores em hexadecimal (#RRGGBB) e reutilizar a paleta salva da empresa. Inclui a lista completa de 1.961 famílias disponibilizadas pelo catálogo Google Fonts na data desta atualização, com busca por nome. A fonte escolhida é carregada sob demanda para não baixar o catálogo inteiro de arquivos em cada visita. O catálogo de nomes e pesos está versionado em `public/assets/google-font-catalog.js` e foi obtido em https://fonts.google.com/metadata/fonts. Algumas fontes também possuem arquivos locais para compatibilidade.

Imagem e vídeo são adicionados por URL HTTPS; para vídeo, use um link direto de arquivo MP4 ou WebM. As alternativas têm campos individuais. A lógica condicional pode mostrar uma pergunta quando uma alternativa de uma pergunta anterior for selecionada; também é validada no servidor. Perguntas podem ser arrastadas pela alça ou movidas pelas setas, preservando a ordem das dependências.

Após o agradecimento, pode haver um botão com link HTTPS. O botão de envio permanece separado. Salvar pergunta se deseja criar um modelo. Publicar abre uma janela interna com um campo para digitar o domínio (inclusive domínio próprio), salva uma cópia como modelo e retorna para **Modelos salvos**, mostrando o link público. Domínios novos precisam primeiro ser conectados à hospedagem do Atenva.

O símbolo do WhatsApp usa a geometria do logotipo disponibilizada pelo Simple Icons v11.15.0 (CC0): https://github.com/simple-icons/simple-icons/blob/11.15.0/icons/whatsapp.svg.

## Editor de fundo e roteamento por alternativa

Os controles de cor e suas paletas ficam recolhidos até clicar na amostra. O fundo pode ser uma cor, um gradiente com duas cores e direção, ou uma imagem enviada como arquivo PNG, JPG ou WebP. A imagem é otimizada no navegador e incorporada à configuração persistida do formulário; o editor não oferece mais vídeo.

O interruptor de lógica fica no topo de Perguntas. Somente perguntas do tipo **Múltipla escolha** exibem destinos por alternativa: próxima pergunta, uma pergunta posterior ou agradecimento. O caminho também é validado no servidor; perguntas puladas não geram erro de obrigatoriedade nem respostas armazenadas. Ciclos e destinos inexistentes são recusados. A lógica anterior de formulários já salvos permanece compatível até ser substituída no editor.

Um único campo **Texto do botão** configura o texto de envio e do link opcional após o agradecimento.

## Endereço personalizado

O campo de publicação acrescenta a barra automaticamente e aceita domínio com caminho, por exemplo `atenva.com.br/teste-atenva`. O caminho personalizado é registrado no banco e abre o formulário sem exigir o sufixo `/f/<id>`. O endereço padrão `/f/<id>` continua funcionando. Um caminho já usado por outro formulário, empresa ou serviço do Atenva não pode ser sobrescrito. Os domínios próprios continuam dependendo de conexão à hospedagem; digitar o endereço não registra um domínio nem altera seu DNS.

## Seletor visual de cor

Clicar na amostra abre um seletor interno com área de saturação/luminosidade, barras de matiz e opacidade, códigos Hex/RGB e paleta na faixa inferior. As cores são salvas por empresa. O conta-gotas aparece quando o navegador disponibiliza a API EyeDropper. O fundo usa uma lista Cor/Imagem; no seletor de cor do fundo, os tipos são Sólido, Gradiente linear e Gradiente radial. Gradientes possuem duas cores, opacidade individual e ângulo no modo linear. Destaque e texto usam cores sólidas com opacidade. A configuração é preservada na publicação e nos modelos.

No fundo do tipo Imagem, o editor oferece uma camada Branca (clarear) ou Preta (escurecer), com opacidade de 0% a 100% e porcentagem em tempo real. Em 0%, a imagem permanece original; em 100%, a camada cobre totalmente a imagem. A escolha é persistida no formulário, nos modelos e na configuração pública. Formulários anteriores mantêm a camada branca padrão.
