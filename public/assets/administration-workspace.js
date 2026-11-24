// Loaded only when this workspace is requested. Application dependencies stay explicit.
export function createAdministrationWorkspace(runtime){
 const {state,api,applyCompanyBrand,canUse,closeModals,companyRequestHeaders,creationPayload,document,escapeHtml,icon,initials,loadCompanySwitcher,manageCompanyTaskTypes,manageLeadSources,manageLossReasons,openModal,openTextSizeSettings,relativeTime,scopedPreference,submitCompanyOnce,toast}=runtime;
function bindClientOnboarding(form) {
  let step = 0;
  const sections = [...form.querySelectorAll('[data-client-step]')];
  const next = form.querySelector('[data-client-next]');
  const back = form.querySelector('[data-client-back]');
  const submit = form.querySelector('[data-client-submit]');
  const field = name => form.elements.namedItem(name);
  form.noValidate = true;
  function showStep(index) {
    step = index;
    sections.forEach((section, current) => { section.hidden = current !== step; });
    form.querySelectorAll('.client-steps li').forEach((item, current) => {
      if (current === step) item.setAttribute('aria-current', 'step'); else item.removeAttribute('aria-current');
      item.classList.toggle('complete', current < step);
    });
    back.hidden = step === 0;
    next.hidden = step === 2;
    submit.hidden = step !== 2;
    if (step === 2) {
      const rows = [['Empresa', field('name').value], ['Plano', field('plan').selectedOptions[0].textContent], ['Usuários', field('max_users').value], ['Administrador', field('admin_name').value], ['E-mail', field('admin_email').value], ['Acesso', field('access_mode').selectedOptions[0].textContent]];
      form.querySelector('[data-client-review]').innerHTML = `<dl>${rows.map(([label, value]) => `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>`;
    }
    (sections[step].querySelector('input,select') || submit).focus({ preventScroll: true });
  }
  function invalidField(section) {
    return [...section.querySelectorAll('input,select')].find(input => !input.disabled && !input.checkValidity());
  }
  next.addEventListener('click', () => {
    const invalid = invalidField(sections[step]);
    if (invalid) { invalid.reportValidity(); return; }
    showStep(Math.min(2, step + 1));
  });
  back.addEventListener('click', () => showStep(Math.max(0, step - 1)));
  field('access_mode').addEventListener('change', () => {
    const password = field('admin_password');
    password.disabled = field('access_mode').value !== 'password';
    password.required = !password.disabled;
    form.querySelector('[data-client-password]').hidden = password.disabled;
    if (password.disabled) password.value = '';
  });
  field('name').addEventListener('input', () => {
    const slug = field('name').value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    form.querySelector('[data-client-url]').textContent = `${location.origin}/${slug || 'nome-do-cliente'}`;
  });
  field('plan').addEventListener('change', () => { field('max_users').value = { starter: 3, business: 10, scale: 30 }[field('plan').value]; });
  form.addEventListener('submit', event => {
    if (step < 2) { event.preventDefault(); event.stopImmediatePropagation(); next.click(); return; }
    for (let index = 0; index < sections.length; index++) {
      const invalid = invalidField(sections[index]);
      if (!invalid) continue;
      event.preventDefault(); event.stopImmediatePropagation(); showStep(index); invalid.reportValidity(); return;
    }
  }, true);
}

let administrationRenderVersion=0,whatsAppNumbersController=null;
async function renderAdministration({initialRead}={}) {
  const context=runtime.captureContext('administration'),{api,toast}=context;if(!context.isCurrent())return;
  const version=++administrationRenderVersion,scope=scopedPreference('administration-load'),session=runtime.csrfToken,navigation=runtime.navigationToken,headers={...companyRequestHeaders(),'X-CSRF-Token':session},sameContext=()=>scope===scopedPreference('administration-load')&&session===runtime.csrfToken&&navigation===runtime.navigationToken&&state.view==='administration'&&context.isCurrent(),current=()=>version===administrationRenderVersion&&sameContext();
  const expandedSection=document.querySelector('#view-administration .admin-section[open]')?.id;
  const canManage = state.user?.isMaster || state.user?.role === 'admin' || ['owner', 'admin'].includes(state.user?.companyRole);
  if (!canManage) throw new Error('Somente administradores podem acessar esta área.');
  const initial=initialRead?await initialRead:{value:await api('/api/administration/workspace')};
  if(!current())return;
  if(initial.error)throw initial.error;
  whatsAppNumbersController?.destroy();whatsAppNumbersController=null;
  const {companies,profile,email:emailStatus}=initial.value;
  state.companies=companies;state.companyProfile=profile;state.invitations=[];state.deletedCompanyProfiles=[];
  const isMaster = Boolean(state.user?.isMaster);
  const isGeneralAdmin = Boolean(state.user?.isGeneralAdmin);
  const deletedProfiles=state.deletedCompanyProfiles||[];
  const roleLabels = { general_admin: 'Administrador Geral', master: 'Onboarding Manager', owner: 'Administrador da empresa', admin: 'Administrador da empresa', manager: 'Gestor', agent: 'Atendente' };
  const statusLabel = invitation => invitation.revoked_at ? 'Revogado' : invitation.accepted_at ? 'Aceito' : new Date(invitation.expires_at) < new Date() ? 'Expirado' : 'Pendente';
  const companyOptions = state.companies.map(company => `<option value="${company.id}" ${Number(company.id) === Number(state.user?.companyId) ? 'selected' : ''}>${escapeHtml(company.name)}</option>`).join('');
  const directAccessPanel = isMaster ? `<details name="administration-section" class="admin-section" id="admin-direct-access"><summary><span class="admin-section-icon">${icon('users')}</span><span><strong>Criar acesso direto</strong><small>Cadastre uma pessoa e defina o nível de acesso</small></span>${icon('chevron')}</summary><div class="admin-section-body">
    <form class="config-form" id="admin-direct-form">
      <label>Nome<input name="name" required maxlength="120" autocomplete="off" /></label>
      <label>E-mail ou usuário de teste<input name="email" type="text" required autocomplete="off" /></label>
      <label>Senha provisória<input name="password" type="password" required minlength="10" autocomplete="new-password" /></label>
      <label>Nível de permissão<select name="role">${isGeneralAdmin?'<option value="master">Onboarding Manager</option>':''}<option value="admin" selected>Administrador da empresa</option><option value="manager">Gestor</option><option value="agent">Atendente</option></select></label>
      <label>Organização<select name="company_id">${companyOptions}</select></label>
      <label>Segundo nome (opcional)<input name="name_2" maxlength="120" autocomplete="off" /></label>
      <label>Segundo e-mail (opcional)<input name="email_2" type="email" autocomplete="off" /></label>
      <label>Segunda senha provisória<input name="password_2" type="password" minlength="10" autocomplete="new-password" /></label>
      <label class="full"><input name="replace_existing" type="checkbox" /> Redefinir acessos existentes informados acima</label>
      <div class="full admin-form-actions"><button class="primary-button" type="submit">${icon('plus')} Criar e ativar acesso</button></div>
    </form>
  </div></details>` : '';
  const planLabels = { starter:'Inicial', business:'Profissional', scale:'Escala' };
  const customizationPanel=`<details name="administration-section" class="admin-section" id="admin-customization"><summary><span class="admin-section-icon">${icon('settings')}</span><span><strong>Personalização da conta</strong><small>Nome, logotipo e tema desta empresa</small></span>${icon('chevron')}</summary><div class="admin-section-body"><form class="config-form" id="company-customization-form"><label class="full">Nome da conta<input name="name" maxlength="120" value="${escapeHtml(state.companyProfile.name)}" required /></label><label class="full">Logotipo<input name="logo_file" type="file" accept="image/png,image/jpeg,image/webp" /><input name="logo_url" type="hidden" value="${escapeHtml(state.companyProfile.logo_url||'')}" /><small>PNG, JPG ou WebP. A imagem é reduzida antes de salvar.</small></label><label>Tema padrão<select name="theme_mode"><option value="light" ${state.companyProfile.theme_mode==='light'?'selected':''}>Claro</option><option value="dark" ${state.companyProfile.theme_mode==='dark'?'selected':''}>Escuro</option><option value="system" ${state.companyProfile.theme_mode==='system'?'selected':''}>Do dispositivo</option></select></label><div class="full admin-form-actions"><button class="primary-button">Salvar personalização</button></div></form><div class="admin-reading-setting"><span class="admin-section-icon">${icon('text')}</span><div><strong>Tamanho do texto</strong><small>Ajuste a leitura neste dispositivo</small></div><button type="button" class="ghost-button" id="admin-text-size">Ajustar texto</button></div></div></details>`;
  const tenantPanel = isMaster ? `<details name="administration-section" class="admin-section client-provision-panel" id="admin-clients"><summary><span class="admin-section-icon">${icon('building')}</span><span><strong>Organização e ambientes</strong><small>Crie uma empresa, um perfil e o primeiro acesso administrativo</small></span><span class="stage-badge">${state.companies.length} ambientes</span>${icon('chevron')}</summary><div class="admin-section-body"><div class="admin-section-heading"><h3>Novo cliente</h3><p>Crie o ambiente isolado e o primeiro acesso administrativo em uma única etapa.</p></div><button type="button" class="ghost-button" id="create-profile-only">${icon('plus')} Criar perfil com meu acesso atual</button>
    <form class="config-form client-provision-form" id="client-provision-form">
      <ol class="client-steps full" aria-label="Etapas do cadastro"><li aria-current="step"><b>1</b> Empresa</li><li><b>2</b> Primeiro acesso</li><li><b>3</b> Revisar</li></ol>
      <fieldset class="client-step full" data-client-step="0"><legend>Ambiente do cliente</legend>
        <label>Nome da empresa<input name="name" required maxlength="120" placeholder="Ex.: Clínica Horizonte" /></label>
        <p class="client-url-preview">Endereço exclusivo: <strong data-client-url>${escapeHtml(location.origin)}/nome-do-cliente</strong></p>
        <div class="form-grid-two"><label>Plano<select name="plan"><option value="starter">Inicial · 3 usuários</option><option value="business" selected>Profissional · 10 usuários</option><option value="scale">Escala · 30 usuários</option></select></label><label>Limite de usuários<input name="max_users" type="number" min="1" max="500" value="10" required /></label></div>
        <label>Início<select name="status"><option value="trial" selected>Teste por 14 dias</option><option value="active">Ativar agora</option></select></label>
      </fieldset>
      <fieldset class="client-step full" data-client-step="1" hidden><legend>Quem vai administrar a empresa?</legend>
        <label>Nome do administrador<input name="admin_name" required maxlength="120" placeholder="Nome da pessoa responsável" autocomplete="name" /></label>
        <label>E-mail de acesso<input name="admin_email" type="email" required autocomplete="off" placeholder="admin@cliente.com" /></label>
        <label>Como criar o acesso<select name="access_mode"><option value="invitation">Convite · o cliente escolhe a senha</option><option value="password">Definir uma senha provisória</option></select></label>
        <label data-client-password hidden>Senha provisória<input name="admin_password" type="password" minlength="10" maxlength="128" autocomplete="new-password" disabled /><small>Use pelo menos 10 caracteres. Compartilhe a senha por um canal seguro.</small></label>
        <div class="admin-scope-note">${icon('users')} Esse administrador gerencia apenas a empresa dele e pode convidar sua equipe.</div>
      </fieldset>
      <fieldset class="client-step full" data-client-step="2" hidden><legend>Confira antes de criar</legend><div class="client-review" data-client-review></div><div class="admin-scope-note">${icon('spark')} Funis e configurações são criados automaticamente. As contas de WhatsApp, Meta e Google são conectadas pelo cliente no próprio ambiente.</div></fieldset>
      <div class="full client-step-error" role="alert" hidden></div>
      <div class="full admin-form-actions"><button class="ghost-button" type="button" data-client-back hidden>Voltar</button><button class="primary-button" type="button" data-client-next>Continuar ${icon('arrow')}</button><button class="primary-button" type="submit" data-client-submit hidden>${icon('plus')} Criar cliente e acesso</button></div>
    </form>
    <div class="invite-result client-provision-result" id="client-provision-result" role="status" tabindex="-1" hidden><strong>Cliente pronto para entrar</strong><span id="client-provision-summary"></span><label>Link do ambiente<div><input id="client-access-link" readonly /><button type="button" class="ghost-button" data-copy-client="access">Copiar</button></div></label><label data-client-invite-result>Convite do administrador<div><input id="client-invite-link" readonly /><button type="button" class="ghost-button" data-copy-client="invite">Copiar</button></div></label><small id="client-access-instructions"></small><button class="primary-button" type="button" id="open-created-client">Abrir ambiente do cliente ${icon('arrow')}</button></div>
    <div class="admin-table-wrap client-table"><table class="data-table"><thead><tr><th>Cliente</th><th>Plano</th><th>Usuários</th><th>Status</th><th>Acesso</th><th>Perfil</th></tr></thead><tbody>${state.companies.map(company=>`<tr><td><strong>${escapeHtml(company.name)}</strong><small class="table-subtitle">${escapeHtml(company.slug)}</small></td><td><select data-client-plan="${company.id}"><option value="starter" ${company.plan==='starter'?'selected':''}>Inicial</option><option value="business" ${company.plan==='business'||!company.plan?'selected':''}>Profissional</option><option value="scale" ${company.plan==='scale'?'selected':''}>Escala</option></select></td><td>${Number(company.member_count||0)} / ${Number(company.max_users||10)}</td><td><select data-client-status="${company.id}"><option value="trial" ${company.status==='trial'?'selected':''}>Teste</option><option value="active" ${company.status==='active'?'selected':''}>Ativo</option><option value="suspended" ${company.status==='suspended'?'selected':''}>Suspenso</option><option value="cancelled" ${company.status==='cancelled'?'selected':''}>Cancelado</option></select></td><td><button class="table-action" data-copy-url="${escapeHtml(company.access_url||`${location.origin}/${company.slug}`)}">Copiar link</button></td><td>${Number(company.id)===1?'<small>Perfil principal</small>':`<button type="button" class="table-action danger" data-delete-profile="${company.id}" ${Number(company.id)===Number(state.user.companyId)?'disabled title="Troque de perfil antes de excluir este ambiente"':''}>Excluir perfil</button>`}</td></tr>`).join('')}</tbody></table></div><details class="deleted-profiles"><summary>Perfis excluídos</summary><div data-deleted-profiles-body><p>Abra esta lista para carregar os perfis excluídos.</p></div></details></div></details>` : '';
  const accessTable=users=>`<div class="admin-table-wrap"><table class="data-table admin-users-table"><thead><tr><th>Nome</th><th>E-mail de acesso</th><th>Organização</th><th>Nível de permissão</th><th>Status</th><th>Ações</th></tr></thead><tbody>${users.map(user => {
        const own=Number(user.id)===Number(state.user.id),role=user.company_role||user.role;
        const canManage=isMaster?user.can_manage_access:!own&&!user.is_master;
        const canEdit=isMaster?user.can_edit_identity:canManage&&user.identity_editable;
        const level=user.is_general_admin?roleLabels.general_admin:user.is_master?roleLabels.master:roleLabels[role]||role;
        return `<tr><td><strong>${escapeHtml(user.name)}</strong>${user.is_general_admin?'<small class="admin-cell-note">Gestão principal da Atenva</small>':''}</td><td>${escapeHtml(user.email || '—')}</td><td><strong>${escapeHtml(user.company_name || user.companyName || (user.is_master?'Atenva · plataforma':'—'))}</strong>${!user.is_master&&user.memberships?.length?`<small class="admin-cell-note">Perfis: ${user.memberships.map(m=>escapeHtml(m.name)+(m.is_active?'':' (inativo)')).join(' · ')}</small>`:''}${isMaster&&user.is_master?`<label class="admin-team-label">Equipe visível<select data-platform-team="${user.id}" aria-label="Equipe visível de ${escapeHtml(user.name)}" ${user.can_edit_team?'':'disabled'}><option value="">Oculto nas equipes dos clientes</option>${state.companies.map(company=>`<option value="${company.id}" ${Number(user.team_company_id)===Number(company.id)?'selected':''}>${escapeHtml(company.name)}</option>`).join('')}</select></label>`:''}</td><td>${user.is_master?`<span class="stage-badge ${user.is_general_admin?'admin-general-badge':''}">${level}</span><small class="admin-cell-note">${user.is_general_admin?'Gestão da plataforma':'Operação das empresas'}</small>`:`<select class="admin-role-select" data-user-role="${user.id}" data-company-id="${user.company_id||state.user.companyId}" aria-label="Nível de permissão de ${escapeHtml(user.name)}" ${canManage?'':'disabled'}><option value="admin" ${role==='admin'||role==='owner'?'selected':''}>Administrador da empresa</option><option value="manager" ${role==='manager'?'selected':''}>Gestor</option><option value="agent" ${role==='agent'?'selected':''}>Atendente</option></select><small class="admin-cell-note">Somente nesta organização</small>`}</td><td><button class="user-status ${user.is_active?'active':'inactive'}" data-user-status="${user.id}" data-company-id="${user.company_id||state.user.companyId}" data-active="${user.is_active?1:0}" aria-label="${user.is_active?'Desativar':'Ativar'} acesso de ${escapeHtml(user.name)}" ${canManage?'':'disabled'}>${user.is_active?'Ativo':'Inativo'}</button></td><td><div class="admin-row-actions">${canEdit?`<button class="table-action" data-platform-edit="${user.id}">Editar acesso</button>`:''}${isMaster&&!user.is_master?`<button type="button" class="table-action" data-add-profile="${user.id}">Convidar para outro perfil</button>`:''}${canManage?`<button class="table-action danger" data-delete-user="${user.id}">Excluir</button>`:user.is_general_admin?'<small class="admin-cell-note">Acesso protegido</small>':''}</div></td></tr>`;
      }).join('')}</tbody></table></div>`;
  const accessLevel=isGeneralAdmin?'Administrador Geral':isMaster?'Onboarding Manager':'Administrador da empresa';
  const accessScope=isGeneralAdmin?'Gestão principal da Atenva':isMaster?'Gestão operacional das empresas':state.user.companyName||'Sua empresa';
  document.querySelector('#view-administration').innerHTML = `<div class="admin-workspace"><div class="admin-menu-heading"><div><h2>Conta e equipe</h2><p>${isMaster ? 'Configure a conta, organize ambientes e gerencie acessos.' : 'Configure a conta e gerencie a equipe da sua empresa.'}</p></div><div class="admin-access-context"><span>Seu nível de acesso</span><strong>${accessLevel}</strong><small>${escapeHtml(accessScope)}</small></div></div>
    <div class="admin-menu" aria-label="Áreas de administração">
    ${customizationPanel}<details name="administration-section" class="admin-section" id="admin-company-preferences"><summary><span class="admin-section-icon">${icon('sliders')}</span><span><strong>Preferências da empresa</strong><small>Cadastros, ícones, cores e atribuições da equipe</small></span>${icon('chevron')}</summary><div class="admin-section-body"><div class="company-preferences-list" role="list"><div role="listitem"><button type="button" class="company-preference-row" id="company-loss-reasons"><span class="admin-section-icon">${icon('pipeline')}</span><span><strong>Motivos de perda</strong><small>Nomes, ícones, cores e ordem dos motivos.</small></span>${icon('chevron')}</button></div><div role="listitem"><button type="button" class="company-preference-row" id="company-task-types"><span class="admin-section-icon">${icon('calendar')}</span><span><strong>Tipos de tarefa</strong><small>Tipos, símbolos, cores e ordem de exibição.</small></span>${icon('chevron')}</button></div><div role="listitem"><button type="button" class="company-preference-row" id="company-lead-sources"><span class="admin-section-icon">${icon('flag')}</span><span><strong>Origens</strong><small>Configure nomes, cores, símbolos e ordem dos canais dos negócios.</small></span>${icon('chevron')}</button></div>${isGeneralAdmin?`<div role="listitem"><button type="button" class="company-preference-row" id="company-role-permissions"><span class="admin-section-icon">${icon('users')}</span><span><strong>Permissões por nível</strong><small>Defina o que gestores e atendentes podem fazer nesta empresa.</small></span><span class="stage-badge">Administrador Geral</span>${icon('chevron')}</button></div>`:''}</div></div></details>${tenantPanel}
      <details name="administration-section" class="admin-section" id="admin-users"><summary><span class="admin-section-icon">${icon('users')}</span><span><strong>Acessos ativos</strong><small>${isMaster ? 'Pessoas, organizações e níveis de permissão' : 'Acessos vinculados à sua empresa'}</small></span><span class="stage-badge"><span data-admin-users-count>Carregar ao abrir</span></span>${icon('chevron')}</summary><div class="admin-section-body" data-admin-users-body><p>Abra esta lista para carregar os acessos.</p></div></details>
      <details name="administration-section" class="admin-section" id="admin-invites"><summary><span class="admin-section-icon">${icon('send')}</span><span><strong>Convidar novo usuário</strong><small>Envie o convite por e-mail; a pessoa cria a própria senha</small></span>${icon('chevron')}</summary><div class="admin-section-body">
        <p class="integration-notice" role="status">${emailStatus.configured?'O Atenva enviará o convite por e-mail. A pessoa define a senha ao aceitar.':'O envio de e-mail aguarda ativação pela administração do Atenva. Nenhum convite será indicado como enviado enquanto o serviço não confirmar.'}${!emailStatus.configured&&isGeneralAdmin?' <a href="https://vercel.com/integrations/resend" target="_blank" rel="noopener">Ativar serviço de e-mail ↗</a>':''}</p><form class="config-form" id="admin-invite-form">
          <label class="full">E-mail da pessoa<input name="email" type="email" autocomplete="off" placeholder="nome@empresa.com" required /></label>
          <label>Nível de permissão<select name="role">${isGeneralAdmin ? '<option value="master">Onboarding Manager</option>' : ''}<option value="admin" selected>Administrador da empresa</option><option value="manager">Gestor</option><option value="agent">Atendente</option></select></label>
          ${isMaster ? `<label>Organização<select name="company_id">${companyOptions}</select></label>` : ''}
          <div class="admin-scope-note full">${isMaster ? `${icon('spark')} Administradores de empresas gerenciam apenas sua organização. ${isGeneralAdmin?'O Onboarding Manager atua nas empresas; somente o Administrador Geral gerencia acessos globais.':'A criação de acessos globais é exclusiva do Administrador Geral.'}` : `${icon('users')} O convite ficará limitado a <strong>${escapeHtml(state.user.companyName || 'sua empresa')}</strong>.`}</div>
          <div class="full admin-form-actions"><button class="primary-button" type="submit" ${emailStatus.configured?'':'disabled'}>${icon('send')} ${emailStatus.configured?'Enviar convite por e-mail':'Ative o e-mail para enviar convites'}</button></div>
        </form>
        <div class="invite-result" id="invite-result" hidden><strong data-invite-result-title>Convite pronto</strong><span data-invite-result-message></span><div><input id="invite-link" readonly /><button type="button" class="ghost-button" id="copy-invite">Copiar link</button></div></div>
      </div></details>
      ${directAccessPanel}
    <details name="administration-section" class="admin-section admin-invitations-panel" id="admin-invitation-history"><summary><span class="admin-section-icon">${icon('clock')}</span><span><strong>Histórico de convites</strong><small>Acompanhe ou revogue convites ainda não utilizados</small></span><span class="stage-badge"><span data-invitation-count>Carregar histórico</span></span>${icon('chevron')}</summary><div class="admin-section-body" data-invitation-history-body><p>Abra esta lista para carregar o histórico de convites.</p></div></details></div></div>`;
  const preferencesSection=document.querySelector('#admin-company-preferences');
  preferencesSection.insertAdjacentHTML('afterend',`<details name="administration-section" class="admin-section" id="admin-whatsapp-numbers"><summary><span class="admin-section-icon">${icon('whatsapp')}</span><span><strong>Números de WhatsApp</strong><small>Conecte números e defina o funil e a etapa de entrada de cada um</small></span>${icon('chevron')}</summary><div class="admin-section-body" data-whatsapp-numbers-body><p>Abra esta seção para carregar os números da empresa.</p></div></details>`);
  const whatsAppSection=document.querySelector('#admin-whatsapp-numbers');let whatsAppLoading=false;
  async function loadWhatsAppNumbers(){
   if(!current()||whatsAppLoading||whatsAppNumbersController)return;whatsAppLoading=true;const body=whatsAppSection.querySelector('[data-whatsapp-numbers-body]');body.innerHTML='<p role="status">Carregando números de WhatsApp…</p>';
   try{const {mountWhatsAppNumbersAdmin}=await import('./whatsapp-numbers-admin.js');if(!current()||!body.isConnected)return;whatsAppNumbersController=mountWhatsAppNumbersAdmin(body,{api,isCurrent:current,canManage:true,canConnect:canManage,icon,openModal,closeModals,toast,document,onFacebook:runtime.navigate?()=>{if(current())runtime.navigate('meta',{expanded:'whatsapp'},{force:true});}:undefined});}
   catch(error){if(current()&&body.isConnected){body.innerHTML=`<p role="alert">${escapeHtml(error.message)}</p><button class="ghost-button" type="button" data-whatsapp-code-retry>Tentar novamente</button>`;body.querySelector('[data-whatsapp-code-retry]').onclick=()=>void loadWhatsAppNumbers();}}
   finally{whatsAppLoading=false;}
  }
  whatsAppSection.addEventListener('toggle',()=>{if(whatsAppSection.open)void loadWhatsAppNumbers();});
  document.querySelector('#company-lead-sources').onclick=()=>void manageLeadSources();
  if(canUse(state.user,'revenue.manage')){const list=document.querySelector('.company-preferences-list');list.insertAdjacentHTML('beforeend','<div role="listitem"><button type="button" class="company-preference-row" id="company-revenue-preferences"><span class="admin-section-icon">'+icon('trend')+'</span><span><strong>Inteligência de receita</strong><small>Atribuição, etapas, consentimento e conversões para Meta e Google.</small></span>'+icon('chevron')+'</button></div>');document.querySelector('#company-revenue-preferences').onclick=async()=>{const scope=scopedPreference('revenue'),headers={...companyRequestHeaders(),'X-CSRF-Token':runtime.csrfToken},{revenueSettings}=await import('./revenue-workspace.js');if(scope!==scopedPreference('revenue'))return;await revenueSettings({api:(path,options={})=>{if(scope!==scopedPreference('revenue'))throw Error('A empresa ativa mudou.');return api(path,{...options,headers:{...headers,...options.headers}});},isCurrent:()=>scope===scopedPreference('revenue')});};}
  document.querySelector('#company-role-permissions')?.addEventListener('click',async()=>{const scope=scopedPreference('role-permissions'),headers={...companyRequestHeaders(),'X-CSRF-Token':runtime.csrfToken};try{const {openRolePermissions}=await import('./role-permissions-ui.js');await openRolePermissions({api:(path,options={})=>api(path,{...options,headers}),companyName:state.user.companyName,isCurrent:()=>scope===scopedPreference('role-permissions')});}catch(error){toast('Não foi possível abrir as permissões',error.message,'error');}});
  document.querySelector('#company-loss-reasons').onclick=()=>void manageLossReasons();
  document.querySelector('#company-task-types').onclick=()=>void manageCompanyTaskTypes();
  if(canUse(state.user,'deals.create')){
    document.querySelector('#view-administration .admin-menu').insertAdjacentHTML('beforeend',`<div class="admin-section"><button type="button" class="company-preference-row" id="admin-business-import" style="padding:22px"><span class="admin-section-icon">${icon('pipeline')}</span><span><strong>Importar negócios</strong><small>Importe uma planilha, escolha o funil e valide os dados antes de salvar.</small></span>${icon('chevron')}</button></div>`);
    document.querySelector('#admin-business-import').onclick=async event=>{const button=event.currentTarget,scope=scopedPreference('business-import'),headers={...companyRequestHeaders(),'X-CSRF-Token':runtime.csrfToken},isCurrent=()=>scope===scopedPreference('business-import')&&state.view==='administration'&&context.isCurrent();button.disabled=true;try{const {openBusinessImport}=await import('./business-import.js');if(!isCurrent())return;await openBusinessImport({isCurrent,showToast:toast,api:(path,options={})=>{if(!isCurrent())throw Error('A empresa ativa mudou. Abra a importação novamente.');return api(path,{...options,headers:{...headers,...options.headers}});}});}catch(error){if(isCurrent())toast('Não foi possível abrir a importação',error.message,'error');}finally{if(button.isConnected)button.disabled=false;}};
  }
  let invitationsLoaded=false,deletedLoaded=false,invitationsLoading=false,deletedLoading=false;
  const history=document.querySelector('#admin-invitation-history'),deletedSection=document.querySelector('#view-administration .deleted-profiles');
  async function loadInvitationHistory(){
   if(!current()||invitationsLoading||invitationsLoaded)return;invitationsLoading=true;const body=history.querySelector('[data-invitation-history-body]');body.innerHTML='<p role="status">Carregando histórico de convites…</p>';
   try{const invitations=await api('/api/invitations',{fresh:true});if(!current()||!body.isConnected)return;state.invitations=invitations;invitationsLoaded=true;history.querySelector('[data-invitation-count]').textContent=invitations.length;body.outerHTML=`<div class="admin-section-body"><div class="admin-table-wrap"><table class="data-table"><thead><tr><th>E-mail</th><th>Organização</th><th>Nível de permissão</th><th>Criado por</th><th>Validade</th><th>Status / e-mail</th><th></th></tr></thead><tbody>${state.invitations.length ? state.invitations.map(invitation => { const status = statusLabel(invitation); return `<tr><td><strong>${escapeHtml(invitation.email)}</strong></td><td>${escapeHtml(invitation.company_name || 'Todas as empresas')}</td><td>${escapeHtml(roleLabels[invitation.role] || invitation.role)}</td><td>${escapeHtml(invitation.inviter_name || '—')}</td><td>${relativeTime(invitation.expires_at)}</td><td><span class="invitation-status ${status.toLowerCase()}">${status}</span><small class="admin-cell-note">${({sent:'E-mail enviado',sending:'Envio em andamento',failed:'Falha no e-mail',not_configured:'E-mail não configurado',pending:'Aguardando envio'})[invitation.email_status]||'Envio não registrado'}</small></td><td>${['Pendente','Expirado'].includes(status)&&(invitation.role!=='master'||isGeneralAdmin)?`<button type="button" class="table-action" data-resend-invite="${invitation.id}" ${emailStatus.configured?'':'disabled'}>Reenviar e-mail</button>`:''}${status === 'Pendente' && (invitation.role!=='master'||isGeneralAdmin) ? `<button class="table-action" data-revoke-invite="${invitation.id}">Revogar</button>` : ''}</td></tr>`; }).join('') : '<tr><td colspan="7" class="empty-table">Nenhum convite criado ainda.</td></tr>'}</tbody></table></div></div>`;bindInvitationHistory();}
   catch(error){if(current()&&body.isConnected){body.innerHTML=`<p role="alert">${escapeHtml(error.message)}</p><button type="button" class="ghost-button" data-retry-invitations>Tentar novamente</button>`;body.querySelector('[data-retry-invitations]').onclick=()=>void loadInvitationHistory();}}finally{invitationsLoading=false;}
  }
  function bindInvitationHistory(){const body=history.querySelector('.admin-section-body');
  body.querySelectorAll('[data-resend-invite]').forEach(button=>button.onclick=async()=>{button.disabled=true;try{const result=await api(`/api/invitations/${button.dataset.resendInvite}/resend`,{method:'POST',timeoutMs:90000,body:{}});await renderAdministration();document.querySelector('#admin-invites').open=true;showInvitationResult(result);}catch(error){toast('Não foi possível reenviar',error.message,'error');button.disabled=false;}});
  body.querySelectorAll('[data-revoke-invite]').forEach(button => button.addEventListener('click', async () => { await api(`/api/invitations/${button.dataset.revokeInvite}/revoke`, { method: 'POST' }); toast('Convite revogado', 'Este link não poderá mais ser utilizado.'); await renderAdministration(); }));
  }
  async function loadDeletedProfiles(){
   if(!current()||deletedLoading||deletedLoaded||!deletedSection)return;deletedLoading=true;const body=deletedSection.querySelector('[data-deleted-profiles-body]');body.innerHTML='<p role="status">Carregando perfis excluídos…</p>';
   try{const profiles=await api('/api/companies/deleted',{fresh:true});if(!current()||!body.isConnected)return;state.deletedCompanyProfiles=profiles;deletedLoaded=true;deletedSection.querySelector('summary').textContent=`Perfis excluídos (${profiles.length})`;const deletedProfiles=profiles;body.innerHTML=`<p>Perfis excluídos ficam fora da lista e com acesso bloqueado. Você pode restaurá-los aqui; automações permanecem pausadas.</p>${deletedProfiles.map(company=>`<div class="deleted-profile-row"><span><strong>${escapeHtml(company.name)}</strong><small>${escapeHtml(company.slug)}</small></span><button type="button" class="ghost-button" data-restore-profile="${company.id}">Restaurar perfil</button></div>`).join('')||'<p>Nenhum perfil excluído.</p>'}`;
  body.querySelectorAll('[data-restore-profile]').forEach(button=>button.onclick=async()=>{button.disabled=true;try{await api(`/api/companies/${button.dataset.restoreProfile}/restore`,{method:'POST',timeoutMs:90_000,body:{}});await loadCompanySwitcher();await renderAdministration();toast('Perfil restaurado','Revise as integrações e ative as automações quando desejar.');}catch(error){toast('Não foi possível restaurar',error.message,'error');button.disabled=false;}});
   }catch(error){if(current()&&body.isConnected){body.innerHTML=`<p role="alert">${escapeHtml(error.message)}</p><button type="button" class="ghost-button" data-retry-deleted>Tentar novamente</button>`;body.querySelector('[data-retry-deleted]').onclick=()=>void loadDeletedProfiles();}}finally{deletedLoading=false;}
  }
  history.addEventListener('toggle',()=>{if(history.open)void loadInvitationHistory();});deletedSection?.addEventListener('toggle',()=>{if(deletedSection.open)void loadDeletedProfiles();});
  const administrationSections=[...document.querySelectorAll('#view-administration .admin-menu > .admin-section')];
  administrationSections.forEach(section=>section.addEventListener('toggle',()=>{if(!section.open)return;administrationSections.forEach(other=>{if(other!==section)other.open=false;});}));
  document.querySelector('#admin-text-size')?.addEventListener('click',openTextSizeSettings);
  const customizationForm=document.querySelector('#company-customization-form');
  customizationForm?.elements.logo_file.addEventListener('change',async event=>{const file=event.target.files[0];if(!file)return;try{const image=await createImageBitmap(file);const scale=Math.min(1,320/Math.max(image.width,image.height));const canvas=document.createElement('canvas');canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale);canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);customizationForm.elements.logo_url.value=canvas.toDataURL('image/webp',.82);image.close();}catch{toast('Imagem inválida','Escolha um arquivo PNG, JPG ou WebP.','error');}});
  customizationForm?.addEventListener('submit',async event=>{event.preventDefault();const button=event.currentTarget.querySelector('button');button.disabled=true;try{const data=Object.fromEntries(new FormData(event.currentTarget));delete data.logo_file;const profile=await api('/api/company/profile',{method:'PATCH',timeoutMs:90_000,body:data});state.user={...state.user,companyName:profile.name,companyLogoUrl:profile.logo_url,companyPrimaryColor:profile.primary_color,companyAccentColor:profile.accent_color,companyThemeMode:profile.theme_mode};applyCompanyBrand(state.user);document.querySelector('#profile-name').textContent=profile.name;await loadCompanySwitcher();toast('Conta personalizada','Nome, imagem e tema foram atualizados.');await renderAdministration();document.querySelector('#admin-customization').open=true;}catch(error){toast('Não foi possível personalizar',error.message,'error');button.disabled=false;}});
  const directAccessForm = document.querySelector('#admin-direct-form');
  if (directAccessForm) {
    const updatePasswordMinimum = () => {
      const company = state.companies.find(item => Number(item.id) === Number(directAccessForm.elements.company_id.value));
      const minimum = company?.slug === 'atenva-testes' ? 8 : 10;
      directAccessForm.elements.password.minLength = minimum;
      directAccessForm.elements.password_2.minLength = minimum;
    };
    directAccessForm.elements.company_id.addEventListener('change', updatePasswordMinimum);
    updatePasswordMinimum();
  }
  document.querySelector('#admin-direct-form')?.addEventListener('submit', async event => {
    event.preventDefault();
    const form=event.currentTarget;const button=form.querySelector('[type=submit]');button.disabled=true;
    try{const data=Object.fromEntries(new FormData(form));const users=[{name:data.name,email:data.email,password:data.password,role:data.role,company_id:data.company_id}];if(data.email_2)users.push({name:data.name_2,email:data.email_2,password:data.password_2,role:data.role,company_id:data.company_id});await api('/api/users',{method:'POST',timeoutMs:90_000,body:{users,replace_existing:data.replace_existing==='on'}});toast(users.length>1?'Acessos criados':'Acesso criado',users.length>1?'Os administradores já podem entrar no Atenva.':'O administrador já pode entrar no Atenva.');await renderAdministration();document.querySelector('#admin-users').open=true;}
    catch(error){toast('Não foi possível criar o acesso',error.message,'error');}
    finally{button.disabled=false;}
  });
  document.querySelector('#create-profile-only')?.addEventListener('click',()=>{const form=document.querySelector('#company-form');form.reset();delete form.dataset.creationComplete;delete form.dataset.creationFingerprint;delete form.dataset.creationRequestId;form.querySelectorAll('button').forEach(b=>b.disabled=false);openModal('company-modal');});
  const provisionForm = document.querySelector('#client-provision-form');
  if (provisionForm) bindClientOnboarding(provisionForm);
  provisionForm?.addEventListener('submit', async event => {
    event.preventDefault();
    const form=event.currentTarget;
    try {await submitCompanyOnce(form,async()=>{
      const data=Object.fromEntries(new FormData(form));
      if(data.access_mode!=='password')delete data.admin_password;
      const result=await api('/api/clients',{method:'POST',timeoutMs:90_000,body:creationPayload(form,data)});
      form.dataset.creationComplete='true';
      form.reset();
      await renderAdministration();
      document.querySelector('#admin-clients').open=true;
      document.querySelector('#client-access-link').value=result.company.access_url;
      document.querySelector('#client-invite-link').value=result.invitation?.invite_url||'';
      document.querySelector('[data-client-invite-result]').hidden=!result.invitation;
      document.querySelector('#client-access-instructions').textContent=result.invitation?'Envie o convite ao administrador para ele definir a senha. Depois, ele pode convidar a equipe em Administração → Convites.':'O acesso já está ativo com o e-mail e a senha definidos. O administrador pode convidar sua equipe em Administração → Convites.';
      document.querySelector('#open-created-client').onclick=()=>location.assign(result.company.access_url);
      document.querySelector('#client-provision-summary').textContent=`${result.company.name} foi criado no plano ${planLabels[result.company.plan]||result.company.plan}.`;
      document.querySelector('#client-provision-result').hidden=false;
      document.querySelector('#client-provision-result').focus();
      document.querySelectorAll('[data-copy-client]').forEach(copy=>copy.onclick=async()=>{const input=document.querySelector(copy.dataset.copyClient==='access'?'#client-access-link':'#client-invite-link');await navigator.clipboard.writeText(input.value);toast('Link copiado','Pronto para enviar ao cliente.');});
      toast('Cliente criado','O ambiente isolado e o convite do administrador estão prontos.');
    });} catch(error){const feedback=form.querySelector('.client-step-error');feedback.textContent=error.message;feedback.hidden=false;toast('Não foi possível criar o cliente',error.message,'error');}
  });
  document.querySelectorAll('[data-copy-url]').forEach(button=>button.addEventListener('click',async()=>{await navigator.clipboard.writeText(button.dataset.copyUrl);toast('Link copiado','Envie este endereço para o cliente acessar.');}));
  document.querySelectorAll('[data-delete-profile]').forEach(button=>button.onclick=()=>{
   const company=state.companies.find(item=>String(item.id)===button.dataset.deleteProfile);if(!company)return;
   const host=document.querySelector('#detail-modal-content');host.innerHTML=`<div class="modal-icon">${icon('trash')}</div><h2>Excluir perfil</h2><p>O perfil <strong>${escapeHtml(company.name)}</strong> será removido da lista e seu acesso será bloqueado. As automações serão pausadas. Ele poderá ser restaurado em “Perfis excluídos”.</p><form id="delete-profile-form"><label>Digite ${escapeHtml(company.name)} para confirmar<input name="confirmation" required autocomplete="off"></label><p class="login-error" id="delete-profile-error" role="alert" hidden></p><div class="modal-actions"><button type="button" class="ghost-button" id="cancel-delete-profile">Cancelar</button><button type="submit" class="danger-outline ghost-button">Excluir perfil</button></div></form>`;openModal('detail-modal');host.querySelector('#cancel-delete-profile').onclick=closeModals;
   host.querySelector('form').onsubmit=async event=>{event.preventDefault();const submit=event.currentTarget.querySelector('[type=submit]');submit.disabled=true;try{await api(`/api/companies/${company.id}`,{method:'DELETE',body:Object.fromEntries(new FormData(event.currentTarget))});closeModals();state.companies=await api('/api/companies');await loadCompanySwitcher();await renderAdministration();toast('Perfil excluído','O acesso está bloqueado. A recuperação está disponível em Perfis excluídos.');}catch(error){const box=host.querySelector('#delete-profile-error');box.hidden=false;box.textContent=error.message;submit.disabled=false;}};
  });
  document.querySelectorAll('[data-client-plan]').forEach(select=>select.addEventListener('change',async()=>{try{await api(`/api/companies/${select.dataset.clientPlan}`,{method:'PATCH',timeoutMs:90_000,body:{plan:select.value}});toast('Plano atualizado','A alteração já está valendo.');}catch(error){toast('Não foi possível alterar',error.message,'error');await renderAdministration();}}));
  document.querySelectorAll('[data-client-status]').forEach(select=>select.addEventListener('change',async()=>{try{await api(`/api/companies/${select.dataset.clientStatus}`,{method:'PATCH',timeoutMs:90_000,body:{status:select.value}});toast('Status atualizado',select.value==='suspended'?'O acesso do cliente foi suspenso.':'A alteração já está valendo.');}catch(error){toast('Não foi possível alterar',error.message,'error');await renderAdministration();}}));
  document.querySelector('#admin-invite-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget; const button = form.querySelector('[type=submit]'); button.disabled = true;
    try {
      const result = await api('/api/invitations', { method: 'POST',timeoutMs:90000, body: Object.fromEntries(new FormData(form)) });
      await renderAdministration();document.querySelector('#admin-invites').open=true;showInvitationResult(result);
    } catch (error) { toast('Não foi possível convidar', error.message, 'error'); }
    finally { button.disabled = false; }
  });
  const showInvitationResult=result=>{
    const box=document.querySelector('#invite-result'),input=document.querySelector('#invite-link');input.value=result.invite_url;box.hidden=false;
    const message=result.email_sent?'O serviço confirmou o envio. A pessoa receberá um link para criar a própria senha; se já tem conta, usará a senha atual.':result.email_error==='email_provider_not_configured'?'O convite foi criado, mas o serviço de e-mail ainda precisa ser ativado. O e-mail não foi enviado.':'O convite foi criado, mas o e-mail não foi enviado. Use Reenviar e-mail para tentar novamente.';
    box.querySelector('[data-invite-result-title]').textContent=result.email_sent?'Convite enviado por e-mail':'Convite criado · e-mail não enviado';box.querySelector('[data-invite-result-message]').textContent=message;
    document.querySelector('#copy-invite').onclick=async()=>{await navigator.clipboard.writeText(input.value);toast('Link copiado','O link também pode ser compartilhado diretamente.');};toast(result.email_sent?'Convite enviado':'E-mail não enviado',message,result.email_sent?'success':'error');
  };
  function bindAccessUsers(){
  usersSection.querySelectorAll('[data-add-profile]').forEach(button=>button.onclick=()=>{
    if(!current()||button.disabled)return;
    const user=accessUsers.find(item=>Number(item.id)===Number(button.dataset.addProfile));if(!user)return;
    const available=state.companies.filter(company=>!user.memberships?.some(m=>Number(m.id)===Number(company.id)&&m.is_active)&&['active','trial'].includes(company.status));
    const host=document.querySelector('#detail-modal-content');host.innerHTML=`<h2>Convidar para outro perfil</h2><p>${escapeHtml(user.name)} · ${escapeHtml(user.email)}</p><p>A pessoa mantém o mesmo login e sua senha atual. O novo acesso só é liberado quando ela aceitar.</p><form id="add-profile-invite"><label>Novo perfil<select name="company_id" required><option value="">Selecione o perfil</option>${available.map(company=>`<option value="${company.id}">${escapeHtml(company.name)}</option>`).join('')}</select></label><label>Permissão neste perfil<select name="role"><option value="agent">Atendente</option><option value="manager">Gestor</option><option value="admin">Administrador da empresa</option></select></label><div class="modal-actions"><button type="button" class="ghost-button" data-cancel-profile>Cancelar</button><button class="primary-button" type="submit" ${available.length&&emailStatus.configured?'':'disabled'}>Enviar convite por e-mail</button></div></form>`;openModal('detail-modal');host.querySelector('[data-cancel-profile]').onclick=closeModals;
    host.querySelector('form').onsubmit=async event=>{event.preventDefault();if(!current())return;const form=event.currentTarget,submit=form.querySelector('[type=submit]');submit.disabled=true;try{const result=await accessApi('/api/invitations',{method:'POST',timeoutMs:90000,body:{...Object.fromEntries(new FormData(form)),email:user.email}});if(!current())return;closeModals();await renderAdministration();if(!sameContext())return;document.querySelector('#admin-invites').open=true;showInvitationResult(result);}catch(error){if(current()){toast('Não foi possível convidar',error.message,'error');submit.disabled=false;}}};
  });
  usersSection.querySelectorAll('[data-user-role]').forEach(select=>select.addEventListener('change',async()=>{if(!current()||select.disabled)return;try{await accessApi(`/api/users/${select.dataset.userRole}`,{method:'PATCH',timeoutMs:90_000,body:{role:select.value,company_id:select.dataset.companyId}});if(current())toast('Permissão atualizada','O novo nível de acesso já está valendo.');}catch(error){if(current()){toast('Não foi possível alterar',error.message,'error');await renderAdministration();}}}));
  usersSection.querySelectorAll('[data-user-status]').forEach(button=>button.addEventListener('click',async()=>{if(!current()||button.disabled)return;try{await accessApi(`/api/users/${button.dataset.userStatus}`,{method:'PATCH',timeoutMs:90_000,body:{is_active:button.dataset.active!=='1',company_id:button.dataset.companyId}});if(current())await renderAdministration();}catch(error){if(current())toast('Não foi possível alterar',error.message,'error');}}));
  usersSection.querySelectorAll('[data-platform-team]').forEach(select=>select.addEventListener('change',async()=>{if(!current()||select.disabled)return;select.disabled=true;try{await accessApi(`/api/platform/users/${select.dataset.platformTeam}`,{method:'PATCH',timeoutMs:90_000,body:{team_company_id:select.value?Number(select.value):null}});if(!current())return;toast('Equipe atualizada','A permissão global permanece independente da equipe visível.');await renderAdministration();}catch(error){if(current()){toast('Não foi possível alterar',error.message,'error');select.disabled=false;}}}));
  usersSection.querySelectorAll('[data-platform-edit]').forEach(button=>button.addEventListener('click',()=>{
   if(!current()||button.disabled)return;
   const user=accessUsers.find(user=>Number(user.id)===Number(button.dataset.platformEdit));if(!user)return;
   const host=document.querySelector('#detail-modal-content');host.innerHTML=`<h2>Editar acesso</h2><p>Altere o nome e o e-mail. Uma mudança de e-mail encerra as sessões deste usuário.</p><form id="platform-identity-form"><label>Nome<input name="name" value="${escapeHtml(user.name)}" required maxlength="120"></label><label>E-mail<input name="email" type="${user.email==='teste'?'text':'email'}" value="${escapeHtml(user.email)}" ${user.is_general_admin?'readonly aria-describedby="primary-email-note"':''} required maxlength="254">${user.is_general_admin?'<small id="primary-email-note">E-mail protegido da gestão principal da Atenva.</small>':''}</label><p role="alert" id="platform-user-error" hidden></p><div class="modal-actions"><button type="button" class="ghost-button" id="platform-user-cancel">Cancelar</button><button type="submit" class="primary-button">Salvar acesso</button></div></form>`;openModal('detail-modal');host.querySelector('#platform-user-cancel').onclick=closeModals;
   host.querySelector('form').onsubmit=async event=>{event.preventDefault();if(!current())return;const submit=event.currentTarget.querySelector('[type=submit]');submit.disabled=true;try{const identity=Object.fromEntries(new FormData(event.currentTarget));await accessApi(`${isMaster?'/api/platform/users/':'/api/users/'}${user.id}`,{method:'PATCH',timeoutMs:90_000,body:identity});if(!current())return;if(Number(user.id)===Number(state.user.id)){state.user.name=identity.name.trim();document.querySelector('#sidebar-user-name').textContent=state.user.name;document.querySelector('#sidebar-user-avatar').textContent=initials(state.user.name);}closeModals();toast('Acesso atualizado','Os dados de login foram atualizados.');await renderAdministration();}catch(error){if(current()){const box=host.querySelector('#platform-user-error');box.hidden=false;box.textContent=error.message;submit.disabled=false;}}};
  }));
  usersSection.querySelectorAll('[data-delete-user]').forEach(button=>button.addEventListener('click',async()=>{if(!current()||button.disabled||!confirm('Remover este acesso? A pessoa precisará ser convidada novamente.'))return;try{await accessApi(`/api/users/${button.dataset.deleteUser}`,{method:'DELETE',timeoutMs:90_000});if(!current())return;toast('Acesso removido','O usuário não possui mais acesso a esta empresa.');await renderAdministration();}catch(error){if(current())toast('Não foi possível excluir',error.message,'error');}}));
  }
  const usersSection=document.querySelector('#admin-users'),usersBody=usersSection.querySelector('[data-admin-users-body]'),usersCount=usersSection.querySelector('[data-admin-users-count]');
  let accessUsers=null,accessLoading=false;
  const accessApi=(path,options={})=>{if(!current())throw Error('A empresa ou sessão mudou. Reabra a Administração.');return api(path,{...options,headers:{...headers,...options.headers}});};
  async function loadAccessUsers(){
    if(!current()||accessLoading||accessUsers!==null)return;
    accessLoading=true;usersCount.textContent='Carregando…';usersBody.setAttribute('aria-busy','true');usersBody.innerHTML='<p role="status">Carregando acessos…</p>';
    try{
      const users=await accessApi(isMaster?'/api/platform/users':'/api/users',{fresh:true});
      if(!current()||!usersBody.isConnected)return;
      if(!Array.isArray(users))throw Error('Não foi possível carregar a lista de acessos.');
      accessUsers=users;state.users=users;usersCount.textContent=`${users.filter(user=>user.is_active).length} ativos`;
      usersBody.innerHTML=users.length?accessTable(users):'<p class="empty-inline">Nenhum acesso encontrado.</p>';bindAccessUsers();
    }catch(error){if(current()&&usersBody.isConnected){usersCount.textContent='Não carregado';usersBody.innerHTML=`<p role="alert">${escapeHtml(error.message)}</p><button type="button" class="ghost-button" data-retry-admin-users>Tentar novamente</button>`;usersBody.querySelector('[data-retry-admin-users]').onclick=()=>void loadAccessUsers();}}
    finally{accessLoading=false;if(current()&&usersBody.isConnected)usersBody.setAttribute('aria-busy','false');}
  }
  usersSection.addEventListener('toggle',()=>{if(usersSection.open)void loadAccessUsers();});
  if(expandedSection){const section=document.getElementById(expandedSection);if(section)section.open=true;}
  if(usersSection.open)void loadAccessUsers();
  if(whatsAppSection.open)void loadWhatsAppNumbers();
}

 return {render:renderAdministration};
}
