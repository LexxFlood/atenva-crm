import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import {contactName} from '../public/assets/contact-name.js';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
function runtime() {
  const listeners = new Map();
  const document = { addEventListener(type, listener, capture) { listeners.set(type, { listener, capture }); } };
  const source = app.slice(app.indexOf('function initials('), app.indexOf('function robustBarHeight('));
  const escape = app.slice(app.indexOf('function escapeHtml('), app.indexOf('function parseJson('));
  return { ...runInNewContext(`${escape}\n${source}\n({contactAvatar})`, { document, URL, contactName }), listeners };
}

test('avatar mostra nome acessível, iniciais e foto HTTPS sem scripts inline', () => {
  const { contactAvatar } = runtime();
  const markup = contactAvatar({ name: 'Ana <Silva>', phone: '+5561999999999', profile_picture_url: 'https://images.example.test/ana.jpg?a=1&b=2' });
  assert.match(markup, /aria-label="Ana &lt;Silva&gt;"/);
  assert.match(markup, /aria-hidden="true">AS<\/span>/);
  assert.match(markup, /src="https:\/\/images\.example\.test\/ana\.jpg\?a=1&amp;b=2"/);
  assert.match(markup, /referrerpolicy="no-referrer"/);
  assert.doesNotMatch(markup, /\son(?:load|error)\s*=/i);
  assert.doesNotMatch(contactAvatar({ name: 'Ana', profile_picture_url: 'javascript:alert(1)' }), /<img/);
  assert.doesNotMatch(contactAvatar({ name: 'Ana', profile_picture_url: 'http://images.example.test/ana.jpg' }), /<img/);
  assert.match(contactAvatar(null), /aria-label="Contato do WhatsApp"/);
});

test('erro de imagem remove somente a foto e preserva as iniciais do contato', () => {
  const { listeners } = runtime();
  const classes = new Set(['contact-avatar', 'photo', 'is-photo-ready']);
  const fallback = { textContent: 'AS' };
  const avatar = { classList: { remove(...items) { items.forEach(item => classes.delete(item)); } }, fallback };
  let removed = false;
  const image = { matches: () => true, closest: () => avatar, remove() { removed = true; } };
  assert.equal(listeners.get('error').capture, true);
  listeners.get('error').listener({ target: image });
  assert.equal(removed, true);
  assert.equal(classes.has('photo'), false);
  assert.equal(classes.has('is-photo-ready'), false);
  assert.equal(fallback.textContent, 'AS');
  assert.equal(classes.has('contact-avatar'), true);
});

test('foto carregada passa a aparecer e eventos de outras imagens são ignorados', () => {
  const { listeners } = runtime();
  const classes = new Set();
  const avatar = { classList: { add: item => classes.add(item) } };
  assert.equal(listeners.get('load').capture, true);
  listeners.get('load').listener({ target: { matches: () => false, closest: () => { throw Error('Imagem fora do avatar'); } } });
  assert.equal(classes.size, 0);
  listeners.get('load').listener({ target: { matches: () => true, closest: () => avatar } });
  assert.equal(classes.has('is-photo-ready'), true);
});

test('nome do perfil do WhatsApp aparece na foto sem substituir o nome do Instagram',()=>{
 const {contactAvatar}=runtime();
 assert.match(contactAvatar({name:'Cadastro antigo',whatsapp_profile_name:'Nome do WhatsApp',phone:'+5561999999999'}),/aria-label="Nome do WhatsApp"/);
 assert.match(contactAvatar({name:'Nome Instagram',whatsapp_profile_name:'WhatsApp',channel:'instagram'}),/aria-label="Nome Instagram"/);
});

test('retratos fictícios são exclusivos dos registros da demo e cedem à foto cadastrada', () => {
  const { contactAvatar } = runtime();
  const demo = { name: 'Marina Costa', phone: '+5511998124401', whatsapp_id: 'demo-1' };
  assert.match(contactAvatar(demo), /src="\/assets\/demo-portraits\/1\.jpg"/);
  assert.doesNotMatch(contactAvatar({ ...demo, whatsapp_id: '5511998124401' }), /<img/);
  assert.doesNotMatch(contactAvatar({ ...demo, profile_picture_url: 'https://images.example.test/marina.jpg' }), /demo-portraits/);
});
