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
