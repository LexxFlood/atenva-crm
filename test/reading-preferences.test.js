import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const reading = app.slice(app.indexOf('const textSizeOptions ='), app.indexOf('function openTextSizeSettings()'));

test('reading size persists per user and company, restores and falls back safely', () => {
  const saved = new Map();
  const styles = new Map();
  const root = { dataset: {}, style: { setProperty: (key, value) => styles.set(key, value) } };
  const state = { user: { id: 1, companyId: 1 } };
  const context = { state, document: { documentElement: root }, localStorage: {
    getItem: key => saved.get(key) ?? null,
    setItem: (key, value) => saved.set(key, value)
  } };
  runInNewContext(`${reading}\napplyTextSize('double');`, context);
  assert.equal(styles.get('--text-scale'), '2');
  assert.equal(saved.get('atenva-text-size:1:1'), 'double');
  state.user.companyId = 2;
  runInNewContext('loadTextSizePreference();', context);
  assert.equal(styles.get('--text-scale'), '1');
  runInNewContext("applyTextSize('large');", context);
  assert.equal(styles.get('--text-scale'), '1.12');
  state.user.companyId = 1;
  runInNewContext('loadTextSizePreference();', context);
  assert.equal(styles.get('--text-scale'), '2');
  state.user.id = 2;
  runInNewContext('loadTextSizePreference();', context);
  assert.equal(styles.get('--text-scale'), '1');
  runInNewContext("applyTextSize('invalid');", context);
  assert.equal(root.dataset.textSize, 'standard');
  assert.equal(styles.get('--text-scale'), '1');
});
