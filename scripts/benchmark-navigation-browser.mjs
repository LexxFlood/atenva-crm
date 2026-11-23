// Run against a disposable local server and synthetic DB; never production.
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs BENCHMARK_BASE=http://127.0.0.1:3502
// BENCHMARK_EMAIL=... BENCHMARK_PASSWORD=... node scripts/benchmark-navigation.mjs --browser
import {writeFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';

const base=new URL(process.env.BENCHMARK_BASE||'http://127.0.0.1:3502');
if(!['localhost','127.0.0.1','[::1]'].includes(base.hostname)||!['http:','https:'].includes(base.protocol))throw new Error('Use a disposable local benchmark server.');
const email=process.env.BENCHMARK_EMAIL,password=process.env.BENCHMARK_PASSWORD;
if(!email||!password)throw new Error('Set BENCHMARK_EMAIL and BENCHMARK_PASSWORD for the synthetic local account.');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const output=process.env.BENCHMARK_OUTPUT||'/tmp/atenva-navigation-browser.json';
const profiles=(process.env.BENCHMARK_PROFILES||'local,latency80ms').split(',');
const views=(process.env.BENCHMARK_VIEWS||'pipeline,inbox,tasks,email,contacts,qualification,forms,automations,agent,knowledge,meta-ads,meta,administration').split(',');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
const all=[];
try{
 for(const profile of profiles){
  const context=await browser.newContext({viewport:{width:1440,height:1000},timezoneId:'America/Sao_Paulo'}),page=await context.newPage(),cdp=await context.newCDPSession(page),network=new Map(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await cdp.send('Network.enable');
  await cdp.send('Performance.enable');
  const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(item=>[item.name,item.value]));
  const cpu=(before,after)=>Object.fromEntries(['TaskDuration','ScriptDuration','LayoutDuration','RecalcStyleDuration','LayoutCount','RecalcStyleCount'].map(key=>[key,(after[key]-before[key])*(key.endsWith('Duration')?1000:1)]));
  await page.addInitScript(()=>{window.__benchmarkLongTasks=[];try{new PerformanceObserver(list=>{for(const entry of list.getEntries())window.__benchmarkLongTasks.push({at:entry.startTime,ms:entry.duration});}).observe({type:'longtask',buffered:true});}catch{}});
  if(profile!=='local')await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:80,downloadThroughput:250000,uploadThroughput:125000});
  cdp.on('Network.requestWillBeSent',event=>{if(event.request.url.startsWith(base.origin))network.set(event.requestId,{url:new URL(event.request.url).pathname+new URL(event.request.url).search,method:event.request.method,type:event.type,start:event.timestamp*1000,bytes:0});});
  cdp.on('Network.responseReceived',event=>{const request=network.get(event.requestId);if(request){request.status=event.response.status;request.firstByte=event.timestamp*1000;request.cache=event.response.fromDiskCache||event.response.fromServiceWorker;}});
  cdp.on('Network.loadingFinished',event=>{const request=network.get(event.requestId);if(request){request.end=event.timestamp*1000;request.bytes=event.encodedDataLength;}});
  const loadAt=performance.now();await page.goto(base.href);await page.locator('#login-form input[name=email]').waitFor();const loginReady=performance.now()-loadAt;
  await page.locator('#login-form input[name=email]').fill(email);await page.locator('#login-form input[name=password]').fill(password);
  const signedAt=performance.now();await page.locator('#login-form [type=submit]').click();await page.locator('#dashboard-period').waitFor({timeout:60000});
  await page.waitForFunction(()=>!document.querySelector('#view-overview').classList.contains('is-loading'));
  const signedUsable=performance.now()-signedAt;await page.waitForTimeout(500);const initial=[...network.values()],initialCpu=await metrics(),initialLongTasks=await page.evaluate(()=>window.__benchmarkLongTasks),rows=[];
  try{
   for(const view of views){await measure(view,'first');await measure('overview','between');await measure(view,'revisit');}
  }finally{
   all.push({profile,fixture:process.env.BENCHMARK_FIXTURE||'Disposable authenticated synthetic local DB',loginReadyMs:Math.round(loginReady),signedUsableMs:Math.round(signedUsable),initialRequests:initial,initialCpu,initialLongTasks,rows,errors});
   writeFileSync(output,JSON.stringify(all,null,2));await context.close();
  }

  async function measure(view,visit){
   const cpuBefore=await metrics(),longTaskBefore=await page.evaluate(()=>window.__benchmarkLongTasks.length),before=new Set(network.keys()),time=performance.now();
   await page.evaluate(view=>{
    window.__navigationBenchmark={view,start:performance.now(),firstData:null};
    const target=document.querySelector('#view-'+view);
    const observe=()=>{if(target.classList.contains('active')&&target.textContent.trim().length>60&&!target.querySelector('.skeleton,.view-load-error,.meta-report-skeleton,[aria-busy=true]'))requestAnimationFrame(()=>{const current=window.__navigationBenchmark;if(current?.view===view&&current.firstData===null)current.firstData=performance.now()-current.start;});};
    const observer=new MutationObserver(observe);observer.observe(target,{attributes:true,childList:true,subtree:true,characterData:true});window.__navigationBenchmark.cleanup=()=>observer.disconnect();
    document.querySelector('.main-nav [data-view="'+view+'"]').click();observe();
   },view);
   await page.locator('#view-'+view+'.active').waitFor({timeout:60000});
   await page.waitForFunction(view=>{const target=document.querySelector('#view-'+view);return target&&!target.classList.contains('is-loading')&&!target.querySelector('.skeleton,.view-load-error,.meta-report-skeleton,[aria-busy=true]')&&target.textContent.trim().length>60;},view,{timeout:60000});
   // A populated task fixture must have real rows; a painted filter shell is not usable data.
   if(view==='tasks'&&process.env.BENCHMARK_EXPECT_TASK_ROWS==='1')await page.locator('#view-tasks .task-list-row').first().waitFor({timeout:60000});
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   const usable=performance.now()-time,paint=await page.evaluate(()=>{const current=window.__navigationBenchmark;current.cleanup();return current.firstData;}),cpuAfter=await metrics(),longTasks=await page.evaluate(index=>window.__benchmarkLongTasks.slice(index),longTaskBefore);
   const entries=[...network].filter(([id])=>!before.has(id)).map(([,request])=>({...request,duration:request.end?request.end-request.start:null}));
   rows.push({view,visit,usableMs:Math.round(usable),firstDataPaintMs:paint===null?null:Math.round(paint),apiCount:entries.filter(request=>request.url.startsWith('/api/')).length,apiBytes:entries.filter(request=>request.url.startsWith('/api/')).reduce((sum,request)=>sum+request.bytes,0),scriptCount:entries.filter(request=>request.type==='Script').length,staticBytes:entries.filter(request=>!request.url.startsWith('/api/')).reduce((sum,request)=>sum+request.bytes,0),cpu:cpu(cpuBefore,cpuAfter),longTasks,requests:entries});
   process.stdout.write(JSON.stringify({profile,view,visit,ms:Math.round(usable),api:rows.at(-1).apiCount})+'\n');
  }
 }
}finally{await browser.close();}
console.log(output);
