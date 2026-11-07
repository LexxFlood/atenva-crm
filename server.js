import './src/env.js';
import {instagramChallenge,verifyInstagramSignature} from './src/instagram.js';
import { createServer } from 'node:http';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { processScheduledMessages, routeApi } from './src/api.js';
import { seed } from './src/seed.js';
import { verifyChallenge, verifySignature, whatsappDeliveryStatus } from './src/whatsapp.js';
import { authenticate, clearCookie, ensureAdminCredentials, login, logout, promoteConfiguredMasters, refreshCookie } from './src/auth.js';
import { completeMetaAuthorization, metaIsConfigured, metaOauthStatus, verifyMetaLeadChallenge, verifyMetaLeadSignature } from './src/integrations.js';
import { recalculateQualifications } from './src/qualification.js';
import { db, databasePath, get, reloadDatabaseFromSnapshot } from './src/db.js';
import { persistDatabaseSnapshot, withSynchronizedDatabase } from './src/remote-snapshot.js';
import { completeGoogleAuthorization } from './src/google-calendar.js';
import { agentModelStatus } from './src/agent.js';
import {syncConnectedGoogleAds} from './src/google-ads.js';
import { runWithRequestContext } from './src/request-context.js';
import { createStaticAssetHandler } from './src/static-assets.js';
import { managedWhatsAppChallenge } from './src/whatsapp-verification.js';
import { verifyYCloudSignature, ycloudConfigured, ycloudStatus } from './src/ycloud.js';

export const config = { maxDuration:120 };

const root = dirname(fileURLToPath(import.meta.url));
const publicDir = join(root, 'public');
const port = Number(process.env.PORT || 3210);
seed();
ensureAdminCredentials();
recalculateQualifications();

const rateBuckets = new Map();
const unsafeMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
let nextRateBucketCleanup = 0;

function securityHeaders(contentType = '') {
  const headers = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(self), geolocation=(), payment=()',
    // O Embedded Signup da Meta abre um popup e devolve os dados por postMessage.
    // `same-origin` isolava o popup e a CSP impedia o SDK oficial de carregar.
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    'Content-Security-Policy': "default-src 'self'; script-src 'self' https://connect.facebook.net; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self' https://graph.facebook.com https://www.facebook.com; frame-src 'self' https://www.facebook.com https://web.facebook.com; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
  };
  if (process.env.NODE_ENV === 'production') headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  if (contentType) headers['Content-Type'] = contentType;
  return headers;
}

function clientIp(request) {
  if (process.env.TRUST_PROXY === 'true') return String(request.headers['x-forwarded-for'] || '').split(',')[0].trim() || request.socket.remoteAddress || '';
  return request.socket.remoteAddress || '';
}

function allowRate(key, limit, windowMs) {
  const timestamp = Date.now();
  if (timestamp >= nextRateBucketCleanup) {
    for (const [bucketKey, value] of rateBuckets) if (timestamp >= value.resetAt) rateBuckets.delete(bucketKey);
    nextRateBucketCleanup = timestamp + 60_000;
  }
  const bucket = rateBuckets.get(key);
  if (!bucket || timestamp >= bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: timestamp + windowMs });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= limit;
}

function sameOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === request.headers.host; }
  catch { return false; }
}

function sendJson(response, status, payload, additionalHeaders = {}) {
  response.writeHead(status, { ...securityHeaders('application/json; charset=utf-8'), 'Cache-Control': 'no-store', ...additionalHeaders });
  response.end(JSON.stringify(payload));
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on('data', chunk => {
      size += chunk.length;
      if (size > 3_000_000) {
        reject(Object.assign(new Error('Corpo da requisição demasiado grande'), { statusCode: 413 }));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => resolve(Buffer.concat(chunks)));
    request.on('error', reject);
  });
}

const serveStatic = createStaticAssetHandler(publicDir, securityHeaders);

async function handleRequest(request, response) {
  const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
  const ip = clientIp(request);
  try {
    if (!allowRate(`global:${ip}`, 240, 60_000)) return sendJson(response, 429, { error: 'Muitas solicitações. Aguarde um minuto.' }, { 'Retry-After': '60' });

    if (request.method === 'GET' && url.pathname === '/api/webhooks/whatsapp') {
      const query = Object.fromEntries(url.searchParams);
      const challenge = verifyChallenge(query);
      if (challenge === null) return sendJson(response, 403, { error: 'Token de verificação inválido' });
      response.writeHead(200, securityHeaders('text/plain; charset=utf-8'));
      return response.end(challenge);
    }
    if (request.method === 'GET' && url.pathname === '/api/webhooks/meta-leads') {
      const challenge=verifyMetaLeadChallenge(Object.fromEntries(url.searchParams));
      if(challenge===null)return sendJson(response,403,{error:'Token de verificação inválido'});
      response.writeHead(200,securityHeaders('text/plain; charset=utf-8'));
      return response.end(challenge);
    }

    if (url.pathname.startsWith('/api/')) {
      const rawBody = ['POST', 'PUT', 'PATCH'].includes(request.method) ? await readBody(request) : Buffer.alloc(0);
      if(url.pathname==='/api/webhooks/instagram'&&request.method==='POST'&&!verifyInstagramSignature(rawBody,request.headers['x-hub-signature-256']))return sendJson(response,401,{error:'Assinatura do Instagram inválida.'});
      const ycloudWebhook=url.pathname==='/api/webhooks/ycloud'||/^\/api\/webhooks\/ycloud\/[A-Za-z0-9_-]{32,100}$/.test(url.pathname);
      if (ycloudWebhook && request.method === 'POST') {
        const receiverId=url.pathname.startsWith('/api/webhooks/ycloud/')?url.pathname.slice('/api/webhooks/ycloud/'.length):'';
        if (!verifyYCloudSignature(rawBody, request.headers['ycloud-signature'],Date.now(),receiverId)) return sendJson(response,401,{error:'Assinatura do webhook inválida ou expirada.'});
        request.rawBody = rawBody;
      }
      if (url.pathname === '/api/webhooks/whatsapp' && request.method === 'POST' && !verifySignature(rawBody, request.headers['x-hub-signature-256'])) {
        return sendJson(response, 401, { error: 'Assinatura do webhook inválida' });
      }
      if (url.pathname === '/api/webhooks/meta-leads' && request.method === 'POST' && !verifyMetaLeadSignature(rawBody,request.headers['x-hub-signature-256'])) {
        return sendJson(response,401,{error:'Assinatura do webhook de leads inválida'});
      }
      let body = {};
      if (rawBody.length) {
        try { body = JSON.parse(rawBody.toString('utf8')); }
        catch { throw Object.assign(new Error('JSON inválido'), { statusCode: 400 }); }
      }

      if (url.pathname === '/api/auth/login' && request.method === 'POST') {
        if (!allowRate(`login:${ip}`, 8, 15 * 60_000)) return sendJson(response, 429, { error: 'Muitas tentativas. Tente novamente em 15 minutos.' }, { 'Retry-After': '900' });
        const result = login({ email: body.email, password: body.password, companySlug: body.company_slug, ip, userAgent: request.headers['user-agent'] });
        if (!result || result.locked || result.tenantDenied) {
          const status = result?.locked ? 423 : result?.tenantDenied ? 403 : 401;
          const error = result?.locked ? 'Conta temporariamente bloqueada. Aguarde 15 minutos.' : result?.tenantDenied ? 'Este acesso não pertence a esta empresa.' : 'E-mail ou senha incorretos.';
          return sendJson(response, status, { error });
        }
        await persistDatabaseSnapshot(databasePath, db);
        return sendJson(response, 200, { user: result.user, csrfToken: result.csrfToken }, { 'Set-Cookie': result.cookie });
      }

      if(url.pathname==='/api/public/register'&&request.method==='POST'){
        if(!sameOrigin(request))return sendJson(response,403,{error:'Origem da solicitação recusada.'});
        if(!allowRate(`register:${ip}`,4,60*60_000))return sendJson(response,429,{error:'Muitas contas criadas. Aguarde uma hora.'},{'Retry-After':'3600'});
      }

      if (url.pathname === '/api/cron/google-ads' && request.method === 'GET') {
        const secret=String(process.env.CRON_SECRET||'');
        if(!secret||request.headers.authorization!==`Bearer ${secret}`)return sendJson(response,401,{error:'Executor não autorizado.'});
        const result=await syncConnectedGoogleAds();
        await persistDatabaseSnapshot(databasePath,db);
        return sendJson(response,200,result);
      }
      if (url.pathname === '/api/cron/scheduled-messages' && request.method === 'GET') {
        const secret=String(process.env.CRON_SECRET||'');
        if(!secret)return sendJson(response,503,{error:'Executor de agendamentos não configurado.'});
        if(request.headers.authorization!==`Bearer ${secret}`)return sendJson(response,401,{error:'Executor não autorizado.'});
        const result=await processScheduledMessages();
        await persistDatabaseSnapshot(databasePath,db);
        return sendJson(response,200,result);
      }

      const publicCompanyMatch = url.pathname.match(/^\/api\/public\/companies\/([a-z0-9-]+)$/);
      if (publicCompanyMatch && request.method === 'GET') {
        const company = get(`SELECT name,slug,status,plan FROM company_profiles
          WHERE slug=? AND (status='active' OR (status='trial' AND (trial_ends_at IS NULL OR trial_ends_at>?)))`, [publicCompanyMatch[1],new Date().toISOString()]);
        if (!company) return sendJson(response, 404, { error: 'Ambiente do cliente não encontrado ou indisponível.' });
        return sendJson(response, 200, company);
      }

      const auth = authenticate(request);
      if (url.pathname === '/api/integrations/google/callback' && request.method === 'GET') {
        if (!auth) { response.writeHead(302, { Location: '/?integration=google&status=login-required' }); return response.end(); }
        try { const result=await completeGoogleAuthorization({ code: url.searchParams.get('code'), state: url.searchParams.get('state'), user: auth.user }); await persistDatabaseSnapshot(databasePath, db); const sync=result.initial_sync||{}; response.writeHead(302, { Location: `/${encodeURIComponent(auth.user.companySlug||'')}?integration=${result.kind==='google_ads'?'google-ads':'google'}&status=connected&synced=${sync.synced?'1':'0'}&items=${Number(sync.events||0)}${sync.warning?`&message=${encodeURIComponent(sync.warning)}`:''}` }); return response.end(); }
        catch (error) { response.writeHead(302, { Location: `/?integration=google&status=error&message=${encodeURIComponent(error.message)}` }); return response.end(); }
      }
      if (url.pathname === '/api/integrations/meta/callback' && request.method === 'GET') {
        if (!auth) { response.writeHead(302, { Location: '/?integration=meta&status=login-required' }); return response.end(); }
        try { const result=await completeMetaAuthorization({ code:url.searchParams.get('code'), state:url.searchParams.get('state'), user:auth.user }); await persistDatabaseSnapshot(databasePath,db); const sync=result.initial_sync||{}; response.writeHead(302,{Location:`/${encodeURIComponent(auth.user.companySlug||'')}?integration=${result.kind==='instagram'?'instagram':'meta'}&status=${result.authorized?'authorized':'connected'}&synced=${sync.synced?'1':'0'}&items=${Number(sync.accounts||0)}${sync.warning?`&message=${encodeURIComponent(sync.warning)}`:''}`}); return response.end(); }
        catch(error){response.writeHead(302,{Location:`/?integration=meta&status=error&message=${encodeURIComponent(error.message)}`});return response.end();}
      }
      if (url.pathname === '/api/auth/me' && request.method === 'GET') {
        if (!auth) return sendJson(response, 401, { error: 'Sessão não autenticada' });
        const renewedCookie = refreshCookie(request);
        return sendJson(response, 200, { user: auth.user, csrfToken: auth.csrfToken }, renewedCookie ? { 'Set-Cookie': renewedCookie } : {});
      }
      if (url.pathname === '/api/health' && request.method === 'GET') {
        const companyId=auth?.user?.companyId||1;
        const delivery=whatsappDeliveryStatus(companyId);
        const official=delivery.configured;
        const hostedReady=ycloudConfigured(companyId)&&ycloudStatus(companyId).onboarding_available;
        const officialReady=metaOauthStatus().configured||hostedReady;
        const officialState=official?'connected':'awaiting_connection';
        return sendJson(response, 200, {
          status: 'ok',
          demo: process.env.NODE_ENV !== 'production',
          authenticated: Boolean(auth),
          whatsapp: official,
          whatsappDelivery: delivery,
          whatsappProvider: delivery.provider || (hostedReady ? 'ycloud' : officialReady ? 'meta_cloud_api' : null),
          whatsappReachable: officialReady,
          whatsappConnected: official,
          whatsappState: officialReady ? officialState : 'not_configured',
          whatsappLifecycle: officialReady ? officialState : 'not_configured',
          ai: agentModelStatus().configured,
          aiModel: agentModelStatus().model,
          time: new Date().toISOString()
        });
      }

      const isWebhook = url.pathname === '/api/webhooks/whatsapp' || url.pathname === '/api/webhooks/instagram' || ycloudWebhook || url.pathname === '/api/webhooks/meta-leads' || /^\/api\/webhooks\/google-ads\/\d+$/.test(url.pathname);
      const isPublicInvitation = /^\/api\/invitations\/[A-Za-z0-9_-]+(?:\/accept)?$/.test(url.pathname);
      const isPublicRegistration=url.pathname==='/api/public/register';
      if (!isWebhook && !isPublicInvitation && !isPublicRegistration && !auth) return sendJson(response, 401, { error: 'Inicie sessão para continuar.' });
      if (!isWebhook && !isPublicInvitation && !isPublicRegistration && unsafeMethods.has(request.method)) {
        if (!sameOrigin(request)) return sendJson(response, 403, { error: 'Origem da solicitação recusada.' });
        if (request.headers['x-csrf-token'] !== auth.csrfToken) return sendJson(response, 403, { error: 'Proteção de sessão inválida. Atualize a página.' });
      }
      if (url.pathname === '/api/auth/logout' && request.method === 'POST') {
        logout(auth, ip);
        await persistDatabaseSnapshot(databasePath, db);
        return sendJson(response, 200, { loggedOut: true }, { 'Set-Cookie': clearCookie(), 'Clear-Site-Data': '"cache"' });
      }

      const payload = await routeApi(request, response, url, body, auth);
      if (unsafeMethods.has(request.method)) await persistDatabaseSnapshot(databasePath, db);
      return sendJson(response, 200, payload);
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') return sendJson(response, 405, { error: 'Método não permitido' });
    serveStatic(request, response, url.pathname);
  } catch (error) {
    console.error(error);
    sendJson(response, error.statusCode || 500, { error: error.message || 'Erro interno' });
  }
}

const requestHandler = (request, response) => runWithRequestContext(request, async () => {
  const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
  if (!url.pathname.startsWith('/api/')) return handleRequest(request, response);
  if(request.method==='GET'&&url.pathname==='/api/webhooks/instagram'){const challenge=instagramChallenge(Object.fromEntries(url.searchParams));if(challenge===null)return sendJson(response,403,{error:'Token de verificação inválido.'});response.writeHead(200,securityHeaders('text/plain; charset=utf-8'));return response.end(challenge);}
  if(request.method==='GET'&&url.pathname==='/api/webhooks/whatsapp'){
    // Meta validates the callback while the connection holds the database lease.
    // This signed challenge must not wait behind that pending write.
    const challenge=managedWhatsAppChallenge(Object.fromEntries(url.searchParams));
    if(challenge!==null){response.writeHead(200,securityHeaders('text/plain; charset=utf-8'));return response.end(challenge);}
  }
  const writesDatabase = (unsafeMethods.has(request.method) && url.pathname !== '/api/scheduled-messages/process')
    || url.pathname === '/api/cron/google-ads'
    || url.pathname === '/api/cron/scheduled-messages'
    || url.pathname === '/api/integrations/google/callback'
    || url.pathname === '/api/integrations/meta/callback';
  try {
    return await withSynchronizedDatabase(
      { write: writesDatabase, reload: reloadDatabaseFromSnapshot },
      () => {
        if (writesDatabase) promoteConfiguredMasters();
        return handleRequest(request, response);
      }
    );
  } catch (error) {
    if (url.pathname === '/api/cron/scheduled-messages' && error.code === 'SNAPSHOT_BUSY') {
      return sendJson(response, 200, { processed: 0, sent: 0, failed: 0, skipped: 'database_busy' });
    }
    console.error(error);
    if (!response.headersSent) {
      const restricted=error.code==='SNAPSHOT_QUOTA';
      return sendJson(response,503,{error:restricted?'O Atenva está temporariamente indisponível por um limite no serviço de dados. A administração precisa regularizar o serviço. Sua sessão foi mantida.':'Dados temporariamente indisponíveis. Tente novamente.',code:restricted?'DATA_SERVICE_RESTRICTED':'SERVICE_UNAVAILABLE',retryable:!restricted});
    }
  }
});

export default requestHandler;
const server = createServer(requestHandler);

const host = process.env.HOST || (process.env.VERCEL ? '0.0.0.0' : '127.0.0.1');
if (!process.env.VERCEL) server.listen(port, host, () => {
  console.log(`Atenva disponível em http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`);
  console.log(`WhatsApp oficial: ${metaIsConfigured() ? 'Meta Cloud API configurada' : metaOauthStatus().configured ? 'aguardando conexão' : 'desconectado'}`);
  console.log(`IA externa: ${agentModelStatus().configured ? agentModelStatus().model : 'motor local de contingência'}`);
});

function shutdown() {
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);




