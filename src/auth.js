import {effectivePermissions} from './role-permissions.js';
import {isPrivateCompany,isPrivateOwner,privateCompanyAllowed} from './private-company.js';
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { get, now, run, transaction } from './db.js';
import {isPlatformAdminUser,isPlatformOwnerUser,requirePlatformAdmin} from './access-levels.js';
import {configuredBootstrapIdentity,pinConfiguredBootstrapIdentity,ensurePlatformIdentityPins} from './platform-identity.js';

const isProduction = process.env.NODE_ENV === 'production';
const sessionCookie = isProduction ? '__Host-verde_session' : 'verde_session';
// Mantém o usuário conectado por trinta dias por padrão. A sessão continua
// assinada, segura e pode ser reduzida por ambiente com SESSION_HOURS.
const configuredSessionHours = Number(process.env.SESSION_HOURS || 24 * 30);
const sessionHours = Number.isFinite(configuredSessionHours) && configuredSessionHours > 0 ? configuredSessionHours : 24 * 30;
const dummySalt = '00000000000000000000000000000000';
const dummyHash = `scrypt$${dummySalt}$${scryptSync('invalid-password', dummySalt, 64).toString('hex')}`;

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function signSession(claims) {
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const signature = createHmac('sha256', process.env.SESSION_SECRET || 'local-only').update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function verifySignedSession(token = '') {
  const [payload, suppliedSignature, extra] = String(token).split('.');
  if (!payload || !suppliedSignature || extra) return null;
  const expectedSignature = createHmac('sha256', process.env.SESSION_SECRET || 'local-only').update(payload).digest('base64url');
  const supplied = Buffer.from(suppliedSignature);
  const expected = Buffer.from(expectedSignature);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!Number.isInteger(claims.u) || !Number.isInteger(claims.s) || claims.s < 1 || !claims.c || !claims.e || new Date(claims.e) <= new Date()) return null;
    return claims;
  } catch { return null; }
}

function ipHash(ip = '') {
  return sha256(`${process.env.SESSION_SECRET || 'local-only'}:${ip}`).slice(0, 32);
}

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64);
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

export function verifyPassword(password, stored = '') {
  const [algorithm, salt, expectedHex] = stored.split('$');
  if (algorithm !== 'scrypt' || !salt || !expectedHex) return false;
  const expected = Buffer.from(expectedHex, 'hex');
  const actual = scryptSync(password, salt, expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function ensureAdminCredentials() {
  const hasExplicitAdmin = Boolean(process.env.ADMIN_EMAIL);
  const email = (process.env.ADMIN_EMAIL || 'ana@verdecrm.local').trim().toLowerCase();
  const name = (process.env.ADMIN_NAME || 'Administrador Atenva').trim().slice(0, 120);
  const password = process.env.ADMIN_PASSWORD_B64
    ? Buffer.from(process.env.ADMIN_PASSWORD_B64, 'base64').toString('utf8')
    : (process.env.ADMIN_PASSWORD || 'VerdeDemo!2026');
  if (isProduction && (!process.env.ADMIN_PASSWORD && !process.env.ADMIN_PASSWORD_B64 || password === 'VerdeDemo!2026')) {
    throw new Error('Defina ADMIN_PASSWORD com uma senha exclusiva antes de iniciar em produção.');
  }
  if (isProduction && !process.env.SESSION_SECRET) {
    throw new Error('Defina SESSION_SECRET antes de iniciar em produção.');
  }
  const identity=configuredBootstrapIdentity(email);
  if(identity.bound&&!identity.user)throw new Error('A identidade administrativa configurada não está disponível.');
  let user = identity.user;
  if (!user) {
    const created = run(`INSERT INTO users (name,email,role,avatar,status,is_active,is_master,active_company_id)
      VALUES (?,?, 'admin', ?, 'online', 1, ?, ?)`, [name, email, name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase(), hasExplicitAdmin ? 1 : 0,hasExplicitAdmin?null:1]);
    user = get('SELECT * FROM users WHERE id=?',[Number(created.lastInsertRowid)]);
  } else if (hasExplicitAdmin&&!get('SELECT 1 FROM settings WHERE key IN(?,?)',[`platform-staff-removed:${user.id}`,`platform-staff-disabled:${user.id}`])) {
    run("UPDATE users SET role='admin',is_active=1,is_master=1 WHERE id=?", [user.id]);
  }
  if (!user.password_hash || process.env.RESET_ADMIN_PASSWORD === 'true') {
    run('UPDATE users SET password_hash=? WHERE id=?', [hashPassword(password), user.id]);
  }
  pinConfiguredBootstrapIdentity(email,user);ensurePlatformIdentityPins();
  run(`INSERT OR IGNORE INTO user_company_memberships (company_id,user_id,role,is_active)
    SELECT 1,u.id,CASE WHEN u.role='admin' THEN 'owner' ELSE u.role END,1 FROM users u
    WHERE u.active_company_id IS NULL AND u.is_master=0
      AND NOT EXISTS(SELECT 1 FROM settings WHERE key='platform-staff-removed:'||u.id)
      AND NOT EXISTS(SELECT 1 FROM settings WHERE key='platform-staff-disabled:'||u.id)
      AND NOT EXISTS(SELECT 1 FROM user_company_memberships m WHERE m.user_id=u.id)`);
  run(`UPDATE users SET active_company_id=1 WHERE active_company_id IS NULL AND is_master=0
    AND NOT EXISTS(SELECT 1 FROM settings WHERE key='platform-staff-removed:'||users.id)
    AND NOT EXISTS(SELECT 1 FROM settings WHERE key='platform-staff-disabled:'||users.id)
    AND EXISTS(SELECT 1 FROM user_company_memberships m WHERE m.user_id=users.id AND m.company_id=1 AND m.is_active=1)
    AND NOT EXISTS(SELECT 1 FROM user_company_memberships m WHERE m.user_id=users.id AND m.company_id<>1)`);
}

function configuredMasterEmails() {
  return [process.env.ADMIN_EMAIL || '', ...String(process.env.BOOTSTRAP_MASTER_EMAILS || '').split(',')]
    .map(value => value.trim().toLowerCase())
    .filter(value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
    .slice(0, 20);
}

export function promoteConfiguredMasters() {
  const emails = configuredMasterEmails();
  let changed = 0;
  for (const email of new Set(emails)) {
    const identity=configuredBootstrapIdentity(email),user=identity.user;
    if(user)pinConfiguredBootstrapIdentity(email,user);
    if (!user || user.is_master||get('SELECT 1 FROM settings WHERE key IN(?,?)',[`platform-staff-removed:${user.id}`,`platform-staff-disabled:${user.id}`])) continue;
    run("UPDATE users SET role='admin',is_master=1,is_active=1,status='online' WHERE id=?", [user.id]);
    run("UPDATE user_company_memberships SET role='owner',is_active=1 WHERE user_id=?", [user.id]);
    run(`INSERT INTO security_events (user_id,event_type,details) VALUES (?, 'master_access_promoted', ?)`,
      [user.id, JSON.stringify({ source: email === String(process.env.ADMIN_EMAIL || '').trim().toLowerCase() ? 'ADMIN_EMAIL' : 'BOOTSTRAP_MASTER_EMAILS' })]);
    changed += 1;
  }
  ensurePlatformIdentityPins();
  return changed;
}

function parseCookies(header = '') {
  return Object.fromEntries(header.split(';').map(part => part.trim()).filter(Boolean).map(part => {
    const index = part.indexOf('=');
    return index < 0 ? [part, ''] : [part.slice(0, index), decodeURIComponent(part.slice(index + 1))];
  }));
}

function cookieValue(token, maxAge) {
  const secure = isProduction ? '; Secure' : '';
  const expires = new Date(Date.now() + Math.max(0, maxAge) * 1000).toUTCString();
  // OAuth providers return through a top-level cross-site GET. Lax keeps the
  // session available on that callback while still blocking cross-site POSTs.
  return `${sessionCookie}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}; Expires=${expires}${secure}`;
}

function userWithCompany(id, companyId = undefined) {
  return get(`SELECT u.*, cp.name AS company_name, cp.deleted_at AS company_deleted_at, cp.status AS company_status, cp.plan AS company_plan,
    cp.trial_ends_at AS company_trial_ends_at,cp.slug AS company_slug,cp.logo_url AS company_logo_url,
    cp.primary_color AS company_primary_color,cp.accent_color AS company_accent_color,cp.theme_mode AS company_theme_mode,
    m.role AS company_role, cp.id AS context_company_id
    FROM users u
    LEFT JOIN company_profiles cp ON cp.id=CASE WHEN ? THEN ? ELSE u.active_company_id END
    LEFT JOIN user_company_memberships m ON m.user_id=u.id AND m.company_id=cp.id AND m.is_active=1
    WHERE u.id=?`, [companyId===undefined?0:1,companyId??null,id]);
}

function companyAccessIsActive(user) {
  if (user?.company_status === 'active') return true;
  if (user?.company_status !== 'trial') return false;
  return !user.company_trial_ends_at || new Date(user.company_trial_ends_at) > new Date();
}

function publicUser(user) {
  const companyRole = user.company_role;
  const platformAdmin=isPlatformAdminUser(user),platformOwner=isPlatformOwnerUser(user);
  const globalMaster = platformAdmin && !isPrivateCompany(user.company_slug);
  const generalAdmin = Boolean(globalMaster && platformOwner);
  const effectiveRole = globalMaster ? 'admin' : companyRole === 'owner' ? 'admin' : companyRole || user.role;
  return {
    id: user.user_id ?? user.id, name: user.name, email: user.email, role: effectiveRole, avatar: user.avatar, status: user.status,
    isMaster: Boolean(globalMaster), isGeneralAdmin: generalAdmin, isOnboardingManager: Boolean(globalMaster && !generalAdmin),
    isPlatformAdmin:platformAdmin,isPlatformOwner:platformOwner,
    platformRole: platformAdmin ? (platformOwner ? 'platform_owner' : 'platform_admin') : null,
    companyId: user.context_company_id || null,
    companyName: user.company_name || null, companyRole: user.company_role || null,
    companySlug: user.company_slug || null, companyLogoUrl: user.company_logo_url || null,
    companyPrimaryColor: user.company_primary_color || '#103923', companyAccentColor: user.company_accent_color || '#a8ee32',
    companyThemeMode: user.company_theme_mode || 'light',
    themePreference: (()=>{const value=get('SELECT value FROM settings WHERE key=?',[`user-theme:${user.user_id ?? user.id}`])?.value;return ['light','dark'].includes(value)?value:null;})(),
    permissions:effectivePermissions({role:effectiveRole,isMaster:Boolean(globalMaster),companyRole,companyId:user.context_company_id||null}),
    companyStatus: user.company_status || null, companyPlan: user.company_plan || null,
    companyTrialEndsAt: user.company_trial_ends_at || null
  };
}

export function companyActivationUser(actor, companyId) {
  const user = userWithCompany(actor.id, companyId);
  if (!user?.context_company_id || user.company_deleted_at) {
    throw Object.assign(new Error('Cliente não encontrado.'), { statusCode: 404 });
  }
  if (!user.is_active || (!user.is_master && (!user.company_role || !companyAccessIsActive(user)))||!privateCompanyAllowed(companyId,user)) {
    throw Object.assign(new Error('Você não possui acesso a esta empresa.'), { statusCode: 403 });
  }
  return user;
}

export function companyActivationSession(actor, companyId, csrfToken) {
  return { user: publicUser(companyActivationUser(actor, companyId)), csrfToken };
}

export function platformActivationSession(actor,csrfToken,{persist=true}={}){
  const user=requirePlatformAdmin({user:actor});
  const session=()=>({user:publicUser(userWithCompany(user.id,null)),csrfToken});
  if(!persist)return session();
  return transaction(()=>{
    run('UPDATE users SET active_company_id=NULL WHERE id=? AND active_company_id IS NOT NULL',[user.id]);
    return session();
  });
}

const managementAccessMessage = 'O Atenva Gestão é exclusivo para Onboarding Managers.';
export const managementAccessError = Object.freeze({ error: managementAccessMessage, code: 'MANAGEMENT_ACCESS_REQUIRED' });
const isOnboardingManagerUser = user => isPlatformAdminUser(user) && !isPlatformOwnerUser(user);

function loginAccess(user, requestedSlug, management) {
  if (user.locked_until && new Date(user.locked_until) > new Date()) return { locked: true };
  if (management && (!isOnboardingManagerUser(user) || isPrivateCompany(requestedSlug))) return { managementDenied: true };
  let companyId=user.is_master?null:user.active_company_id;
  if (requestedSlug) {
    const requestedCompany = get(`SELECT cp.id FROM company_profiles cp
      WHERE cp.slug=? AND cp.deleted_at IS NULL AND (cp.status='active' OR (cp.status='trial' AND (cp.trial_ends_at IS NULL OR cp.trial_ends_at>?)))`, [requestedSlug, now()]);
    const membership = requestedCompany && (user.is_master || get(`SELECT 1 FROM user_company_memberships
      WHERE company_id=? AND user_id=? AND is_active=1`, [requestedCompany.id, user.id]));
    if (!requestedCompany || !membership || !privateCompanyAllowed(requestedCompany.id,user)) return { tenantDenied: true };
    companyId=requestedCompany.id;
  } else if (!user.is_master) {
    const activeCompany = get(`SELECT cp.id FROM company_profiles cp JOIN user_company_memberships m ON m.company_id=cp.id
      WHERE m.user_id=? AND m.is_active=1 AND cp.deleted_at IS NULL AND (cp.status='active' OR (cp.status='trial' AND (cp.trial_ends_at IS NULL OR cp.trial_ends_at>?)))
      ORDER BY CASE WHEN cp.id=? THEN 0 ELSE 1 END,cp.id LIMIT 1`, [user.id, now(), user.active_company_id || 0]);
    if (!activeCompany) return null;
    companyId=activeCompany.id;
  }

  if(!privateCompanyAllowed(companyId,user))return {tenantDenied:true};
  return {companyId};
}

// Password derivation belongs to a fresh read, rather than the distributed
// write reservation. The private proof is never serialized or trusted as an
// authorization decision: completion reads the current user and access again.
const preparedLogins=new WeakMap();
export function prepareLogin({ email, password, ip, userAgent, companySlug = '', management = false }) {
  const normalizedEmail=String(email||'').trim().toLowerCase().slice(0,254);
  const user=get('SELECT * FROM users WHERE lower(email)=?',[normalizedEmail]);
  const suppliedPassword=String(password||'');
  const passwordMatches=verifyPassword(suppliedPassword.slice(0,256),user?.password_hash||dummyHash)&&suppliedPassword.length<=256;
  const requestedSlug=String(companySlug||'').trim().toLowerCase().slice(0,100);
  const access=user?.is_active&&passwordMatches?loginAccess(user,requestedSlug,management):undefined;
  const promotionPending=user&&!user.is_master&&configuredMasterEmails().includes(normalizedEmail);
  const writeRequired=promotionPending||access===undefined||Boolean(access&&!access.locked&&!access.tenantDenied&&!access.managementDenied);
  const prepared=Object.freeze({writeRequired:Boolean(writeRequired),result:writeRequired?undefined:access});
  preparedLogins.set(prepared,{normalizedEmail,userId:user?.id??null,passwordHash:user?.password_hash??null,passwordMatches,requestedSlug,management,hashedIp:ipHash(ip),userAgent:String(userAgent||'').slice(0,300)});
  return prepared;
}

export function finishLogin(prepared) {
  const proof=preparedLogins.get(prepared);
  if(!proof)throw new TypeError('Verificação de acesso inválida.');
  preparedLogins.delete(prepared);
  return transaction(()=>{
  const {normalizedEmail,passwordMatches,requestedSlug,management,hashedIp,userAgent}=proof;
  const user=get('SELECT * FROM users WHERE lower(email)=?',[normalizedEmail]);
  // A reset, rename or replacement while awaiting the writer invalidates the
  // derivation. The caller may prepare again outside the reservation.
  if((user?.id??null)!==proof.userId||(user?.password_hash??null)!==proof.passwordHash)return {loginStateChanged:true};
  if(!user||!user.is_active||!passwordMatches){
    run(`INSERT INTO security_events (event_type, ip_hash, details) VALUES ('login_failed', ?, ?)`,[hashedIp,JSON.stringify({email:normalizedEmail})]);
    if(!user||!user.is_active)return null;
    const failures=user.failed_login_count+1;
    const lockedUntil=failures>=5?new Date(Date.now()+15*60_000).toISOString():null;
    run('UPDATE users SET failed_login_count=?, locked_until=? WHERE id=?',[failures,lockedUntil,user.id]);
    run(`INSERT INTO security_events (user_id, event_type, ip_hash, details) VALUES (?, 'login_failed', ?, ?)`,[user.id,hashedIp,JSON.stringify({attempts:failures})]);
    return lockedUntil?{locked:true}:null;
  }
  const access=loginAccess(user,requestedSlug,management);
  if(!access||access.locked||access.tenantDenied||access.managementDenied)return access;
  if(Number(access.companyId)!==Number(user.active_company_id))run('UPDATE users SET active_company_id=? WHERE id=?',[access.companyId,user.id]);

  // Um novo login não deve expulsar as outras abas ou dispositivos do mesmo
  // usuário. Removemos apenas sessões vencidas; cada sessão continua podendo
  // ser encerrada individualmente pelo logout.
  run('DELETE FROM sessions WHERE expires_at < ?', [now()]);
  const nonce = randomBytes(32).toString('base64url');
  const csrfToken = randomBytes(24).toString('base64url');
  const expiresAt = new Date(Date.now() + sessionHours * 3_600_000).toISOString();
  const createdSession = run(`INSERT INTO sessions (user_id, token_hash, csrf_token, ip_hash, user_agent, expires_at)
    VALUES (?, ?, ?, ?, ?, ?)`, [user.id, sha256(nonce), csrfToken, hashedIp, userAgent, expiresAt]);
  const token = signSession({ u: user.id, c: csrfToken, e: expiresAt, s: Number(createdSession.lastInsertRowid) });
  run('UPDATE sessions SET token_hash=? WHERE id=?', [sha256(token), Number(createdSession.lastInsertRowid)]);
  run('UPDATE users SET failed_login_count=0, locked_until=NULL, last_login_at=? WHERE id=?', [now(), user.id]);
  run(`INSERT INTO security_events (user_id, event_type, ip_hash) VALUES (?, 'login_success', ?)`, [user.id, hashedIp]);
  return { user: publicUser(userWithCompany(user.id)), csrfToken, cookie: cookieValue(token, sessionHours * 3600) };
  });
}

export function login(input) {
  return finishLogin(prepareLogin(input));
}

export function authenticate(request) {
  const token = parseCookies(request.headers.cookie)[sessionCookie];
  if (!token || token.length > 1000) return null;
  const claims = verifySignedSession(token);
  if (!claims) return null;
  const session = get(`SELECT id FROM sessions
    WHERE id=? AND user_id=? AND token_hash=? AND csrf_token=? AND expires_at>?`,
  [claims.s, claims.u, sha256(token), claims.c, now()]);
  if (!session) return null;
  let user = userWithCompany(claims.u);
  if (!user?.is_active) return null;
  const requestedSlug = String(request.headers['x-atenva-company'] || '').trim().toLowerCase();
  const requestedContext=String(request.headers['x-atenva-context']||'').trim().toLowerCase();
  if (request.headers['x-atenva-workspace'] === 'management' &&
      (!isOnboardingManagerUser(user) || isPrivateCompany(requestedSlug || (!requestedContext && user.company_slug)))) {
    throw Object.assign(new Error(managementAccessMessage), { statusCode: 403, code: managementAccessError.code });
  }
  if(requestedContext){
    if(requestedContext!=='platform'||requestedSlug||!isPlatformAdminUser(user))throw Object.assign(new Error('Contexto da administração da plataforma inválido.'),{statusCode:403});
    user=userWithCompany(claims.u,null);
  }else if (requestedSlug) {
    const validSlug=/^[a-z0-9-]{1,120}$/.test(requestedSlug);
    if(!validSlug||requestedSlug!==user.company_slug||user.company_deleted_at!==null){
      const company=validSlug?get('SELECT id FROM company_profiles WHERE slug=? AND deleted_at IS NULL',[requestedSlug]):null;
      if(!company)throw Object.assign(new Error('O endereço desta empresa não foi encontrado.'),{statusCode:403});
      user=userWithCompany(claims.u,company.id);
    }
    if (!user.is_master && (!user.company_role || !companyAccessIsActive(user))) {
      throw Object.assign(new Error('Você não possui acesso a esta empresa.'), { statusCode: 403 });
    }
  }else if(user.is_master&&(!user.context_company_id||user.company_deleted_at||!privateCompanyAllowed(user.context_company_id,user))){
    // A platform session remains valid without an organization. Deleted or
    // unavailable tenant pointers must not turn that identity into company1.
    user=userWithCompany(claims.u,null);
  }else if(user.company_deleted_at){
    return null;
  }
  if(!privateCompanyAllowed(user.context_company_id,user))throw Object.assign(new Error('Este ambiente é exclusivo do seu proprietário.'),{statusCode:403});
  if (!user.is_master && (!user.company_role || !companyAccessIsActive(user))) return null;
  return { sessionId: claims.s || null, csrfToken: claims.c, user: publicUser(user) };
}

export function logout(auth, ip) {
  if (!auth) return;
  run('DELETE FROM sessions WHERE id=?', [auth.sessionId]);
  run(`INSERT INTO security_events (user_id, event_type, ip_hash) VALUES (?, 'logout', ?)`, [auth.user.id, ipHash(ip)]);
}

export function clearCookie() {
  return cookieValue('', 0);
}

export function refreshCookie(request) {
  const token = parseCookies(request.headers.cookie)[sessionCookie];
  return token && token.length <= 1000 ? cookieValue(token, sessionHours * 3600) : null;
}

export function requireRole(auth, allowed) {
  if (!auth || !allowed.includes(auth.user.role)) {
    throw Object.assign(new Error('Você não tem permissão para esta ação'), { statusCode: 403 });
  }
}


