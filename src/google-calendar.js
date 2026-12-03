import {isRevenueGoogleState,completeRevenueGoogleAuthorization} from './revenue-google.js';
import { createReadCache } from '../public/assets/read-cache.js';
import { mapLimited } from './limited-map.js';
import { gmailContent, gmailListParameters } from './gmail-message.js';
import { calendarEventPayload, normalizeCalendarEvent } from './calendar-event.js';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { get, now, run } from './db.js';
import {completeGoogleAdsAuthorization,isGoogleAdsState} from './google-ads.js';
import { AsyncLocalStorage } from 'node:async_hooks';

const detachedReads = new AsyncLocalStorage();
function readContext(companyId) {
  const context = detachedReads.getStore();
  if (context && (context.closed || context.companyId !== Number(companyId))) throw Object.assign(new Error('O contexto Google foi alterado.'), {statusCode:403});
  return context;
}

const calendarListScope = 'https://www.googleapis.com/auth/calendar.calendarlist.readonly';
const gmailModifyScope = 'https://www.googleapis.com/auth/gmail.modify';
const scopes = ['openid', 'email', 'profile', 'https://www.googleapis.com/auth/calendar.events', calendarListScope, gmailModifyScope];

function secretKey() {
  return createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY || process.env.SESSION_SECRET || 'atenva-local-integration-key').digest();
}

function encrypt(payload) {
  const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', secretKey(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), data.toString('base64url')].join('.');
}

function decrypt(value) {
  try { const [v, iv, tag, data] = String(value || '').split('.'); if (v !== 'v1') return {}; const decipher = createDecipheriv('aes-256-gcm', secretKey(), Buffer.from(iv, 'base64url')); decipher.setAuthTag(Buffer.from(tag, 'base64url')); return JSON.parse(Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8')); } catch { return {}; }
}

function config() {
  const publicUrl = String(process.env.PUBLIC_URL || 'https://atenva.com.br').trim().replace(/\/+$/, '');
  return {
    clientId: String(process.env.GOOGLE_CLIENT_ID || '').trim(),
    clientSecret: String(process.env.GOOGLE_CLIENT_SECRET || '').trim(),
    redirectUri: String(process.env.GOOGLE_REDIRECT_URI || '').trim() || `${publicUrl}/api/integrations/google/callback`
  };
}

function storageKey(companyId) { return `integration:google-calendar:${Number(companyId) || 1}`; }
function stored(companyId) {
  const context=readContext(companyId);
  return context ? structuredClone(context.value) : decrypt(get('SELECT value FROM settings WHERE key=?', [storageKey(companyId)])?.value);
}
function save(companyId, value) {
  const context=readContext(companyId);
  if(context){context.value=structuredClone(value);context.dirty=true;return;}
  run(`INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`, [storageKey(companyId), encrypt(value), now()]);
}

// Prepare/finalize run under the database queue. Only copied integration state
// is available while waiting on Google; no open SQLite handle escapes the queue.
export function prepareGoogleRead(companyId) {
  const source=get('SELECT value FROM settings WHERE key=?',[storageKey(companyId)])?.value||'';
  const value=decrypt(source);
  return {companyId:Number(companyId),source,value,initial:structuredClone(value),dirty:false,closed:false,refreshPromise:null};
}
export function executeGoogleRead(context, callback) { return detachedReads.run(context,callback); }
export function finishGoogleRead(context) {
  if(context.closed)throw Object.assign(new Error('Leitura Google já encerrada.'),{statusCode:409});
  context.closed=true;
  const source=get('SELECT value FROM settings WHERE key=?',[storageKey(context.companyId)])?.value||'';
  const current=decrypt(source);
  const identity=value=>JSON.stringify([value.refresh_token||value.access_token||'',value.connected_at||'',value.email||'',value.revoked_at||'']);
  if(identity(current)!==identity(context.initial))throw Object.assign(new Error('A conexão Google foi alterada. Atualize esta área.'),{statusCode:409});
  // A concurrent refresh wins; never overwrite a newer/disconnected connection.
  if(context.dirty && source===context.source){save(context.companyId,context.value);return true;}
  return false;
}

function signedState(payload) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', secretKey()).update(encoded).digest('base64url');
  return `${encoded}.${signature}`;
}

function readState(value) {
  const [encoded, signature] = String(value || '').split('.');
  const expected = createHmac('sha256', secretKey()).update(encoded || '').digest();
  const received = Buffer.from(signature || '', 'base64url');
  if (!encoded || received.length !== expected.length || !timingSafeEqual(received, expected)) throw Object.assign(new Error('Estado OAuth inválido.'), { statusCode: 400 });
  const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  if (payload.expires < Date.now()) throw Object.assign(new Error('A autorização expirou. Tente conectar novamente.'), { statusCode: 400 });
  return payload;
}

export function googleConnectionVersion(companyId){const value=stored(companyId);return createHash('sha256').update(JSON.stringify([value.refresh_token||value.access_token||'',value.email||'',value.connected_at||'',value.scope||'',value.revoked_at||''])).digest('hex');}
export function googleStatus(companyId) {
  const cfg = config(); const value = stored(companyId);
  const grantedScopes = String(value.scope || '').split(/\s+/).filter(Boolean);
  const authorizationRevoked = Boolean(value.revoked_at);
  const missingCalendarScope = Boolean(value.refresh_token && !grantedScopes.includes(calendarListScope));
  const gmailConnected=grantedScopes.includes(gmailModifyScope);
  return { configured: Boolean(cfg.clientId && cfg.clientSecret), connected: !authorizationRevoked && Boolean(value.refresh_token || (value.access_token && value.expires_at > Date.now())), gmail_connected:gmailConnected, gmail_needs_reconnect:!authorizationRevoked&&!gmailConnected, email: value.email || null, connected_at: value.connected_at || null, last_synced_at: value.last_synced_at || null, sync_error: value.sync_error || null, imported_events: Number(value.imported_events || 0), calendar_count: Number(value.calendar_count || 0), needs_reconnect: authorizationRevoked || missingCalendarScope };
}

export function googleAuthorizationUrl(user, redirectUriOverride = '') {
  const cfg = config();
  if (!cfg.clientId || !cfg.clientSecret) throw Object.assign(new Error('A integração Google ainda não foi configurada pelo administrador.'), { statusCode: 503 });
  const redirectUri = String(redirectUriOverride || cfg.redirectUri).trim();
  const state = signedState({ userId: user.id, companyId: user.companyId, redirectUri, expires: Date.now() + 10 * 60_000, nonce: randomBytes(10).toString('hex') });
  const params = new URLSearchParams({ client_id: cfg.clientId, redirect_uri: redirectUri, response_type: 'code', scope: scopes.join(' '), access_type: 'offline', include_granted_scopes: 'true', prompt: 'select_account consent', state });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

export async function completeGoogleAuthorization({ code, state, user }) {
  if(isRevenueGoogleState(state))return completeRevenueGoogleAuthorization({code,state,user});
  if(isGoogleAdsState(state))return completeGoogleAdsAuthorization({code,state,user});
  const parsed = readState(state);
  if (Number(parsed.userId) !== Number(user.id) || Number(parsed.companyId) !== Number(user.companyId)) throw Object.assign(new Error('Esta autorização pertence a outro perfil.'), { statusCode: 403 });
  const cfg = config();
  const redirectUri = String(parsed.redirectUri || cfg.redirectUri).trim();
  const response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code, client_id: cfg.clientId, client_secret: cfg.clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code' }) });
  const token = await response.json(); if (!response.ok) throw Object.assign(new Error(token.error_description || 'O Google recusou a autorização.'), { statusCode: 400 });
  const current = stored(user.companyId); const next = { ...current, ...token, scope: token.scope || scopes.join(' '), refresh_token: token.refresh_token || current.refresh_token, expires_at: Date.now() + Number(token.expires_in || 3600) * 1000, connected_at: now(), revoked_at: null, sync_error: null };
  if (token.id_token) { try { next.email = JSON.parse(Buffer.from(token.id_token.split('.')[1], 'base64url').toString('utf8')).email || null; } catch {} }
  save(user.companyId, next);
  let initialSync;
  try { initialSync = await syncGoogleCalendar(user.companyId, user.id); }
  catch (error) {
    save(user.companyId, { ...stored(user.companyId), sync_error: error.message, last_sync_attempt_at: now() });
    initialSync = { synced: false, imported: 0, warning: error.message };
  }
  return { ...googleStatus(user.companyId), initial_sync: initialSync };
}

async function accessToken(companyId) {
  const current=stored(companyId);
  if(current.access_token && current.expires_at>Date.now()+60_000)return current.access_token;
  const context=readContext(companyId);
  if(context){
    context.refreshPromise ||= refreshAccessToken(companyId).finally(()=>{context.refreshPromise=null;});
    return context.refreshPromise;
  }
  return refreshAccessToken(companyId);
}

async function refreshAccessToken(companyId) {
  const current = stored(companyId); if (current.access_token && current.expires_at > Date.now() + 60_000) return current.access_token;
  if (!current.refresh_token) throw Object.assign(new Error('Conecte a Agenda Google primeiro.'), { statusCode: 401 });
  const cfg = config(); const response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', signal:AbortSignal.timeout(15000), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, refresh_token: current.refresh_token, grant_type: 'refresh_token' }) });
  const token = await response.json().catch(() => ({}));
  if (!response.ok || typeof token?.access_token !== 'string' || !token.access_token) {
    if (response.status !== 400 || token?.error !== 'invalid_grant') {
      throw Object.assign(new Error('Não foi possível renovar a conexão com o Google. Tente novamente.'), { statusCode: 503 });
    }
    const message = 'A autorização do Google expirou ou foi revogada. Reconecte a conta para continuar sincronizando.';
    save(companyId, { ...current, access_token: null, expires_at: 0, revoked_at: now(), sync_error: message, last_sync_attempt_at: now() });
    throw Object.assign(new Error(message), { statusCode: 401, needsReconnect: true });
  }
  const next = { ...current, ...token, refresh_token: current.refresh_token, expires_at: Date.now() + Number(token.expires_in || 3600) * 1000, revoked_at: null, sync_error: null }; save(companyId, next); return next.access_token;
}

async function googleGet(companyId, path, params = {}) {
  const token = await accessToken(companyId);
  const query = new URLSearchParams(params);
  const response = await fetch(`https://www.googleapis.com/calendar/v3${path}?${query}`, { signal:AbortSignal.timeout(15000), headers: { Authorization: `Bearer ${token}` } });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const denied = response.status === 401 || response.status === 403;
    if (denied) save(companyId, { ...stored(companyId), access_token: null, expires_at: 0, revoked_at: now(), sync_error: 'A autorização do Google expirou ou foi revogada. Reconecte a conta para continuar sincronizando.', last_sync_attempt_at: now() });
    throw Object.assign(new Error(denied ? 'Reconecte o Google para liberar a leitura de todas as agendas.' : (payload.error?.message || 'Não foi possível carregar a agenda.')), { statusCode: denied ? 401 : 400, needsReconnect: denied });
  }
  return payload;
}

async function gmailRequest(companyId,path,options={}){
  const token=await accessToken(companyId);const response=await fetch(`https://gmail.googleapis.com/gmail/v1/users/me${path}`,{...options,signal:AbortSignal.timeout(15000),headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json',...(options.headers||{})}});
  const payload = await response.json().catch(() => ({}));
  if (response.ok) return payload;
  const unauthorized = response.status === 401 || response.status === 403;
  if (response.status === 401) {
    save(companyId, { ...stored(companyId), access_token: null, expires_at: 0, revoked_at: now() });
    gmailListCache.invalidatePrefix(`${companyId}:`);
    gmailMetadataCache.invalidatePrefix(`${companyId}:`);
  }
  throw Object.assign(new Error(payload.error?.message || 'Não foi possível acessar a caixa de e-mail.'), {
    providerStatus: response.status, statusCode: unauthorized ? 401 : 400, needsReconnect: unauthorized
  });
}

function gmailHeaders(payload){return Object.fromEntries((payload?.headers||[]).map(item=>[String(item.name||'').toLowerCase(),String(item.value||'')]));}
function normalizedGmailMessage(message){const headers=gmailHeaders(message.payload);const content=gmailContent(message.payload);return{id:message.id,thread_id:message.threadId,from:headers.from||'',to:headers.to||'',subject:headers.subject||'(sem assunto)',date:headers.date||null,message_id:headers['message-id']||null,reply_to:headers['reply-to']||headers.from||'',snippet:message.snippet||'',body:content.text,html_body:content.html,unread:(message.labelIds||[]).includes('UNREAD'),labels:message.labelIds||[],received_at:message.internalDate?new Date(Number(message.internalDate)).toISOString():null};}

const gmailListCache=createReadCache({ttl:20000,maxEntries:64}),gmailMetadataCache=createReadCache({ttl:90000,maxEntries:600});
function gmailReadPrefix(companyId){const value=stored(companyId);return `${companyId}:${createHash('sha256').update(JSON.stringify([value.refresh_token||value.access_token,value.email,value.connected_at,value.scope,value.revoked_at])).digest('hex')}:`;}
const gmailMetadataParameters = new URLSearchParams({
  format: 'metadata',
  fields: 'id,threadId,labelIds,snippet,internalDate,payload(headers)'
});
for (const name of ['From', 'To', 'Subject', 'Date', 'Message-ID', 'Reply-To']) {
  gmailMetadataParameters.append('metadataHeaders', name);
}

export async function gmailInbox(companyId,options={}){
  const status=googleStatus(companyId);if(!status.connected||!status.gmail_connected)throw Object.assign(new Error('Reconecte o Google para liberar a caixa de e-mail.'),{statusCode:401,needsReconnect:true});
  const params = gmailListParameters(options);
  const prefix = gmailReadPrefix(companyId);
  const key = prefix + params.toString();
  const force = options.force === true;
  params.set('fields', 'messages/id,nextPageToken,resultSizeEstimate');
  return gmailListCache.load(key, async () => {
    const list = await gmailRequest(companyId, `/messages?${params}`);
    const results = await mapLimited(list.messages || [], 6, async ({ id }) => {
      try {
        return await gmailMetadataCache.load(prefix + id, async () => {
          const message = await gmailRequest(companyId, `/messages/${encodeURIComponent(id)}?${gmailMetadataParameters}`);
          return normalizedGmailMessage(message);
        }, { force });
      } catch (error) {
        // Gmail can remove a message after listing its ID, e.g. on another device.
        if (error.providerStatus === 404) return null;
        throw error;
      }
    });
    const messages = results.filter(Boolean);
    return { messages, result_size: Number(list.resultSizeEstimate || messages.length), email: status.email, next_page_token: list.nextPageToken || null };
  }, { force });
}
export async function gmailMessage(companyId,id){const message=await gmailRequest(companyId,`/messages/${encodeURIComponent(String(id))}?format=full`);return normalizedGmailMessage(message);}
export async function markGmailRead(companyId,id){await gmailRequest(companyId,`/messages/${encodeURIComponent(String(id))}/modify`,{method:'POST',body:JSON.stringify({removeLabelIds:['UNREAD']})});gmailListCache.invalidatePrefix(`${companyId}:`);gmailMetadataCache.clear(gmailReadPrefix(companyId)+id);return{read:true};}
function gmailDraftPayload({to,subject,body,thread_id='',in_reply_to=''},draft=false){
  const clean=value=>String(value||'').replace(/[\r\n]+/g,' ').trim();const recipient=clean(to);if((!draft||recipient)&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.match(/<([^>]+)>/)?.[1]||recipient))throw Object.assign(new Error('Informe um destinatário válido.'),{statusCode:400});
  const headers=[`To: ${recipient}`,`Subject: =?UTF-8?B?${Buffer.from(clean(subject).slice(0,200),'utf8').toString('base64')}?=`,'MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8'];if(in_reply_to){headers.push(`In-Reply-To: ${clean(in_reply_to)}`);headers.push(`References: ${clean(in_reply_to)}`);}const raw=Buffer.from(`${headers.join('\r\n')}\r\n\r\n${String(body||'').slice(0,50000)}`,'utf8').toString('base64url');
  return {raw,...(thread_id?{threadId:String(thread_id)}:{})};
}
export async function sendGmailMessage(companyId,data){const sent=await gmailRequest(companyId,'/messages/send',{method:'POST',body:JSON.stringify(gmailDraftPayload(data))});gmailListCache.invalidatePrefix(`${companyId}:`);if(typeof sent.id!=='string'||!sent.id.trim())throw Object.assign(new Error('O serviço de e-mail não confirmou o envio. Confira sua caixa de enviados antes de tentar novamente.'),{statusCode:502,code:'EMAIL_SEND_UNCONFIRMED'});return{id:sent.id,thread_id:sent.threadId,sent:true};}
export async function saveGmailDraft(companyId,data){const draft=await gmailRequest(companyId,'/drafts',{method:'POST',body:JSON.stringify({message:gmailDraftPayload(data,true)})});gmailListCache.invalidatePrefix(`${companyId}:`);if(typeof draft.id!=='string'||!draft.id.trim())throw Object.assign(new Error('O serviço de e-mail não confirmou o rascunho.'),{statusCode:502,code:'EMAIL_DRAFT_UNCONFIRMED'});return{id:draft.id,message_id:draft.message?.id,draft:true,sent:false};}

export async function googleCalendars(companyId) {
  const items = []; let pageToken = '';
  do {
    const payload = await googleGet(companyId, '/users/me/calendarList', {
      maxResults: '250', minAccessRole: 'reader',
      fields: 'nextPageToken,items(id,summary,summaryOverride,primary,selected,deleted,hidden,accessRole,backgroundColor,foregroundColor,timeZone)',
      ...(pageToken ? { pageToken } : {})
    });
    items.push(...(payload.items || [])); pageToken = payload.nextPageToken || '';
  } while (pageToken);
  return items.filter(item => !item.deleted && !item.hidden).map(item => ({ id: item.id, name: item.summaryOverride || item.summary || 'Agenda sem nome', primary: Boolean(item.primary), selected: item.selected !== false || Boolean(item.primary), access_role: item.accessRole || 'reader', color: item.backgroundColor || '#4285f4', foreground: item.foregroundColor || '#ffffff', time_zone: item.timeZone || null }));
}

export async function googleCalendarView(companyId, start, end) {
  const timeMin = new Date(`${start}T00:00:00-03:00`).toISOString();
  const timeMax = new Date(`${end}T23:59:59-03:00`).toISOString();
  const agenda = googleCalendars(companyId).then(async calendars => {
    const groups = await mapLimited(calendars.filter(item => item.selected), 6, async calendar => {
      const items = [];
      let pageToken = '';
      do {
        const payload = await googleGet(companyId, `/calendars/${encodeURIComponent(calendar.id)}/events`, {
          timeMin, timeMax, singleEvents: 'true', orderBy: 'startTime', maxResults: '2500',
          fields: 'nextPageToken,items(id,status,summary,description,location,start(date,dateTime),end(date,dateTime),colorId,htmlLink,recurringEventId)',
          ...(pageToken ? { pageToken } : {})
        });
        for (const item of payload.items || []) {
          if (item.status !== 'cancelled') items.push(item);
        }
        pageToken = payload.nextPageToken || '';
      } while (pageToken);
      return { calendar, items };
    });
    return { calendars, groups };
  });
  // Fetch colors independently of the event pages. Wait for both branches
  // before releasing the detached integration state used by the reads.
  const [agendaResult, paletteResult] = await Promise.allSettled([agenda, googleGet(companyId, '/colors')]);
  if (agendaResult.status === 'rejected') throw agendaResult.reason;
  if (paletteResult.status === 'rejected') throw paletteResult.reason;
  const { calendars, groups } = agendaResult.value;
  const palette = paletteResult.value;
  const events = groups.flatMap(({ calendar, items }) => items.map(item => normalizeCalendarEvent(item, calendar, palette)));
  events.sort((left, right) => String(left.due_at).localeCompare(String(right.due_at)));
  return { events, calendars, colors: palette.event || {} };
}

export async function googleCalendarEvents(companyId,start,end){return (await googleCalendarView(companyId,start,end)).events;}

export async function googleCalendarEditor(companyId) {
  const [calendars,palette]=await Promise.all([googleCalendars(companyId),googleGet(companyId,'/colors')]);
  return {calendars,colors:palette.event||{}};
}
export async function saveGoogleCalendarEvent(companyId,input,eventId='') {
  const payload=calendarEventPayload(input);
  const [calendars,palette]=await Promise.all([googleCalendars(companyId),googleGet(companyId,'/colors')]);
  const calendar=calendars.find(c=>c.id===String(input.calendar_id)||(input.calendar_id==='primary'&&c.primary));
  if(!calendar||!['owner','writer'].includes(calendar.access_role))throw Object.assign(new Error('Você não tem permissão para editar esta agenda.'),{statusCode:403});
  if(eventId && (String(eventId).length>1024||/[\x00-\x1f]/.test(eventId)))throw Object.assign(new Error('Evento inválido.'),{statusCode:400});
  const path=`/calendars/${encodeURIComponent(calendar.id)}/events${eventId?'/'+encodeURIComponent(eventId):''}`;
  const item=await calendarRequest(companyId,path,{method:eventId?'PATCH':'POST',body:JSON.stringify(payload)});
  return normalizeCalendarEvent(item,calendar,palette);
}

function calendarWindow() {
  const start = new Date(); const end = new Date();
  start.setDate(start.getDate() - 30); end.setDate(end.getDate() + 90);
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

export async function syncGoogleCalendar(companyId, userId, range = calendarWindow()) {
  const {calendars:availableCalendars,events} = await googleCalendarView(companyId, range.start, range.end);
  let imported = 0; let updated = 0;
  for (const event of events) {
    const existing = get("SELECT id FROM tasks WHERE company_id=? AND google_event_id=? AND COALESCE(google_calendar_id,'primary')=?", [companyId, event.google_event_id, event.google_calendar_id]);
    if (existing) {
      run(`UPDATE tasks SET title=?,description=?,due_at=?,type=?,assigned_to=COALESCE(assigned_to,?) WHERE id=?`, [event.title,event.description,event.due_at,event.type,userId||null,existing.id]);
      updated += 1;
    } else {
      run(`INSERT INTO tasks (company_id,assigned_to,title,description,due_at,type,priority,status,created_by,google_event_id,google_calendar_id)
        VALUES (?,?,?,?,?,?,?,'pending','system',?,?)`, [companyId,userId||null,event.title,event.description,event.due_at,event.type,event.priority,event.google_event_id,event.google_calendar_id]);
      imported += 1;
    }
  }
  const current = stored(companyId);
  save(companyId, { ...current, last_synced_at: now(), last_sync_attempt_at: now(), sync_error: null, imported_events: events.length, calendar_count: availableCalendars.length });
  return { synced: true, imported, updated, events: events.length, calendars: availableCalendars.length, range };
}

async function calendarRequest(companyId, path, options = {}) {
  const token = await accessToken(companyId);
  const response = await fetch(`https://www.googleapis.com/calendar/v3${path}`, {
    ...options,
    signal:options.signal||AbortSignal.timeout(15000),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  if (response.status === 204) return null;
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(payload.error?.message || 'Não foi possível sincronizar a tarefa com o Google Agenda.'), { statusCode: 400,upstreamStatus:response.status });
  return payload;
}

function taskEvent(task) {
  const start = task.due_at ? new Date(task.due_at) : new Date(Date.now() + 3_600_000);
  const end = new Date(start.getTime() + (task.type === 'meeting' ? 60 : 30) * 60_000);
  return { summary: task.title, description: task.description || 'Criado pelo Atenva', start: { dateTime: start.toISOString(), timeZone: 'America/Sao_Paulo' }, end: { dateTime: end.toISOString(), timeZone: 'America/Sao_Paulo' } };
}

export async function createGoogleTaskEvent(companyId, task, {eventId=null}={}) {
  if (!googleStatus(companyId).connected || !task.due_at) return null;
  const payload={...taskEvent(task),...(eventId?{id:eventId}:{})};
  try{return await calendarRequest(companyId, '/calendars/primary/events', { method: 'POST', body: JSON.stringify(payload) });}catch(error){if(eventId&&error.upstreamStatus===409)return calendarRequest(companyId,`/calendars/primary/events/${encodeURIComponent(eventId)}`);throw error;}
}

export async function updateGoogleTaskEvent(companyId, task) {
  if (!task.google_event_id || !googleStatus(companyId).connected) return null;
  const calendarId = task.google_calendar_id || 'primary';
  return calendarRequest(companyId, `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(task.google_event_id)}`, { method: 'PATCH', body: JSON.stringify(taskEvent(task)) });
}

export async function deleteGoogleTaskEvent(companyId, eventId, calendarId = 'primary') {
  if (!eventId || !googleStatus(companyId).connected) return null;
  return calendarRequest(companyId, `/calendars/${encodeURIComponent(calendarId || 'primary')}/events/${encodeURIComponent(eventId)}`, { method: 'DELETE' });
}

export function disconnectGoogle(companyId) { run('DELETE FROM settings WHERE key=?', [storageKey(companyId)]); return { disconnected: true }; }


