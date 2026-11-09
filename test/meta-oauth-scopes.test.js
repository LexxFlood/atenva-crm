import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../src/integrations.js', import.meta.url), 'utf8');
const configSource = source.slice(source.indexOf('function metaOauthConfig(){'), source.indexOf('export function metaOauthStatus()'));
function config(env) {
  return runInNewContext(configSource + '\nmetaOauthConfig()', { process: { env } });
}
const leadScopes = ['leads_retrieval', 'pages_manage_metadata', 'pages_manage_ads'];

test('basic Meta login does not request unapproved lead permissions', () => {
  const result = config({ META_OAUTH_SCOPES: 'ads_read,pages_show_list,' + leadScopes.join(',') });
  for (const scope of leadScopes) assert.ok(!result.scopes.split(',').includes(scope));
  assert.equal(result.leadRetrievalEnabled, false);
});

test('enabling lead capture requests all required permissions with default scopes', () => {
  const result = config({ META_ENABLE_LEADS_RETRIEVAL: 'true' });
  const scopes = result.scopes.split(',');
  for (const scope of leadScopes) assert.ok(scopes.includes(scope), 'Missing ' + scope);
  assert.equal(result.leadRetrievalEnabled, true);
  assert.ok(scopes.includes('ads_read'));
  assert.ok(scopes.includes('pages_show_list'));
});

test('custom scopes preserve reporting and deduplicate lead permissions', () => {
  const result = config({ META_ENABLE_LEADS_RETRIEVAL: 'true', META_OAUTH_SCOPES: 'ads_read,pages_show_list,leads_retrieval,pages_manage_ads,pages_manage_ads' });
  const scopes = result.scopes.split(',');
  assert.equal(scopes.length, new Set(scopes).size);
  for (const scope of leadScopes) assert.ok(scopes.includes(scope));
  assert.equal(result.leadRetrievalEnabled, true);
});
