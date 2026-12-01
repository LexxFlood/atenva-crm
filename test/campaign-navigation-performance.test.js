import {canAccessAgentKnowledge,isAgentKnowledgeView} from '../public/assets/agent-knowledge-access-policy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const renderer = app.slice(app.indexOf('let campaignRenderVersion = 0;'), app.indexOf('let integrationsWorkspace='));
const contextSource = app.slice(app.indexOf('function lazyWorkspaceContext(')).split('\n')[0];
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return {promise, resolve, reject}; };
function fixture() {
  const nodes = new Map(), calls = [], errors = [];
  function node(key) {
    if (!nodes.has(key)) nodes.set(key, {
      innerHTML: '', dataset: {}, listeners: {}, attributes: new Map(),
      addEventListener(name, listener) { this.listeners[name] = listener; },
      querySelector: node,
      classList: {toggle() {}},
      setAttribute(name, value) { this.attributes.set(name, value); },
      removeAttribute(name) { this.attributes.delete(name); }
    });
    return nodes.get(key);
  }
  const buttons = [1, 2, 3].map(id => Object.assign(node(`campaign-${id}`), {dataset: {campaignId: String(id)}}));
  const state = {view: 'automations', automationTab: 'campaigns', selectedContacts: new Set(), contacts: [], selectedCampaignId: 1, user: {id: 1, companyId: 1, role: 'manager', permissions: {}}};
  const context={canAccessAgentKnowledge,isAgentKnowledgeView,
    state, csrfToken: 'session-a', navigationToken: 1,
    scopedPreference: key => `${key}:${state.user?.companyId}:${state.user?.id}`,
    document: {querySelector: node, querySelectorAll: () => buttons},
    api: async (path, options) => {
      assert.ok(!options?.method || options.method === 'GET', 'navigation must never send a campaign mutation');
      calls.push(path);
      if (context.read) { const value = context.read(path); if (value !== undefined) return value; }
      if (path === '/api/campaigns') return buttons.map(button => ({id: Number(button.dataset.campaignId), created_at: '2026-11-23'}));
      if (/^\/api\/campaigns\/\d+$/.test(path)) return {campaign: {id: Number(path.split('/').at(-1))}, recipients: []};
      if (path === '/api/meta/status') return {connected: false};
      if (path === '/api/health') return {demo: false};
      return [];
    },
    setLoading: selector => { node(selector).innerHTML = 'Loading'; },
    escapeHtml: String, icon: () => '', campaignStatus: String,
    campaignDetailMarkup: value => JSON.stringify(value), bindViewLinks() {},
    toast: (...args) => errors.push(args)
  };
  runInNewContext(contextSource + '\n' + renderer + '\nthis.renderCampaigns=renderCampaigns;', context);
  return {context, state, calls, errors, node, render: () => context.renderCampaigns(), select: id => buttons[id - 1].listeners.click()};
}

test('switching campaigns reads only the fresh detail and preserves the compose surface', async () => {
  const h = fixture(); await h.render(); h.calls.length = 0;
  const host = h.node('#view-campaigns'), original = host.innerHTML;
  h.node('#campaign-import-form').draft = {name: 'Em edição', file: 'fixture.csv'};
  await h.select(2);
  assert.deepEqual(h.calls, ['/api/campaigns/2']);
  assert.equal(host.innerHTML, original);
  assert.deepEqual(h.node('#campaign-import-form').draft, {name: 'Em edição', file: 'fixture.csv'});
  assert.equal(JSON.parse(h.node('#campaign-review').innerHTML).campaign.id, 2);
  assert.equal(h.state.selectedCampaignId, 2);
  assert.equal(h.node('#campaign-review').attributes.has('aria-busy'), false);
});

test('rapid selections ignore older details without removing the newer loading state', async () => {
  const h = fixture(); await h.render();
  const a = deferred(), b = deferred(); h.context.read = path => path.endsWith('/2') ? a.promise : path.endsWith('/3') ? b.promise : undefined;
  const first = h.select(2), second = h.select(3);
  assert.match(h.node('#campaign-review').innerHTML, /Carregando campanha/);
  a.resolve({campaign: {id: 2}}); await first;
  assert.equal(h.node('#campaign-review').attributes.get('aria-busy'), 'true');
  b.resolve({campaign: {id: 3}}); await second;
  assert.equal(JSON.parse(h.node('#campaign-review').innerHTML).campaign.id, 3);
  assert.equal(h.state.selectedCampaignId, 3);
});

test('a failed detail removes old actions and offers a fresh read retry', async () => {
  const h = fixture(); await h.render(); h.calls.length = 0;
  h.context.read = () => Promise.reject(new Error('Temporary fixture failure'));
  await h.select(2);
  assert.equal(h.state.selectedCampaignId, 1);
  assert.match(h.node('#campaign-review').innerHTML, /Tentar novamente/);
  assert.doesNotMatch(h.node('#campaign-review').innerHTML, /start-campaign|cancel-campaign/);
  assert.equal(h.errors.length, 1);
  h.context.read = undefined; await h.node('#retry-campaign').listeners.click();
  assert.deepEqual(h.calls, ['/api/campaigns/2', '/api/campaigns/2']);
  assert.equal(h.state.selectedCampaignId, 2);
});

const changes = {
  company: h => { h.state.user.companyId = 2; },
  session: h => { h.context.csrfToken = 'session-b'; },
  permission: h => { h.state.user.permissions = {'campaigns.view': false}; },
  navigation: h => { h.context.navigationToken++; },
  tab: h => { h.state.automationTab = 'relationships'; },
  logout: h => { h.state.user = null; }
};
for (const [name, change] of Object.entries(changes)) {
  test(`late campaign details cannot repaint after ${name} changes`, async () => {
    const h = fixture(); await h.render(); const gate = deferred(); h.context.read = () => gate.promise;
    const pending = h.select(2); change(h);
    h.node('#campaign-review').innerHTML = 'New scope';
    gate.resolve({campaign: {id: 2}}); await pending;
    assert.equal(h.node('#campaign-review').innerHTML, 'New scope');
    assert.equal(h.state.selectedCampaignId, 1);
    assert.equal(h.errors.length, 0);
  });
}

test('campaign detail loads alongside the compact audience, and late reads cannot repaint another company', async () => {
  const h = fixture(), gate = deferred(); h.context.read = path => path === '/api/contacts?fields=campaign-audience' ? gate.promise : undefined;
  const pending = h.render();
  await Promise.resolve();
  assert.ok(h.calls.includes('/api/campaigns/1'), 'detail starts while the audience is still loading');
  assert.ok(!h.calls.includes('/api/contacts'));
  h.state.user.companyId = 2; h.state.contacts = [{id: 'new-company'}];
  gate.resolve([{id: 'old-company'}]); await pending;
  assert.deepEqual(h.state.contacts, [{id: 'new-company'}]);
  assert.equal(h.calls.length, 6);
  assert.equal(h.node('#view-campaigns').innerHTML, 'Loading');
});

test('an older full render cannot replace a more recent campaign view', async () => {
  const h = fixture(), gate = deferred(); let first = true;
  h.context.read = path => { if (first && path === '/api/contacts?fields=campaign-audience') { first = false; return gate.promise; } };
  const old = h.render(); await h.render(); const html = h.node('#view-campaigns').innerHTML;
  gate.resolve([{id: 'outdated'}]); await old;
  assert.equal(h.node('#view-campaigns').innerHTML, html);
  assert.deepEqual(Array.from(h.state.contacts), []);
});
