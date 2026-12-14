import { randomUUID } from 'node:crypto';
import { get, run, transaction } from './db.js';
import { managementAccessError } from './auth.js';

const storageKey = 'atenva-gestao:workspace:v1';
const originalClients = [
  ['catedral', 'Catedral'],
  ['gostinho-mineiro', 'Gostinho Mineiro'],
  ['cobel', 'Cobel'],
  ['vilas-boas-advogados-associados', 'Vilas Boas Advogados Associados'],
  ['olimpo', 'Olimpo']
];
const taskStatuses = ['a-fazer', 'em-andamento', 'concluida'];
const invoiceStatuses = ['', 'pendente', 'emitida', 'dispensada'];
const paymentStatuses = ['', 'a-receber', 'recebido'];

function fail(message, statusCode = 400) {
  throw Object.assign(new Error(message), { statusCode });
}

function text(value, limit, label, { required = false } = {}) {
  if (value == null) value = '';
  if (typeof value !== 'string') fail(`Informe ${label} em texto.`);
  const clean = value.trim();
  if (required && !clean) fail(`Informe ${label}.`);
  if (clean.length > limit) fail(`Use até ${limit} caracteres para ${label}.`);
  return clean;
}

function url(value, label) {
  const clean = text(value, 2400, label);
  if (!clean) return '';
  let parsed;
  try { parsed = new URL(clean); } catch { fail(`Informe um endereço HTTPS válido para ${label}.`); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) fail(`Informe um endereço HTTPS válido para ${label}.`);
  return parsed.href;
}

function date(value, label, required = false) {
  const clean = text(value, 10, label, { required });
  if (!clean) return '';
  const parsed = new Date(`${clean}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean) || !Number.isFinite(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== clean) fail(`Informe uma data válida para ${label}.`);
  return clean;
}

function choice(value, options, label) {
  if (!options.includes(value)) fail(`Selecione uma opção válida para ${label}.`);
  return value;
}

function initialWorkspace() {
  return {
    revision: 0,
    clients: originalClients.map(([id, name]) => ({ id, name, logoUrl: '', fonts: '', driveUrl: '', notes: '', entryDate: '' })),
    tasks: [],
    finance: []
  };
}

function loadWorkspace() {
  const row = get('SELECT value FROM settings WHERE key=?', [storageKey]);
  return row ? JSON.parse(row.value) : initialWorkspace();
}

function requireClient(workspace, id) {
  const client = workspace.clients.find(item => item.id === id);
  if (!client) fail('Cliente não encontrado.', 404);
  return client;
}

function clientFields(workspace, body, existing) {
  const name = text(body.name, 140, 'o nome do cliente', { required: true });
  if (workspace.clients.some(client => client.id !== existing?.id && client.name.localeCompare(name, 'pt-BR', { sensitivity: 'base' }) === 0)) {
    fail('Já existe um cliente com este nome.', 409);
  }
  return {
    id: existing?.id || randomUUID(),
    name,
    logoUrl: url(body.logoUrl, 'o logo'),
    fonts: text(body.fonts, 600, 'as fontes da marca'),
    driveUrl: url(body.driveUrl, 'o Drive de criativos'),
    notes: text(body.notes, 3000, 'as informações do cliente'),
    entryDate: existing?.entryDate || ''
  };
}

function taskFields(workspace, body, existing) {
  const time = text(body.time, 5, 'o horário');
  if (time && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) fail('Informe um horário válido.');
  return {
    id: existing?.id || randomUUID(),
    clientId: requireClient(workspace, body.clientId).id,
    title: text(body.title, 160, 'o título da tarefa', { required: true }),
    date: date(body.date, 'a tarefa', true),
    time,
    owner: text(body.owner, 120, 'o responsável'),
    status: choice(body.status, taskStatuses, 'o status da tarefa'),
    description: text(body.description, 4000, 'a descrição da tarefa')
  };
}

function financeFields(body, clientId, month) {
  const revenueCents = body.revenueCents ?? null;
  if (revenueCents !== null && (!Number.isSafeInteger(revenueCents) || revenueCents < 0 || revenueCents > 99999999999)) {
    fail('Informe um valor válido para a receita.');
  }
  return {
    clientId, month, revenueCents,
    paymentStatus: choice(body.paymentStatus, paymentStatuses, 'o status do pagamento'),
    invoiceStatus: choice(body.invoiceStatus, invoiceStatuses, 'o status da nota fiscal'),
    invoiceNumber: text(body.invoiceNumber, 80, 'o número da nota fiscal'),
    invoiceUrl: url(body.invoiceUrl, 'a nota fiscal'),
    notes: text(body.notes, 3000, 'as observações financeiras')
  };
}

export function isManagementApi(path) {
  return path === '/api/gestao' || path.startsWith('/api/gestao/');
}

export function managementWorkspaceApi(method, path, body, auth) {
  if (!auth?.user?.isOnboardingManager) {
    throw Object.assign(new Error(managementAccessError.error), { statusCode: 403, code: managementAccessError.code });
  }
  if (method === 'GET' && path === '/api/gestao') return loadWorkspace();
  const clientEdit = method === 'PATCH' && path.match(/^\/api\/gestao\/clientes\/([a-z0-9-]+)$/);
  const taskEdit = ['PATCH', 'DELETE'].includes(method) && path.match(/^\/api\/gestao\/tarefas\/([a-z0-9-]+)$/);
  const financeEdit = method === 'PATCH' && path.match(/^\/api\/gestao\/financeiro\/([a-z0-9-]+)\/(\d{4}-(?:0[1-9]|1[0-2]))$/);
  const createClient = method === 'POST' && path === '/api/gestao/clientes';
  const createTask = method === 'POST' && path === '/api/gestao/tarefas';
  if (!clientEdit && !taskEdit && !financeEdit && !createClient && !createTask) fail('Operação não encontrada.', 404);
  if (!body || typeof body !== 'object' || Array.isArray(body) || !Number.isSafeInteger(body.revision)) fail('Atualize o painel e tente novamente.');

  return transaction(() => {
    const workspace = loadWorkspace();
    if (workspace.revision !== body.revision) fail('O painel foi atualizado em outra sessão. Revise os dados e salve novamente.', 409);
    if (clientEdit) {
      const client = requireClient(workspace, clientEdit[1]);
      Object.assign(client, clientFields(workspace, body, client));
    } else if (createClient) {
      workspace.clients.push(clientFields(workspace, body));
    } else if (createTask) {
      workspace.tasks.push(taskFields(workspace, body));
    } else if (taskEdit) {
      const index = workspace.tasks.findIndex(task => task.id === taskEdit[1]);
      if (index === -1) fail('Tarefa não encontrada.', 404);
      if (method === 'DELETE') workspace.tasks.splice(index, 1);
      else workspace.tasks[index] = taskFields(workspace, body, workspace.tasks[index]);
    } else if (financeEdit) {
      const [, id, month] = financeEdit;
      const client = requireClient(workspace, id);
      client.entryDate = date(body.entryDate, 'a entrada do cliente');
      const record = financeFields(body, id, month);
      const index = workspace.finance.findIndex(item => item.clientId === id && item.month === month);
      if (index === -1) workspace.finance.push(record);
      else workspace.finance[index] = record;
    }
    workspace.revision += 1;
    run(`INSERT INTO settings (key,value,updated_at) VALUES (?,?,?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`,
    [storageKey, JSON.stringify(workspace), new Date().toISOString()]);
    return workspace;
  });
}
