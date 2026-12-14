import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {resolve,extname} from 'node:path';
import {createHash} from 'node:crypto';

const {chromium}=createRequire(import.meta.url)('playwright');
const publicRoot=fileURLToPath(new URL('../public/',import.meta.url));
const baselinePath=process.env.CANVAS_BASELINE_MODULE;
const baselineGeometryPath=process.env.CANVAS_BASELINE_GEOMETRY;
const baseline=baselinePath?await readFile(baselinePath,'utf8'):null;
const baselineGeometry=baselineGeometryPath?await readFile(baselineGeometryPath,'utf8'):null;
const output=process.env.CANVAS_BENCHMARK_OUTPUT||'/workspace/work/block-canvas-layout-benchmark.json';
const variants=(process.env.CANVAS_BENCHMARK_VARIANTS||(baseline?'baseline,current':'current')).split(',');
assert.ok(!variants.includes('baseline')||baseline,'Set CANVAS_BASELINE_MODULE to benchmark a frozen baseline.');
const hash=value=>createHash('sha256').update(value).digest('hex');
const server=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://fixture');
  if(url.pathname==='/__canvas-benchmark'){
   res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/assets/block-canvas.css"><style>body{margin:24px;font:16px sans-serif}.shell{max-width:1280px;margin:auto}.canvas-grid{display:grid;grid-template-columns:repeat(60,minmax(0,1fr));gap:16px}.tile{box-sizing:border-box;padding:12px;border:1px solid #bbb;background:#fafaf5;overflow:hidden}.tile h2{font-size:16px;margin:0 0 12px}.tile input{box-sizing:border-box;width:100%}</style></head><body><main id="view-overview" class="shell"><div id="canvas-grid" class="canvas-grid"></div></main></body></html>');return;
  }
  if(url.pathname==='/assets/__baseline-block-canvas.js'&&baseline){res.setHeader('Content-Type','text/javascript');res.end(baselineGeometry?baseline.replace("'./block-layout-geometry.js'","'./__baseline-block-geometry.js'"):baseline);return;}
  if(url.pathname==='/assets/__baseline-block-geometry.js'&&baselineGeometry){res.setHeader('Content-Type','text/javascript');res.end(baselineGeometry);return;}
  const path=resolve(publicRoot,'.'+url.pathname);if(!path.startsWith(publicRoot))throw Error('Invalid fixture path');res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css'})[extname(path)]||'text/plain');res.end(await readFile(path));
 }catch{res.statusCode=404;res.end('Not found');}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const observedMetrics=['LayoutCount','LayoutDuration','RecalcStyleCount','RecalcStyleDuration','ScriptDuration','TaskDuration'];
let browser;
try{
 browser=await chromium.launch({headless:true,...(process.env.ATENVA_BROWSER_PATH?{executablePath:process.env.ATENVA_BROWSER_PATH}:{})});
 const rows=[];
 for(const variant of variants)for(const positions of ['auto','saved']){
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),session=await page.context().newCDPSession(page),errors=[];page.on('pageerror',error=>errors.push(error.message));await session.send('Performance.enable');
  await page.goto(`http://127.0.0.1:${server.address().port}/__canvas-benchmark`);const module=variant==='baseline'?'/assets/__baseline-block-canvas.js':'/assets/block-canvas.js';await page.evaluate(async module=>window.bindCanvas=(await import(module)).bindBlockCanvas,module);
  const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
  const metrics=async()=>Object.fromEntries((await session.send('Performance.getMetrics')).metrics.map(metric=>[metric.name,metric.value]));
  const measure=async(name,action)=>{await settle();const before=await metrics(),started=performance.now();await action();await settle();const after=await metrics(),counts=Object.fromEntries(observedMetrics.map(key=>[key,Math.round((after[key]-before[key])*1e6)/1e6]));rows.push({variant,positions,scenario:name,tiles:40,...counts,elapsedMs:Math.round((performance.now()-started)*1000)/1000});};
  await measure('initial-40-tiles',()=>page.evaluate(positions=>{
   const grid=document.querySelector('#canvas-grid');window.configs={};window.canvasEvents={changes:0,commits:0};const entries=Array.from({length:40},(_,index)=>{
    const id='tile-'+index,node=document.createElement('section');node.className='tile';node.dataset.fixtureId=id;node.innerHTML=`<h2>Indicador ${index+1}</h2><p>Dados comerciais de exemplo</p><input value="Rascunho ${index+1}">`;grid.append(node);window.configs[id]={span:12,height:180,order:index,...(positions==='saved'?{x:(index%5)*12,y:Math.floor(index/5)*196}:{})};return {id,node,label:id,span:12,minWidth:170,minHeight:120};
   });window.entries=entries;window.canvas=window.bindCanvas({grid,entries,getConfig:id=>window.configs[id],onChange:(id,patch)=>{window.canvasEvents.changes++;Object.assign(window.configs[id],patch);},onCommit:()=>window.canvasEvents.commits++,isEditing:()=>false,isCurrent:()=>true});
  },positions));
  const geometryBefore=await page.locator('[data-fixture-id]').evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect();return {id:node.dataset.fixtureId,x:r.x,y:r.y,width:r.width,height:r.height};}));
  await measure('ten-unchanged-refreshes',()=>page.evaluate(()=>{for(let i=0;i<10;i++)window.canvas.refresh();}));
  await measure('ten-viewport-resizes',async()=>{for(let i=0;i<10;i++){await page.setViewportSize({width:i%2?1440:1200,height:1000});await settle();}});
  await measure('ten-size-and-refresh-changes',()=>page.evaluate(()=>{for(let i=0;i<10;i++){for(const config of Object.values(window.configs))config.height=i%2?180:200;window.canvas.refresh();}}));
  await settle();const geometryAfter=await page.locator('[data-fixture-id]').evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect();return {id:node.dataset.fixtureId,x:r.x,y:r.y,width:r.width,height:r.height};}));assert.deepEqual(geometryAfter,geometryBefore,'Repeated sizing cycles return to the original geometry');assert.deepEqual(await page.evaluate(()=>window.canvasEvents),{changes:0,commits:0},'Rendering and viewport refreshes never persist metadata');assert.deepEqual(errors,[]);await page.evaluate(()=>window.canvas.destroy());await page.close();
 }
 const result={fixture:'40 real DOM tiles; span12,height180; auto/saved positions; no API or network simulation',baselineHash:baseline?hash(baseline):null,currentHash:hash(await readFile(resolve(publicRoot,'assets/block-canvas.js'),'utf8')),metricsNote:'CDP counters describe rendering work; elapsed times include frame waits and are not an isolated CPU timing claim.',rows};await writeFile(output,JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
