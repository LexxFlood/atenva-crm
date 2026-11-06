import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHmac } from 'node:crypto';

// Runs against a disposable local database, never against a customer account.
const root = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const folder = mkdtempSync(join(tmpdir(), 'atenva-onboarding-'));
const base = 'http://127.0.0.1:3299';
const adminEmail = 'preview-admin@atenva.test';
const password = 'LocalPreview!2026';
const testWhatsApp=process.argv.includes('--whatsapp');
const server = spawn(process.execPath, [...(testWhatsApp?['--import','./scripts/fixtures/meta-transport.mjs']:[]),'server.js'], { cwd: root, env: {
  ...process.env, PORT:'3299', HOST:'127.0.0.1', NODE_ENV:'development',
  DATABASE_PATH:join(folder, 'preview.db'), SUPABASE_SNAPSHOT_URL:'',
  ADMIN_EMAIL:adminEmail, ADMIN_PASSWORD:password, ADMIN_PASSWORD_B64:'',
  BOOTSTRAP_MASTER_EMAILS:'', SESSION_SECRET:'local-preview-session-2026',
  PUBLIC_URL:base, WHATSAPP_SIMULATE:'true', AI_GATEWAY_API_KEY:'', OPENAI_API_KEY:''
}, stdio:['ignore', 'pipe', 'pipe'], windowsHide:true });
let serverErrors = '';
server.stderr.on('data', chunk => { serverErrors += chunk; });
let browser;
let currentPage;
try {
  await new Promise((resolve, reject) => {
    server.stdout.on('data', chunk => { if (String(chunk).includes('Atenva disponível')) resolve(); });
    server.on('error', reject);
    server.on('exit', code => reject(new Error(`Server exited (${code}): ${serverErrors}`)));
  });
  browser = await chromium.launch({ headless:true, ...(process.env.ATENVA_BROWSER_PATH ? { executablePath:process.env.ATENVA_BROWSER_PATH } : {}) });
  const page = await browser.newPage({ viewport:{width:1440,height:1000} });
  currentPage = page;
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  await page.locator('#login-form input[name=email]').fill(adminEmail);
  await page.locator('#login-form input[name=password]').fill(password);
  await page.locator('#login-form [type=submit]').click();
  await page.locator('[data-start-client]').waitFor();
  await page.locator('[data-start-client]').click();
  const desktopSidebar = await page.locator('#sidebar').evaluate(element => ({x:element.getBoundingClientRect().x,width:element.getBoundingClientRect().width,display:getComputedStyle(element).display}));
  const form = page.locator('#client-provision-form');
  await form.locator('input[name=name]').fill('Cliente Verificação');
  await form.locator('[data-client-next]').click();
  await form.locator('input[name=admin_name]').fill('Administrador Cliente');
  await form.locator('input[name=admin_email]').fill('cliente@atenva.test');
  await form.locator('select[name=access_mode]').selectOption('password');
  await form.locator('input[name=admin_password]').fill(password);
  await form.locator('[data-client-next]').click();
  assert.match(await form.locator('[data-client-review]').innerText(), /cliente@atenva.test/);
  assert.ok(!(await form.locator('[data-client-review]').innerText()).includes(password));
  const stepLayout = await form.evaluate(element => ({steps:element.querySelector('.client-steps').getBoundingClientRect().bottom,review:element.querySelector('[data-client-review]').getBoundingClientRect().top}));
  assert.ok(stepLayout.review >= stepLayout.steps,'Steps must appear above the review');
  await page.screenshot({path:join(folder,'onboarding-desktop.png'),fullPage:true});
  await form.locator('[data-client-submit]').click();
  await page.locator('#client-provision-result:not([hidden])').waitFor();
  const access = await page.locator('#client-access-link').inputValue();
  assert.equal(new URL(access).pathname, '/cliente-verificacao');
  assert.equal(await page.locator('[data-client-invite-result]').isVisible(), false);
  for (const view of ['inbox','email','pipeline','qualification','contacts','automations','tasks','agent','knowledge','meta-ads','meta','administration']) {
    await page.locator(`.nav-item[data-view="${view}"]`).click();
    await page.waitForFunction(id => document.querySelector(`#view-${id}`).classList.contains('active') && !document.querySelector(`#view-${id}`).classList.contains('is-loading'),view);
    assert.equal(await page.locator(`#view-${view} .view-load-error`).count(),0,`Failed screen: ${view}`);
  }
  // The invitation path remains available alongside direct credentials.
  const second = page.locator('#client-provision-form');
  await page.locator('#admin-clients').evaluate(element => { element.open = true; });
  await second.locator('input[name=name]').fill('Cliente Convite');
  await second.locator('[data-client-next]').click();
  await second.locator('input[name=admin_name]').fill('Pessoa Convidada');
  await second.locator('input[name=admin_email]').fill('convite@atenva.test');
  await second.locator('[data-client-next]').click();
  await second.locator('[data-client-submit]').click();
  await page.locator('#client-provision-result:not([hidden])').waitFor();
  assert.equal(await page.locator('[data-client-invite-result]').isVisible(),true);
  const inviteUrl = await page.locator('#client-invite-link').inputValue();
  const invitePage = await browser.newPage();
  await invitePage.goto(inviteUrl);
  const accept = invitePage.locator('#invite-accept-form');
  await accept.locator('input[name=name]').fill('Pessoa Convidada');
  await accept.locator('input[name=password]').fill(password);
  await accept.locator('[type=submit]').click();
  await invitePage.locator('#login-form:not([hidden])').waitFor();
  await invitePage.locator('#login-form input[name=password]').fill(password);
  await invitePage.locator('#login-form [type=submit]').click();
  await invitePage.locator('#app-shell:not([hidden])').waitFor();
  await invitePage.close();
  await page.setViewportSize({width:390,height:844});
  const mobileMenu = await page.locator('#mobile-menu').evaluate(element => ({x:element.getBoundingClientRect().x,width:element.getBoundingClientRect().width,display:getComputedStyle(element).display,html:element.innerHTML}));
  await page.locator('#admin-clients').evaluate(element => { element.open = true; });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),'Mobile overflow');
  await page.screenshot({path:join(folder,'onboarding-mobile.png'),fullPage:true});
  await page.evaluate(() => document.querySelector('#sidebar-logout-button').click());
  await page.goto(access);
  await page.locator('#login-form input[name=email]').fill('cliente@atenva.test');
  await page.locator('#login-form input[name=password]').fill(password);
  await page.locator('#login-form [type=submit]').click();
  await page.locator('#app-shell:not([hidden])').waitFor();
  assert.equal(await page.locator('#new-company-button').isVisible(),false);
  const session = await page.evaluate(() => fetch('/api/auth/me').then(response=>response.json()));
  assert.equal(session.user.isMaster,false);
  assert.equal(session.user.companySlug,'cliente-verificacao');
  const companyCount = await page.evaluate(() => fetch('/api/companies').then(response=>response.json()).then(rows=>rows.length));
  assert.equal(companyCount,1);
  if(testWhatsApp){
    await page.locator('#mobile-menu').click();
    await page.locator('.nav-item[data-view="meta"]').click();
    await page.locator('.whatsapp-direct-option > summary').click();
    await page.locator('#connect-whatsapp-direct').click();
    const direct=page.locator('#whatsapp-direct-form');
    for(const [name,value] of Object.entries({app_id:'123456',phone_number_id:'550001',business_account_id:'440001',access_token:'fixture-access-token',app_secret:'fixture-app-secret'}))await direct.locator(`[name="${name}"]`).fill(value);
    await direct.locator('[type=submit]').click();
    await page.getByText('Conta oficial de teste',{exact:true}).first().waitFor();
    const push=async(message)=>{
      const body=JSON.stringify({entry:[{id:'440001',changes:[{value:{metadata:{phone_number_id:'550001'},...message}}]}]});
      const response=await fetch(`${base}/api/webhooks/whatsapp`,{method:'POST',headers:{'Content-Type':'application/json','x-hub-signature-256':`sha256=${createHmac('sha256','fixture-app-secret').update(body).digest('hex')}`},body});
      assert.equal(response.status,200,await response.text());
    };
    const incoming=text=>({messages:[{id:`wamid.fixture-in-${Date.now()}`,from:'5561999900099',timestamp:String(Math.floor(Date.now()/1000)),type:'text',text:{body:text}}]});
    await push(incoming('Primeira mensagem pelo webhook'));
    await page.locator('#mobile-menu').click();await page.locator('.nav-item[data-view="inbox"]').click();
    await page.locator('[data-conversation]').first().click();
    await page.locator('#message-scroll').getByText('Primeira mensagem pelo webhook',{exact:true}).waitFor();
    const composer=page.locator('#message-form textarea');
    await composer.fill('Rascunho preservado durante atualização');
    await composer.evaluate(element=>{element.focus();element.setSelectionRange(3,8);});
    await push(incoming('Segunda mensagem chegou automaticamente'));
    await page.locator('#message-scroll').getByText('Segunda mensagem chegou automaticamente',{exact:true}).waitFor();
    assert.equal(await composer.inputValue(),'Rascunho preservado durante atualização');
    assert.equal(await composer.evaluate(element=>element.selectionStart),3);
    await composer.fill('Resposta enviada pelo sistema');await page.locator('#message-form [type=submit]').click();
    await page.locator('#message-scroll').getByText('Resposta enviada pelo sistema',{exact:true}).waitFor();
    const outgoing=await page.evaluate(()=>fetch('/api/conversations').then(response=>response.json()).then(async rows=>fetch(`/api/conversations/${rows[0].id}`).then(response=>response.json())).then(conversation=>conversation.messages.findLast(message=>message.direction==='outbound')));
    assert.equal(outgoing.metadata.simulated,false);
    await push({statuses:[{id:outgoing.whatsapp_message_id,status:'read',timestamp:String(Math.floor(Date.now()/1000))}]});
    await page.locator('#message-scroll .message-status').filter({hasText:'Lida'}).waitFor();
    await page.screenshot({path:join(folder,'whatsapp-live-mobile.png'),fullPage:false});
  }
  assert.deepEqual(errors,[],'Browser JavaScript errors');
  console.log(JSON.stringify({passed:true,screens:13,directLogin:true,invitationAccepted:true,tenantIsolation:true,mobileOverflow:false,whatsappWithMockMeta:testWhatsApp,browserErrors:errors,desktopSidebar,mobileMenu,screenshots:folder}));
} catch (error) {
  if (currentPage) {
    await currentPage.screenshot({path:join(folder,'failure.png'),fullPage:true});
    console.error(JSON.stringify({folder,ui:await currentPage.evaluate(()=>({active:document.querySelector('.view.active')?.id,clientsOpen:document.querySelector('#admin-clients')?.open,section:document.querySelector('[data-client-step="0"]')?.outerHTML,errors:[...document.querySelectorAll('.toast')].map(item=>item.textContent)}))}));
  }
  throw error;
} finally {
  if (browser) await browser.close();
  server.kill();
}
