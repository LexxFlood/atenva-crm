import { bindSidebarHover } from '/assets/sidebar.js?v=20261109.3';

const $ = selector => document.querySelector(selector);
const apiRoot = '/api/gestao';
const access = $('#access');
const accessNote = $('#access-note');
const login = $('#login');
const retry = $('#retry');
const workspace = $('#workspace');
const sidebar = $('#sidebar');
const sidebarNav = $('#sidebar-nav');
const sidebarToggle = $('#sidebar-toggle');
const mobileSidebar = matchMedia('(max-width: 820px)');
const content = $('#content');
const dialog = $('#dialog');
const dialogContent = $('#dialog-content');
const statuses = { 'a-fazer': 'A fazer', 'em-andamento': 'Em andamento', concluida: 'Concluída' };
const invoiceStatuses = { '': 'Sem lançamento', pendente: 'Pendente', emitida: 'Emitida', dispensada: 'Dispensada' };
const paymentStatuses = { '': 'Sem lançamento', 'a-receber': 'A receber', recebido: 'Recebido' };
const tabs = {
  pauta: ['Pauta/Agenda', 'Organize as entregas e acompanhe as tarefas do dia.'],
  clientes: ['Clientes', 'Consulte a marca, os criativos e as demandas de cada cliente.'],
  financeiro: ['Administração/Financeiro', 'Acompanhe entradas, receitas e notas fiscais por competência.']
};
const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
const displayDate = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' });
const dayLabel = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
const displayMonth = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', month: 'long', year: 'numeric' });
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const todayKey = () => {
  const parts = Object.fromEntries(localDate.formatToParts(new Date()).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};
const toDate = key => new Date(`${key}T00:00:00Z`);
const monthDate = key => toDate(`${key}-01`);
const monthKey = date => date.toISOString().slice(0, 7);
const firstDate = todayKey();
const noData = 'Não informado';
let selectedDay = firstDate;
let agendaMonth = firstDate.slice(0, 7);
let financeMonth = agendaMonth;
let clientQuery = '';
let data;
let clientIndex, taskIndex, tasksByDate, tasksByClient, financeByMonth;
let session;
let toastTimer;
let sidebarPinned = false;
let sidebarHovered = false;
let mobileNavOpen = false;

function renderSidebar() {
  const mobile = mobileSidebar.matches;
  const expanded = mobile ? mobileNavOpen : sidebarPinned || sidebarHovered;
  const label = expanded ? 'Recolher menu lateral' : 'Expandir menu lateral';
  sidebar.dataset.expanded = String(expanded);
  workspace.dataset.sidebarPinned = String(!mobile && sidebarPinned);
  sidebarToggle.setAttribute('aria-expanded', String(expanded));
  sidebarToggle.setAttribute('aria-label', label);
  sidebarToggle.title = label;
}

sidebarToggle.addEventListener('click', () => {
  if (mobileSidebar.matches) mobileNavOpen = !mobileNavOpen;
  else sidebarPinned = !sidebarPinned;
  sidebarHovered = false;
  renderSidebar();
});
sidebarNav.addEventListener('click', event => {
  if (mobileNavOpen && event.target.closest('[data-tab]')) {
    mobileNavOpen = false;
    renderSidebar();
    sidebarToggle.focus();
  }
});
mobileSidebar.addEventListener('change', () => {
  sidebarHovered = false;
  mobileNavOpen = false;
  renderSidebar();
});
bindSidebarHover({
  sidebar: sidebarNav, viewport: window, document,
  expand: () => { if (!sidebarHovered) { sidebarHovered = true; renderSidebar(); } },
  collapse: () => { if (sidebarHovered) { sidebarHovered = false; renderSidebar(); } }
});
renderSidebar();

const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character]);
const initials = name => String(name || '').trim().split(/\s+/).slice(0, 2).map(word => word[0] || '').join('').toUpperCase();
const normalize = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
const tab = () => Object.hasOwn(tabs, location.hash.slice(1)) ? location.hash.slice(1) : 'pauta';
const findClient = id => clientIndex.get(id)?.client;
const financeRecord = id => financeByMonth.get(financeMonth)?.get(id);
const money = cents => cents == null ? noData : currency.format(cents / 100);
const sorted = tasks => [...tasks].sort((a, b) => a.date.localeCompare(b.date) || (a.time || '24:00').localeCompare(b.time || '24:00') || a.title.localeCompare(b.title, 'pt-BR'));
const badge = (code, labels) => `<span class="status" data-kind="${esc(code)}">${esc(labels[code] || labels[''] || noData)}</span>`;
const options = (labels, value) => Object.entries(labels).map(([code, label]) => `<option value="${esc(code)}"${code === value ? ' selected' : ''}>${esc(label)}</option>`).join('');

function updateWorkspace(records) {
  data = records;
  clientIndex = new Map(records.clients.map((client, order) => [client.id, {
    client, order, searchName: normalize(client.name), openTasks: 0
  }]));
  taskIndex = new Map();
  tasksByDate = new Map();
  tasksByClient = new Map();
  for (const task of sorted(records.tasks)) {
    taskIndex.set(task.id, task);
    if (!tasksByDate.has(task.date)) tasksByDate.set(task.date, []);
    tasksByDate.get(task.date).push(task);
    if (!tasksByClient.has(task.clientId)) tasksByClient.set(task.clientId, []);
    tasksByClient.get(task.clientId).push(task);
    const entry = clientIndex.get(task.clientId);
    if (entry && task.status !== 'concluida') entry.openTasks += 1;
  }
  financeByMonth = new Map();
  for (const record of records.finance) {
    if (!financeByMonth.has(record.month)) financeByMonth.set(record.month, new Map());
    financeByMonth.get(record.month).set(record.clientId, record);
  }
}

async function request(path, method = 'GET', body) {
  const response = await fetch(path, {
    method, credentials: 'same-origin', cache: 'no-store',
    headers: {
      'X-Atenva-Workspace': 'management',
      'X-Atenva-Context': 'platform',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(method !== 'GET' && session ? { 'X-CSRF-Token': session.csrfToken } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(payload.error || 'O painel não respondeu. Tente novamente.'), { status: response.status, code: payload.code });
  return payload;
}

function showAccess(message, { canLogin = false, canRetry = false } = {}) {
  if (dialog.open) dialog.close();
  session = undefined;
  data = clientIndex = taskIndex = tasksByDate = tasksByClient = financeByMonth = undefined;
  workspace.hidden = true;
  content.replaceChildren();
  access.hidden = false;
  accessNote.textContent = message;
  login.hidden = !canLogin;
  retry.hidden = !canRetry;
}

function handleAccessError(error) {
  if (error.status === 401) showAccess('Entre com sua conta de Onboarding Manager.', { canLogin: true });
  else if (error.code === 'MANAGEMENT_ACCESS_REQUIRED') showAccess(error.message, { canLogin: true });
  else showAccess(error.message, { canRetry: true });
}

async function openWorkspace({ workspace: records, ...identity }) {
  updateWorkspace(records ?? await request(apiRoot));
  session = identity;
  $('#session-name').textContent = identity.user.name;
  $('#session-avatar').textContent = initials(identity.user.name);
  access.hidden = true;
  workspace.hidden = false;
  render();
}

async function start() {
  showAccess('Abrindo seu painel…');
  try { await openWorkspace(await request('/api/auth/me?include=management-workspace')); }
  catch (error) { handleAccessError(error); }
}

login.addEventListener('submit', async event => {
  event.preventDefault();
  const submit = login.querySelector('[type=submit]');
  submit.disabled = true;
  accessNote.textContent = 'Verificando acesso…';
  try {
    const identity = await request('/api/auth/login', 'POST', Object.fromEntries(new FormData(login)));
    if (identity.passwordResetRequired) {
      accessNote.textContent = 'Defina sua nova senha na página de login do Atenva.';
      return;
    }
    await openWorkspace(identity);
  } catch (error) {
    accessNote.textContent = error.message;
  } finally {
    login.elements.password.value = '';
    submit.disabled = false;
  }
});

retry.addEventListener('click', start);
$('#logout').addEventListener('click', async () => {
  try {
    await request('/api/auth/logout', 'POST');
    showAccess('Entre com sua conta de Onboarding Manager.', { canLogin: true });
  } catch (error) { toast(error.message); }
});

function toast(message) {
  const target = $('#toast');
  target.textContent = message;
  target.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { target.hidden = true; }, 4500);
}

function avatar(client) {
  const index = clientIndex.get(client.id).order;
  return `<span class="avatar tone-${index % 5}" aria-hidden="true">${esc(initials(client.name))}${client.logoUrl ? `<img src="${esc(client.logoUrl)}" alt="" loading="lazy">` : ''}</span>`;
}

document.addEventListener('error', event => {
  if (event.target instanceof HTMLImageElement && event.target.closest('.avatar')) event.target.remove();
}, true);

function render() {
  if (!data) return;
  const current = tab();
  for (const link of document.querySelectorAll('[data-tab]')) {
    if (link.dataset.tab === current) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  $('#page-title').textContent = tabs[current][0];
  $('#page-description').textContent = tabs[current][1];
  $('#page-actions').innerHTML = {
    pauta: '<button type="button" class="button primary" data-action="new-task">+ Nova tarefa</button>',
    clientes: '<button type="button" class="button primary" data-action="new-client">+ Novo cliente</button>',
    financeiro: ''
  }[current];
  if (current === 'pauta') renderAgenda();
  if (current === 'clientes') renderClients();
  if (current === 'financeiro') renderFinance();
}

function periodControls(key, prefix, { today = false } = {}) {
  return `<div class="period">
    <h2>${esc(displayMonth.format(monthDate(key)))}</h2>
    ${today ? '<button class="button" type="button" data-action="today">Hoje</button>' : ''}
    <button class="icon-button" type="button" data-action="${prefix}-month" data-shift="-1" aria-label="Mês anterior">‹</button>
    <button class="icon-button" type="button" data-action="${prefix}-month" data-shift="1" aria-label="Próximo mês">›</button>
  </div>`;
}

function taskList(tasks, { withDate = false } = {}) {
  return `<div class="task-list">${tasks.map(task => {
    const client = findClient(task.clientId);
    const summary = [withDate ? displayDate.format(toDate(task.date)) : '', task.time, withDate ? task.owner : client?.name].filter(Boolean).join(' · ');
    return `<button type="button" class="task-row" data-action="edit-task" data-id="${esc(task.id)}">
      <span><strong>${esc(task.title)}</strong><small>${esc(summary)}</small></span>${badge(task.status, statuses)}
    </button>`;
  }).join('')}</div>`;
}

function renderAgenda() {
  const start = monthDate(agendaMonth);
  start.setUTCDate(1 - ((start.getUTCDay() + 6) % 7));
  const today = todayKey();
  const cells = [];
  for (let index = 0; index < 42; index += 1) {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + index);
    const day = date.toISOString().slice(0, 10);
    const dayTasks = tasksByDate.get(day) || [];
    cells.push(`<div class="day${day.startsWith(agendaMonth) ? '' : ' outside'}${day === selectedDay ? ' selected' : ''}">
      <button class="day-number" type="button" data-action="select-day" data-date="${day}" aria-label="${esc(dayLabel.format(date))}" aria-pressed="${day === selectedDay}"${day === today ? ' aria-current="date"' : ''}>${date.getUTCDate()}</button>
      <div class="day-tasks">${dayTasks.slice(0, 2).map(task => `<button class="event" type="button" data-action="edit-task" data-id="${esc(task.id)}" data-status="${esc(task.status)}" title="${esc(task.title)}">${esc(task.title)}</button>`).join('')}
      ${dayTasks.length > 2 ? `<button class="event more" type="button" data-action="select-day" data-date="${day}" aria-label="Ver todas as tarefas de ${esc(dayLabel.format(date))}">+${dayTasks.length - 2}</button>` : ''}</div>
    </div>`);
  }
  const selectedTasks = tasksByDate.get(selectedDay) || [];
  content.innerHTML = `<div class="calendar-layout">
    <section class="calendar card" aria-label="Agenda mensal">
      ${periodControls(agendaMonth, 'agenda', { today: true })}
      <div class="weekdays" aria-hidden="true">${['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map(name => `<span>${name}</span>`).join('')}</div>
      <div class="days">${cells.join('')}</div>
    </section>
    <section class="agenda-day card">
      <div class="day-heading"><div><h2>Tarefas do dia</h2><p class="day-date muted">${esc(dayLabel.format(toDate(selectedDay)))}</p></div>
        <button class="icon-button" type="button" data-action="new-task" aria-label="Adicionar tarefa ao dia">+</button>
      </div>
      <div class="day-items">${selectedTasks.length ? taskList(selectedTasks) : '<p class="empty">Nenhuma tarefa para este dia.</p>'}</div>
    </section>
  </div>`;
}

function renderClientCards() {
  const query = normalize(clientQuery);
  const clients = [...clientIndex.values()].filter(entry => entry.searchName.includes(query));
  $('#clients-grid').innerHTML = clients.length ? clients.map(({ client, openTasks: active }) => {
    const count = active === 1 ? '1 demanda aberta' : `${active} demandas abertas`;
    return `<button class="client-card card" type="button" data-action="client" data-id="${esc(client.id)}">
      <span class="client-heading">${avatar(client)}<strong>${esc(client.name)}</strong></span>
      <span class="client-meta"><small>${count}</small><span class="arrow" aria-hidden="true">↗</span></span>
    </button>`;
  }).join('') : '<p class="empty">Nenhum cliente encontrado.</p>';
}

function renderClients() {
  content.innerHTML = `<div class="toolbar"><input class="search-input" id="client-search" type="search" aria-label="Buscar cliente" placeholder="Buscar cliente" value="${esc(clientQuery)}"></div><div class="client-grid" id="clients-grid"></div>`;
  renderClientCards();
}

function renderFinance() {
  const current = [...(financeByMonth.get(financeMonth)?.values() ?? [])].filter(record => record.revenueCents !== null);
  const total = current.reduce((sum, item) => sum + item.revenueCents, 0);
  content.innerHTML = `<section class="finance-panel" aria-label="Financeiro mensal">
    ${periodControls(financeMonth, 'finance')}
    <div class="finance-summary card">
      <div><small>Receita registrada no mês</small><strong class="amount">${current.length ? esc(money(total)) : 'Sem lançamentos'}</strong></div>
      <label>Competência<input id="competencia" type="month" value="${financeMonth}"></label>
    </div>
    <div class="finance-grid">${data.clients.map(client => {
      const record = financeRecord(client.id);
      return `<button class="finance-card card" type="button" data-action="finance" data-id="${esc(client.id)}">
        <span class="client-heading">${avatar(client)}<strong>${esc(client.name)}</strong></span>
        <span class="finance-record">
          <span><span>Entrada</span><strong>${client.entryDate ? esc(displayDate.format(toDate(client.entryDate))) : noData}</strong></span>
          <span><span>Receita do mês</span><strong>${esc(money(record?.revenueCents))}</strong></span>
          <span><span>Pagamento</span>${badge(record?.paymentStatus ?? '', paymentStatuses)}</span>
          <span><span>Nota fiscal</span>${badge(record?.invoiceStatus ?? '', invoiceStatuses)}</span>
        </span>
      </button>`;
    }).join('')}</div>
  </section>`;
}

function openDialog(title, body, description = '') {
  dialogContent.innerHTML = `<header class="dialog-header">
    <div><h2 id="dialog-title">${esc(title)}</h2>${description ? `<p>${esc(description)}</p>` : ''}</div>
    <button class="icon-button" type="button" data-action="close" aria-label="Fechar">×</button>
  </header>${body}`;
  if (!dialog.open) dialog.showModal();
  else dialogContent.querySelector('button').focus();
}

const formFooter = (taskId = '') => `<p class="form-error" role="alert" hidden></p><div class="form-actions">
  ${taskId ? `<button type="button" class="button danger" data-action="ask-delete" data-id="${esc(taskId)}">Excluir tarefa</button>` : ''}
  <button class="button" type="button" data-action="close">Cancelar</button>
  <button class="button primary" type="submit">Salvar</button>
</div>`;

function field(label, name, { value = '', type = 'text', attrs = '', full = false } = {}) {
  return `<label${full ? ' class="full"' : ''}>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${attrs}></label>`;
}

function notes(label, name, value, max) {
  return `<label class="full">${label}<textarea name="${name}" maxlength="${max}">${esc(value)}</textarea></label>`;
}

function showClient(client) {
  const tasks = tasksByClient.get(client.id) || [];
  openDialog(client.name, `<div class="client-detail">
    <header>${avatar(client)}<button type="button" class="button" data-action="edit-client" data-id="${esc(client.id)}">Editar cliente</button></header>
    <dl>
      <div><dt>Fontes da marca</dt><dd>${esc(client.fonts || noData)}</dd></div>
      <div><dt>Drive de criativos</dt><dd>${client.driveUrl ? `<a href="${esc(client.driveUrl)}" target="_blank" rel="noopener noreferrer">Abrir pasta de criativos ↗</a>` : noData}</dd></div>
      <div><dt>Informações do cliente</dt><dd>${esc(client.notes || noData)}</dd></div>
    </dl>
    <header><h3>Demandas</h3><button type="button" class="button primary" data-action="new-task" data-client="${esc(client.id)}">+ Nova demanda</button></header>
    ${tasks.length ? taskList(tasks, { withDate: true }) : '<p class="empty">Nenhuma demanda cadastrada.</p>'}
  </div>`);
}

function showClientForm(client) {
  openDialog(client ? 'Editar cliente' : 'Novo cliente', `<form class="form-grid" data-form="client" data-id="${esc(client?.id)}">
    ${field('Nome do cliente', 'name', { value: client?.name, attrs: 'required maxlength="140"', full: true })}
    ${field('Link do logo', 'logoUrl', { value: client?.logoUrl, type: 'url', attrs: 'maxlength="2400" placeholder="https://"', full: true })}
    ${notes('Fontes da marca', 'fonts', client?.fonts, 600)}
    ${field('Link do Drive de criativos', 'driveUrl', { value: client?.driveUrl, type: 'url', attrs: 'maxlength="2400" placeholder="https://"', full: true })}
    ${notes('Informações do cliente', 'notes', client?.notes, 3000)}
    ${formFooter()}
  </form>`);
}

function showTaskForm(task, clientId) {
  openDialog(task ? 'Editar tarefa' : clientId ? 'Nova demanda' : 'Nova tarefa', `<form class="form-grid" data-form="task" data-id="${esc(task?.id)}" data-client="${esc(clientId)}">
    ${field('Título', 'title', { value: task?.title, attrs: 'required maxlength="160"', full: true })}
    <label class="full">Cliente<select name="clientId" required><option value="">Selecione</option>${options(Object.fromEntries(data.clients.map(client => [client.id, client.name])), task?.clientId || clientId)}</select></label>
    ${field('Data', 'date', { value: task?.date || (tab() === 'pauta' ? selectedDay : todayKey()), type: 'date', attrs: 'required' })}
    ${field('Horário', 'time', { value: task?.time, type: 'time' })}
    ${field('Responsável', 'owner', { value: task?.owner, attrs: 'maxlength="120"' })}
    <label>Status<select name="status">${options(statuses, task?.status || 'a-fazer')}</select></label>
    ${notes('Descrição', 'description', task?.description, 4000)}
    ${formFooter(task?.id)}
  </form>`);
}

function showFinance(client) {
  const record = financeRecord(client.id);
  openDialog(client.name, `<form class="form-grid" data-form="finance" data-id="${esc(client.id)}" data-month="${financeMonth}">
    ${field('Data de entrada', 'entryDate', { value: client.entryDate, type: 'date' })}
    ${field('Receita do mês (R$)', 'amount', { value: record?.revenueCents == null ? '' : (record.revenueCents / 100).toFixed(2), type: 'number', attrs: 'min="0" max="999999999.99" step="0.01" inputmode="decimal"' })}
    <label>Pagamento<select name="paymentStatus">${options(paymentStatuses, record?.paymentStatus || '')}</select></label>
    <label>Nota fiscal<select name="invoiceStatus">${options(invoiceStatuses, record?.invoiceStatus || '')}</select></label>
    ${field('Número da nota fiscal', 'invoiceNumber', { value: record?.invoiceNumber, attrs: 'maxlength="80"' })}
    ${field('Link da nota fiscal', 'invoiceUrl', { value: record?.invoiceUrl, type: 'url', attrs: 'maxlength="2400" placeholder="https://"' })}
    ${record?.invoiceUrl ? `<a class="full" href="${esc(record.invoiceUrl)}" target="_blank" rel="noopener noreferrer">Abrir nota fiscal ↗</a>` : ''}
    ${notes('Observações financeiras', 'notes', record?.notes, 3000)}
    ${formFooter()}
  </form>`, displayMonth.format(monthDate(financeMonth)));
}

function shiftMonth(key, amount) {
  const date = monthDate(key);
  date.setUTCMonth(date.getUTCMonth() + amount);
  return monthKey(date);
}

document.addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (!button || !data) return;
  const { action, id, date, client, shift } = button.dataset;
  if (action === 'close') dialog.close();
  if (action === 'today') {
    selectedDay = todayKey();
    agendaMonth = selectedDay.slice(0, 7);
    renderAgenda();
  }
  if (action === 'select-day') {
    selectedDay = date;
    agendaMonth = date.slice(0, 7);
    renderAgenda();
    content.querySelector(`[data-date="${date}"]`)?.focus();
  }
  if (action === 'agenda-month') {
    agendaMonth = shiftMonth(agendaMonth, Number(shift));
    selectedDay = `${agendaMonth}-01`;
    renderAgenda();
    content.querySelector(`[data-action="agenda-month"][data-shift="${shift}"]`)?.focus();
  }
  if (action === 'finance-month') {
    financeMonth = shiftMonth(financeMonth, Number(shift));
    renderFinance();
    content.querySelector(`[data-action="finance-month"][data-shift="${shift}"]`)?.focus();
  }
  if (action === 'client') showClient(findClient(id));
  if (action === 'new-client') showClientForm();
  if (action === 'edit-client') showClientForm(findClient(id));
  if (action === 'finance') showFinance(findClient(id));
  if (action === 'new-task') showTaskForm(null, client);
  if (action === 'edit-task') {
    const task = taskIndex.get(id);
    showTaskForm(task, dialog.open && tab() === 'clientes' ? task.clientId : undefined);
  }
  if (action === 'ask-delete') {
    const task = taskIndex.get(id);
    openDialog('Excluir tarefa?', `<form class="form-grid" data-form="delete-task" data-id="${esc(id)}">
      <p class="full">A tarefa <strong>${esc(task.title)}</strong> será removida da pauta e das demandas do cliente.</p>
      <p class="form-error" role="alert" hidden></p><div class="form-actions">
        <button class="button" type="button" data-action="edit-task" data-id="${esc(id)}">Voltar</button>
        <button class="button danger" type="submit">Excluir tarefa</button>
      </div>
    </form>`);
  }
});

content.addEventListener('input', event => {
  if (event.target.id === 'client-search') {
    clientQuery = event.target.value;
    renderClientCards();
  }
});

content.addEventListener('change', event => {
  if (event.target.id === 'competencia' && /^\d{4}-(0[1-9]|1[0-2])$/.test(event.target.value)) {
    financeMonth = event.target.value;
    renderFinance();
    $('#competencia').focus();
  }
});

dialog.addEventListener('submit', async event => {
  const form = event.target;
  if (!form.dataset.form) return;
  event.preventDefault();
  const submit = form.querySelector('[type=submit]');
  if (submit.disabled) return;
  const alert = form.querySelector('[role=alert]');
  const fields = Object.fromEntries(new FormData(form));
  const { form: kind, id, client, month } = form.dataset;
  const target = {
    client: ['/clientes', id ? 'PATCH' : 'POST'],
    task: ['/tarefas', id ? 'PATCH' : 'POST'],
    'delete-task': ['/tarefas', 'DELETE'],
    finance: ['/financeiro', 'PATCH']
  }[kind];
  const path = apiRoot + target[0] + (id ? `/${encodeURIComponent(id)}` : '') + (month ? `/${month}` : '');
  if (kind === 'finance') {
    fields.revenueCents = fields.amount === '' ? null : Math.round(Number(fields.amount) * 100);
    delete fields.amount;
  }
  submit.disabled = true;
  alert.hidden = true;
  const authority = session;
  try {
    const records = await request(path, target[1], { ...fields, revision: data.revision });
    if (session !== authority) return;
    updateWorkspace(records);
    if (tab() === 'pauta' && kind === 'task') {
      selectedDay = fields.date;
      agendaMonth = fields.date.slice(0, 7);
    }
    render();
    if (form.isConnected) {
      if (kind === 'client') showClient(id ? findClient(id) : data.clients.at(-1));
      else if (client && tab() === 'clientes') showClient(findClient(client));
      else dialog.close();
    }
    toast(kind === 'delete-task' ? 'Tarefa excluída.' : 'Alterações salvas.');
  } catch (error) {
    if (session !== authority) return;
    if (error.status === 401 || error.code === 'MANAGEMENT_ACCESS_REQUIRED') handleAccessError(error);
    else {
      if (error.status === 409) {
        try {
          const records = await request(apiRoot);
          if (session !== authority || records.revision < data.revision) return;
          updateWorkspace(records);
          render();
        } catch (readError) {
          if (session === authority && (readError.status === 401 || readError.code === 'MANAGEMENT_ACCESS_REQUIRED')) handleAccessError(readError);
        }
      }
      alert.textContent = error.message;
      alert.hidden = false;
    }
  } finally {
    submit.disabled = false;
  }
});

window.addEventListener('hashchange', render);
if (location.pathname !== '/gestao') history.replaceState({}, '', '/gestao' + location.search + location.hash);
await start();
