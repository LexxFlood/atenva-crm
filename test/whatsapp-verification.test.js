import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { managedWhatsAppVerifyToken, managedWhatsAppChallenge } from '../src/whatsapp-verification.js';

process.env.SESSION_SECRET = 'isolated-webhook-verification-test';
delete process.env.INTEGRATION_ENCRYPTION_KEY;
const query = token => ({'hub.mode':'subscribe','hub.verify_token':token,'hub.challenge':'meta-challenge'});

test('generated webhook tokens fit the Meta 64-character limit for every supported tenant size', () => {
  for (const id of [1, 35, 36, 999999999, Number.MAX_SAFE_INTEGER]) {
    const token = managedWhatsAppVerifyToken(id);
    assert.ok(token.length <= 64, `Token length ${token.length} for tenant ${id}`);
    assert.equal(managedWhatsAppChallenge(query(token)), 'meta-challenge');
    assert.notEqual(token, managedWhatsAppVerifyToken(id));
  }
  for (const id of [0, -1, 1.5, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => managedWhatsAppVerifyToken(id));
  }
});

test('existing wa1 webhook tokens remain valid', () => {
  const payload = 'wa1.42.abcdefghijklmnopqrstuvwx';
  const mac = createHmac('sha256', process.env.SESSION_SECRET).update(payload).digest('base64url');
  assert.equal(managedWhatsAppChallenge(query(`${payload}.${mac}`)), 'meta-challenge');
});

test('tenant, nonce, MAC and mode tampering fail verification', () => {
  const token = managedWhatsAppVerifyToken(42);
  for (const position of [4, token.indexOf('.', 4) + 1, token.lastIndexOf('.') + 1]) {
    const replacement = token[position] === 'x' ? 'y' : 'x';
    assert.equal(managedWhatsAppChallenge(query(token.slice(0, position) + replacement + token.slice(position + 1))), null);
  }
  assert.equal(managedWhatsAppChallenge({...query(token), 'hub.mode':'invalid'}), null);
  for (const invalid of ['', 'wa2.0.x.y', `${token}.extra`, token.slice(0,-2)]) {
    assert.equal(managedWhatsAppChallenge(query(invalid)), null);
  }
});
