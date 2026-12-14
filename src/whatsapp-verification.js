import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

function signature(value) {
  const secret = process.env.INTEGRATION_ENCRYPTION_KEY || process.env.SESSION_SECRET;
  if (!secret) throw new Error('Configure a chave de segurança do servidor antes de conectar o WhatsApp.');
  return createHmac('sha256', secret).update(value).digest();
}

export function managedWhatsAppVerifyToken(companyId) {
  if (!Number.isSafeInteger(Number(companyId)) || Number(companyId) < 1) throw new Error('Empresa inválida.');
  // Meta limits verify_token to 64 characters. Base36 tenant IDs, a 72-bit
  // nonce and a 192-bit MAC keep even MAX_SAFE_INTEGER within that limit.
  const payload = `wa2.${Number(companyId).toString(36)}.${randomBytes(9).toString('base64url')}`;
  return `${payload}.${signature(payload).subarray(0, 24).toString('base64url')}`;
}

export function managedWhatsAppChallenge(query) {
  const token = String(query['hub.verify_token'] || '');
  if (query['hub.mode'] !== 'subscribe') return null;
  const legacy = /^wa1\.[1-9]\d*\.[A-Za-z0-9_-]{24}\.[A-Za-z0-9_-]{43}$/.test(token);
  const compact = /^wa2\.[1-9a-z][0-9a-z]{0,10}\.[A-Za-z0-9_-]{12}\.[A-Za-z0-9_-]{32}$/.test(token);
  if (!legacy && !compact) return null;
  const split = token.lastIndexOf('.');
  const supplied = Buffer.from(token.slice(split + 1), 'base64url');
  try {
    const digest = signature(token.slice(0, split));
    const expected = compact ? digest.subarray(0, 24) : digest;
    return supplied.length === expected.length && timingSafeEqual(supplied, expected) ? String(query['hub.challenge'] || '') : null;
  } catch { return null; }
}
