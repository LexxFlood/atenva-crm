import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

function signature(value) {
  const secret = process.env.INTEGRATION_ENCRYPTION_KEY || process.env.SESSION_SECRET;
  if (!secret) throw new Error('Configure a chave de segurança do servidor antes de conectar o WhatsApp.');
  return createHmac('sha256', secret).update(value).digest();
}

export function managedWhatsAppVerifyToken(companyId) {
  if (!Number.isSafeInteger(Number(companyId)) || Number(companyId) < 1) throw new Error('Empresa inválida.');
  const payload = `wa1.${Number(companyId)}.${randomBytes(18).toString('base64url')}`;
  return `${payload}.${signature(payload).toString('base64url')}`;
}

export function managedWhatsAppChallenge(query) {
  const token = String(query['hub.verify_token'] || '');
  if (query['hub.mode'] !== 'subscribe' || !/^wa1\.[1-9]\d*\.[A-Za-z0-9_-]{24}\.[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const split = token.lastIndexOf('.');
  const supplied = Buffer.from(token.slice(split + 1), 'base64url');
  try {
    const expected = signature(token.slice(0, split));
    return supplied.length === expected.length && timingSafeEqual(supplied, expected) ? String(query['hub.challenge'] || '') : null;
  } catch { return null; }
}
