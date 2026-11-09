import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const folder = mkdtempSync(join(tmpdir(), 'atenva-sidebar-'));
const base = 'http://127.0.0.1:3317';
const server = spawn(process.execPath, ['server.js'], { cwd:root, windowsHide:true, env:{
  ...process.env, PORT:'3317', HOST:'127.0.0.1', NODE_ENV:'development', VERCEL:'',
  DATABASE_PATH:join(folder,'preview.db'), SUPABASE_SNAPSHOT_URL:'',
  ADMIN_EMAIL:'sidebar@atenva.test', ADMIN_PASSWORD:'SidebarPreview!2026', ADMIN_PASSWORD_B64:'',
  BOOTSTRAP_MASTER_EMAILS:'', SESSION_SECRET:'local-sidebar-preview', PUBLIC_URL:base,
  WHATSAPP_SIMULATE:'true', AI_GATEWAY_API_KEY:'', OPENAI_API_KEY:''
}, stdio:['ignore','pipe','pipe'] });
let browser;
let stderr='';
server.stderr.on('data',chunk=>{stderr+=chunk;});
try {
  await new Promise((resolve,reject)=>{
    server.stdout.on('data',chunk=>{if(String(chunk).includes('Atenva disponível'))resolve();});
    server.on('error',reject);
    server.on('exit',code=>reject(new Error(`Server exited ${code}: ${stderr}`)));
  });
  browser=await chromium.launch({headless:true,...(process.env.ATENVA_BROWSER_PATH?{executablePath:process.env.ATENVA_BROWSER_PATH}:{})});
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base);
  await page.locator('#login-form input[name=email]').fill('sidebar@atenva.test');
  await page.locator('#login-form input[name=password]').fill('SidebarPreview!2026');
  await page.locator('#login-form [type=submit]').click();
  await page.locator('#app-shell:not([hidden])').waitFor();
  const results=[];
  for(const scale of [1,2]) {
    await page.evaluate(value=>document.documentElement.style.setProperty('--text-scale',String(value)),scale);
    for(const width of [1440,1024,821,820,550,390]) {
      await page.setViewportSize({width,height:900});
      const desktop=width>820;
      const sidebar=page.locator('#sidebar');
      const toggle=page.locator('#sidebar-collapse');
      if(desktop) {
        await page.mouse.move(700,100);
        if(await toggle.getAttribute('aria-expanded')==='true')await toggle.click();
        await page.waitForFunction(()=>Math.abs(document.querySelector('#sidebar').getBoundingClientRect().width-72)<1);
        await sidebar.hover();
        assert.equal(await toggle.getAttribute('aria-expanded'),'true','Hover opens the desktop rail');
        await page.waitForFunction(()=>document.querySelector('#sidebar').getBoundingClientRect().width>=Math.min(360,Math.max(238,parseFloat(getComputedStyle(document.documentElement).fontSize)*14.875))-1);
        const layout=await sidebar.evaluate(element=>{
          const bounds=element.getBoundingClientRect();
          const labels=[...element.querySelectorAll('.nav-item:not([hidden])>span')].filter(label=>label.parentElement.getBoundingClientRect().height>0);
          const control=element.querySelector('#sidebar-collapse').getBoundingClientRect();
          const arrow=element.querySelector('#sidebar-collapse svg').getBoundingClientRect();
          return {width:bounds.width,maxWidth:getComputedStyle(element).maxWidth,clipped:labels.filter(label=>label.getBoundingClientRect().right>bounds.right-5).map(label=>label.textContent),arrowFits:arrow.width>0&&arrow.height>0&&arrow.top>=control.top&&arrow.bottom<=control.bottom};
        });
        assert.deepEqual(layout.clipped,[],`Clipped labels at ${width}px / ${scale*100}%`);
        assert.equal(layout.maxWidth,'none','Expanded rail must not be constrained to its grid column');
        assert.equal(layout.arrowFits,true,'Toggle icon must fit inside its button');
        await page.screenshot({path:join(folder,`desktop-${width}-${scale}.png`)});
        await page.locator('.nav-item[data-view=overview]').click();
        await page.mouse.move(700,100);
        await page.waitForFunction(()=>Math.abs(document.querySelector('#sidebar').getBoundingClientRect().width-72)<1);
        assert.equal(await toggle.getAttribute('aria-expanded'),'false','Leaving closes the rail after a navigation click');
        await page.locator('#profile-menu-button').click();
        await page.waitForFunction(()=>document.querySelector('#sidebar').getBoundingClientRect().width>=Math.min(360,Math.max(238,parseFloat(getComputedStyle(document.documentElement).fontSize)*14.875))-1);
        assert.equal(await page.locator('#profile-popover').isVisible(),true);
        await page.mouse.move(700,100);
        await page.waitForFunction(()=>Math.abs(document.querySelector('#sidebar').getBoundingClientRect().width-72)<1);
        assert.equal(await page.locator('#profile-popover').isVisible(),false,'Leaving also closes the company selector');
        assert.equal(await page.locator('#profile-menu-button').getAttribute('aria-expanded'),'false');
        results.push({width,scale,expandedWidth:layout.width});
      } else {
        await page.locator('#mobile-menu').click();
        await page.waitForFunction(()=>document.querySelector('#sidebar').classList.contains('open')&&Math.abs(document.querySelector('#sidebar').getBoundingClientRect().x)<1);
        const bounds=await sidebar.boundingBox();
        assert.ok(bounds.x>=-1&&bounds.width<=width,'Mobile drawer fits viewport');
        await page.screenshot({path:join(folder,`mobile-${width}-${scale}.png`)});
        await toggle.click();
        assert.equal(await page.locator('#mobile-menu').getAttribute('aria-expanded'),'false');
        results.push({width,scale,mobileWidth:bounds.width});
      }
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`Horizontal page overflow at ${width}px / ${scale*100}%`);
    }
  }
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({passed:true,layouts:results,browserErrors:errors,screenshots:folder}));
} catch(error) {
  console.error(JSON.stringify({screenshots:folder}));
  throw error;
} finally {
  await browser?.close();
  server.kill();
}

